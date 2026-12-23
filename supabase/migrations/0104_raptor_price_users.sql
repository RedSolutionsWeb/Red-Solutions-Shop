-- People besides the owner who can use the Raptor prices page, including
-- accepting a price. Austin asked for by Jackson, Dec 23 2026.
create table public.raptor_price_users (user_id uuid primary key references public.profiles(id) on delete cascade);
alter table public.raptor_price_users enable row level security;
revoke all on public.raptor_price_users from anon, authenticated;

create function public.can_use_raptor_prices() returns boolean
language sql stable security definer set search_path = public as $$
  select is_owner() or exists (select 1 from raptor_price_users where user_id = auth.uid())
$$;
revoke execute on function public.can_use_raptor_prices() from public, anon;
grant execute on function public.can_use_raptor_prices() to authenticated;

alter policy raptor_prices_owner on public.raptor_prices using (public.can_use_raptor_prices());
alter policy raptor_prices_owner on public.raptor_prices rename to raptor_prices_read;
alter policy raptor_check_state_owner on public.raptor_check_state using (public.can_use_raptor_prices());
alter policy raptor_check_state_owner on public.raptor_check_state rename to raptor_check_state_read;

create or replace function public.raptor_decide(p_sku text, p_raptor_price numeric, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_use_raptor_prices() then raise exception 'not authorized'; end if;
  perform 1 from raptor_prices where sku = p_sku and raptor_price = p_raptor_price for update;
  if not found then raise exception 'Raptor''s price for % has changed. Refresh the page and look again.', p_sku; end if;
  if p_accept then
    update parts set price = p_raptor_price, price_per_sale = false, updated_at = now() where sku = p_sku;
  else
    update raptor_prices set kept_price = p_raptor_price where sku = p_sku;
  end if;
end $$;

insert into public.raptor_price_users select id from public.profiles where name = 'Austin Lueth';
