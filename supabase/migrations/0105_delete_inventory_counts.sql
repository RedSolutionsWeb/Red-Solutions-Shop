-- The owner and sales can delete a count that never changed inventory. An
-- applied one is the record of why stock moved, so it stays.
create function public.delete_inventory_count(p_count_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if not is_manager() then raise exception 'Only the owner and sales can delete a count'; end if;
  select status into v_status from inventory_counts where id = p_count_id for update;
  if v_status is null then raise exception 'That count is already gone'; end if;
  if v_status = 'applied' then raise exception 'This count changed inventory, so it has to stay on record'; end if;
  delete from inventory_counts where id = p_count_id;
end $$;
revoke execute on function public.delete_inventory_count(bigint) from public, anon;
grant execute on function public.delete_inventory_count(bigint) to authenticated;

-- Every write already goes through a function; without this any staff login
-- could still delete or edit counts directly, applied ones included.
drop policy inventory_counts_staff_all on public.inventory_counts;
drop policy inventory_count_lines_staff_all on public.inventory_count_lines;
create policy inventory_counts_read on public.inventory_counts for select to authenticated using (public.is_staff());
create policy inventory_count_lines_read on public.inventory_count_lines for select to authenticated using (public.is_staff());
