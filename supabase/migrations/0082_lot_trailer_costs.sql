select set_config('shop.receiving_cost', 'on', true);
update public.parts p set cost = v.cost
from (values ('BP24-MEGA-RAMPS', 10100.00), ('GNDO26-16 STDK', 11919.37), ('BPDO24-14 STDK', 10149.16)) as v(sku, cost)
where p.sku = v.sku;
select set_config('shop.receiving_cost', '', true);

-- 15% above cost
update public.parts set price = 11615.00 where sku = 'BP24-MEGA-RAMPS';
-- QuickBooks' "26Ft Acend Gooseneck W Mega Ramps" was a different trailer, now sold
update public.parts set qbo_item_name = null where sku = 'GNDO26-16 STDK';
