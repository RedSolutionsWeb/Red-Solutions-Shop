-- Bare trailers, before a flight deck goes on. The first two were the Ascend
-- 24ft bumper pull and 26ft gooseneck. No prices yet, so billing at $0 is refused.
update public.parts p set sku = v.sku, name = v.name, is_active = true, price_per_sale = true
from (values
  ('ASCEND-24FT-BUMPER-PULL-W-ME', 'BPDO24-14 STDK', '24'' BP Deckover, 7k axles'),
  ('26FT-ACEND-GOOSENECK-W-MEGA-', 'GNDO26-16 STDK', '26'' GN Deckover, 8k axles')
) as v(old_sku, sku, name)
where p.sku = v.old_sku;

insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price, price_per_sale) values
  ('BPDO26-16 STDK', '26'' BP Deckover, 8k axles', 'Drone Trailer', '{All}', 0, 0, 0, true),
  ('GNDO28-16 STDK', '28'' GN Deckover, 8k axles', 'Drone Trailer', '{All}', 0, 0, 0, true),
  ('GNDO28-20 STDK', '28'' GN Deckover, 10k axles', 'Drone Trailer', '{All}', 0, 0, 0, true);
