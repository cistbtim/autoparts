-- Supplier portal: structured quote fields + one link per supplier (?rfqb=<batch_token>).
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.inquiries
  add column if not exists reply_lead_days integer,
  add column if not exists reply_vat text check (reply_vat in ('incl','excl')),
  add column if not exists reply_source text,          -- 'portal' or 'portal_batch'
  add column if not exists batch_token text;
create index if not exists inquiries_batch_token_idx on public.inquiries(batch_token);

-- created_at / replied_at are "timestamp without time zone" holding UTC.
create or replace function public.get_rfq_batch(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_newest timestamp;
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('state', 'invalid');
  end if;

  select max(created_at) into v_newest from inquiries where batch_token = p_token;
  if v_newest is null then
    return jsonb_build_object('state', 'invalid');
  end if;
  if v_newest + interval '14 days' < (now() at time zone 'utc') then
    return jsonb_build_object('state', 'expired');
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'supplier_name', (select max(supplier_name) from inquiries where batch_token = p_token),
    'branch_id', (select max(branch_id::text) from inquiries where batch_token = p_token),  -- which shop is asking
    'lines', (
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'part_name', i.part_name,
        'part_sku', i.part_sku,
        'part_make', i.part_make,
        'part_model', i.part_model,
        'part_year', i.part_year,
        'qty_requested', i.qty_requested,
        'status', i.status,
        'supplier_part_no', coalesce(
          nullif(i.supplier_part_no, ''),
          (select ps.supplier_part_no from part_suppliers ps
            where ps.part_id = i.part_id and ps.supplier_id = i.supplier_id
              and coalesce(ps.supplier_part_no, '') <> ''
            limit 1)),
        'reply_price', i.reply_price,
        'reply_stock', i.reply_stock,
        'reply_lead_days', i.reply_lead_days,
        'reply_vat', i.reply_vat,
        'reply_notes', i.reply_notes
      ) order by i.part_sku, i.id)
      from inquiries i where i.batch_token = p_token
    )
  );
end;
$$;

create or replace function public.submit_rfq_batch_line(
  p_token text, p_inquiry_id text, p_part_no text, p_price numeric,
  p_stock integer, p_lead_days integer, p_vat text, p_notes text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_newest  timestamp;
  v_now     timestamp := (now() at time zone 'utc');
  v_part_no text := btrim(coalesce(p_part_no, ''));
  v_notes   text := btrim(coalesce(p_notes, ''));
  v_row     inquiries%rowtype;
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;

  select max(created_at) into v_newest from inquiries where batch_token = p_token;
  if v_newest is null then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  if v_newest + interval '14 days' < v_now then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  -- 'NaN' and 'Infinity' both fail the upper bound.
  if p_price is null or not (p_price > 0 and p_price < 1000000000) then
    return jsonb_build_object('ok', false, 'error', 'Price must be greater than 0.');
  end if;
  if p_stock is null or p_stock < 0 or p_stock > 1000000 then
    return jsonb_build_object('ok', false, 'error', 'Stock must be a whole number, 0 or more.');
  end if;
  if p_lead_days is null and p_stock > 0 then
    return jsonb_build_object('ok', false, 'error', 'Enter the lead time in days.');
  end if;
  if p_lead_days < 0 or p_lead_days > 365 then
    return jsonb_build_object('ok', false, 'error', 'Lead time must be from 0 to 365 days.');
  end if;
  if p_vat is null or p_vat not in ('incl', 'excl') then
    return jsonb_build_object('ok', false, 'error', 'Choose whether your price includes VAT.');
  end if;
  if length(v_notes) > 500 or length(v_part_no) > 100 then
    return jsonb_build_object('ok', false, 'error', 'Text is too long.');
  end if;

  update inquiries set
    supplier_part_no = v_part_no,
    reply_price      = round(p_price, 2),
    reply_stock      = p_stock,
    reply_lead_days  = p_lead_days,
    reply_vat        = p_vat,
    reply_notes      = v_notes,
    reply_source     = 'portal_batch',
    status           = 'replied',
    replied_at       = v_now
  where id = p_inquiry_id
    and batch_token = p_token
    and status in ('pending', 'replied')   -- never reopen an ordered or closed inquiry
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'This item can no longer be changed.');
  end if;

  -- Same as the single-part portal: remember the supplier's part number and last price.
  if v_part_no <> '' then
    begin
      update part_suppliers set
        supplier_part_no = v_part_no,
        last_price       = round(p_price, 2),
        last_reply_date  = to_char(v_now, 'YYYY-MM-DD')
      where part_id = v_row.part_id and supplier_id = v_row.supplier_id;
    exception when others then
      raise warning 'part_suppliers update skipped: %', sqlerrm;  -- the quote itself is kept
    end;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_rfq_batch(text) from public;
revoke all on function public.submit_rfq_batch_line(text, text, text, numeric, integer, integer, text, text) from public;
grant execute on function public.get_rfq_batch(text) to anon, authenticated;
grant execute on function public.submit_rfq_batch_line(text, text, text, numeric, integer, integer, text, text) to anon, authenticated;

-- "Prices are": what this supplier chose on their most recent quote, so the batch page can pre-select it.
create or replace function public.get_rfq_default_vat(p_token text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.reply_vat from inquiries q
  where length(p_token) >= 12
    and q.supplier_id = (select max(supplier_id) from inquiries where batch_token = p_token)
    and q.reply_vat is not null
  order by q.replied_at desc nulls last
  limit 1;
$$;
revoke all on function public.get_rfq_default_vat(text) from public;
grant execute on function public.get_rfq_default_vat(text) to anon, authenticated;

notify pgrst, 'reload schema';
