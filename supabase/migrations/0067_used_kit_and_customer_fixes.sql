-- Parts priced by hand on each sale (used equipment). $0 means "nobody typed
-- it in yet", so billing one at $0 is refused.
alter table public.parts add column if not exists price_per_sale boolean not null default false;

insert into public.parts (sku, name, category, fits, cost, price, price_per_sale, qbo_item_id, qbo_item_name) values
  ('USED-HD580', 'Used Vector HD580 Drone w/ Remote Controller', 'Airframe', array['HD580'], 0, 0, true, '1010000771', 'Drones:Vector HD580');

insert into public.bundles (sku, name) values ('RE2F-USED', 'Red-E-2Fly Again Kit — Used HD580');
insert into public.bundle_lines (bundle_id, sku, qty)
select b.id, v.part_sku, v.qty
from (values ('USED-HD580', 1), ('QBO-254', 3), ('QBO-253', 1)) as v(part_sku, qty), public.bundles b
where b.sku = 'RE2F-USED';

create function public.require_typed_price() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if new.unit_price = 0 and exists (select 1 from public.parts where sku = new.sku and price_per_sale) then
    raise exception 'Type in a price for "%" first', new.description;
  end if;
  return new;
end $$;
create trigger require_typed_price before insert on public.invoice_lines
  for each row execute function public.require_typed_price();

-- Tickets and dealer orders bill a kit as one fixed-price line, with nowhere to type the price.
create function public.block_unpriced_kit() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from jsonb_array_elements(new.kit) k join public.parts p on p.sku = k->>'sku' where p.price_per_sale) then
    raise exception 'Sell "%" from a quote, so its price can be typed in', new.name;
  end if;
  return new;
end $$;
create trigger block_unpriced_kit before insert on public.part_lines
  for each row when (new.kit is not null) execute function public.block_unpriced_kit();
create trigger block_unpriced_kit before insert on public.order_lines
  for each row when (new.kit is not null) execute function public.block_unpriced_kit();
revoke all on function public.require_typed_price(), public.block_unpriced_kit() from public, anon, authenticated;

-- 604 is "Screw Kit Package"; 739 carries this SKU in QuickBooks.
update public.parts set qbo_item_id = '739' where sku = '957-000200';

-- Jeff Holt is the contact at Wilkerson Crane; use the QuickBooks customer name.
update public.customers set
  name = 'Wilkerson Crane', contact = 'Jeff Holt', phone = '(913) 238-7040', email = 'sean@wilkersoncranerental.com',
  address = '14101 Gibbs Rd', city = 'Bonner Springs', state = 'KS', zip = '66012'
where name = 'Jeff Holt';
update public.customers set address = '10121 114th Ave.' where name = 'Steve Olson' and address = '1012 10121 114th Ave.';
update public.customers set zip = '68649' where name = 'North Bend Grain Company, Inc.' and zip = '68643';
