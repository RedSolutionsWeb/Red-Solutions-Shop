-- Weekly check of our retail prices against Raptor's public store. The
-- raptor-prices function fills raptor_prices; only the owner sees it, and a
-- shop price changes only when the owner accepts one.
create table public.raptor_prices (
  sku text primary key references public.parts(sku) on update cascade on delete cascade,
  status text not null check (status in ('ok', 'not_found', 'no_price', 'error')),
  raptor_name text,
  raptor_price numeric,
  path text,
  note text,
  kept_price numeric, -- the Raptor price the owner chose not to follow
  checked_at timestamptz not null default now()
);
create table public.raptor_check_state (
  id boolean primary key default true check (id),
  paused_until timestamptz,
  note text
);
insert into public.raptor_check_state default values;

alter table public.raptor_prices enable row level security;
alter table public.raptor_check_state enable row level security;
create policy raptor_prices_owner on public.raptor_prices for select to authenticated using (public.is_owner());
create policy raptor_check_state_owner on public.raptor_check_state for select to authenticated using (public.is_owner());
revoke all on public.raptor_prices, public.raptor_check_state from anon, authenticated;
grant select on public.raptor_prices, public.raptor_check_state to authenticated;
grant all on public.raptor_prices, public.raptor_check_state to service_role;

create view public.raptor_price_diffs with (security_invoker = true) as
  select r.sku, p.name, p.price, p.qty_on_hand, r.raptor_name, r.raptor_price, r.path, r.checked_at
  from public.raptor_prices r join public.parts p on p.sku = r.sku
  where p.is_active and r.raptor_price is not null and r.status in ('ok', 'error')
    and p.price <> r.raptor_price and r.kept_price is distinct from r.raptor_price;
revoke all on public.raptor_price_diffs from anon, authenticated;
grant select on public.raptor_price_diffs to authenticated;

-- The next parts due: never checked, over 5 days old, or failed over an hour ago.
create function public.raptor_next_parts(p_limit int, p_skus text[] default null)
returns table (sku text, path text)
language sql stable security definer set search_path = public as $$
  select p.sku, r.path
  from parts p left join raptor_prices r on r.sku = p.sku
  where p.is_active and p.sku ~ '^\d{3}-\d{6}$'
    and not exists (select 1 from raptor_check_state s where s.paused_until > now())
    and case when p_skus is not null then p.sku = any (p_skus)
        else r.sku is null or r.checked_at < now() - interval '5 days'
          or (r.status = 'error' and r.checked_at < now() - interval '1 hour') end
  order by r.checked_at nulls first, p.sku
  limit least(p_limit, 20)
$$;

create function public.raptor_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select decrypted_secret = p_secret from vault.decrypted_secrets where name = 'raptor_check_secret'), false)
$$;

-- Accept Raptor's price, or keep ours until Raptor's changes again.
create function public.raptor_decide(p_sku text, p_raptor_price numeric, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'owner only'; end if;
  perform 1 from raptor_prices where sku = p_sku and raptor_price = p_raptor_price for update;
  if not found then raise exception 'Raptor''s price for % has changed. Refresh the page and look again.', p_sku; end if;
  if p_accept then
    update parts set price = p_raptor_price, price_per_sale = false, updated_at = now() where sku = p_sku;
  else
    update raptor_prices set kept_price = p_raptor_price where sku = p_sku;
  end if;
end $$;

revoke execute on function public.raptor_next_parts(int, text[]), public.raptor_secret_ok(text) from public, anon, authenticated;
grant execute on function public.raptor_next_parts(int, text[]), public.raptor_secret_ok(text) to service_role;
revoke execute on function public.raptor_decide(text, numeric, boolean) from public, anon;
grant execute on function public.raptor_decide(text, numeric, boolean) to authenticated;

select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'raptor_check_secret', 'Lets the scheduled job call raptor-prices');
