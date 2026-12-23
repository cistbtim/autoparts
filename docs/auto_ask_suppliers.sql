-- Automatic "Ask Suppliers" for Branch Transfer Requests + owner-editable automation settings.
-- Run once in the Supabase SQL editor. Safe to run again.
--
-- What this adds
--   1. automation_settings   — the rules the owner edits in VelGenius Admin → Automation (never readable by anon)
--   2. get_automation_setting(key, default) — for database code and n8n
--   3. create_auto_rfq_for_transfer(bsr_id)  — builds rfq_sessions / rfq_items / rfq_quotes for a transfer request
--   4. trigger on branch_stock_requests      — calls it when a request is created with status 'pending' ("Requested")
--   5. admin_* functions                     — the Admin page reads/writes through these; they check an admin username + password
--
-- It does NOT touch n8n_* table structure, the n8n_assign_batches cron, the pricing triggers,
-- get_rfq_quote_batch / submit_rfq_quote_batch_line or any supplier page.

-- ───────────────────────────── 1. settings table ─────────────────────────────
create table if not exists public.automation_settings (
  key         text primary key,
  value       text not null,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  text
);

insert into public.automation_settings (key, value, description) values
  ('auto_ask_enabled',      'true',                      'Master switch for automatic Ask Suppliers. false = nothing is created automatically.'),
  ('ask_mode',              'all',                       'all = ask every supplier linked to the part at once.'),
  ('skip_fresh_quote_days', '3',                         'Do not ask a supplier again if they quoted this part within this many days. 0 = always ask.'),
  ('reminder_after_hours',  '2',                         'Working hours without a reply before n8n sends a reminder. 0 = no reminders. (used by n8n)'),
  ('send_days',             'Mon,Tue,Wed,Thu,Fri,Sat',   'Days n8n may send supplier links. (used by n8n)'),
  ('send_start_hour',       '8',                         'First hour of the day n8n may send, Africa/Johannesburg. (used by n8n)'),
  ('send_end_hour',         '17',                        'n8n stops sending at this hour. (used by n8n)'),
  ('max_messages_per_run',  '5',                         'Max supplier messages per 20 minute n8n run. (used by n8n)'),
  ('vat_pct',               '15',                        'VAT percentage used when calculating selling prices.')
on conflict (key) do nothing;

-- Never readable or writable with the anon / logged-in API keys. Admin page goes through the admin_* functions below.
alter table public.automation_settings enable row level security;
revoke all on public.automation_settings from public, anon, authenticated;
grant all on public.automation_settings to service_role;

-- Give the settings table the same readers as n8n_importers (whatever database role n8n connects with).
do $$
declare r record;
begin
  for r in
    select distinct grantee from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'n8n_importers' and privilege_type = 'SELECT'
      and grantee not in ('anon', 'authenticated', 'PUBLIC', 'postgres', 'service_role')
  loop
    execute format('grant select on public.automation_settings to %I', r.grantee);
    raise notice 'granted select on automation_settings to %', r.grantee;
  end loop;
end $$;

create or replace function public.get_automation_setting(p_key text, p_default text default null)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select value from public.automation_settings where key = p_key), p_default);
$$;
revoke all on function public.get_automation_setting(text, text) from public, anon, authenticated;
grant execute on function public.get_automation_setting(text, text) to service_role;

-- ───────────────────────────── 2. log of automatic runs ─────────────────────────────
-- One row per transfer request: makes the automation idempotent and records failures.
create table if not exists public.auto_ask_log (
  bsr_id     text primary key,
  session_id text,
  outcome    text,          -- running | created | nothing_to_ask | error
  detail     text,
  created_at timestamptz not null default now()
);
alter table public.auto_ask_log enable row level security;
revoke all on public.auto_ask_log from public, anon, authenticated;
grant all on public.auto_ask_log to service_role;

