-- Quotes / estimates for customers.
--
-- Two kinds:
--   sale   — equipment & parts (drones, generators, trailers, batteries, parts),
--            plus typed-in items (licensing package, trailer build lines, setup).
--            Approving turns it into the sale invoice at the quoted prices.
--   repair — parts + labor for a ticket, before the work. Approving puts the
--            quoted parts and labor on the ticket (parts are pulled from stock)
--            and moves it to In Repair; the ticket is invoiced as usual.
--
-- Prices default to the same rule the shop uses everywhere (customer markup
-- on cost, customer labor rate, else catalog price / shop rate) and can be
-- edited per quote. Saved templates (e.g. "Black Betty Full Setup") start new
-- quotes with the same lines every time. Product photos are kept per part
-- (small JPEG data, no storage bucket needed) and show on the quote sheet.

-- ---------------------------------------------------------------------------
-- Typed-in invoice lines ("other"): what a quote's non-catalog items become.
-- income_account_id names the books account (the books link it; plain id here).
-- ---------------------------------------------------------------------------
alter table public.invoice_lines drop constraint if exists invoice_lines_kind_check;
alter table public.invoice_lines add constraint invoice_lines_kind_check check (kind in ('labor','part','bundle','other'));
alter table public.invoice_lines add column if not exists income_account_id bigint;

-- ---------------------------------------------------------------------------
-- Settings for the quote sheet
-- ---------------------------------------------------------------------------
create table public.quote_settings (
  id boolean primary key default true check (id),
  default_valid_days int not null default 30,
  down_pct numeric not null default 20,
  included_text text not null default
'Training: hands-on setup and flight training for your crew.
Warranty: manufacturer warranty, handled through Red Solutions.
Service: in-shop repair and parts from our Leigh, NE shop.
Triage: call us first when something goes wrong in the field.',
  terms_text text not null default
'Prices in US dollars, plus applicable sales tax. Pick up at our shop or we deliver. This quote is valid through the date shown. Financing shown is an example only; the final term and rate are set at approval.',
  contact_line text not null default 'Red Solutions · redsolutionsne.com · 402.922.0628'
);
insert into public.quote_settings default values;

