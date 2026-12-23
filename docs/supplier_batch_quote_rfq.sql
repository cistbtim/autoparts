-- Supplier portal for Branch Transfer RFQs (rfq_quotes): the ?rfqb=<batch_token> page now also reads these.
-- Column types differ between tables (part_suppliers ids are bigint, rfq_* ids are text), so every cross-table
-- comparison below is cast to text.
-- Run once in the Supabase SQL editor, AFTER docs/supplier_batch_quote.sql. Safe to run again.
-- The columns rfq_quotes.batch_token / reply_vat / reply_source and the cron + pricing trigger already exist.
-- The inquiries functions (get_rfq_batch, submit_rfq_batch_line, get_rfq_default_vat) are not touched.

-- Expiry: 14 days after the session's reply deadline (the existing pages never expired; this only stops very old links).
-- If reply_deadline is empty or cannot be read, the link does not expire.

create or replace function public.get_rfq_quote_batch(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_deadline timestamptz;
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('state', 'invalid');
  end if;
  if not exists (select 1 from rfq_quotes where batch_token = p_token) then
    return jsonb_build_object('state', 'invalid');
  end if;

  begin
    select max(s.reply_deadline::timestamptz) into v_deadline
    from rfq_sessions s
    where s.id::text in (select rfq_id::text from rfq_quotes where batch_token = p_token);
  exception when others then
    v_deadline := null;
  end;
  if v_deadline is not null and v_deadline + interval '14 days' < now() then
    return jsonb_build_object('state', 'expired');
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'supplier_name', (select max(supplier_name) from rfq_quotes where batch_token = p_token),
    'branch_id', null,
    'lines', (
      select jsonb_agg(jsonb_build_object(
        'id', q.id::text,
        'part_name', it.part_name,
        'part_sku', it.part_sku,
        'part_make', it.make,
        'part_model', it.model,
        'part_year', null,
        'qty_requested', it.qty_needed,
        'status', q.status,
        'supplier_part_no', coalesce(
          nullif(q.supplier_part_no, ''),
          (select ps.supplier_part_no from part_suppliers ps
            where ps.part_id::text = it.part_id::text and ps.supplier_id::text = q.supplier_id::text
              and coalesce(ps.supplier_part_no, '') <> ''
            limit 1)),
        'reply_price', q.unit_price,
        'reply_stock', case when q.unit_price is null then null else q.stock_qty end,
        'reply_lead_days', case when q.unit_price is null then null else q.lead_days end,
        'reply_vat', q.reply_vat,
        'reply_notes', q.notes
      ) order by it.part_sku, q.id)
      from rfq_quotes q
      left join rfq_items it on it.id::text = q.rfq_item_id::text
      where q.batch_token = p_token
    )
  );
end;
$$;

