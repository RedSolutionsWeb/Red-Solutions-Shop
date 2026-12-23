-- Ticket R-1037 became the $500 winterization the day after it was invoiced at
-- $120. Invoice 7219 (QuickBooks 7234) should be $500 + Laurel's 6.5%.
do $$
declare n int;
begin
  update public.invoice_lines set description = 'Offseason Service & Winterization', qty = 1, unit_price = 500, amount = 500
  where invoice_id = '7219' and kind = 'labor' and amount = 120;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 line, got %', n; end if;
  update public.invoices set subtotal = 500, tax_rate = 0.065, tax_amount = 32.50, total = 532.50
  where id = '7219' and total = 127.80 and voided_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 invoice, got %', n; end if;
end $$;
