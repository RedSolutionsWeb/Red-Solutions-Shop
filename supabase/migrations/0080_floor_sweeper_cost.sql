select set_config('shop.receiving_cost', 'on', true);
update public.parts set cost = 100.00 where sku = 'RS-FLOOR-SWEEPER';
select set_config('shop.receiving_cost', '', true);
