-- 工单流程改版 第 2 期。在 Supabase SQL Editor 执行一次（每个国家的数据库各一次）
-- 只新增，不删除、不改动现有工单。可以重复执行。付款锁定默认关闭，执行后没有任何工单会被锁。
begin;

-- 1. 车行设置：付款锁定开关、定金比例、每个阶段多少天算超时（空 = 用系统默认）
alter table workshop_profiles add column if not exists pay_lock boolean not null default false;
alter table workshop_profiles add column if not exists deposit_pct numeric not null default 50;
alter table workshop_profiles add column if not exists stage_limits jsonb;
alter table workshop_profiles drop constraint if exists workshop_profiles_deposit_pct_check;
alter table workshop_profiles add constraint workshop_profiles_deposit_pct_check check (deposit_pct between 0 and 100);

-- 2. 熟客：可以先做后付
alter table workshop_customers add column if not exists pay_later boolean not null default false;

-- 3. 自动通知放在现有的工单留言里。auto_key 有值 = 系统通知，画面按 auto_key 显示对应语言
alter table workshop_job_messages add column if not exists auto_key text;

-- 4. 老板放行记录：只能新增和查看，不能改、不能删
create table if not exists ws_job_releases (
  id bigint generated always as identity primary key,
  workshop_id text not null,
  job_id text not null,
  released_by text not null,
  reason text not null check (length(btrim(reason)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists ws_job_releases_job_idx on ws_job_releases (job_id);
alter table ws_job_releases enable row level security;
drop policy if exists "ws_job_releases read" on ws_job_releases;
create policy "ws_job_releases read" on ws_job_releases for select using (true);
drop policy if exists "ws_job_releases add" on ws_job_releases;
create policy "ws_job_releases add" on ws_job_releases for insert with check (true);
revoke all on ws_job_releases from anon, authenticated;
grant select, insert on ws_job_releases to anon, authenticated;

-- 5. 客人已经同意并付够定金了吗？（熟客、老板放行也算）和锁定有没有打开无关
create or replace function ws_job_terms_met(jid text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  j record; p record; q record; paid numeric;
begin
  select id, workshop_id::text as ws, workshop_customer_id::text as cust, coalesce(deposit_paid, 0) as dep into j from workshop_jobs where id::text = jid;
  if not found then return true; end if;
  select deposit_pct into p from workshop_profiles where id::text = j.ws;
  if not found then return true; end if;
  if exists (select 1 from ws_job_releases r where r.job_id = jid) then return true; end if;
  -- 以最后一张发给客人的报价为准：追加报价后，要重新同意
  select total, status, confirm_status into q from workshop_quotes
    where job_id::text = jid and (status in ('sent', 'accepted', 'converted') or confirm_status in ('confirmed', 'declined'))
    order by created_at desc limit 1;
  if not found or q.confirm_status = 'declined' then return false; end if;
  if not (q.confirm_status = 'confirmed' or q.status in ('accepted', 'converted')) then return false; end if;
  if exists (select 1 from workshop_customers c where c.id::text = j.cust and c.pay_later) then return true; end if;
  select greatest(
    j.dep + coalesce((select sum(deposit_paid) from workshop_quotes where job_id::text = jid), 0),
    coalesce((select sum(paid_amount) from workshop_invoices where job_id::text = jid), 0)) into paid;
  return paid + 0.01 >= coalesce(q.total, 0) * p.deposit_pct / 100;
end $$;

-- 可以开始维修或订件吗？只有完整版并且打开了锁定才会拦
create or replace function ws_job_pay_ok(jid text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from workshop_jobs j join workshop_profiles p on p.id::text = j.workshop_id::text
                     where j.id::text = jid and p.pay_lock and p.workflow_mode = 'full') or ws_job_terms_met(jid);
$$;

-- 6. 锁：只拦“从前面的阶段进入订件或维修”。已经在订件或维修中的工单不受影响
create or replace function ws_job_lock_stage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stage in ('parts', 'repair') and old.stage in ('to_check', 'checking', 'sourcing', 'to_quote', 'await_customer')
     and not ws_job_pay_ok(new.id::text) then
    raise exception 'PAY_LOCK' using hint = 'Customer has not agreed or paid the deposit';
  end if;
  return new;
end $$;
drop trigger if exists ws_job_zlock_trg on workshop_jobs;   -- 名字排在 ws_job_stage_trg 后面，等它先算好 stage
create trigger ws_job_zlock_trg before update on workshop_jobs for each row execute function ws_job_lock_stage();

create or replace function ws_job_lock_work() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text; r jsonb := to_jsonb(new);
begin
  if tg_table_name = 'ws_time_entries' and (r->>'kind' is distinct from 'repair' or r->>'ended_at' is not null) then return new; end if; -- 检查计时、补录时间不锁
  if tg_table_name = 'ws_purchase_orders' and coalesce(r->>'status', 'draft') in ('draft', 'cancelled') then return new; end if;         -- 草稿不锁
  if r->>'job_id' is null then return new; end if;
  select stage into st from workshop_jobs where id::text = r->>'job_id';
  if st in ('to_check', 'checking', 'sourcing', 'to_quote', 'await_customer') and not ws_job_pay_ok(r->>'job_id') then
    raise exception 'PAY_LOCK' using hint = 'Customer has not agreed or paid the deposit';
  end if;
  return new;
end $$;
drop trigger if exists ws_time_lock_trg on ws_time_entries;
create trigger ws_time_lock_trg before insert on ws_time_entries for each row execute function ws_job_lock_work();
drop trigger if exists ws_po_lock_trg on ws_purchase_orders;
create trigger ws_po_lock_trg before insert or update of status, job_id on ws_purchase_orders for each row execute function ws_job_lock_work();

-- 7. 自动通知下一位（只在完整版）。换阶段时，同一张工单旧的自动通知会自动结掉，不会越积越多
create or replace function ws_job_notify(jid text, ws text, who text, k text, txt text) returns void
language sql security definer set search_path = public as $$
  insert into workshop_job_messages (id, workshop_id, job_id, from_name, from_role, to_role, body, auto_key)
  select 'JM-AUTO-' || gen_random_uuid(), ws, jid, 'VelGenius', 'system', who, txt, k
  where not exists (select 1 from workshop_job_messages m where m.job_id = jid and m.to_role = who and m.auto_key = k and m.done_at is null);
$$;
revoke all on function ws_job_notify(text, text, text, text, text) from public, anon, authenticated;

create or replace function ws_job_stage_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stage is not distinct from old.stage and coalesce(new.is_cancelled, false) = coalesce(old.is_cancelled, false)
     and not (new.status = 'Delivered' and old.status is distinct from 'Delivered') then return new; end if;
  update workshop_job_messages set done_at = now(), done_by = 'Automatic' where job_id = new.id::text and auto_key is not null and done_at is null;
  if coalesce(new.is_cancelled, false) or new.stage is not distinct from old.stage
     or not exists (select 1 from workshop_profiles p where p.id::text = new.workshop_id::text and p.workflow_mode = 'full') then return new; end if;
  if new.stage = 'sourcing' and old.stage in ('to_check', 'checking') then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'checked', 'Inspection finished: get supplier prices');
  elsif new.stage = 'to_quote' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'to_quote', 'Prices are in: make the quotation');
  elsif new.stage = 'repair' and old.stage = 'parts' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'mechanic', 'parts_in', 'Parts have arrived: start the repair');
  elsif new.stage = 'done' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'done', 'Repair finished: invoice and hand over');
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'owner', 'done', 'Repair finished');
  end if;
  return new;
