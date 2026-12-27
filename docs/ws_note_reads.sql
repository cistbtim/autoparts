-- Work Timer: who wrote each pause note, and who has read it. Safe to run more than once; only adds.
-- Run once in the Supabase SQL Editor (each country's database).
alter table ws_time_entries add column if not exists note_by text;
alter table ws_time_entries add column if not exists note_by_name text;
alter table ws_time_entries add column if not exists note_at timestamptz;

create table if not exists ws_note_reads (
  entry_id text not null references ws_time_entries(id) on delete cascade,
  user_key text not null,
  workshop_id text not null,
  read_at timestamptz not null default now(),
  primary key (entry_id, user_key)
);
create index if not exists ws_note_reads_user_idx on ws_note_reads (workshop_id, user_key, read_at);
grant select, insert, update, delete on ws_note_reads to anon, authenticated;
alter table ws_note_reads enable row level security;
drop policy if exists "ws_note_reads open" on ws_note_reads;
create policy "ws_note_reads open" on ws_note_reads for all using (true) with check (true);

-- Chinese texts
update app_translations set t = (t::jsonb || '{
"wtNew":"新","wtRead":"✓ 已读","wtUnread":"未读","wtNoUnread":"没有未读的备注。","wtReadFail":"无法保存已读状态"
}'::jsonb) where lang = 'zh';

notify pgrst, 'reload schema';
