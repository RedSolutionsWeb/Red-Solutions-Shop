-- Our own drones are tickets for the customer "Red Solutions". Closed without an
-- invoice they're done, so the job board can leave them out. A real customer's
-- ticket closed that way keeps showing, in case it was a mistake.
alter table public.customers add column in_house boolean not null default false;
update public.customers set in_house = true where id = 103 and name = 'Red Solutions';

create or replace view public.ticket_totals with (security_invoker = false) as
 select t.id as ticket_id, t.customer_id, t.make, t.model, t.serial, t.issue, t.tech_id, t.warranty, t.claim,
    t.status, t.opened_at, t.notes,
    coalesce(l.labor_total, 0::numeric) as labor_total,
    coalesce(p.parts_total, 0::numeric) as parts_total,
    coalesce(p.parts_count, 0::bigint) as parts_count,
    x.subtotal,
    x.tax,
    x.subtotal + x.tax as grand_total,
    inv.id as invoice_id,
    inv.qbo_status as invoice_status,
    coalesce(c.in_house, false) as in_house
   from tickets t
     cross join shop_settings s
     left join customers c on c.id = t.customer_id
     left join (select ticket_id, sum(hours * rate) as labor_total from labor_lines group by ticket_id) l on l.ticket_id = t.id
     left join (select ticket_id, sum(qty::numeric * price) as parts_total, sum(qty) as parts_count from part_lines group by ticket_id) p on p.ticket_id = t.id
     left join invoices inv on inv.ticket_id = t.id and inv.voided_at is null
     cross join lateral (select coalesce(l.labor_total, 0::numeric) + coalesce(p.parts_total, 0::numeric) as subtotal) st
     cross join lateral (select st.subtotal,
        case when t.warranty = 'none'::text and not coalesce(c.tax_exempt, false) then round(st.subtotal * s.tax_rate, 2) else 0::numeric end as tax) x
  where is_staff() and t.deleted_at is null;
