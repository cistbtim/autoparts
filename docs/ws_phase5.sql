-- 工单流程改版 第 5 期：手机推送。每个国家的数据库各执行一次。
-- 只新增，不改动现有工单、发票、付款和留言。可以重复执行。
begin;

-- 1. 车行设置：时区、推送时段
alter table workshop_profiles add column if not exists timezone text not null default 'Africa/Johannesburg';
alter table workshop_profiles add column if not exists push_hours jsonb;   -- 空 = 周一至周六 7:00–18:00。例：{"from":"07:00","to":"18:00","sunday":false}

-- 2. 开了通知的手机。前台读不到这张表，只能经过下面的函数登记和取消
create table if not exists ws_push_devices (
  id bigint generated always as identity primary key,
  workshop_id text not null,
  username text not null,
  person text not null,             -- 留言上显示的名字，用来认出自己发的留言
  is_owner boolean not null default false,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  lang text not null default 'en',
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index if not exists ws_push_devices_ws_idx on ws_push_devices (workshop_id);

-- 3. 已经推过的，同一件事同一台手机只推一次；30 天后自动清掉
create table if not exists ws_push_sent (
  device_id bigint not null references ws_push_devices(id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (device_id, key)
);

-- 4. 发送程序的密码，只存加密后的指纹。密码由安装脚本产生，不写进文件
create table if not exists ws_push_config (id int primary key default 1 check (id = 1), secret_sha256 text not null);

alter table ws_push_devices enable row level security;
alter table ws_push_sent enable row level security;
alter table ws_push_config enable row level security;
revoke all on ws_push_devices, ws_push_sent, ws_push_config from public, anon, authenticated;

-- 5. 手机登记、取消。换人登入同一台手机时，改成新的人
create or replace function ws_push_save(p_ws text, p_user text, p_name text, p_endpoint text, p_p256dh text, p_auth text, p_lang text) returns boolean
language plpgsql security definer set search_path = public as $$
declare owner boolean;
begin
  if not exists (select 1 from workshop_profiles where id::text = p_ws) then return false; end if;
  owner := not exists (select 1 from workshop_users where workshop_id::text = p_ws and username = p_user);
  insert into ws_push_devices as d (workshop_id, username, person, is_owner, endpoint, p256dh, auth, lang)
  values (p_ws, p_user, coalesce(nullif(btrim(p_name), ''), p_user), owner, p_endpoint, p_p256dh, p_auth, coalesce(p_lang, 'en'))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, person = excluded.person, seen_at = now(), is_owner = excluded.is_owner,
    created_at = case when d.workshop_id = excluded.workshop_id and d.username = excluded.username then d.created_at else now() end,
    workshop_id = excluded.workshop_id, username = excluded.username;
  return true;
end $$;
create or replace function ws_push_remove(p_endpoint text) returns void
language sql security definer set search_path = public as $$ delete from ws_push_devices where endpoint = p_endpoint; $$;

-- 6. 一个阶段最多几天（和 src/lib/jobQueue.js 的默认值一样）
create or replace function ws_stage_limit(limits jsonb, st text) returns numeric
language sql immutable as $$
  select coalesce(nullif(case when limits->>st ~ '^[0-9.]+$' then (limits->>st)::numeric end, 0),
    case st when 'await_customer' then 2 when 'parts' then 5 when 'repair' then 3 else 1 end);
$$;

-- 7. 发送程序每分钟来拿一次：现在要推给哪些手机。拿过的立刻记下，不会重复推。只给类型、车牌和人名，不给留言内容，也没有金额。p_kinds：5A 只拿通知和留言，5B 再加超时和报表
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
    select d.id, d.workshop_id, d.username, d.person, d.created_at, p.workflow_mode, p.stage_limits, p.push_hours, p.report_times, (p_now at time zone p.timezone) as t, p.timezone as tz,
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
  ), reports as (   -- 日报、周报，只给老板。时间由老板自己定，不受推送时段限制；超过两小时就不补推
    select d.id, r.key || ':' || d.t::date as key, r.key as kind, null::text, null::text, null::text, 1, p_now
    from dev d cross join lateral (values
      ('day', coalesce(d.report_times->>'daily', '17:00'), extract(dow from d.t) <> 0),
      ('week', coalesce(d.report_times->>'weekly', '17:00'), extract(dow from d.t) = coalesce((d.report_times->>'weekly_day')::int, 6))) r(key, at, today)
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

revoke all on function ws_push_save(text, text, text, text, text, text, text), ws_push_remove(text), ws_push_take(text, timestamptz, int, text[]), ws_stage_limit(jsonb, text) from public;
grant execute on function ws_push_save(text, text, text, text, text, text, text), ws_push_remove(text), ws_push_take(text, timestamptz, int, text[]) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
