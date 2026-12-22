-- Open ticket R-1012 takes the new ESC and outer arm prices from 0090 (Jackson, Dec 22 2026).
do $$
declare n int;
begin
  update public.part_lines l set price = v.new_price
  from (values ('755-000065', 250.00, 625.00), ('755-000031', 600.00, 400.00)) as v(sku, old_price, new_price)
  where l.ticket_id = 'R-1012' and l.sku = v.sku and l.price = v.old_price
    and not exists (select 1 from public.invoices i where i.ticket_id = l.ticket_id and i.voided_at is null);
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'expected 2 lines, got %', n; end if;
end $$;
