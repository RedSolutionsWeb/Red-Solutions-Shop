-- Every active part should point at a real QuickBooks item, so synced invoices
-- never need correcting. The trailers and flight deck not yet in QuickBooks stay
-- unlinked on purpose; the invoice page warns about them.
do $$
declare n int;
begin
  -- 1. renamed or moved in QuickBooks: same item, current name
  update public.parts p set qbo_item_name = v.qb
  from (values
    ('128-000758', '662', 'Drone Parts:HD580 Landing Gear Bent Tube'),
    ('128-001156', '674', 'Drone Parts:Ceres Landing Gear Bent Tube'),
    ('201-001843', '699', 'Drone Parts:HD580 Tail Upper Cover Plate Orange'),
    ('201-002483', '675', 'Drone Parts:Ceres Right Main Beam of Stand'),
    ('201-002831', '673', 'Drone Parts:Ceres Landing Gear Rear Lower Crossbeam'),
    ('201-003182', '676', 'Drone Parts:Ceres Landing Gear Front Crossbeam'),
    ('957-000093', '632', 'Drones:Drone Parts:Ceres Air - 18S12000W - 12KW Intelligent Battery Charger'),
    ('QBO-633',    '633', 'Drones:Drone Parts:Ceres Air - C31 - Agriculture Drone Flight Platform - Top Only')
  ) as v(sku, id, qb)
  where p.sku = v.sku and p.qbo_item_id = v.id;
  get diagnostics n = row_count;
  if n <> 8 then raise exception 'renamed: expected 8, got %', n; end if;

  -- 2. linked to the wrong item, or not linked, where QuickBooks has the right one
  update public.parts p set qbo_item_id = v.id, qbo_item_name = v.qb
  from (values
    ('758-000012', '455', 'HD580Centrifugal nozzle assembly_rear'),
    ('201-001949', '556', 'HD580propeller POM gasket'),
    ('201-002367', '741', 'Drones:Drone Parts:HD580 Carbon Fiber Propeller 62 Inches'),
    ('201-002447', '777', 'Ceres Tripod Latch Shaft'),
    ('758-000078', '466', 'HD580Tail upper cover'),
    ('201-001819', '471', 'HD580Head Upper Cover'),
    ('201-003237', '471', 'HD580Head Upper Cover'),
    ('201-002100', '471', 'HD580Head Upper Cover'),
    ('201-002933', '471', 'HD580Head Upper Cover'),
    ('201-002569', '870', 'Drones:Drone Parts:HD580 Centrifugal Nozzle Gasket'),
    ('201-001845', '412', 'HD580 Rear weighing bracket'),
    ('201-001879', '420', 'HD580Rear weighing sensor wire clip'),
    ('203-000688', '449', 'HD580Impeller pump'),
    ('GATD-15',    '878', 'Air Compressors:Air Filter (Giant 15HP GATD-15)'),
    ('C1250',      '878', 'Air Compressors:Air Filter (Giant 15HP GATD-15)'),
    ('C1140',      '882', 'Air Compressors:Air Filter (Giant 10HP GATD-10)'),
    ('WD950.1-12UNF', '879', 'Air Compressors:Oil Filter (Giant 15HP GATD-15)'),
    ('SB5205',     '880', 'Air Compressors:Oil Separator (Giant 15HP GATD-15)'),
    ('170125160',  '880', 'Air Compressors:Oil Separator (Giant 15HP GATD-15)'),
    ('SMJF113',    '884', 'Air Compressors:Oil Separator (Giant 10HP GATD-10)'),
    ('RENTAL-FEE', '904', 'Equipment Rental')
  ) as v(sku, id, qb)
  where p.sku = v.sku;
  get diagnostics n = row_count;
  if n <> 21 then raise exception 'relinked: expected 21, got %', n; end if;

  -- 3. linked to a different part, with no item of their own in QuickBooks
  update public.parts set qbo_item_id = '903', qbo_item_name = 'Miscellaneous Shop Parts'
  where sku in ('758-000013', '957-000170', '201-002036', '201-002155', '201-002156', '201-003287',
                '957-000188', '201-002828', '201-002524', '755-000096', '755-000098');
  get diagnostics n = row_count;
  if n <> 11 then raise exception 'wrong links: expected 11, got %', n; end if;

  -- 4. everything else with no QuickBooks item
  update public.parts set qbo_item_id = '903', qbo_item_name = 'Miscellaneous Shop Parts'
  where is_active and qbo_item_name is null
    and sku not in ('BPDO26-16 STDK', 'GNDO28-16 STDK', 'GNDO28-20 STDK', 'FD-32', 'RSDE24-7K-BP',
                    'RSDE26-8K-BP', 'RSDE26-8K-GN', 'RSDE28-8K-GN', 'RSDE28-10K-GN');
  get diagnostics n = row_count;
  if n <> 65 then raise exception 'miscellaneous: expected 65, got %', n; end if;

  -- 5. these carried the nozzle gasket's $7.50
  update public.parts set price = 475, price_per_sale = false where sku = '758-000012';
  update public.parts set price = 0, price_per_sale = true where sku in ('758-000013', '957-000170');
end $$;
