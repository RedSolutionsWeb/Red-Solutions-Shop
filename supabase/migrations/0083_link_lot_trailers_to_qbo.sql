-- Ascend's Aug 13 2026 bill has these two trailers ($11,919.37 and $10,149.16)
-- under these QuickBooks items. The hidden shop copies were the same trailers.
update public.parts set qbo_item_name = null, qty_on_hand = 0
where sku in ('RS-TRAILER-EDITION-26X32', 'RS-DRONE-TRAILER-24-X34-BUMP') and not is_active;

update public.parts p set qbo_item_name = v.qb
from (values
  ('GNDO26-16 STDK', 'Drones:Drone Trailers:RS Trailer Edition 26x32 (26ft Bottom Deck, 32ft Upper Deck) 10K Axles'),
  ('BPDO24-14 STDK', 'Drones:Drone Trailers:RS Drone Trailer 24''x34'' Bumper Pull')
) as v(sku, qb)
where p.sku = v.sku and p.qbo_item_name is null;
