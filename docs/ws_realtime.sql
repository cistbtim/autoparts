-- 工单看板和工单留言即时更新。可以重复执行；只新增一个函数和触发器，不改任何资料。
-- 有人改工单、项目、报价、发票或留言时，发一个“哪张工单变了”的信号给该车行的频道。
-- 信号里只有工单编号，没有金额、客人资料或留言内容。发送失败不会影响存档。
create or replace function ws_live_signal() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  begin
    for r in
      select x.ws, array_agg(distinct x.jid) filter (where x.jid is not null) as jobs
      from (select to_jsonb(c)->>'workshop_id' as ws,
                   to_jsonb(c)->>(case when tg_table_name = 'workshop_jobs' then 'id' else 'job_id' end) as jid
            from ch c) x
      where x.ws is not null group by x.ws
    loop
      -- 一次改很多张（超过 20）就不列编号，画面整个重新读一次
      perform realtime.send(
        jsonb_build_object('t', tg_table_name, 'jobs', case when cardinality(r.jobs) <= 20 then to_jsonb(r.jobs) end),
        'change', 'ws-live-' || r.ws, false);
    end loop;
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function ws_live_signal() from public;

do $$
declare t text;
begin
  foreach t in array array['workshop_jobs','workshop_job_items','workshop_quotes','workshop_invoices','workshop_job_messages'] loop
    execute format('drop trigger if exists ws_live_ins_trg on %I', t);
    execute format('drop trigger if exists ws_live_upd_trg on %I', t);
    execute format('drop trigger if exists ws_live_del_trg on %I', t);
    execute format('create trigger ws_live_ins_trg after insert on %I referencing new table as ch for each statement execute function ws_live_signal()', t);
    execute format('create trigger ws_live_upd_trg after update on %I referencing new table as ch for each statement execute function ws_live_signal()', t);
    execute format('create trigger ws_live_del_trg after delete on %I referencing old table as ch for each statement execute function ws_live_signal()', t);
  end loop;
end $$;

-- App 连上后用它确认信号真的走得通。走不通时，App 照旧用定时刷新。
create or replace function ws_live_ping(p_ws text, p_tag text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from workshop_profiles where id::text = p_ws) then
    perform realtime.send(jsonb_build_object('tag', left(p_tag, 40)), 'ping', 'ws-live-' || p_ws, false);
  end if;
end $$;
revoke all on function ws_live_ping(text, text) from public;
grant execute on function ws_live_ping(text, text) to anon, authenticated;
notify pgrst, 'reload schema';
