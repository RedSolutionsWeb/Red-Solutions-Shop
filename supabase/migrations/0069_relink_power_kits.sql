-- Power kits No. 1-3 were all linked to QuickBooks' No. 4 kit.
update public.parts p set qbo_item_id = v.id, qbo_item_name = v.name
from (values
  ('758-000100', '467', 'HD580 Power Kit No. 1_Neutral'),
  ('758-000101', '468', 'HD580 Power Kit No. 2_Neutral'),
  ('758-000102', '469', 'HD580 Power Kit No. 3_Neutral')
) as v(sku, id, name)
where p.sku = v.sku and p.qbo_item_id = '470';
