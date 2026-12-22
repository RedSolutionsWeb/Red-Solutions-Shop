-- The 3 came over from QuickBooks, where they were entered by mistake.
update public.parts set qty_on_hand = 0
where sku = 'RS-DRONE-TRAILER-24-X34-BUMP' and qty_on_hand = 3 and not is_active;
