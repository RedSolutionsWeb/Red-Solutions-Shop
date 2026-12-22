-- The 24' bumper pull gets its own QuickBooks item instead of the wrongly
-- named "RS Drone Trailer 24'x34' Bumper Pull" one.
update public.parts
set qbo_item_id = '902', qbo_item_name = '24'' BP Deckover, 7k axles'
where sku = 'BPDO24-14 STDK';
