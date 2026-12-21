-- Red-E-2Fly kits, mirrored from the component lines QuickBooks prints on
-- invoices for its own bundles of the same name. Bundle prices are the live
-- sum of component prices, so each component must carry the QuickBooks price.
select set_config('shop.receiving_cost', 'on', true);

-- cost 0 = unknown: QuickBooks lists the HD580's cost equal to its sale price.
insert into public.parts (sku, name, category, fits, cost, price, qbo_item_id, qbo_item_name) values
  ('QBO-1010000771', 'Vector HD580 Drone w/ Remote Controller', 'Airframe', array['HD580'], 0, 27500, '1010000771', 'Drones:Vector HD580'),
  ('QBO-453', 'Remote Control (included with drone)', 'Avionics', array['C31'], 1082.03, 0, '453', 'Remote Control');

select set_config('shop.receiving_cost', '', true);

insert into public.bundles (sku, name) values
  ('RE2F-HD580', 'Red-E-2Fly Kit — HD580'),
  ('RE2F-C31-BB', 'Red-E-2Fly Kit — Ceres Air C31 Black Betty');

insert into public.bundle_lines (bundle_id, sku, qty)
select b.id, v.part_sku, v.qty
from (values
  ('RE2F-HD580',  'QBO-1010000771', 1),
  ('RE2F-HD580',  'QBO-254',        3),
  ('RE2F-HD580',  'QBO-253',        1),
  ('RE2F-C31-BB', 'QBO-633',        1),
  ('RE2F-C31-BB', 'QBO-634',        1),
  ('RE2F-C31-BB', '754-000087',     6),
  ('RE2F-C31-BB', '957-000504',     2),
  ('RE2F-C31-BB', 'QBO-453',        1)
) as v(bundle_sku, part_sku, qty)
join public.bundles b on b.sku = v.bundle_sku;
