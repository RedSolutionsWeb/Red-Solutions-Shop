-- Invoice 7219 (QuickBooks 7234): $127.80 with Laurel's 6.5% is the right total.
do $$
declare n int;
begin
  update public.invoices set tax_rate = 0.065, tax_amount = 7.80, total = 127.80
  where id = '7219' and subtotal = 120 and total = 126.60 and voided_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 invoice, got %', n; end if;
end $$;