exception when others then
  raise warning 'stage notice: %', sqlerrm;   -- 通知失败不能影响保存工单
  return new;
end $$;
drop trigger if exists ws_job_stage_notify_trg on workshop_jobs;
create trigger ws_job_stage_notify_trg after update on workshop_jobs for each row execute function ws_job_stage_notify();

-- 8. 客人同意或拒绝、收到定金时通知
create or replace function ws_quote_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare ws text := new.workshop_id::text; jid text := new.job_id::text; agreed boolean; paid boolean;
begin
  if not exists (select 1 from workshop_profiles p where p.id::text = ws and p.workflow_mode = 'full') then return new; end if;
  agreed := (new.confirm_status = 'confirmed' and old.confirm_status is distinct from 'confirmed') or (new.status = 'accepted' and old.status is distinct from 'accepted' and new.confirm_status is distinct from 'confirmed');
  paid := coalesce(new.deposit_paid, 0) > coalesce(old.deposit_paid, 0);
  if new.confirm_status = 'declined' and old.confirm_status is distinct from 'declined' then
    perform ws_job_notify(jid, ws, 'estimator', 'declined', 'Customer declined the quotation');
  elsif agreed or paid then
    perform ws_job_notify(jid, ws, 'estimator', case when agreed then 'agreed' else 'deposit' end, case when agreed then 'Customer agreed to the quotation' else 'Deposit received' end);
    if ws_job_terms_met(jid) and exists (select 1 from workshop_jobs j where j.id::text = jid and j.stage = 'await_customer') then
      perform ws_job_notify(jid, ws, 'mechanic', 'go', 'Customer agreed: the job can go ahead');
    end if;
  end if;
  return new;
