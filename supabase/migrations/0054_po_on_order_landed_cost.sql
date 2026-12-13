-- Orders that take months to arrive (generators, trailers, pumps from China):
--  * a PO now carries the supplier's order number and an expected arrival date
--  * freight, tariffs and customs can be added to a PO ("landed cost"); when stock
--    is received each line picks up its share (by value), and the part's cost
--    becomes the average landed cost of what's on hand — the way QuickBooks
--    averages cost — so margins on quotes and invoices are true.
-- Purchase orders are now made, priced and paid in the Books (erp schema): the shop's
-- "Incoming orders" screen only shows what's coming and receives it — no prices.

alter table public.purchase_orders
  add column ordered_date date not null default current_date,
  add column expected_date date,
  add column supplier_ref text;
update public.purchase_orders set ordered_date = created_at::date;

create table public.purchase_order_charges (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders(id) on delete cascade,
  kind text not null check (kind in ('freight', 'duty', 'customs', 'other')),
  description text,
  amount numeric(14,2) not null check (amount >= 0),
  billed boolean not null default false,          -- true once the books have the actual bill for it
  bill_ref text,
  created_at timestamptz not null default now()
);
alter table public.purchase_order_charges enable row level security;
-- money: owner and sales only (techs receive stock but don't see what it cost to land it)
-- read-only for owner/sales; the Books add, change and remove them through their own functions
create policy po_charges_read on public.purchase_order_charges for select using (public.is_manager());
grant select on public.purchase_order_charges to authenticated;

-- Per-unit share of the PO's freight/duty/customs for one line, spread by line value
-- (qty ordered × PO cost); by quantity if the PO has no costs on it.
create function public.po_line_landed_share(p_line_id bigint) returns numeric
  language sql stable security definer set search_path = public as $$
  with l as (select * from purchase_order_lines where id = p_line_id),
       tot as (select coalesce(sum(qty_ordered * cost), 0) as v, coalesce(sum(qty_ordered), 0) as q
                 from purchase_order_lines where po_id = (select po_id from l)),
       ch as (select coalesce(sum(amount), 0) as c from purchase_order_charges where po_id = (select po_id from l))
  select case when ch.c = 0 then 0
              when tot.v > 0 then round(ch.c * l.cost / tot.v, 4)
              else round(ch.c / nullif(tot.q, 0), 4) end
    from l, tot, ch
$$;
revoke all on function public.po_line_landed_share(bigint) from public;
grant execute on function public.po_line_landed_share(bigint) to authenticated;

-- Receiving can set a part's cost (to its new average landed cost) even when a tech
-- does the receiving; every other cost edit is still owner/sales only.
create or replace function public.guard_parts_cost() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() and coalesce(current_setting('shop.receiving_cost', true), '') <> 'on' then
    if tg_op = 'INSERT' then new.cost := 0; else new.cost := old.cost; end if;
  end if;
  return new;
end; $$;

create or replace function public.receive_purchase_order_line(p_line_id bigint, p_qty numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_line record;
  v_status text;
  v_landed numeric;
  v_part record;
  v_new_cost numeric;
begin
  if not is_staff() then
    raise exception 'Staff only';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select * into v_line from purchase_order_lines where id = p_line_id;
  if v_line.po_id is null then
    raise exception 'Line not found';
  end if;

  select status into v_status from purchase_orders where id = v_line.po_id;
  if v_status in ('received', 'cancelled') then
    raise exception 'This order is already closed';
  end if;

  -- landed unit cost = PO cost + this line's share of freight/duty/customs
  v_landed := v_line.cost + public.po_line_landed_share(p_line_id);
  select * into v_part from parts where sku = v_line.sku for update;
  -- average cost of what's on hand after this receipt (nothing usable on hand → the landed cost).
  -- Shop costs are kept to the cent, so averaging leaves a few cents of rounding in PPV.
  v_new_cost := case when v_part.qty_on_hand > 0
                     then round((v_part.qty_on_hand * v_part.cost + p_qty * v_landed) / (v_part.qty_on_hand + p_qty), 2)
                     else round(v_landed, 2) end;

  update purchase_order_lines set qty_received = qty_received + p_qty where id = p_line_id;
  perform set_config('shop.receiving_cost', 'on', true);
  update parts set qty_on_hand = qty_on_hand + p_qty,
                   cost = case when v_landed > 0 then v_new_cost else cost end,
                   updated_at = now()
   where sku = v_line.sku;
  perform set_config('shop.receiving_cost', '', true);

  update purchase_orders po set
    status = case
      when (select bool_and(qty_received >= qty_ordered) from purchase_order_lines where po_id = po.id) then 'received'
      when (select bool_or(qty_received > 0) from purchase_order_lines where po_id = po.id) then 'partial'
      else 'ordered'
    end,
    received_at = case
      when (select bool_and(qty_received >= qty_ordered) from purchase_order_lines where po_id = po.id) then now()
      else null
    end
  where po.id = v_line.po_id;
end;
$$;
