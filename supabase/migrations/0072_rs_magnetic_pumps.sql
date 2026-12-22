select set_config('shop.receiving_cost', 'on', true);
insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price) values
  ('TMP-553', 'RS Magnetic Pump, High Head (no suction)', 'Plumbing', '{All}', 0, 754.52, 1399.00),
  ('TXM-553', 'RS Magnetic Pump, Suction', 'Plumbing', '{All}', 0, 1833.36, 2499.00);
select set_config('shop.receiving_cost', '', true);
