-- Whole drones aren't sold as parts. Both rows were $0 cost / $0 price
-- placeholders from the seed catalog, with no stock or transaction history.
update public.parts
set is_active = false
where sku in ('D-C31', 'D-HD580');
