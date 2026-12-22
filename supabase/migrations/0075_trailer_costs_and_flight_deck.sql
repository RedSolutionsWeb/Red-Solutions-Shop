-- Ascend Industries quote, Dec 2026: unit costs include the 10% tariff but not
-- the ~$3,750 shipping, which belongs on the PO as landed cost.
select set_config('shop.receiving_cost', 'on', true);
update public.parts p set cost = v.cost
from (values ('GNDO28-20 STDK', 13200.00), ('GNDO28-16 STDK', 11330.00), ('BPDO26-16 STDK', 10285.00)) as v(sku, cost)
where p.sku = v.sku;
select set_config('shop.receiving_cost', '', true);

insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price) values
  ('FD-32', '32'' Flight Deck', 'Drone Trailer', '{All}', 0, 0, 18500.00);
