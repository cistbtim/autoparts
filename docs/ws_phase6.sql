-- 工单流程改版 第 6 期：每月营业额目标、每月对比报告。草稿，确认计划后才执行。每个国家的数据库各执行一次。
-- 只新增两个设置栏位和两个计算函数，并在推送函数加上目标提醒、欠款提醒和月报；不改动工单、发票和付款。可以重复执行。
begin;

-- 1. 基准月份，例：2027-01。空 = 系统自动选第一个资料足够的完整月份
alter table workshop_profiles add column if not exists compare_month text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'workshop_profiles_compare_month_ok') then
    alter table workshop_profiles add constraint workshop_profiles_compare_month_ok check (compare_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$');
  end if;
end $$;

-- 2. 每月营业额目标。例：{"check_day":15,"percent":50,"debt_days":30,"months":{"2027-01":200000}}。空 = 没有目标，不提醒营业额；欠款提醒照 15 号、30 天
alter table workshop_profiles add column if not exists month_goal jsonb;

-- 3. 到检查日，这个月的开单有没有落后（和 src/lib/reports.js 的 madeOn 一样：先看发票编号里的时间，没有才看发票日期）
create or replace function ws_goal_behind(p_ws text, goal jsonb, tz text, t timestamp) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare m text := to_char(t, 'YYYY-MM'); target numeric; made numeric; pct numeric;
begin
  if coalesce(goal->'months'->>m, '') !~ '^[0-9]+([.][0-9]+)?$' then return false; end if;
  target := (goal->'months'->>m)::numeric;
  if target <= 0 then return false; end if;
  pct := case when goal->>'percent' ~ '^[0-9]+$' then (goal->>'percent')::numeric else 50 end;
  select coalesce(sum(i.total::numeric), 0) into made from workshop_invoices i where i.workshop_id::text = p_ws and
    case when i.id::text ~ '-[0-9]{13}(-|$)' then to_char(to_timestamp(substring(i.id::text from '-([0-9]{13})(?:-|$)')::numeric / 1000) at time zone tz, 'YYYY-MM')
      else left(i.invoice_date::text, 7) end = m;
  return made < target * pct / 100;
end $$;
revoke all on function ws_goal_behind(text, jsonb, text, timestamp) from public, anon, authenticated;

-- 4. 有没有开单超过几天还没收齐的发票（默认 30 天）。只在完整版提醒
create or replace function ws_debt_old(p_ws text, goal jsonb, tz text, t timestamp) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workshop_invoices i where i.workshop_id::text = p_ws
    and coalesce(i.total::numeric, 0) - coalesce(i.paid_amount::numeric, 0) > 0.005
    and case when i.id::text ~ '-[0-9]{13}(-|$)' then to_char(to_timestamp(substring(i.id::text from '-([0-9]{13})(?:-|$)')::numeric / 1000) at time zone tz, 'YYYY-MM-DD')
      else left(i.invoice_date::text, 10) end
      < to_char(t - make_interval(days => case when goal->>'debt_days' ~ '^[1-9][0-9]{0,2}$' then (goal->>'debt_days')::int else 30 end), 'YYYY-MM-DD'));
$$;
revoke all on function ws_debt_old(text, jsonb, text, timestamp) from public, anon, authenticated;

