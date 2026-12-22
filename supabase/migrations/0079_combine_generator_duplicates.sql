-- Nine generator parts added from QuickBooks in 0068 were already in the shop
-- under other names. Keep the shop's part number and count, take the clearer
-- QuickBooks name and link, and hide the added copy.
do $$
declare r record; n int := 0;
begin
  for r in select * from (values
    ('SPARK-PLUG-19KW-RP-19000E', '30010-Z050110-00AP'),
    ('IGNITION-COIL-A-19KW-RP-1900', '30400-Z1X0310-0000'),
    ('IGNITION-COIL-B-19KW-RP-1900', '30400-Z1X0410-0000'),
    ('GASOLINE-PUMP-COMPONENTS-19K', '16300-Z120112-0000'),
    ('CARBURETOR-COMPONENTS-19KW-R', '16100-Z1X0910-00AO'),
    ('OIL-PUMP-COMPONENTS-19KW-RP-', '15100-28K0110-00AO'),
    ('EMERGENCY-STOP-SWITCH-30KW-G', 'FILT-001'),
    ('WATER-TEMPERATURE-SENSOR-30K', 'FILT-002'),
    ('CIRCUIT-BREAKER-30KW-GENERAT', 'DCMI-250/2300')) as v(added, kept)
  loop
    update public.parts k set name = a.name, qbo_item_name = a.qbo_item_name, price_per_sale = true
      from public.parts a
     where k.sku = r.kept and a.sku = r.added and k.is_active and a.is_active
       and k.qty_on_hand = a.qty_on_hand and k.qbo_item_name is null;
    if not found then raise exception 'pair % / % is not as expected', r.added, r.kept; end if;
    update public.parts set qty_on_hand = 0, is_active = false where sku = r.added;
    n := n + 1;
  end loop;
  if n <> 9 then raise exception 'expected 9 pairs, got %', n; end if;
end $$;
