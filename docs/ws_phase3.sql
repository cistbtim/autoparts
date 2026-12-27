-- 工单流程改版 第 3 期。每个国家的数据库各执行一次。执行之后不要再执行 ws_phase2.sql
-- 只新增栏位和更新通知规则，不删除、不改动现有工单、零件和报价。可以重复执行。
begin;

-- 1. 检查时列出的零件和工作，直接用现有的工单项目，只补：照片、从哪一项检查来、谁加的
alter table workshop_job_items add column if not exists photo_urls jsonb not null default '[]'::jsonb;
alter table workshop_job_items add column if not exists found_in text;   -- 检查项目的 key，或其他损伤的 id
alter table workshop_job_items add column if not exists added_by text;

-- 2. 比价后选了哪一家
alter table workshop_job_items add column if not exists picked_supplier_id text;
alter table workshop_job_items add column if not exists picked_supplier_name text;

-- 3. 供应商：固定折扣；含税还是未税有没有确认过（没确认的，比价表标黄）
alter table workshop_suppliers add column if not exists discount_pct numeric not null default 0;
alter table workshop_suppliers drop constraint if exists workshop_suppliers_discount_pct_check;
alter table workshop_suppliers add constraint workshop_suppliers_discount_pct_check check (discount_pct >= 0 and discount_pct < 100);
alter table workshop_suppliers add column if not exists vat_confirmed boolean not null default false;
update workshop_suppliers set vat_confirmed = true where vat_inclusive and not vat_confirmed;   -- 打过勾“含税”的，算确认过

-- 每次回价当时用的折扣，以后改供应商设置不影响旧的比价
alter table ws_supplier_quotes add column if not exists discount_pct numeric not null default 0;

-- 4. 检查费：车行设默认金额（空 = 不用）。免收时金额记在 waived_amount，工单项目的价钱是 0，所以总额、发票、报表都不用改算法
alter table workshop_profiles add column if not exists check_fee numeric;
alter table workshop_profiles drop constraint if exists workshop_profiles_check_fee_check;
alter table workshop_profiles add constraint workshop_profiles_check_fee_check check (check_fee is null or check_fee >= 0);
alter table workshop_job_items add column if not exists is_check_fee boolean not null default false;
alter table workshop_job_items add column if not exists waived_amount numeric;
create unique index if not exists workshop_job_items_one_check_fee on workshop_job_items (job_id) where is_check_fee;

-- 5. 客人不做：什么时候、什么原因
alter table workshop_jobs add column if not exists declined_at timestamptz;
alter table workshop_jobs add column if not exists decline_reason text;

-- 6. 装回旧件的工时，跟检查和维修分开。付款锁定不拦
alter table ws_time_entries drop constraint if exists ws_time_entries_kind_check;
alter table ws_time_entries add constraint ws_time_entries_kind_check check (kind in ('check', 'repair', 'refit'));

-- 7. 自动通知：检查完不需要零件，直接叫估价文员做报价；客人不做的，不通知“维修已完工”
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
  elsif new.stage = 'sourcing' and old.stage in ('parts', 'repair') then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'found_more', 'More work found during the repair: get prices and quote again');
  elsif new.stage = 'to_quote' and old.stage in ('to_check', 'checking') then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'checked_no_parts', 'Inspection finished, no parts needed: make the quotation');
  elsif new.stage = 'to_quote' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'to_quote', 'Prices are in: make the quotation');
  elsif new.stage = 'repair' and old.stage = 'parts' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'mechanic', 'parts_in', 'Parts have arrived: start the repair');
  elsif new.stage = 'done' and new.declined_at is not null then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'declined_fee', 'Customer declined: invoice the inspection fee');
  elsif new.stage = 'done' then
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'estimator', 'done', 'Repair finished: invoice and hand over');
    perform ws_job_notify(new.id::text, new.workshop_id::text, 'owner', 'done', 'Repair finished');
  end if;
  return new;
exception when others then
  raise warning 'stage notice: %', sqlerrm;   -- 通知失败不能影响保存工单
  return new;
end $$;

commit;
notify pgrst, 'reload schema';
