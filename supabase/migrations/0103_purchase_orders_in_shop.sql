-- Purchase orders are made in the shop. The owner and sales price and place
-- them; techs send a request (parts and quantities, no costs) to be placed.

-- Techs could read PO costs straight from the table, and any staff login could
-- write to it. Every write goes through a function, so staff only need to read.
drop policy purchase_orders_staff_all on public.purchase_orders;
drop policy purchase_order_lines_staff_all on public.purchase_order_lines;
create policy purchase_orders_read on public.purchase_orders for select to authenticated using (public.is_staff());
create policy purchase_order_lines_read on public.purchase_order_lines for select to authenticated using (public.is_manager());

create view public.po_lines_view as
  select id, po_id, sku, description, qty_ordered, qty_received, qty_closed, closed_reason,
         case when public.is_manager() then cost end as cost
  from public.purchase_order_lines
  where public.is_staff();

create view public.vendor_names as
  select id, name from erp.vendors where is_active and public.is_staff();
revoke all on public.po_lines_view, public.vendor_names from anon, authenticated;
grant select on public.po_lines_view, public.vendor_names to authenticated;

create table public.purchase_requests (
  id bigint generated always as identity primary key,
  vendor_id bigint,
  notes text,
  lines jsonb not null, -- [{sku, name, qty}]
  status text not null default 'open' check (status in ('open', 'placed', 'closed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  po_id bigint references public.purchase_orders(id),
  closed_by uuid references public.profiles(id),
  closed_note text
);
alter table public.purchase_requests enable row level security;
create policy purchase_requests_read on public.purchase_requests for select to authenticated using (public.is_staff());
revoke all on public.purchase_requests from anon, authenticated;
grant select on public.purchase_requests to authenticated;

create function public.request_parts(p_vendor_id bigint, p_notes text, p_lines jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_lines jsonb; v_bad text;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one part';
  end if;
  if p_vendor_id is not null and not exists (select 1 from erp.vendors where id = p_vendor_id) then
    raise exception 'Unknown vendor';
  end if;
  select l->>'sku' into v_bad from jsonb_array_elements(p_lines) l left join parts p on p.sku = l->>'sku'
   where p.sku is null limit 1;
  if found then raise exception 'Unknown part %', v_bad; end if;
  select l->>'sku' into v_bad from jsonb_array_elements(p_lines) l where coalesce((l->>'qty')::numeric, 0) <= 0 limit 1;
  if found then raise exception 'Quantity must be more than 0 for %', v_bad; end if;
  select jsonb_agg(jsonb_build_object('sku', p.sku, 'name', p.name, 'qty', (l->>'qty')::numeric) order by o)
    into v_lines from jsonb_array_elements(p_lines) with ordinality x(l, o) join parts p on p.sku = l->>'sku';
  insert into purchase_requests (vendor_id, notes, lines, created_by)
  values (p_vendor_id, nullif(trim(coalesce(p_notes, '')), ''), v_lines, auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- A manager turns one down, or whoever sent it takes it back.
create function public.close_purchase_request(p_id bigint, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update purchase_requests set status = 'closed', closed_by = auth.uid(), closed_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id and status = 'open' and (is_manager() or (is_staff() and created_by = auth.uid()));
  if not found then raise exception 'That request is already handled, or isn''t yours'; end if;
end $$;

-- Places the order, and marks the request it came from in the same step.
create function public.place_purchase_order(p jsonb, p_request_id bigint default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_po bigint;
begin
  if not is_manager() then raise exception 'Only the owner and sales can place orders'; end if;
  if p_request_id is not null then
    perform 1 from purchase_requests where id = p_request_id and status = 'open' for update;
    if not found then raise exception 'That request has already been handled'; end if;
  end if;
  v_po := erp.create_purchase_order(p);
  update purchase_requests set status = 'placed', po_id = v_po, closed_by = auth.uid() where id = p_request_id;
  return v_po;
end $$;

create function public.add_vendor(p_name text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_name text := trim(coalesce(p_name, ''));
begin
  if not is_manager() then raise exception 'Only the owner and sales can add vendors'; end if;
  if v_name = '' then raise exception 'Enter the vendor''s name'; end if;
  select id into v_id from erp.vendors where lower(name) = lower(v_name);
  if v_id is null then insert into erp.vendors (name) values (v_name) returning id into v_id; end if;
  return v_id;
end $$;

revoke execute on function public.request_parts(bigint, text, jsonb), public.close_purchase_request(bigint, text),
  public.place_purchase_order(jsonb, bigint), public.add_vendor(text) from public, anon;
grant execute on function public.request_parts(bigint, text, jsonb), public.close_purchase_request(bigint, text),
  public.place_purchase_order(jsonb, bigint), public.add_vendor(text) to authenticated;
