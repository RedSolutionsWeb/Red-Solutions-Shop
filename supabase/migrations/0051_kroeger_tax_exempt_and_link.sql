-- Invoice 7211 (ticket R-1011, Kroeger Agri Drone Solutions LLC) came
-- back from QuickBooks with $0 tax despite every line being marked
-- taxable with the 5.5% code -- same symptom as RedAir. Jackson
-- confirmed: QuickBooks pre-populates this customer as tax-exempt, so
-- that's authoritative. Flagged going forward and this invoice's totals
-- corrected to match what was actually sent to QuickBooks ($815.00, no
-- tax). Also links the one previously-unmatched part on this invoice.
update customers set tax_exempt = true where id = 42;

update parts set qbo_item_id = '451', qbo_item_name = 'HD580 Power Distribution Board', updated_at = now()
where sku = '203-000690';

update invoices
set tax_exempt = true, tax_rate = 0, tax_amount = 0, total = 815.00
where id = '7211';
