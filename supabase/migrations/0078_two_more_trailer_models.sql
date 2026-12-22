insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price, price_per_sale) values
  ('TANK-1000-CONE', '1,000 gal Cone Tank with Stand', 'Plumbing', '{All}', 0, 0, 0, true),
  ('RSDE26-8K-GN', 'RS Trailers Drone Edition, 26 ft 8K Gooseneck, Spray Ready', 'Drone Trailer', '{All}', 0, 0, 0, true),
  ('RSDE24-7K-BP', 'RS Trailers Drone Edition, 24 ft 7K Bumper Pull, Spray Ready', 'Drone Trailer', '{All}', 0, 0, 0, true);

-- There are two 8K goosenecks now, so the length goes in the name.
update public.parts set name = 'RS Trailers Drone Edition, 28 ft 8K Gooseneck, Spray Ready' where sku = 'RSDE28-8K-GN';

insert into public.trailer_models (sku, description)
select v.sku, v.size || ' steel floor, 32 ft drone top deck. Includes ' || v.tank || ' gal cone tank with stand, 345 gal batch tank, 35 gal inductor, pump without suction, hose and fittings, lights, labor and lock-down kit. Electrical not included.'
from (values
  ('RSDE26-8K-GN', '26 ft deckover trailer, 8K axles,', '1,350'),
  ('RSDE24-7K-BP', '24 ft deckover trailer, 7K axles,', '1,000')) as v(sku, size, tank);

insert into public.trailer_model_lines (model_id, sku, qty, sort)
select m.id, v.sku, v.qty, v.sort from public.trailer_models m
join (values
  ('RSDE26-8K-GN', 'GNDO26-16 STDK', 1, 1), ('RSDE26-8K-GN', 'TANK-1350-CONE', 1, 3),
  ('RSDE24-7K-BP', 'BPDO24-14 STDK', 1, 1), ('RSDE24-7K-BP', 'TANK-1000-CONE', 1, 3),
  (null, 'FD-32', 1, 2), (null, 'TANK-345-BATCH', 1, 4), (null, 'INDUCTOR-35', 1, 5), (null, 'TMP-553', 1, 6),
  (null, 'QBO-656', 2, 7), (null, 'QBO-657', 2, 8), (null, 'QBO-658', 1, 9)
) as v(model_sku, sku, qty, sort) on v.model_sku is null or v.model_sku = m.sku
where m.sku in ('RSDE26-8K-GN', 'RSDE24-7K-BP');