-- ---------------------------------------------------------------------------
-- Product photos (one per part), shown on quote sheets
-- ---------------------------------------------------------------------------
create table public.part_photos (
  sku text primary key references public.parts(sku) on delete cascade,
  image text not null,                -- data:image/jpeg;base64,… (resized ~900px before upload)
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Quotes
-- ---------------------------------------------------------------------------
create sequence public.quote_number_seq start 1001;

create table public.quotes (
  id text primary key default ('Q-' || nextval('public.quote_number_seq')),
  kind text not null default 'sale' check (kind in ('sale','repair')),
  is_template boolean not null default false,
  title text not null default '',               -- e.g. "Black Betty Full Setup"
  customer_id bigint references public.customers(id),
  ticket_id text references public.tickets(id),
  status text not null default 'draft' check (status in ('draft','sent','approved','declined')),
  date date not null default current_date,
  valid_until date,
  prepared_by uuid references public.profiles(id) default auth.uid(),
  notes text,                                   -- shown on the quote sheet
  show_financing boolean not null default false,
  down_pct numeric,
  tax_exempt boolean not null default false,
  invoice_id text references public.invoices(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind = 'sale' or ticket_id is not null or is_template)
);

create table public.quote_lines (
  id bigint generated always as identity primary key,
  quote_id text not null references public.quotes(id) on delete cascade,
  sort int not null default 0,
  section text,                                 -- groups lines on the sheet, e.g. "Trailer build"
  kind text not null check (kind in ('part','labor','other')),
  sku text references public.parts(sku),
  description text not null,
  details text,                                 -- "what's included", shown under the line
  qty numeric not null default 1 check (qty > 0),
  unit_price numeric not null default 0,
  income_account_id bigint,                     -- 'other' lines: books income account
  image text,                                   -- photo for a typed-in line (part lines use part_photos)
  check (kind <> 'part' or sku is not null)
);
create index on public.quote_lines (quote_id, sort);

-- ---------------------------------------------------------------------------
-- Pricing: the same rule the shop uses on tickets
-- ---------------------------------------------------------------------------
create function public.quote_part_price(p_customer_id bigint, p_sku text) returns numeric
  language sql stable security definer set search_path = public as $$
  select case
           when c.parts_markup_pct is not null and p.category is distinct from 'Service' and p.cost > 0
             then round(p.cost * (1 + c.parts_markup_pct / 100), 2)
           else p.price
         end
    from public.parts p left join public.customers c on c.id = p_customer_id
   where p.sku = p_sku
$$;

create function public.quote_labor_rate(p_customer_id bigint) returns numeric
  language sql stable security definer set search_path = public as $$
  select coalesce((select labor_rate from public.customers where id = p_customer_id),
                  (select labor_rate from public.shop_settings), 120)
$$;

-- totals for display (tax from the shop's rate unless exempt)
create view public.quote_totals with (security_invoker = true) as
select q.id,
       coalesce(sum(round(l.qty * l.unit_price, 2)), 0) as subtotal,
       case when q.tax_exempt or coalesce(c.tax_exempt, false) then 0
            else coalesce((select tax_rate from public.shop_settings), 0.055) end as tax_rate,
       round(coalesce(sum(round(l.qty * l.unit_price, 2)), 0)
             * case when q.tax_exempt or coalesce(c.tax_exempt, false) then 0
                    else coalesce((select tax_rate from public.shop_settings), 0.055) end, 2) as tax_amount
  from public.quotes q
  left join public.quote_lines l on l.quote_id = q.id
  left join public.customers c on c.id = q.customer_id
 group by q.id, q.tax_exempt, c.tax_exempt;

-- ---------------------------------------------------------------------------
-- Start a quote from a template (copies its lines; prices re-figured for the customer)
-- ---------------------------------------------------------------------------
create function public.quote_from_template(p_template_id text, p_customer_id bigint) returns text
  language plpgsql security definer set search_path = public as $$
declare t record; v_id text; v_days int;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  select * into t from public.quotes where id = p_template_id and is_template;
  if not found then raise exception 'unknown template %', p_template_id; end if;
  select default_valid_days into v_days from public.quote_settings;
  insert into public.quotes (kind, title, customer_id, valid_until, notes, show_financing, down_pct)
  values ('sale', t.title, p_customer_id, current_date + v_days, t.notes, t.show_financing, t.down_pct)
  returning id into v_id;
  insert into public.quote_lines (quote_id, sort, section, kind, sku, description, details, qty, unit_price, income_account_id, image)
  select v_id, l.sort, l.section, l.kind, l.sku, l.description, l.details, l.qty,
         case when l.kind = 'part' then coalesce(public.quote_part_price(p_customer_id, l.sku), l.unit_price)
              when l.kind = 'labor' then public.quote_labor_rate(p_customer_id)
              else l.unit_price end,
         l.income_account_id, l.image
    from public.quote_lines l where l.quote_id = p_template_id order by l.sort;
  return v_id;
end $$;

-- Save any quote as a template
create function public.save_quote_as_template(p_quote_id text, p_title text) returns text
  language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if not public.is_manager() then raise exception 'Only owner or sales can save templates'; end if;
  insert into public.quotes (kind, is_template, title, notes, show_financing, down_pct)
  select 'sale', true, p_title, notes, show_financing, down_pct from public.quotes where id = p_quote_id
  returning id into v_id;
  insert into public.quote_lines (quote_id, sort, section, kind, sku, description, details, qty, unit_price, income_account_id, image)
  select v_id, sort, section, kind, sku, description, details, qty, unit_price, income_account_id, image
    from public.quote_lines where quote_id = p_quote_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Approve a SALE quote: becomes the invoice at the quoted prices
-- ---------------------------------------------------------------------------
create function public.convert_quote_to_invoice(p_quote_id text) returns text
  language plpgsql security definer set search_path = public as $$
declare
  q record; l record; v_inv text; v_sub numeric := 0; v_rate numeric; v_exempt boolean; v_amt numeric; v_name text;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or q.is_template then raise exception 'unknown quote %', p_quote_id; end if;
  if q.kind <> 'sale' then raise exception 'Repair quotes are approved onto their ticket'; end if;
  if q.invoice_id is not null then raise exception 'Quote % is already invoice %', q.id, q.invoice_id; end if;
  if q.customer_id is null then raise exception 'Pick the customer first'; end if;
  if not exists (select 1 from public.quote_lines where quote_id = q.id) then raise exception 'The quote has no lines'; end if;

  select coalesce(q.tax_exempt or c.tax_exempt, false) into v_exempt from public.customers c where c.id = q.customer_id;
  select tax_rate into v_rate from public.shop_settings;
  v_rate := case when v_exempt then 0 else coalesce(v_rate, 0) end;

  insert into public.invoices (customer_id, rep, date, due_date, terms, tax_exempt, tax_rate, subtotal, tax_amount, total)
  values (q.customer_id, coalesce(q.prepared_by, auth.uid()), current_date, current_date, 'Due on receipt', v_exempt, v_rate, 0, 0, 0)
  returning id into v_inv;

  for l in select * from public.quote_lines where quote_id = q.id order by sort, id loop
    v_amt := round(l.qty * l.unit_price, 2);
    if l.kind = 'part' then
      update public.parts set qty_on_hand = qty_on_hand - l.qty::integer, updated_at = now()
       where sku = l.sku returning name into v_name;
      if not found then raise exception 'unknown part %', l.sku; end if;
    end if;
    insert into public.invoice_lines (invoice_id, kind, description, qty, unit_price, amount, sku, income_account_id)
    values (v_inv, l.kind, l.description, l.qty, l.unit_price, v_amt, l.sku, l.income_account_id);
    v_sub := v_sub + v_amt;
  end loop;

  update public.invoices set subtotal = v_sub, tax_amount = round(v_sub * v_rate, 2), total = v_sub + round(v_sub * v_rate, 2)
   where id = v_inv;
  update public.quotes set status = 'approved', approved_at = now(), invoice_id = v_inv where id = q.id;
  return v_inv;
end $$;

-- ---------------------------------------------------------------------------
-- Approve a REPAIR quote: its parts and labor go onto the ticket at the quoted prices
-- ---------------------------------------------------------------------------
create function public.approve_repair_quote(p_quote_id text) returns void
  language plpgsql security definer set search_path = public as $$
declare q record; l record; v_line bigint;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  select * into q from public.quotes where id = p_quote_id for update;
  if not found or q.kind <> 'repair' then raise exception 'unknown repair quote %', p_quote_id; end if;
  if q.status = 'approved' then raise exception 'Quote % is already approved', q.id; end if;
  for l in select * from public.quote_lines where quote_id = q.id order by sort, id loop
    if l.kind = 'part' then
      select part_line_id into v_line from public.pull_part(q.ticket_id, l.sku, l.qty::integer);
      update public.part_lines set price = l.unit_price where id = v_line;
    elsif l.kind = 'labor' then
      insert into public.labor_lines (ticket_id, description, hours, rate) values (q.ticket_id, l.description, l.qty, l.unit_price);
    else
      raise exception 'Repair quotes take parts and labor only (line "%")', l.description;
    end if;
  end loop;
  update public.tickets set status = 'in_repair' where id = q.ticket_id and status in ('intake','diagnosis');
  update public.quotes set status = 'approved', approved_at = now() where id = q.id;
end $$;

-- ---------------------------------------------------------------------------
-- Access: anyone in the shop can build and send quotes; templates and quote
-- settings are owner / sales.
-- ---------------------------------------------------------------------------
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
alter table public.quote_settings enable row level security;
alter table public.part_photos enable row level security;

create policy quotes_staff on public.quotes for all
  using (public.is_staff()) with check (public.is_staff() and (not is_template or public.is_manager()));
create policy quote_lines_staff on public.quote_lines for all
  using (public.is_staff()) with check (public.is_staff());
create policy quote_settings_read on public.quote_settings for select using (public.is_staff());
create policy quote_settings_write on public.quote_settings for update using (public.is_manager()) with check (public.is_manager());
create policy part_photos_read on public.part_photos for select using (public.is_staff());
create policy part_photos_write on public.part_photos for all using (public.is_manager()) with check (public.is_manager());

grant select, insert, update, delete on public.quotes, public.quote_lines, public.part_photos to authenticated;
grant select, update on public.quote_settings to authenticated;
grant select on public.quote_totals to authenticated;
grant usage on sequence public.quote_number_seq to authenticated;
revoke all on function public.convert_quote_to_invoice(text), public.approve_repair_quote(text),
  public.quote_from_template(text, bigint), public.save_quote_as_template(text, text) from public, anon;
grant execute on function public.convert_quote_to_invoice(text), public.approve_repair_quote(text),
  public.quote_from_template(text, bigint), public.save_quote_as_template(text, text),
  public.quote_part_price(bigint, text), public.quote_labor_rate(bigint) to authenticated;