exception when others then
  raise warning 'quote notice: %', sqlerrm;
  return new;
end $$;
drop trigger if exists ws_quote_notify_trg on workshop_quotes;
create trigger ws_quote_notify_trg after update on workshop_quotes for each row execute function ws_quote_notify();

-- 9. 中文文字
update app_translations set t = (t::jsonb || '{
"qm_released":"老板已放行，可以开工","qe_released":"老板已放行，可以订件","qTitle":"等我处理","qLate":"{n} 台超时","qNone":"没有等你处理的工单。","qOver":"已超时（限 {n} 天）",
"qm_to_check":"检查这台车","qm_checking":"完成检查","qm_repair":"维修这台车","qm_go":"客人已同意，可以开工",
"qmMine":"我的车","qmFree":"还没安排技师的车","qmOthers":"其他技师的车","qmShowOthers":"显示其他技师的车（{n}）",
"qmHideOthers":"隐藏其他技师的车","qmNoMine":"现在没有安排给你的车。","qmNoFree":"这里没有等待的车。","qe_ask":"向供应商询价",
"qe_chase":"催供应商，还有 {n} 家没回","qe_quote":"做报价给客人","qe_follow":"追客人答复","qe_deposit":"收定金",
"qe_declined":"客人不同意报价：联系客人或取消工单","qe_order":"客人已同意，可以订件","qe_send":"把采购单发给供应商","qe_parts":"零件已订，跟进到货",
"qe_invoice":"已完工，开发票结账","jmAuto":"系统通知","jmAutoDone":"系统已自动结掉","jmAuto_checked":"检查完成，请向供应商询价",
"jmAuto_to_quote":"供应商已全部回价，请做报价","jmAuto_agreed":"客人已同意报价","jmAuto_declined":"客人不同意报价","jmAuto_deposit":"已收到定金",
"jmAuto_go":"客人已同意并付够定金，可以开工","jmAuto_parts_in":"零件已到货，可以维修","jmAuto_done":"维修已完工","cdTo_estimator":"估价文员",
"cdTo_controller":"工单主管","cdTo_all":"所有人","plLocked":"维修和订件已锁住。","plBlocked":"🔒 已锁住：客人还没同意，或定金还没付够。打开工单可以看到还差什么。",
"plWhy_quote":"还没有发报价给客人。","plWhy_declined":"客人不同意报价。","plWhy_agree":"客人还没同意报价。","plWhy_deposit":"定金还没付够。",
"plNeed":"还差 {amount}","plCheckOk":"检查可以先开始。","plRecord":"记录客人同意和定金","plAgreed":"客人已同意报价",
"plTotal":"报价总额 {total}","plAmount":"这次收到的定金","plMethod":"付款方式","plDate":"收款日期",
"plRef":"参考号（可不填）","plTooMuch":"金额超过报价总额。","plRelease":"放行这张工单","plReleaseHint":"放行后这张工单可以维修和订件。你的名字和原因会留下记录，不能修改。",
"plReason":"原因","plReleased":"老板已放行","plLater":"熟客：可以先做后付","plLaterHint":"客人同意报价后，不用付定金也可以开工。",
"fsLock":"客人同意并付定金前，锁住维修和订件","fsLockHint":"检查不会被锁。你可以填写原因，放行单张工单。","fsPct":"定金占报价总额的百分比","fsLimits":"每个阶段超过几天算超时"
}'::jsonb) where lang = 'zh';

commit;
notify pgrst, 'reload schema';
