-- Finishing a count lists every part that shows stock but nobody counted, as a
-- zero (auto_zero). Nothing changes until a manager applies the count; they can
-- also apply it without the zeros, for a count of only part of the shop.
-- The quantity is noted at the finish, so parts received or used between then
-- and the approval still come out right.
alter table public.inventory_count_lines add column auto_zero boolean not null default false;

create or replace function public.complete_inventory_count(p_count_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Staff only';
  end if;

  update inventory_counts
  set status = 'completed', completed_at = now()
  where id = p_count_id and status = 'open';

  if not found then
    raise exception 'Count session not open';
  end if;

  insert into inventory_count_lines (count_id, sku, system_qty, qbo_qty, counted_qty, auto_zero)
  select p_count_id, sku, qty_on_hand, qbo_qty_on_hand, 0, true
    from parts
   where is_active and category is distinct from 'Service' and qty_on_hand <> 0
  on conflict (count_id, sku) do nothing;
end;
$$;

drop function public.apply_inventory_count(bigint);
create function public.apply_inventory_count(p_count_id bigint, p_zero_uncounted boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if not is_manager() then
    raise exception 'Manager or owner only';
  end if;

  select status into v_status from inventory_counts where id = p_count_id for update;
  if v_status is distinct from 'completed' then
    raise exception 'Count must be completed before applying';
  end if;

  if not p_zero_uncounted then
    delete from inventory_count_lines where count_id = p_count_id and auto_zero;
  end if;

  update parts set qty_on_hand = parts.qty_on_hand + (l.counted_qty - l.system_qty), updated_at = now()
  from inventory_count_lines l
  where parts.sku = l.sku and l.count_id = p_count_id and l.counted_qty <> l.system_qty;

  update inventory_counts set status = 'applied', applied_at = now() where id = p_count_id;
end;
$$;
revoke execute on function public.apply_inventory_count(bigint, boolean) from public, anon;
grant execute on function public.apply_inventory_count(bigint, boolean) to authenticated, service_role;
