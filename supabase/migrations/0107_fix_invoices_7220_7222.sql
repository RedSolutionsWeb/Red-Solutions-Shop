do $$
begin
  -- 7220 billed Red Solutions itself. Void it, but leave ticket R-1027 closed:
  -- its labor and notes stay in the drone's service history.
  update public.invoices set voided_at = now()
   where id = '7220' and voided_at is null and qbo_invoice_id is null;
  if not found then raise exception '7220 changed since it was checked'; end if;

  -- 7222: REDAIR is tax exempt.
  update public.invoices set tax_exempt = true, tax_rate = 0, tax_amount = 0, total = subtotal
   where id = '7222' and voided_at is null and qbo_invoice_id is null and subtotal = 321.69;
  if not found then raise exception '7222 changed since it was checked'; end if;
end $$;