-- Insert one row by column name, converting JSON values to each column's real type
-- (so a bigint / text / timestamp mismatch between tables can't break it).
create or replace function public._auto_ins(p_table text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_cols text;
begin
  select string_agg(format('%I', k), ', ') into v_cols from jsonb_object_keys(p_row) as k;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
                 p_table, v_cols, v_cols, p_table) using p_row;
end;
$$;
revoke all on function public._auto_ins(text, jsonb) from public, anon, authenticated;

-- ───────────────────────────── 3. the automatic RFQ ─────────────────────────────
create or replace function public.create_auto_rfq_for_transfer(p_bsr_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_bsr        branch_stock_requests%rowtype;
  v_fresh_days integer;
  v_items      jsonb;
  v_item       jsonb;
  v_pj         jsonb;
  v_pid        text;
  v_qty        integer;
  v_ps         record;
  v_supname    text;
  v_sid        text;
  v_iid        text;
  v_name       text;
  v_ts         text := (extract(epoch from clock_timestamp()) * 1000)::bigint::text;
  v_seq        integer := 0;
  v_now        timestamptz := now();
  v_created    integer := 0;
  v_reused     integer := 0;
  v_fresh      integer := 0;
  v_rows       integer;
begin
  -- 1. master switch
  if coalesce(public.get_automation_setting('auto_ask_enabled', 'true'), 'true') <> 'true' then
    return jsonb_build_object('ok', true, 'skipped', 'auto_ask_enabled is false');
  end if;
  -- ask_mode: only 'all' exists today, any other value behaves like 'all'
  v_fresh_days := coalesce(nullif(public.get_automation_setting('skip_fresh_quote_days', '3'), '')::integer, 3);

  select * into v_bsr from branch_stock_requests where id::text = p_bsr_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'transfer request not found');
  end if;

  -- idempotent: one run per request (a previous failed run may be retried)
  insert into auto_ask_log (bsr_id, outcome) values (p_bsr_id, 'running')
  on conflict (bsr_id) do update set outcome = 'running', detail = null, created_at = now()
  where auto_ask_log.outcome = 'error';
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', true, 'skipped', 'already processed');
  end if;

  v_items := coalesce(v_bsr.items::text::jsonb, '[]'::jsonb);
  if jsonb_typeof(v_items) <> 'array' then v_items := '[]'::jsonb; end if;

  begin
    select coalesce(nullif(v_bsr.workshop_name, ''),
                    (select b.name from branches b where b.id::text = v_bsr.supplying_branch_id::text),
                    (select b.name from branches b where b.id::text = v_bsr.requesting_branch_id::text),
                    v_bsr.id::text)
      into v_name;
  exception when others then
    v_name := v_bsr.id::text;
  end;

  for v_item in select * from jsonb_array_elements(v_items) loop
    v_pid := nullif(v_item ->> 'partId', '');
    continue when v_pid is null;                      -- free-text line, nothing to look up
    select to_jsonb(p) into v_pj from parts p where p.id::text = v_pid;
    continue when v_pj is null;
    v_qty := greatest(1, ceil(coalesce(nullif(v_item ->> 'qty', '')::numeric, 1)))::integer;
    v_iid := null;                                    -- the rfq_item for this part is made on first need

    for v_ps in
      select ps.supplier_id::text as sid, max(coalesce(ps.supplier_part_no, '')) as spn
      from part_suppliers ps
      where ps.part_id::text = v_pid
      group by ps.supplier_id::text
    loop
      select s.name into v_supname from suppliers s where s.id::text = v_ps.sid;
      continue when v_supname is null;                -- supplier no longer exists

      -- 3. skip a supplier who quoted this part recently
      if v_fresh_days > 0 and (
        exists (select 1 from rfq_quotes q join rfq_items it on it.id::text = q.rfq_item_id::text
                where q.supplier_id::text = v_ps.sid and it.part_id::text = v_pid
                  and q.unit_price is not null and q.quoted_at is not null   -- any status: a chosen quote is 'selected'
                  and q.quoted_at::timestamptz > now() - make_interval(days => v_fresh_days))
        or
        exists (select 1 from inquiries i
                where i.supplier_id::text = v_ps.sid and i.part_id::text = v_pid
                  and i.reply_price is not null and i.replied_at is not null
                  and i.replied_at::timestamp > (now() at time zone 'utc') - make_interval(days => v_fresh_days))
      ) then
        v_fresh := v_fresh + 1;
        continue;
      end if;

      -- 4. already waiting on this supplier for this part (any open request): reuse, never duplicate
      if exists (select 1 from rfq_quotes q join rfq_items it on it.id::text = q.rfq_item_id::text
                 where q.status = 'pending' and q.unit_price is null and coalesce(q.batch_token, '') <> 'legacy'  -- n8n never sends 'legacy'
                   and q.supplier_id::text = v_ps.sid and it.part_id::text = v_pid) then
        v_reused := v_reused + 1;
        continue;
      end if;

      -- create what is needed: session once, item once per part, one pending quote per supplier
      if v_sid is null then
        v_sid := 'RFQ-' || v_ts || '-1';
        perform public._auto_ins('rfq_sessions', jsonb_build_object(
          'id', v_sid, 'name', 'Branch Transfer — ' || v_name, 'status', 'draft', 'deadline', '',
          'created_by', 'system', 'created_at', to_jsonb(v_now),
          'branch_id', to_jsonb(v_bsr.supplying_branch_id), 'is_auto', true));
      end if;
      if v_iid is null then
        v_seq := v_seq + 1;
        v_iid := 'RFQI-' || v_ts || '-' || v_seq;
        perform public._auto_ins('rfq_items', jsonb_build_object(
          'id', v_iid, 'rfq_id', v_sid, 'part_id', v_pid,
          'part_name', coalesce(v_pj ->> 'name', ''), 'part_sku', coalesce(v_pj ->> 'sku', ''),
          'part_chinese_desc', coalesce(v_pj ->> 'chinese_desc', ''), 'oe_number', coalesce(v_pj ->> 'oe_number', ''),
          'make', coalesce(v_pj ->> 'make', ''), 'model', coalesce(v_pj ->> 'model', ''), 'qty_needed', v_qty));
      end if;
      v_seq := v_seq + 1;
      perform public._auto_ins('rfq_quotes', jsonb_build_object(
        'id', 'RFQQ-' || v_ts || '-' || v_seq, 'rfq_id', v_sid, 'rfq_item_id', v_iid,
        'supplier_id', v_ps.sid, 'supplier_name', v_supname, 'supplier_part_no', v_ps.spn,
        'notes', '', 'token', replace(gen_random_uuid()::text, '-', ''),
        'status', 'pending', 'created_at', to_jsonb(v_now)));
      v_created := v_created + 1;
    end loop;
  end loop;

  update auto_ask_log set
    session_id = v_sid,
    outcome    = case when v_sid is null then 'nothing_to_ask' else 'created' end,
    detail     = format('quotes created %s, already pending %s, fresh quote skipped %s', v_created, v_reused, v_fresh)
  where bsr_id = p_bsr_id;

  return jsonb_build_object('ok', true, 'session_id', v_sid, 'created', v_created, 'reused', v_reused, 'skipped_fresh', v_fresh);
end;
$$;
revoke all on function public.create_auto_rfq_for_transfer(text) from public, anon, authenticated;
grant execute on function public.create_auto_rfq_for_transfer(text) to service_role;

-- A failure here must never block creating the transfer request.
create or replace function public.trg_auto_ask_on_transfer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'pending' then
    begin
      perform public.create_auto_rfq_for_transfer(new.id::text);
    exception when others then
      raise warning 'auto ask suppliers failed for %: %', new.id, sqlerrm;
      begin
        insert into auto_ask_log (bsr_id, outcome, detail) values (new.id::text, 'error', sqlerrm)
        on conflict (bsr_id) do update set outcome = 'error', detail = excluded.detail, created_at = now();
      exception when others then null;
      end;
    end;
  end if;
  return new;
end;
$$;
revoke all on function public.trg_auto_ask_on_transfer() from public, anon, authenticated;

drop trigger if exists auto_ask_on_transfer on public.branch_stock_requests;
create trigger auto_ask_on_transfer
  after insert on public.branch_stock_requests
  for each row execute function public.trg_auto_ask_on_transfer();

-- ───────────────────────────── 4. Admin page functions ─────────────────────────────
-- The app logs in on the browser with the anon key, so the Admin page proves who it is by sending the admin's
-- username + password with every call (the same credentials the login compares). Non-admins get 'Admin only.'

create or replace function public._automation_is_admin(p_user text, p_pass text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(p_user, '') <> '' and coalesce(p_pass, '') <> ''
     and exists (select 1 from users u where u.username = p_user and u.password = p_pass and u.role = 'admin');
$$;
revoke all on function public._automation_is_admin(text, text) from public, anon, authenticated;

-- Returns an error text, or null when the value is acceptable.
create or replace function public._automation_check(p_key text, p_value text)
returns text
language plpgsql
immutable
as $$
declare d text;
begin
  case p_key
    when 'auto_ask_enabled' then
      if p_value not in ('true', 'false') then return 'Must be on or off.'; end if;
    when 'ask_mode' then
      if p_value not in ('all') then return 'Only "all" is available.'; end if;
    when 'skip_fresh_quote_days' then
      if p_value !~ '^\d{1,3}$' or p_value::int > 365 then return 'Whole number of days, 0 to 365.'; end if;
    when 'reminder_after_hours' then
      if p_value !~ '^\d{1,2}$' or p_value::int > 24 then return 'Whole number of hours, 0 to 24.'; end if;
    when 'send_start_hour' then
      if p_value !~ '^\d{1,2}$' or p_value::int > 24 then return 'Hour from 0 to 24.'; end if;
    when 'send_end_hour' then
      if p_value !~ '^\d{1,2}$' or p_value::int > 24 then return 'Hour from 0 to 24.'; end if;
    when 'max_messages_per_run' then
      if p_value !~ '^\d{1,3}$' or p_value::int < 1 or p_value::int > 100 then return 'Whole number from 1 to 100.'; end if;
    when 'vat_pct' then
      if p_value !~ '^\d{1,3}(\.\d{1,2})?$' or p_value::numeric > 100 then return 'Percentage from 0 to 100.'; end if;
    when 'send_days' then
      if p_value = '' then return 'Pick at least one day.'; end if;
      foreach d in array string_to_array(p_value, ',') loop
        if d not in ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun') then return 'Days must be Mon, Tue, Wed, Thu, Fri, Sat, Sun.'; end if;
      end loop;
    else
      return 'Unknown setting.';
  end case;
  return null;
end;
$$;
revoke all on function public._automation_check(text, text) from public, anon, authenticated;

create or replace function public.admin_get_automation(p_user text, p_pass text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_set jsonb; v_imp jsonb := '[]'::jsonb; v_mk jsonb := '[]'::jsonb;
begin
  if not public._automation_is_admin(p_user, p_pass) then
    return jsonb_build_object('ok', false, 'error', 'Admin only.');
  end if;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.key), '[]'::jsonb) into v_set from automation_settings s;
  begin execute 'select coalesce(jsonb_agg(to_jsonb(i)), ''[]''::jsonb) from n8n_importers i' into v_imp;
  exception when others then v_imp := '[]'::jsonb; end;
  begin execute 'select coalesce(jsonb_agg(to_jsonb(m)), ''[]''::jsonb) from n8n_markup_rules m' into v_mk;
  exception when others then v_mk := '[]'::jsonb; end;
  return jsonb_build_object('ok', true, 'settings', v_set, 'importers', v_imp, 'markups', v_mk);
end;
$$;

-- p_values: {"key": "value", ...}. Every value is validated; nothing is saved unless all are valid.
create or replace function public.admin_save_automation(p_user text, p_pass text, p_values jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  k text; v text; err text; v_start int; v_end int;
begin
  if not public._automation_is_admin(p_user, p_pass) then
    return jsonb_build_object('ok', false, 'error', 'Admin only.');
  end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Nothing to save.');
  end if;
  for k, v in select key, btrim(value) from jsonb_each_text(p_values) loop
    err := public._automation_check(k, v);
    if err is not null then return jsonb_build_object('ok', false, 'key', k, 'error', err); end if;
  end loop;
  -- send_end_hour must be after send_start_hour (using the values as they will be after this save)
  v_start := coalesce(nullif(btrim(p_values ->> 'send_start_hour'), ''), (select value from automation_settings where key = 'send_start_hour'), '8')::int;
  v_end   := coalesce(nullif(btrim(p_values ->> 'send_end_hour'), ''),   (select value from automation_settings where key = 'send_end_hour'), '17')::int;
  if v_end <= v_start then
    return jsonb_build_object('ok', false, 'key', 'send_end_hour', 'error', 'Must be later than the start hour.');
  end if;
  for k, v in select key, btrim(value) from jsonb_each_text(p_values) loop
    update automation_settings set value = v, updated_at = now(), updated_by = p_user where key = k;
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

-- Assumes n8n_importers has columns id, shipping_pct, active. Returns the database error text if it does not.
create or replace function public.admin_save_importer(p_user text, p_pass text, p_id text, p_shipping_pct numeric, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public._automation_is_admin(p_user, p_pass) then
    return jsonb_build_object('ok', false, 'error', 'Admin only.');
  end if;
  if p_shipping_pct is null or p_shipping_pct < 0 or p_shipping_pct > 100 then
    return jsonb_build_object('ok', false, 'error', 'Shipping % must be from 0 to 100.');
  end if;
  execute 'update n8n_importers set shipping_pct = $1, active = $2 where id::text = $3' using p_shipping_pct, p_active, p_id;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;

-- Assumes n8n_markup_rules has columns id, customer, category, markup_pct. p_id empty = new rule.
create or replace function public.admin_save_markup_rule(p_user text, p_pass text, p_id text, p_customer text, p_category text, p_markup_pct numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_cust text := coalesce(nullif(btrim(p_customer), ''), '*'); v_cat text := coalesce(nullif(btrim(p_category), ''), '*');
begin
  if not public._automation_is_admin(p_user, p_pass) then
    return jsonb_build_object('ok', false, 'error', 'Admin only.');
  end if;
  if p_markup_pct is null or p_markup_pct < 0 or p_markup_pct > 1000 then
    return jsonb_build_object('ok', false, 'error', 'Markup % must be from 0 to 1000.');
  end if;
  if length(v_cust) > 100 or length(v_cat) > 100 then
    return jsonb_build_object('ok', false, 'error', 'Text is too long.');
  end if;
  if coalesce(p_id, '') = '' then
    execute 'insert into n8n_markup_rules (customer, category, markup_pct) values ($1, $2, $3)' using v_cust, v_cat, p_markup_pct;
  else
    execute 'update n8n_markup_rules set customer = $1, category = $2, markup_pct = $3 where id::text = $4' using v_cust, v_cat, p_markup_pct, p_id;
  end if;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;

create or replace function public.admin_delete_markup_rule(p_user text, p_pass text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public._automation_is_admin(p_user, p_pass) then
    return jsonb_build_object('ok', false, 'error', 'Admin only.');
  end if;
  execute 'delete from n8n_markup_rules where id::text = $1' using p_id;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;

-- Only the Admin page (anon key, with admin credentials checked inside) may call these.
revoke all on function public.admin_get_automation(text, text) from public;
revoke all on function public.admin_save_automation(text, text, jsonb) from public;
revoke all on function public.admin_save_importer(text, text, text, numeric, boolean) from public;
revoke all on function public.admin_save_markup_rule(text, text, text, text, text, numeric) from public;
revoke all on function public.admin_delete_markup_rule(text, text, text) from public;
grant execute on function public.admin_get_automation(text, text) to anon, authenticated;
grant execute on function public.admin_save_automation(text, text, jsonb) to anon, authenticated;
grant execute on function public.admin_save_importer(text, text, text, numeric, boolean) to anon, authenticated;
grant execute on function public.admin_save_markup_rule(text, text, text, text, text, numeric) to anon, authenticated;
grant execute on function public.admin_delete_markup_rule(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ───────────────────────────── TEST / UNDO (run these by hand) ─────────────────────────────
-- Check what the n8n tables really look like (the admin functions assume the columns named above):
--   select table_name, column_name, data_type from information_schema.columns
--   where table_name in ('n8n_importers','n8n_markup_rules') order by 1, ordinal_position;
--
-- Test without the app (rolled back, nothing kept). Use a branch_stock_requests row id, or insert a test one first:
--   begin;
--   insert into branch_stock_requests (id, requesting_branch_id, supplying_branch_id, status, items, confirm_token)
--     values ('BSR-TEST-1', <branch id>, <branch id>, 'pending',
--             '[{"partId": <id of a 1-MIT-ONLY part>, "qty": 2, "name": "test", "sku": "1-MIT-ONLY"}]', 'testtoken123');
--   select * from auto_ask_log where bsr_id = 'BSR-TEST-1';
--   select s.id, s.name, s.is_auto, q.supplier_name, q.status, q.token
--     from rfq_sessions s join rfq_quotes q on q.rfq_id = s.id where s.is_auto order by s.created_at desc limit 5;
--   rollback;
-- Switch test: update automation_settings set value = 'false' where key = 'auto_ask_enabled';  (then repeat; expect no new rows)
--              update automation_settings set value = 'true'  where key = 'auto_ask_enabled';
-- Undo committed test rows (replace the ids):
--   delete from rfq_quotes where rfq_id = '<session id>';  delete from rfq_items where rfq_id = '<session id>';
--   delete from rfq_sessions where id = '<session id>';    delete from auto_ask_log where bsr_id = 'BSR-TEST-1';
--   delete from branch_stock_requests where id = 'BSR-TEST-1';
