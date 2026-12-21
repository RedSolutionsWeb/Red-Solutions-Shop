-- Screw Kit (957-000200) is linked to QuickBooks item "Drones:Drone
-- Parts:Screw Kit" (product_id 739), which has a real purchase cost of
-- $106.25 on file. Every other QBO-linked zero-cost part checked against
-- QuickBooks is also $0 there, so this is the only one with real data to
-- copy over; the rest still need real numbers from Jackson.
select set_config('shop.receiving_cost', 'on', true);

update public.parts
set cost = 106.25
where sku = '957-000200';

select set_config('shop.receiving_cost', '', true);
