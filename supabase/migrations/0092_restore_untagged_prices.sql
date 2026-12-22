-- 0090 was only meant for parts tagged for review. These nine had no tag, so
-- they go back to their earlier shop prices.
do $$
declare n int;
begin
  update public.parts p set price = v.old_price
  from (values
    ('201-001819', 27.50, 50.00), ('201-001949', 0.38, 1.75), ('201-002447', 10.00, 20.00),
    ('201-002569', 7.50, 0.00), ('201-002935', 20.00, 50.00), ('201-003237', 27.50, 50.00),
    ('201-003608', 28.75, 45.00), ('201-003609', 16.25, 45.00), ('758-000078', 37.50, 50.00)
  ) as v(sku, new_price, old_price)
  where p.sku = v.sku and p.price = v.new_price;
  get diagnostics n = row_count;
  if n <> 9 then raise exception 'expected 9 prices, got %', n; end if;
end $$;
