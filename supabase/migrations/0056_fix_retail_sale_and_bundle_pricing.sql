-- create_retail_sale() and pull_bundle() priced straight from parts.price,
-- ignoring customers.parts_markup_pct -- unlike pull_part() (used on
-- tickets), which already applies it. A markup/free-pricing customer
-- (e.g. Red Solutions at -100 = free) buying through "Parts sale" or
-- getting a bundle pulled onto a ticket was billed full retail. Bring
-- both in line with pull_part()'s logic.

create or replace function public.create_retail_sale(p_customer_id bigint, p_lines jsonb, p_tax_exempt boolean default false)
 returns text
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_subtotal numeric := 0;
  v_tax_rate numeric;
  v_tax_amount numeric := 0;
  v_invoice_id text;
  v_line jsonb;
  v_sku text;
  v_qty integer;
  v_name text;
  v_price numeric;
  v_cost numeric;
  v_category text;
  v_markup numeric;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'unknown customer %', p_customer_id;
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'add at least one part';
  end if;

  select parts_markup_pct into v_markup from public.customers where id = p_customer_id;

  insert into public.invoices (customer_id, rep, date, due_date, terms, tax_exempt, tax_rate, subtotal, tax_amount, total)
  values (p_customer_id, auth.uid(), current_date, current_date, 'Due on receipt', p_tax_exempt, 0, 0, 0, 0)
  returning id into v_invoice_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_sku := v_line->>'sku';
    v_qty := (v_line->>'qty')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'invalid line qty'; end if;

    update public.parts set qty_on_hand = qty_on_hand - v_qty, updated_at = now()
     where sku = v_sku
     returning name, price, cost, category into v_name, v_price, v_cost, v_category;
    if not found then raise exception 'unknown sku %', v_sku; end if;

    if v_markup is not null then
      if v_markup <= -100 then
        v_price := 0;
      elsif v_category is distinct from 'Service' and v_cost > 0 then
        v_price := round(v_cost * (1 + v_markup / 100), 2);
      end if;
    end if;

    insert into public.invoice_lines (invoice_id, kind, description, qty, unit_price, amount, sku)
    values (v_invoice_id, 'part', v_name, v_qty, v_price, v_qty * v_price, v_sku);

    v_subtotal := v_subtotal + v_qty * v_price;
  end loop;

  select tax_rate into v_tax_rate from public.shop_settings;
  if p_tax_exempt then v_tax_rate := 0; end if;
  v_tax_amount := round(v_subtotal * v_tax_rate, 2);

  update public.invoices
     set subtotal = v_subtotal, tax_rate = v_tax_rate, tax_amount = v_tax_amount, total = v_subtotal + v_tax_amount
   where id = v_invoice_id;

  return v_invoice_id;
end;
$function$;

create or replace function public.pull_bundle(p_ticket_id text, p_bundle_id bigint, p_qty integer default 1)
 returns table(part_line_id bigint)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_bundle_name text;
  v_unit_price numeric := 0;   -- price of ONE bundle unit (sum of one kit's components)
  v_kit jsonb := '[]'::jsonb;
  v_id bigint;
  v_customer_id bigint;
  v_markup numeric;
  v_component_price numeric;
  r record;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  if p_qty <= 0 then raise exception 'qty must be positive'; end if;

  select name into v_bundle_name from public.bundles where id = p_bundle_id;
  if not found then raise exception 'unknown bundle %', p_bundle_id; end if;

  select customer_id into v_customer_id from public.tickets where id = p_ticket_id;
  if v_customer_id is not null then
    select parts_markup_pct into v_markup from public.customers where id = v_customer_id;
  end if;

  -- consume_qty is the TOTAL consumed across all p_qty bundles (what stock
  -- loses and what a later return must give back); v_unit_price stays the
  -- price of a single bundle so `part_lines.qty * price` (the same formula
  -- used for a plain part line) yields the correct total, same as pulling
  -- p_qty of anything else.
  for r in
    select p.sku, p.name, (bl.qty * p_qty) as consume_qty, p.price, p.cost, p.category, bl.qty as per_unit_qty
    from public.bundle_lines bl join public.parts p on p.sku = bl.sku
    where bl.bundle_id = p_bundle_id
  loop
    update public.parts set qty_on_hand = qty_on_hand - r.consume_qty, updated_at = now()
     where sku = r.sku;

    v_component_price := r.price;
    if v_markup is not null then
      if v_markup <= -100 then
        v_component_price := 0;
      elsif r.category is distinct from 'Service' and r.cost > 0 then
        v_component_price := round(r.cost * (1 + v_markup / 100), 2);
      end if;
    end if;

    v_unit_price := v_unit_price + (r.per_unit_qty * v_component_price);
    v_kit := v_kit || jsonb_build_object(
      'sku', r.sku, 'name', r.name, 'qty', r.consume_qty, 'price', v_component_price
    );
  end loop;

  insert into public.part_lines (ticket_id, sku, name, qty, price, bundle_id, kit)
  values (p_ticket_id, null, v_bundle_name, p_qty, v_unit_price, p_bundle_id, v_kit)
  returning id into v_id;

  return query select v_id;
end;
$function$;
