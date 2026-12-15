-- Supplier part numbers: matching + price history. Run once in the Supabase SQL editor.

-- 1) Unified number (upper-case, no spaces/dashes) on Linked Suppliers, for fast matching
alter table part_suppliers add column if not exists supplier_part_no_norm text
  generated always as (upper(regexp_replace(coalesce(supplier_part_no,''), '[\s-]', '', 'g'))) stored;
create index if not exists part_suppliers_norm_idx on part_suppliers (supplier_id, supplier_part_no_norm);

-- 2) Quote lines remember which library part they belong to
alter table supplier_quote_lines add column if not exists part_id text;
alter table supplier_quote_lines add column if not exists part_no_norm text;
create index if not exists supplier_quote_lines_part_idx on supplier_quote_lines (part_id);

-- 3) Main-library suppliers (skipped if they exist)
insert into suppliers (name, supplier_origin)
select 'CS AUTO SPARES', 'local' where not exists (select 1 from suppliers where name in ('CS AUTO SPARES','CS_AUTO') or full_name = 'CS AUTO SPARES');
insert into suppliers (name, supplier_origin)
select 'JABU B2B', 'local' where not exists (select 1 from suppliers where name in ('JABU B2B','JABU_B2B','JABU') or full_name = 'JABU B2B');

-- 4) Allow several numbers for the same supplier on one part (drops a unique rule on part_id + supplier_id, if there is one)
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.part_suppliers'::regclass and con.contype = 'u'
      and (select array_agg(a.attname::text order by a.attname::text)
           from pg_attribute a where a.attrelid = con.conrelid and a.attnum = any(con.conkey)) = array['part_id','supplier_id']
  loop
    execute format('alter table public.part_suppliers drop constraint %I', c.conname);
  end loop;
end $$;

notify pgrst, 'reload schema';
