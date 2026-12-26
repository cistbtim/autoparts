-- 工单流程改版 第 1 期
-- 在 Supabase SQL Editor 整段执行一次。可以重复执行。只新增，不删除、不改动现有的 status。
-- 每个国家的 Supabase 项目都要各自执行。
begin;

-- 1. 工单：目前阶段、进入时间。stage_actor 只用来传“谁操作的”，写进记录后会自动清空。
alter table workshop_jobs add column if not exists stage text;
alter table workshop_jobs add column if not exists stage_since timestamptz;
alter table workshop_jobs add column if not exists stage_actor text;

-- 2. 车行设置：精简版 lite / 完整版 full
alter table workshop_profiles add column if not exists workflow_mode text not null default 'lite';
alter table workshop_profiles drop constraint if exists workshop_profiles_workflow_mode_check;
alter table workshop_profiles add constraint workshop_profiles_workflow_mode_check check (workflow_mode in ('lite','full'));

-- 3. 计时：check = 检查，repair = 维修；旧记录留空
alter table ws_time_entries add column if not exists kind text;
alter table ws_time_entries drop constraint if exists ws_time_entries_kind_check;
alter table ws_time_entries add constraint ws_time_entries_kind_check check (kind in ('check','repair'));

-- 4. 员工角色：确保可以存 estimator
alter table workshop_users drop constraint if exists workshop_users_ws_role_check;

-- 5. 阶段记录：每次进入和离开各阶段的时间和操作人
create table if not exists ws_job_stage_log (
  id bigint generated always as identity primary key,
  workshop_id text,
  job_id text not null,
  stage text not null,
  entered_at timestamptz not null default now(),
  entered_by text,
  left_at timestamptz,
  left_by text,
  backfilled boolean not null default false   -- true = 上线时补的，真正进入时间不明，不算进平均值
);
create unique index if not exists ws_job_stage_log_one_open on ws_job_stage_log (job_id) where left_at is null;
create index if not exists ws_job_stage_log_ws_idx on ws_job_stage_log (workshop_id, stage, entered_at);
alter table ws_job_stage_log enable row level security;
drop policy if exists "ws_job_stage_log read" on ws_job_stage_log;
create policy "ws_job_stage_log read" on ws_job_stage_log for select using (true);
revoke all on ws_job_stage_log from anon, authenticated;
grant select on ws_job_stage_log to anon, authenticated;   -- 只能看；写入只由下面的触发器做

-- 6. 旧工单补上目前阶段（只补还没有阶段的）
drop trigger if exists ws_job_stage_trg on workshop_jobs;
update workshop_jobs j set stage_since = now(), stage = case
  when j.status in ('Done','Delivered') or exists (select 1 from workshop_invoices i where i.job_id = j.id) then 'done'
  when j.status = 'Ordered' then 'parts'
  when exists (select 1 from workshop_quotes q where q.job_id = j.id and q.confirm_status = 'confirmed')
    then case when j.status = 'In Progress' then 'repair' else 'await_customer' end
  when exists (select 1 from workshop_quotes q where q.job_id = j.id and (q.status in ('sent','accepted') or q.confirm_token is not null))
    then case when j.status = 'In Progress' then 'repair' else 'await_customer' end
  when exists (select 1 from workshop_quotes q where q.job_id = j.id) then case when j.status = 'In Progress' then 'repair' else 'to_quote' end
  when exists (select 1 from ws_supplier_requests r where r.job_id = j.id) or j.status = 'Quoting' then 'sourcing'
  when j.status = 'In Progress' then 'repair'
  when j.status = 'Checkup' then 'checking'
  else 'to_check' end
where j.stage is null;
insert into ws_job_stage_log (workshop_id, job_id, stage, entered_at, backfilled)
select j.workshop_id::text, j.id, j.stage, j.stage_since, true from workshop_jobs j
where not coalesce(j.is_cancelled, false) and j.status is distinct from 'Delivered' and j.stage <> 'done'
  and not exists (select 1 from ws_job_stage_log l where l.job_id = j.id);

alter table workshop_jobs drop constraint if exists workshop_jobs_stage_check;
alter table workshop_jobs add constraint workshop_jobs_stage_check
  check (stage in ('to_check','checking','sourcing','to_quote','await_customer','parts','repair','done'));

