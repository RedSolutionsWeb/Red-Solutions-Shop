-- C721 is a Red Solutions drone, not REDAIR's.
do $$
begin
  update public.tickets t set customer_id = c.id
    from public.customers c
   where c.in_house and t.id = 'R-1015' and upper(trim(t.serial)) = 'C721' and t.customer_id = 3
     and not exists (select 1 from public.invoices i where i.ticket_id = t.id and i.voided_at is null);
  if not found then raise exception 'R-1015 changed since it was checked'; end if;
end $$;
