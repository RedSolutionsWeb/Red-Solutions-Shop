-- Open ticket R-1012 takes the ESC's new retail price from 0094.
do $$
declare n int;
begin
  update public.part_lines l set price = 341.71
  where l.ticket_id = 'R-1012' and l.sku = '755-000065' and l.price = 250.00
    and not exists (select 1 from public.invoices i where i.ticket_id = l.ticket_id and i.voided_at is null);
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 line, got %', n; end if;
end $$;