-- 7. 自动记录。旧画面只改 status 也会跟着换阶段；新画面改 stage 时 status 也会跟着改。
create or replace function ws_job_stage_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  was_open boolean := false;
  is_open boolean;
  moved boolean;
begin
  if tg_op = 'INSERT' then
    moved := true;
  else
    was_open := not coalesce(old.is_cancelled, false) and old.status is distinct from 'Delivered';
    moved := new.stage is distinct from old.stage;
  end if;

  if (tg_op = 'INSERT' and new.stage is null)
     or (tg_op = 'UPDATE' and not moved and new.status is distinct from old.status) then
    new.stage := case new.status
      when 'Checkup' then 'checking' when 'Quoting' then 'sourcing' when 'Ordered' then 'parts'
      when 'In Progress' then 'repair' when 'Done' then 'done' when 'Delivered' then 'done' else 'to_check' end;
    moved := tg_op = 'INSERT' or new.stage is distinct from old.stage;
  elsif tg_op = 'UPDATE' and moved and new.status is not distinct from old.status then
    new.status := case new.stage
      when 'to_check' then 'Pending' when 'checking' then 'Checkup' when 'parts' then 'Ordered'
      when 'repair' then 'In Progress' when 'done' then 'Done' else 'Quoting' end;
  end if;

  is_open := not coalesce(new.is_cancelled, false) and new.status is distinct from 'Delivered';

  if moved then
    new.stage_since := now();
    if tg_op = 'UPDATE' then
      if new.stage = 'done' then new.closed_at := now();
      elsif old.stage = 'done' then new.closed_at := null; new.reopen_count := coalesce(old.reopen_count, 0) + 1;
      end if;
    end if;
  end if;

  if moved or was_open <> is_open then
    update ws_job_stage_log set left_at = now(), left_by = new.stage_actor where job_id = new.id and left_at is null;
    if is_open then
      if not was_open then new.stage_since := now(); end if;
      insert into ws_job_stage_log (workshop_id, job_id, stage, entered_by) values (new.workshop_id::text, new.id, new.stage, new.stage_actor);
    end if;
  end if;

  if tg_op = 'UPDATE' and new.workshop_id is distinct from old.workshop_id then
    update ws_job_stage_log set workshop_id = new.workshop_id::text where job_id = new.id;
  end if;
  new.stage_actor := null;
  return new;
end $$;
create trigger ws_job_stage_trg before insert or update on workshop_jobs for each row execute function ws_job_stage_sync();

create or replace function ws_job_stage_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from ws_job_stage_log where job_id = old.id; return old; end $$;
drop trigger if exists ws_job_stage_cleanup_trg on workshop_jobs;
create trigger ws_job_stage_cleanup_trg after delete on workshop_jobs for each row execute function ws_job_stage_cleanup();

-- 8. 问过的供应商全部回价后，自动从“询价中”进入“待报价”（回复链接和人工填入都算）
create or replace function ws_job_replies_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  jid text;
begin
  select r.job_id into jid from ws_supplier_requests r where r.id::text = new.request_id::text;
  if jid is null then return new; end if;
  if not exists (
    select 1 from (
      select bool_or(exists (select 1 from ws_supplier_quotes q where q.request_id::text = r.id::text)
                  or exists (select 1 from ws_sq_replies s where s.request_id::text = r.id::text)) as answered
      from ws_supplier_requests r where r.job_id = jid
      group by coalesce(nullif(r.supplier_id::text, ''), nullif(r.supplier_name, ''), r.supplier_phone, r.id::text)
    ) x where not answered
  ) then
    update workshop_jobs set stage = 'to_quote', stage_actor = 'Automatic'
    where id = jid and stage = 'sourcing' and not coalesce(is_cancelled, false);
  end if;
  return new;
end $$;
drop trigger if exists ws_job_replies_quote_trg on ws_supplier_quotes;
create trigger ws_job_replies_quote_trg after insert on ws_supplier_quotes for each row execute function ws_job_replies_check();
drop trigger if exists ws_job_replies_link_trg on ws_sq_replies;
create trigger ws_job_replies_link_trg after insert on ws_sq_replies for each row execute function ws_job_replies_check();

commit;
notify pgrst, 'reload schema';