-- 5. 发送程序：和第 5 期一样，只多了目标提醒、欠款提醒和月报
create or replace function ws_push_take(p_secret text, p_now timestamptz default now(), p_max int default 20, p_kinds text[] default '{auto,message}')
returns table (endpoint text, p256dh text, auth text, lang text, kind text, detail text, reg text, job_id text, n int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not exists (select 1 from ws_push_config where secret_sha256 = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')) then
    raise exception 'not allowed';
  end if;
  delete from ws_push_sent where sent_at < p_now - interval '30 days';
  return query
  with dev as (
    select d.id, d.workshop_id, d.username, d.person, d.created_at, p.workflow_mode, p.stage_limits, p.push_hours, p.report_times, p.month_goal, (p_now at time zone p.timezone) as t, p.timezone as tz,
      case when d.is_owner then 'main' else u.ws_role end as role
    from ws_push_devices d join workshop_profiles p on p.id::text = d.workshop_id
    left join workshop_users u on u.workshop_id::text = d.workshop_id and u.username = d.username and u.is_active
    where d.is_owner or u.username is not null
  ), awake as (
    select * from dev where to_char(t, 'HH24:MI') >= coalesce(push_hours->>'from', '07:00') and to_char(t, 'HH24:MI') < coalesce(push_hours->>'to', '18:00')
      and (extract(dow from t) <> 0 or coalesce((push_hours->>'sunday')::boolean, false))
  ), msgs as (   -- 工单消息和自动通知
    select a.id, 'm:' || m.id as key, case when m.auto_key is not null then 'auto' else 'message' end as kind,
      coalesce(m.auto_key, m.from_name) as detail, j.vehicle_reg::text as reg, m.job_id::text as job_id, 1 as n, m.created_at as at
    from awake a join workshop_job_messages m on m.workshop_id::text = a.workshop_id and m.done_at is null
      and m.created_at > greatest(a.created_at, p_now - interval '3 days') and m.created_at <= p_now
    join workshop_jobs j on j.id::text = m.job_id::text and not coalesce(j.is_cancelled, false)
    where (m.to_role = 'all'
        or (a.role = 'main' and (m.to_role in ('owner', 'reception', 'parts') or (m.to_role = 'estimator' and m.auto_key is null)))
        or (a.role = 'manager' and m.to_role in ('reception', 'parts', 'estimator'))
        or (a.role = 'estimator' and m.to_role in ('estimator', 'reception', 'parts'))
        or (a.role = 'controller' and m.to_role = 'controller')
        or (a.role = 'mechanic' and m.to_role = 'mechanic'))
      and not (m.from_name = a.person and m.from_role = a.role)
      -- 工单已经安排了有登入账号的技师：自动通知只推给他
      and not (a.role = 'mechanic' and m.auto_key is not null
        and lower(btrim(coalesce(nullif(j.assigned_to, ''), j.mechanic, ''))) <> lower(btrim(a.person))
        and exists (select 1 from dev o where o.workshop_id = a.workshop_id and o.role = 'mechanic'
          and lower(btrim(o.person)) = lower(btrim(coalesce(nullif(j.assigned_to, ''), j.mechanic, '')))))
  ), late as (   -- 完整版：超时的车，每人每天最多一条。老板只收超过两倍时间的
    select a.id, 'late:' || a.t::date as key, 'late' as kind, null::text as detail, min(j.vehicle_reg::text) as reg,
      case when count(*) = 1 then min(j.id::text) end as job_id, count(*)::int as n, p_now as at
    from awake a join workshop_jobs j on j.workshop_id::text = a.workshop_id and not coalesce(j.is_cancelled, false)
      and j.stage <> 'done' and j.stage_since is not null
      and j.stage_since < p_now - make_interval(secs => (86400 * ws_stage_limit(a.stage_limits, j.stage) * case when a.role = 'main' then 2 else 1 end)::float8)
    where a.workflow_mode = 'full' and (a.role in ('main', 'controller', 'manager')
      or (a.role = 'estimator' and j.stage in ('sourcing', 'to_quote', 'await_customer', 'parts'))
      or (a.role = 'mechanic' and j.stage in ('to_check', 'checking', 'repair') and lower(btrim(coalesce(nullif(j.assigned_to, ''), j.mechanic, ''))) = lower(btrim(a.person))))
      and to_char(a.t, 'HH24:MI') >= '08:00'
    group by a.id, a.t
  ), reports as (   -- 日报、周报、月报（每月 1 号 8:00），只给老板。时间由老板自己定，不受推送时段限制；超过两小时就不补推
    select d.id, r.key || ':' || d.t::date as key, r.key as kind, null::text, null::text, null::text, 1, p_now
    from dev d cross join lateral (values
      ('day', coalesce(d.report_times->>'daily', '17:00'), extract(dow from d.t) <> 0),
      ('week', coalesce(d.report_times->>'weekly', '17:00'), extract(dow from d.t) = coalesce((d.report_times->>'weekly_day')::int, 6)),
      ('month', '08:00', extract(day from d.t) = 1),
      -- 检查日，和日报同一个时间。日期不对就不去加总发票
      ('goal', coalesce(d.report_times->>'daily', '17:00'), case when d.month_goal is not null
        and extract(day from d.t) = case when d.month_goal->>'check_day' ~ '^([1-9]|1[0-9]|2[0-8])$' then (d.month_goal->>'check_day')::int else 15 end
        then ws_goal_behind(d.workshop_id, d.month_goal, d.tz, d.t) else false end),
      ('debt', coalesce(d.report_times->>'daily', '17:00'), case when d.workflow_mode = 'full'
        and extract(day from d.t) = case when d.month_goal->>'check_day' ~ '^([1-9]|1[0-9]|2[0-8])$' then (d.month_goal->>'check_day')::int else 15 end
        then ws_debt_old(d.workshop_id, d.month_goal, d.tz, d.t) else false end)) r(key, at, today)
    where d.role = 'main' and r.today and d.t >= d.t::date + r.at::time and d.t < d.t::date + r.at::time + interval '2 hours'
      and d.created_at < ((d.t::date + r.at::time) at time zone d.tz)
  ), due as (
    select * from (select * from msgs union all select * from late union all select * from reports) x
    where x.kind = any(p_kinds) and not exists (select 1 from ws_push_sent s where s.device_id = x.id and s.key = x.key)
    order by at limit greatest(1, least(p_max, 40))
  ), mark as (
    insert into ws_push_sent (device_id, key, sent_at) select id, key, p_now from due on conflict do nothing returning device_id, key
  )
  select d.endpoint, d.p256dh, d.auth, d.lang, due.kind, due.detail, due.reg, due.job_id, due.n
  from due join mark on mark.device_id = due.id and mark.key = due.key join ws_push_devices d on d.id = due.id;
end $$;

commit;
notify pgrst, 'reload schema';
