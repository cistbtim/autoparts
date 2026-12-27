-- Owner start page: "stuck after how many days" setting, and a log of every payment so "received today" is exact.
-- Safe to run more than once; only adds. Run once in the Supabase SQL Editor (each country's database).
alter table workshop_profiles add column if not exists stuck_days integer not null default 1;

-- One row per payment. An invoice itself only keeps the running total and the date of the last payment.
create table if not exists ws_invoice_payment_log (
  id bigint generated always as identity primary key,
  workshop_id text,
  invoice_id text not null,
  amount numeric not null,
  paid_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists ws_invoice_payment_log_day_idx on ws_invoice_payment_log (workshop_id, paid_on);
create index if not exists ws_invoice_payment_log_inv_idx on ws_invoice_payment_log (invoice_id);
alter table ws_invoice_payment_log enable row level security;
drop policy if exists "ws_invoice_payment_log read" on ws_invoice_payment_log;
create policy "ws_invoice_payment_log read" on ws_invoice_payment_log for select using (true);
revoke all on ws_invoice_payment_log from anon, authenticated;
grant select on ws_invoice_payment_log to anon, authenticated;   -- read only; the trigger below writes

create or replace function ws_invoice_payment_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare was numeric := 0; paid numeric := 0;
begin
  if tg_op = 'DELETE' then
    delete from ws_invoice_payment_log where invoice_id = old.id::text;
    return old;
  end if;
  if tg_op = 'UPDATE' then was := coalesce(old.paid_amount, 0); end if;
  paid := coalesce(new.paid_amount, 0);
  if paid <= 0 then
    delete from ws_invoice_payment_log where invoice_id = new.id::text;   -- payment removed in the app
  elsif paid <> was then
    insert into ws_invoice_payment_log (workshop_id, invoice_id, amount, paid_on)
    values (new.workshop_id::text, new.id::text, paid - was, coalesce(nullif(new.payment_date::text, '')::date, current_date));
  end if;
  return new;
exception when others then
  raise warning 'payment log: %', sqlerrm;   -- never block saving an invoice
  return coalesce(new, old);
end $$;
drop trigger if exists ws_invoice_payment_trg on workshop_invoices;
create trigger ws_invoice_payment_trg after insert or update of paid_amount or delete on workshop_invoices
  for each row execute function ws_invoice_payment_sync();

-- Payments made before today: the total, on the date of the last payment
insert into ws_invoice_payment_log (workshop_id, invoice_id, amount, paid_on)
select i.workshop_id::text, i.id::text, i.paid_amount, nullif(i.payment_date::text, '')::date
from workshop_invoices i
where i.paid_amount > 0 and nullif(i.payment_date::text, '') is not null
  and not exists (select 1 from ws_invoice_payment_log l where l.invoice_id = i.id::text);

-- Chinese texts
update app_translations set t = (t::jsonb || '{
"odStuck":"卡住的车","odRule":"超过 {n} 天没有任何更新","odChange":"改天数","odDays":"超过几天算卡住","odNone":"没有卡住的车。",
"odIdle":"停了 {n} 天","odWaitsFor":"等 {who}","odCustomer":"客人","odSeeAll":"查看全部 {n} 台",
"odMoney":"今日收入","odReceived":"今天实收","odInvoiced":"今天开单","odInvoices":"{n} 张发票","odOwing":"还有 {amount} 没收（{n} 张发票）"
}'::jsonb) where lang = 'zh';

notify pgrst, 'reload schema';
