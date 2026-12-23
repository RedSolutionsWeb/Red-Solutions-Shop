-- Raptor's public retail prices on support.raptordynamic.com, Dec 23 2026.
do $$
declare n int;
begin
  update public.parts p set price = v.new_price
  from (values ('755-000065', 250.00, 341.71), ('201-001946', 287.50, 275.00)) as v(sku, old_price, new_price)
  where p.sku = v.sku and p.price = v.old_price;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'expected 2 prices, got %', n; end if;
end $$;
