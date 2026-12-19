-- Receiving: so stock actually gets checked in, and everyone can see what came and what didn't.
--  * every check-in is logged (who, when, how many)
--  * the shop can report a problem on arrival: short, damaged, wrong part, extra
--  * the Books can close the rest of a line the vendor won't send ("closed short"),
--    so the order stops sitting at "partly received" forever
--  * you can't check in more than is left to come on a line (report "extra" instead)
--  * receiving_todo: late orders, and parts that went below zero while on an
--    incoming order (they almost always arrived and nobody checked them in)

alter table public.purchase_order_lines
  add column qty_closed numeric not null default 0 check (qty_closed >= 0),
  add column closed_reason text;

create table public.po_receipts (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders(id) on delete cascade,
  po_line_id bigint not null references public.purchase_order_lines(id) on delete cascade,
  sku text not null,
  qty numeric not null,
  received_by uuid references public.profiles(id),
  received_at timestamptz not null default now()
);
create index po_receipts_po on public.po_receipts (po_id);
alter table public.po_receipts enable row level security;
create policy po_receipts_read on public.po_receipts for select using (public.is_staff());
grant select on public.po_receipts to authenticated;

create table public.po_receiving_issues (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders(id) on delete cascade,
  po_line_id bigint references public.purchase_order_lines(id) on delete cascade,
  kind text not null check (kind in ('short', 'damaged', 'wrong_part', 'extra', 'other')),
  qty numeric,
  note text,
  reported_by uuid references public.profiles(id),
  reported_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz
);
create index po_receiving_issues_po on public.po_receiving_issues (po_id);
alter table public.po_receiving_issues enable row level security;
create policy po_receiving_issues_read on public.po_receiving_issues for select using (public.is_staff());
grant select on public.po_receiving_issues to authenticated;

-- log every check-in, whatever path it came through
create function public.log_po_receipt() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if new.qty_received > old.qty_received then
    insert into po_receipts (po_id, po_line_id, sku, qty, received_by)
    values (new.po_id, new.id, new.sku, new.qty_received - old.qty_received,
            (select id from profiles where id = auth.uid()));
  end if;
  return null;
end $$;
create trigger po_lines_log_receipt after update of qty_received on public.purchase_order_lines
  for each row execute function public.log_po_receipt();

-- status of an order from its lines: a line is done when received + closed covers what was ordered
create function public.po_refresh_status(p_po_id bigint) returns void
  language sql security definer set search_path = public as $$
  update purchase_orders po set
    status = case
      when (select bool_and(qty_received + qty_closed >= qty_ordered) from purchase_order_lines where po_id = po.id) then 'received'
      when (select bool_or(qty_received > 0) from purchase_order_lines where po_id = po.id) then 'partial'
      else 'ordered'
    end,
    received_at = case
      when (select bool_and(qty_received + qty_closed >= qty_ordered) from purchase_order_lines where po_id = po.id)
        then coalesce(po.received_at, now())
      else null
    end
  where po.id = p_po_id and po.status <> 'cancelled'
$$;
revoke all on function public.po_refresh_status(bigint) from public;

-- freight/duty is spread over what's actually coming (a line closed short doesn't take a share)
create or replace function public.po_line_landed_share(p_line_id bigint) returns numeric
  language sql stable security definer set search_path = public as $$
  with l as (select *, greatest(qty_ordered - qty_closed, 0) as q from purchase_order_lines where id = p_line_id),
       tot as (select coalesce(sum(greatest(qty_ordered - qty_closed, 0) * cost), 0) as v,
                      coalesce(sum(greatest(qty_ordered - qty_closed, 0)), 0) as q
                 from purchase_order_lines where po_id = (select po_id from l)),
       ch as (select coalesce(sum(amount), 0) as c from purchase_order_charges where po_id = (select po_id from l))
  select case when ch.c = 0 then 0
              when tot.v > 0 then round(ch.c * l.cost / tot.v, 4)
              else round(ch.c / nullif(tot.q, 0), 4) end
    from l, tot, ch
