# Nightly QuickBooks invoice sync

A scheduled trigger ("Red Solutions: daily QuickBooks invoice sync",
`trig_01E4ZiB3x8aLxcdTpmQeTobd`, ~02:08 UTC) wakes this same persistent
Claude session every night. There's no script — the trigger's stored
prompt just re-asks Claude to run the sync, and Claude executes it using
the Supabase + QuickBooks MCP tools, the same way a human operator would.

## What it does

Find every Supabase invoice (project `nhhzcuwumpyopdatmpcz`) where
`qbo_status in ('draft', 'exported') and qbo_invoice_id is null and voided_at is null`,
and for each one:

(`exported` is included because `downloadInvoiceCsv()` in the app sets
that status after a CSV download without ever writing `qbo_invoice_id` --
same shape as the `qbo_status='sent'` bug found and fixed in invoice
7213/HOBO Ag. Checking only `draft` would let an `exported` invoice go
invisible to this sync forever the same way.)

1. Resolve the customer and every line's product in QuickBooks.
2. Create the matching invoice in QuickBooks Online.
3. Write `qbo_status='sent'`, `qbo_invoice_id`, `qbo_link` back onto the
   Supabase row.

## Policy for an unmatched part (added 2026-11-20)

Most parts in `public.parts` don't have a QuickBooks item linked yet
(`qbo_item_id is null` — currently a majority of the active catalog,
since a large batch was reactivated from a pending-reconciliation bucket
that never got finished). When an invoice line's part has no link and no
confident name match is found in QuickBooks:

- **Do not** auto-create a new QuickBooks item for it. Creating
  QuickBooks items is a guarded, explicit-approval action — fine when
  Jackson is in the room and says "yes, make it," never appropriate to
  do unattended overnight on a guess.
- Since 0089 the database puts such an invoice on `qbo_status='hold'`, so
  the query above skips it, and flips it back to `draft` once every part
  on it has a `qbo_item_name`. Never sync a `hold` invoice or force its
  status. If a linked item can't be found in QuickBooks, skip that invoice
  too (don't partially sync it)
  and note which SKU/part needs a QuickBooks item.
- Labor lines use "Service Labor" (id 609), except the flat-fee services,
  matched on the exact description: "Offseason Service & Winterization"
  (id 905) and "Offseason Service & Winterization (50% off deal)" (id 906).
- Typed-in lines (`kind='other'`) use "Miscellaneous Shop Parts" (id 903);
  equipment rental uses "Equipment Rental" (id 904).
- Also check `qbo_status='hold' and voided_at is null` every run.
- At the end of the run, report back: what synced normally, AND what's
  stuck waiting on a missing QuickBooks item (with the part name/SKU for
  each) -- not silence. Only stay fully silent if there was truly
  nothing to sync and nothing held up.

## January 1, 2027: general items replace per-part items

QuickBooks stops tracking stock, and inventory items there can't change type,
so every part's `qbo_item_id` / `qbo_item_name` moves to one of these
non-inventory items (created Dec 23 2026, not used before the switch). The
invoice line keeps the real part name and price.

| QuickBooks item | id | What goes in it |
|---|---|---|
| Drone Sales | 912 | whole drones, C31 tops, tank platforms, used drones |
| Drone Batteries & Chargers | 907 | drone batteries and chargers |
| Drone Parts Sales | 913 | every other drone part, spreaders included |
| Trailer Sales | 914 | bare and finished trailers, flight decks, fuel trailers |
| Tanks, Pumps & Plumbing | 908 | tanks, magnetic pumps, valves, fittings |
| Generator Sales | 915 | complete generators |
| Generator & Compressor Parts | 909 | filters, sensors, coils, panels |
| Air Compressor Sales | 916 | complete compressors |
| Floor Scrubbers & Sweepers | 910 | complete machines |
| Floor Scrubber Parts | 911 | brushes, pads, squeegees, filters |

Unchanged: Service Labor (609), winterization (905, 906), Equipment Rental
(904), Shop Supplies (608), Applicator View, Miscellaneous Shop Parts (903).
