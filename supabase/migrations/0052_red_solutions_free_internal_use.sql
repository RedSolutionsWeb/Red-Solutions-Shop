-- Red Solutions (customer 103) does maintenance on drones it owns
-- itself -- real inventory needs to be pulled (so stock stays accurate)
-- but it can't actually pay itself, so parts and labor should price at
-- $0 for this customer specifically. Reuses the per-customer pricing
-- override system built for RedAir: labor_rate = 0 is already handled
-- by TicketDetail's existing "customer?.labor_rate ?? settings.labor_rate"
-- default. parts_markup_pct = -100 is new: pull_part() previously only
-- applied a markup when cost was known (> 0), to avoid zeroing a price
-- by accident when cost just hadn't been loaded in yet. A -100% markup
-- means "free" regardless of cost (including Service-category lines,
-- which normal markups never touch since their cost is always the 0
-- sentinel) -- that guard doesn't apply here.
update customers set labor_rate = 0, parts_markup_pct = -100 where id = 103;

create or replace function public.pull_part(p_ticket_id text, p_sku text, p_qty integer)
returns table(part_line_id bigint, new_qty integer)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_name text; v_price numeric; v_qty integer; v_id bigint;
  v_cost numeric; v_category text;
  v_customer_id bigint; v_markup numeric;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  if p_qty <= 0 then raise exception 'qty must be positive'; end if;

  select customer_id into v_customer_id from public.tickets where id = p_ticket_id;
  if v_customer_id is not null then
    select parts_markup_pct into v_markup from public.customers where id = v_customer_id;
  end if;

  update public.parts
     set qty_on_hand = qty_on_hand - p_qty, updated_at = now()
   where sku = p_sku
   returning name, price, qty_on_hand, cost, category into v_name, v_price, v_qty, v_cost, v_category;
  if not found then raise exception 'unknown sku %', p_sku; end if;

  if v_markup is not null then
    if v_markup <= -100 then
      v_price := 0;
    elsif v_category is distinct from 'Service' and v_cost > 0 then
      v_price := round(v_cost * (1 + v_markup / 100), 2);
    end if;
  end if;

  insert into public.part_lines (ticket_id, sku, name, qty, price)
  values (p_ticket_id, p_sku, v_name, p_qty, v_price)
  returning id into v_id;

  return query select v_id, v_qty;
end;
$function$;
