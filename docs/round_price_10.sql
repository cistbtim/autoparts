-- Customer price rounding (up to a multiple of 10). Run once in the Supabase SQL editor.
alter table workshop_profiles add column if not exists round_price_10 boolean default false;
-- Turn it on for the autofix workshop only (check the name matches first):
update workshop_profiles set round_price_10 = true where name ilike '%autofix%';
select id, name, round_price_10 from workshop_profiles where name ilike '%autofix%';
notify pgrst, 'reload schema';
