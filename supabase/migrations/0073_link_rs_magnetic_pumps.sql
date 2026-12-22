update public.parts p set qbo_item_id = v.id, qbo_item_name = v.name
from (values
  ('TMP-553', '899', 'RS Magnetic Pump, High Head (no suction)'),
  ('TXM-553', '900', 'RS Magnetic Pump, Suction')
) as v(sku, id, name)
where p.sku = v.sku and p.qbo_item_id is null;
