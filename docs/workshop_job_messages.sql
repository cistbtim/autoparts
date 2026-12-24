-- Job messages and the "Job controller" workshop login. Safe to run more than once.
create table if not exists workshop_job_messages (
  id text primary key,
  workshop_id text not null,
  job_id text not null,
  from_name text,
  from_role text,
  to_role text not null default 'all',
  body text not null,
  done_at timestamptz,
  done_by text,
  created_at timestamptz not null default now()
);
create index if not exists workshop_job_messages_ws_idx on workshop_job_messages (workshop_id, done_at, created_at);
create index if not exists workshop_job_messages_job_idx on workshop_job_messages (job_id, created_at);
grant select, insert, update, delete on workshop_job_messages to anon, authenticated;
alter table workshop_job_messages enable row level security;
drop policy if exists "workshop_job_messages open" on workshop_job_messages;
create policy "workshop_job_messages open" on workshop_job_messages for all using (true) with check (true);

alter table workshop_users drop constraint if exists workshop_users_ws_role_check;

notify pgrst, 'reload schema';