create or replace function public.submit_rfq_quote_batch_line(
  p_token text, p_quote_id text, p_part_no text, p_price numeric,
  p_stock integer, p_lead_days integer, p_vat text, p_notes text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deadline timestamptz;
  v_now      timestamptz := now();
  v_part_no  text := btrim(coalesce(p_part_no, ''));
  v_notes    text := btrim(coalesce(p_notes, ''));
  v_row      rfq_quotes%rowtype;
  v_part_id  text;
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  if not exists (select 1 from rfq_quotes where batch_token = p_token) then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;

  begin
    select max(s.reply_deadline::timestamptz) into v_deadline
    from rfq_sessions s
    where s.id::text in (select rfq_id::text from rfq_quotes where batch_token = p_token);
  exception when others then
    v_deadline := null;
  end;
  if v_deadline is not null and v_deadline + interval '14 days' < v_now then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  -- 'NaN' and 'Infinity' both fail the upper bound.
  if p_price is null or not (p_price > 0 and p_price < 1000000000) then
    return jsonb_build_object('ok', false, 'error', 'Price must be greater than 0.');
  end if;
  if p_stock is null or p_stock < 0 or p_stock > 1000000 then
    return jsonb_build_object('ok', false, 'error', 'Stock must be a whole number, 0 or more.');
  end if;
  if p_lead_days is null and p_stock > 0 then
    return jsonb_build_object('ok', false, 'error', 'Enter the lead time in days.');
  end if;
  if p_lead_days < 0 or p_lead_days > 365 then
    return jsonb_build_object('ok', false, 'error', 'Lead time must be from 0 to 365 days.');
  end if;
  if p_vat is null or p_vat not in ('incl', 'excl') then
    return jsonb_build_object('ok', false, 'error', 'Choose whether your price includes VAT.');
  end if;
  if length(v_notes) > 500 or length(v_part_no) > 100 then
    return jsonb_build_object('ok', false, 'error', 'Text is too long.');
  end if;

  update rfq_quotes set
    supplier_part_no = v_part_no,
    unit_price       = round(p_price, 2),
    stock_qty        = p_stock,
    lead_days        = p_lead_days,
    notes            = v_notes,
    reply_vat        = p_vat,
    reply_source     = 'portal_batch',
    availability     = 'in_stock',
    status           = 'quoted',          -- same value the existing ?rfq_quote= page sets
    quoted_at        = v_now
  where id::text = p_quote_id
    and batch_token = p_token
    and status in ('pending', 'quoted', 'not_available')   -- never reopen a selected / ordered quote
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'This item can no longer be changed.');
  end if;

  -- Remember the supplier's part number and last price, like the inquiries portal. The quote is kept if this fails.
  if v_part_no <> '' then
    begin
      select part_id::text into v_part_id from rfq_items where id::text = v_row.rfq_item_id::text;
      if v_part_id is not null then
        update part_suppliers set
          supplier_part_no = v_part_no,
          last_price       = round(p_price, 2),
          last_reply_date  = to_char(v_now at time zone 'utc', 'YYYY-MM-DD')
        where part_id::text = v_part_id and supplier_id::text = v_row.supplier_id::text;
      end if;
    exception when others then
      raise warning 'part_suppliers update skipped: %', sqlerrm;
    end;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_rfq_quote_batch(text) from public;
revoke all on function public.submit_rfq_quote_batch_line(text, text, text, numeric, integer, integer, text, text) from public;
grant execute on function public.get_rfq_quote_batch(text) to anon, authenticated;
grant execute on function public.submit_rfq_quote_batch_line(text, text, text, numeric, integer, integer, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ── TEST DATA / UNDO ──────────────────────────────────────────────────────────
-- Find the batch link token for the pending MITCT quote (cron assigns it within a minute):
--   select id, supplier_name, status, batch_token, token from rfq_quotes
--   where rfq_id = 'RFQ-1798006845543-1' and supplier_name ilike '%MITCT%';
-- Test link: https://velgenius.com/?rfqb=<batch_token>
-- Undo a test submission (back to unquoted):
--   update rfq_quotes set status='pending', unit_price=null, stock_qty=null, lead_days=null,
--          notes=null, supplier_part_no=null, reply_vat=null, reply_source=null, quoted_at=null, availability=null
--   where id = '<quote id>';
-- (Check the row's values first; if it had a supplier_part_no before, restore it.)

-- ── TEST IN SQL (run after the functions above; nothing is kept) ─────────────
-- 1) Read: expect state 'ok' and one line for quote RFQQ-1798006846104-3.
--   select public.get_rfq_quote_batch('43b519ade93d4ee0a545a2f72c20014f94880d56');
-- 2) Bad / short tokens: expect state 'invalid'.
--   select public.get_rfq_quote_batch('short'), public.get_rfq_quote_batch('000000000000000000');
-- 3) Submit inside a transaction that is rolled back (a plain select in the SQL editor commits, so use begin/rollback):
--   begin;
--   select public.submit_rfq_quote_batch_line('43b519ade93d4ee0a545a2f72c20014f94880d56','RFQQ-1798006846104-3','TEST-123',100.50,5,3,'excl','test');
--   select id, status, unit_price, stock_qty, lead_days, reply_vat, reply_source, availability, quoted_at from rfq_quotes where id='RFQQ-1798006846104-3';
--   rollback;
-- Expect {"ok": true} and status 'quoted', reply_source 'portal_batch'. Check for a 'part_suppliers update skipped' warning in the messages.
