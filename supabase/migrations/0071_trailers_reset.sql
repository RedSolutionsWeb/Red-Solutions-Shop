select set_config('shop.receiving_cost', 'on', true);
update public.parts set cost = 5569.20 where sku = 'ASCEND-450-GAL-FUEL-TRAILER';
select set_config('shop.receiving_cost', '', true);

-- Hidden while Jackson renames the trailer line. Quantities are left as they
-- were (1, 1, 3, 1) so the stock isn't lost when the new names go in.
update public.parts set is_active = false
where sku in ('26FT-ACEND-GOOSENECK-W-MEGA-', 'ASCEND-24FT-BUMPER-PULL-W-ME', 'RS-DRONE-TRAILER-24-X34-BUMP', 'RS-TRAILER-EDITION-26X32');
