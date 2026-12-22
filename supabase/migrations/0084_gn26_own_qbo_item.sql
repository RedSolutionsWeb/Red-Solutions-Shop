-- The 26' gooseneck has 8k axles, so it gets its own QuickBooks item instead of
-- the "RS Trailer Edition 26x32 ... 10K Axles" one.
update public.parts
set qbo_item_id = '901', qbo_item_name = '26'' GN Deckover, 8k axles'
where sku = 'GNDO26-16 STDK';
