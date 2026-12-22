-- Two 24ft bumper pulls are on the lot: the standard one (drone trailer) and
-- one with mega ramps, which is the one QuickBooks' item describes.
insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price, price_per_sale, qbo_item_name)
select 'BP24-MEGA-RAMPS', '24'' BP Deckover with Mega Ramps', 'Drone Trailer', '{All}', 1, 0, 0, true, qbo_item_name
from public.parts where sku = 'BPDO24-14 STDK' and qbo_item_name = 'Trailers:Ascend 24ft Bumper Pull W Mega Ramps';

update public.parts set qbo_item_name = null where sku = 'BPDO24-14 STDK';
