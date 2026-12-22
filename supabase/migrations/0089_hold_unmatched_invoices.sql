-- An invoice with a part that has no QuickBooks item goes on hold: the nightly
-- sync and the CSV export only take drafts, and it can't be marked as sent.
-- Linking the part releases it back to draft by itself.
alter table public.invoices drop constraint invoices_qbo_status_check;
alter table public.invoices add constraint invoices_qbo_status_check
  check (qbo_status in ('draft', 'hold', 'exported', 'sent'));

-- labor and typed-in lines always have a QuickBooks item (Service Labor, Miscellaneous Shop Parts)
create function public.invoice_unmatched_parts(p_invoice_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from invoice_lines l
    left join parts p on p.sku = l.sku
    where l.invoice_id = p_invoice_id
      and l.kind not in ('labor', 'other')
      and coalesce(trim(p.qbo_item_name), '') = '')
$$;

create function public.refresh_invoice_hold(p_invoice_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if invoice_unmatched_parts(p_invoice_id) then
    update invoices set qbo_status = 'hold'
    where id = p_invoice_id and qbo_status in ('draft', 'exported')
      and qbo_invoice_id is null and voided_at is null;
  else
    update invoices set qbo_status = 'draft' where id = p_invoice_id and qbo_status = 'hold';
  end if;
end $$;

create function public.invoice_lines_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' then perform refresh_invoice_hold(old.invoice_id); end if;
  if tg_op <> 'DELETE' then perform refresh_invoice_hold(new.invoice_id); end if;
  return null;
end $$;
create trigger invoice_lines_hold after insert or delete or update of kind, sku, invoice_id
  on public.invoice_lines for each row execute function public.invoice_lines_hold();

create function public.parts_link_hold() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  for v_id in
    select distinct i.id from invoices i join invoice_lines l on l.invoice_id = i.id
    where l.sku = new.sku and i.qbo_status <> 'sent' and i.voided_at is null
  loop
    perform refresh_invoice_hold(v_id);
  end loop;
  return null;
end $$;
create trigger parts_link_hold after update of qbo_item_name on public.parts
  for each row when (old.qbo_item_name is distinct from new.qbo_item_name)
  execute function public.parts_link_hold();

create function public.guard_invoice_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.qbo_status = 'hold' and new.voided_at is null
     and (new.qbo_status <> 'hold' or new.qbo_invoice_id is not null)
     and invoice_unmatched_parts(new.id) then
    raise exception 'Invoice % is on hold: a part on it has no QuickBooks item yet', new.id;
  end if;
  return new;
end $$;
create trigger guard_invoice_hold before update of qbo_status, qbo_invoice_id on public.invoices
  for each row execute function public.guard_invoice_hold();

revoke execute on function public.invoice_unmatched_parts(text), public.refresh_invoice_hold(text),
  public.invoice_lines_hold(), public.parts_link_hold(), public.guard_invoice_hold() from public, anon, authenticated;

-- anything already waiting
select public.refresh_invoice_hold(id) from public.invoices where qbo_status <> 'sent' and voided_at is null;
