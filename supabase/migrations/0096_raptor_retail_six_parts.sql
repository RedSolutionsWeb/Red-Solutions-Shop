-- Raptor's public retail prices on support.raptordynamic.com, Dec 23 2026.
-- Four of these undo 0090, where QuickBooks turned out to be the one that was off.
do $$
declare n int;
begin
  update public.parts p set price = v.new_price
  from (values
    ('758-000012', 475.00, 500.00), ('758-000157', 162.50, 220.00), ('201-002815', 30.00, 15.00),
    ('126-000808', 1.25, 2.50), ('126-000286', 0.63, 1.25), ('201-001945', 287.50, 275.00)
  ) as v(sku, old_price, new_price)
  where p.sku = v.sku and p.price = v.old_price;
  get diagnostics n = row_count;
  if n <> 6 then raise exception 'expected 6 prices, got %', n; end if;
end $$;
