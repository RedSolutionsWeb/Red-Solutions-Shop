-- The original QuickBooks inventory items (which hold the trailers' value) were
-- renamed, and the non-inventory ones from 0084/0085 (901, 902) made inactive.
update public.parts p set qbo_item_id = v.id, qbo_item_name = v.qb
from (values
  ('GNDO26-16 STDK', '697', 'Drones:Drone Trailers:26'' GN Deckover, 8k axles'),
  ('BPDO24-14 STDK', '622', 'Drones:Drone Trailers:24'' BP Deckover, 7k axles')
) as v(sku, id, qb)
where p.sku = v.sku;
