-- 短影片 A（完整版）。每个国家的数据库各执行一次。只加新表和新栏位，不改现有工单和金额。可以重复执行。
begin;

-- 1. 每张工单最多一支影片：选了哪台车、客人同不同意、拍了哪几段、文字、发到哪里
create table if not exists ws_job_videos (
  id bigint generated always as identity primary key,
  workshop_id text not null,
  job_id text not null unique,
  picked_by text,
  picked_at timestamptz not null default now(),
  consent text not null default 'ask' check (consent in ('ask', 'yes', 'no')),
  consent_at timestamptz,
  shots jsonb not null default '{}'::jsonb,   -- {"problem":"时间","cause":"时间","fixed":"时间"}，只记拍好了，不存影片
  post_text text,
  posted_on date,
  platforms text[] not null default '{}',
  link text,
  approved_at timestamptz,                    -- 老板看过，可以发布
  dropped_at timestamptz                      -- 不拍了
);
create index if not exists ws_job_videos_ws on ws_job_videos (workshop_id, picked_at desc);
alter table ws_job_videos enable row level security;
drop policy if exists "ws_job_videos open" on ws_job_videos;
create policy "ws_job_videos open" on ws_job_videos for all using (true) with check (true);
revoke all on ws_job_videos from anon, authenticated;
grant select, insert, update on ws_job_videos to anon, authenticated;

-- 2. 客人怎么知道我们的
alter table workshop_customers add column if not exists heard_from text;

-- 3. 老板的设定：开或关、每周几支、星期几提醒、发哪些平台
alter table workshop_profiles add column if not exists video_settings jsonb;

commit;
notify pgrst, 'reload schema';
