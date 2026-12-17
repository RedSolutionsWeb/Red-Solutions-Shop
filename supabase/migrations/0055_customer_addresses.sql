-- Customer billing and ship-to addresses, and the state each invoice is
-- delivered to (sales tax is owed to the state the goods go to).
alter table public.customers
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists state text check (state is null or state ~ '^[A-Z]{2}$'),
  add column if not exists zip text,
  add column if not exists ship_address text,
  add column if not exists ship_city text,
  add column if not exists ship_state text check (ship_state is null or ship_state ~ '^[A-Z]{2}$'),
  add column if not exists ship_zip text;

alter table public.dealers
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists state text check (state is null or state ~ '^[A-Z]{2}$'),
  add column if not exists zip text;

-- the delivery state for this sale; filled from the customer when left blank
alter table public.invoices
  add column if not exists ship_state text check (ship_state is null or ship_state ~ '^[A-Z]{2}$');
