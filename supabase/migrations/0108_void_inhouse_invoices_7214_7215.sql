-- Two more winterizations billed to Red Solutions itself. They are already gone
-- from QuickBooks. The tickets stay closed, so the drones keep their history.
do $$
declare n int;
begin
  update public.invoices i set voided_at = now()
    from public.tickets t
   where t.id = i.ticket_id and i.id in ('7214', '7215') and i.voided_at is null and t.customer_id = 103;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'expected 2 invoices, found %', n; end if;
end $$;
