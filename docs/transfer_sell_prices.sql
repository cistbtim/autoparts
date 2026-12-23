-- Selling prices for the Branch Transfer "Reply with Quote" form.
-- Run once in the Supabase SQL editor. Safe to run again. Read-only: it changes no data.
--
-- The pricing triggers already save cost, shipping % and markup % in n8n_price_quotes when a supplier replies.
-- That table is not readable with the app's public key, so the form asks through this function, which checks the
-- staff member's username + password (same pattern as the Automation page).
-- Returns the newest price per quote, EXCLUDING VAT (the form adds VAT itself).

create or replace function public.get_rule_sell_prices(p_user text, p_pass text, p_ids text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if coalesce(p_user, '') = '' or coalesce(p_pass, '') = '' or not exists (
    select 1 from users u where u.username = p_user and u.password = p_pass
      and u.role in ('admin', 'manager', 'branch_admin', 'branch_manager')) then
    return jsonb_build_object('ok', false, 'error', 'Staff only.');
  end if;
  if coalesce(cardinality(p_ids), 0) > 500 then
    return jsonb_build_object('ok', false, 'error', 'Too many quotes.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'quote_id', x.qid, 'cost_ex', round(x.cost, 2), 'shipping_pct', x.ship, 'markup_pct', x.mk,
           'sell_ex', round(x.cost * (1 + x.ship / 100) * (1 + x.mk / 100), 2))), '[]'::jsonb)
    into v
  from (
    select distinct on (n.inquiry_id::text)
           n.inquiry_id::text as qid, n.cost_ex_vat::numeric as cost,
           n.shipping_pct::numeric as ship, n.markup_pct::numeric as mk
    from n8n_price_quotes n
    where n.inquiry_id::text = any (p_ids)
    order by n.inquiry_id::text, n.created_at desc
  ) x
  where x.cost > 0 and x.ship is not null and x.mk is not null;
  return jsonb_build_object('ok', true, 'prices', v);
end;
$$;
revoke all on function public.get_rule_sell_prices(text, text, text[]) from public;
grant execute on function public.get_rule_sell_prices(text, text, text[]) to anon, authenticated;

notify pgrst, 'reload schema';
