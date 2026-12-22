-- 758-000028 ("No. 2_H") and 758-000101 ("No.2 - Neutral") are the same kit.
with old as (select qty_on_hand from public.parts where sku = '758-000028' and is_active)
update public.parts p set qty_on_hand = p.qty_on_hand + old.qty_on_hand
from old where p.sku = '758-000101';

update public.parts set qty_on_hand = 0, is_active = false where sku = '758-000028' and is_active;