$$;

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
  v_left numeric;
begin
  if not is_staff() then
    raise exception 'Staff only';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  select * into v_line from purchase_order_lines where id = p_line_id for update;
  if v_line.po_id is null then
    raise exception 'Line not found';
  end if;

  select status into v_status from purchase_orders where id = v_line.po_id;
  if v_status in ('received', 'cancelled') then
    raise exception 'This order is already closed';
  end if;
  v_left := v_line.qty_ordered - v_line.qty_received - v_line.qty_closed;
  if p_qty > v_left then
    raise exception 'Only % left to come on this line. If they sent extra, use "Report a problem" → Extra instead.', v_left;
  end if;

  -- landed unit cost = PO cost + this line's share of freight/duty/customs
  v_landed := v_line.cost + public.po_line_landed_share(p_line_id);
  select * into v_part from parts where sku = v_line.sku for update;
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

  perform po_refresh_status(v_line.po_id);
end;
$$;

-- p_line_id may be null for a problem with the whole shipment (crate crushed, wrong order)
create function public.report_receiving_issue(p_po_id bigint, p_line_id bigint, p_kind text, p_qty numeric, p_note text)
returns bigint
  language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  if not exists (select 1 from purchase_orders where id = p_po_id) then raise exception 'Order not found'; end if;
  if p_line_id is not null and not exists (select 1 from purchase_order_lines where id = p_line_id and po_id = p_po_id) then
    raise exception 'That item isn''t on this order';
  end if;
  if p_kind not in ('short', 'damaged', 'wrong_part', 'extra', 'other') then raise exception 'Pick what''s wrong'; end if;
  if p_qty is not null and p_qty <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if p_kind = 'other' and coalesce(trim(p_note), '') = '' then raise exception 'Say what''s wrong in the note'; end if;
  insert into po_receiving_issues (po_id, po_line_id, kind, qty, note, reported_by)
  values (p_po_id, p_line_id, p_kind, p_qty, nullif(trim(coalesce(p_note, '')), ''),
          (select id from profiles where id = auth.uid()))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.report_receiving_issue(bigint, bigint, text, numeric, text) from public;
grant execute on function public.report_receiving_issue(bigint, bigint, text, numeric, text) to authenticated;

-- What the shop should look at (no prices)
create view public.receiving_todo as
select 'late'::text as kind, po.id as po_id, po.vendor, null::text as sku, null::text as description,
       (select sum(greatest(qty_ordered - qty_received - qty_closed, 0)) from purchase_order_lines where po_id = po.id) as qty,
       po.expected_date as since,
       'Was due ' || to_char(po.expected_date, 'Mon DD') || '. If it''s here, check it in. If not, tell the office.' as detail
  from purchase_orders po
 where po.status in ('ordered', 'partial') and po.expected_date < current_date and public.is_staff()
union all
select 'probably_here', pol.po_id, po.vendor, p.sku, p.name, greatest(pol.qty_ordered - pol.qty_received - pol.qty_closed, 0),
       null::date,
       'Stock shows ' || p.qty_on_hand || ' but it''s on this order — it most likely arrived and wasn''t checked in.'
  from parts p
  join purchase_order_lines pol on pol.sku = p.sku and pol.qty_ordered - pol.qty_received - pol.qty_closed > 0
  join purchase_orders po on po.id = pol.po_id and po.status in ('ordered', 'partial')
 where p.qty_on_hand < 0 and public.is_staff()
union all
select 'problem', i.po_id, po.vendor, pol.sku, pol.description, i.qty, i.reported_at::date,
       case i.kind when 'short' then 'Short' when 'damaged' then 'Damaged' when 'wrong_part' then 'Wrong part'
                   when 'extra' then 'Extra sent' else 'Problem' end
       || coalesce(': ' || i.note, '') || ' — waiting on the office'
  from po_receiving_issues i
  join purchase_orders po on po.id = i.po_id
  left join purchase_order_lines pol on pol.id = i.po_line_id
 where i.status = 'open' and public.is_staff();
grant select on public.receiving_todo to authenticated;
