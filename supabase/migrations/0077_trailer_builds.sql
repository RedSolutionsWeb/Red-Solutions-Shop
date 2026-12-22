-- Building a finished trailer: a bare trailer, a flight deck, tanks, pump and so
-- on (from different suppliers) come out of stock and one finished trailer goes
-- in, carrying what it cost. The customer only ever sees the finished trailer.
create table public.trailer_models (
  id bigint generated always as identity primary key,
  sku text not null unique references public.parts(sku) on update cascade,
  description text not null default '',            -- "what's included", copied onto quotes
  extra_cost numeric(12,2) not null default 0 check (extra_cost >= 0),   -- hose, fittings, lights
  labor_cost numeric(12,2) not null default 0 check (labor_cost >= 0),
  created_at timestamptz not null default now()
);
create table public.trailer_model_lines (
  model_id bigint not null references public.trailer_models(id) on delete cascade,
  sku text not null references public.parts(sku) on update cascade,
  qty integer not null default 1 check (qty > 0),
  sort integer not null default 0,
  primary key (model_id, sku)
);
create table public.trailer_builds (
  id bigint generated always as identity primary key,
  model_id bigint references public.trailer_models(id) on delete set null,
  sku text not null references public.parts(sku) on update cascade,
  name text not null,
  lines jsonb not null,                             -- [{sku, name, qty, unit_cost}] as built
  extra_cost numeric(12,2) not null,
  labor_cost numeric(12,2) not null,
  other_cost numeric(12,2) not null default 0,      -- this trailer only: electrical etc.
  unit_cost numeric(12,2) not null,
  vin text,
  notes text,
  built_by uuid references public.profiles(id) default auth.uid(),
  built_at timestamptz not null default now(),
  undone_by uuid references public.profiles(id),
  undone_at timestamptz
);

-- Base tables hold costs: managers only. Techs go through the views below.
alter table public.trailer_models enable row level security;
alter table public.trailer_model_lines enable row level security;
alter table public.trailer_builds enable row level security;
create policy trailer_models_mgr on public.trailer_models for all using (public.is_manager()) with check (public.is_manager());
create policy trailer_model_lines_mgr on public.trailer_model_lines for all using (public.is_manager()) with check (public.is_manager());
create policy trailer_builds_mgr on public.trailer_builds for select using (public.is_manager());
revoke all on public.trailer_models, public.trailer_model_lines, public.trailer_builds from anon, authenticated;
grant select, insert, update, delete on public.trailer_models, public.trailer_model_lines to authenticated;
grant select on public.trailer_builds to authenticated;

create view public.trailer_models_view with (security_invoker = false) as
select m.id, m.sku, p.name, p.qty_on_hand, m.description,
       case when public.is_manager() then m.extra_cost end as extra_cost,
       case when public.is_manager() then m.labor_cost end as labor_cost,
       coalesce((select jsonb_agg(jsonb_build_object('sku', c.sku, 'name', c.name, 'qty', l.qty) order by l.sort, c.name)
                   from public.trailer_model_lines l join public.parts c on c.sku = l.sku where l.model_id = m.id), '[]'::jsonb) as lines
  from public.trailer_models m join public.parts p on p.sku = m.sku
 where public.is_staff() and p.is_active;

create view public.trailer_builds_view with (security_invoker = false) as
select b.id, b.sku, b.name, b.vin, b.notes, b.built_at, b.undone_at, w.name as built_by_name,
       (select jsonb_agg(l - 'unit_cost') from jsonb_array_elements(b.lines) l) as lines,
       case when public.is_manager() then b.unit_cost end as unit_cost
  from public.trailer_builds b left join public.profiles w on w.id = b.built_by
 where public.is_staff();
revoke all on public.trailer_models_view, public.trailer_builds_view from anon, authenticated;
grant select on public.trailer_models_view, public.trailer_builds_view to authenticated;

-- p_lines: [{"sku": text, "qty": int}] actually used on this trailer
create function public.build_trailer(p_model_id bigint, p_lines jsonb, p_vin text default null, p_notes text default null, p_other_cost numeric default 0)
  returns bigint language plpgsql security definer set search_path = public as $$
declare
  m record; f record; r record; c record;
  v_lines jsonb := '[]'::jsonb; v_cost numeric := 0; v_id bigint;
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  if coalesce(p_other_cost, 0) < 0 then raise exception 'The extra cost can''t be negative'; end if;
  if coalesce(p_other_cost, 0) > 0 and not public.is_manager() then raise exception 'Only owner or sales can enter costs'; end if;
  select * into m from public.trailer_models where id = p_model_id;
  if not found then raise exception 'unknown trailer'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Pick the parts that went on the trailer'; end if;

  for r in select l->>'sku' as sku, sum((l->>'qty')::integer)::integer as qty, bool_and((l->>'qty')::integer > 0) as ok
             from jsonb_array_elements(p_lines) l group by 1 order by 1 loop
    if not coalesce(r.ok, false) then raise exception 'Quantities must be 1 or more'; end if;
    if r.sku = m.sku then raise exception 'A trailer can''t be built out of itself'; end if;
    update public.parts set qty_on_hand = qty_on_hand - r.qty, updated_at = now()
     where sku = r.sku returning name, cost into c;
    if not found then raise exception 'unknown part %', r.sku; end if;
    v_cost := v_cost + r.qty * c.cost;
    v_lines := v_lines || jsonb_build_object('sku', r.sku, 'name', c.name, 'qty', r.qty, 'unit_cost', c.cost);
  end loop;
  v_cost := round(v_cost + m.extra_cost + m.labor_cost + coalesce(p_other_cost, 0), 2);

  select * into f from public.parts where sku = m.sku for update;
  perform set_config('shop.receiving_cost', 'on', true);
  update public.parts
     set qty_on_hand = f.qty_on_hand + 1,
         cost = case when f.qty_on_hand > 0 and f.cost > 0 then round((f.qty_on_hand * f.cost + v_cost) / (f.qty_on_hand + 1), 2) else v_cost end,
         updated_at = now()
   where sku = m.sku;
  perform set_config('shop.receiving_cost', '', true);

  insert into public.trailer_builds (model_id, sku, name, lines, extra_cost, labor_cost, other_cost, unit_cost, vin, notes)
  values (m.id, m.sku, f.name, v_lines, m.extra_cost, m.labor_cost, coalesce(p_other_cost, 0), v_cost, nullif(trim(p_vin), ''), nullif(trim(p_notes), ''))
  returning id into v_id;
  return v_id;
end $$;

create function public.undo_trailer_build(p_build_id bigint) returns void
  language plpgsql security definer set search_path = public as $$
declare b record; r record;
begin
  if not public.is_manager() then raise exception 'Only owner or sales can undo a build'; end if;
  select * into b from public.trailer_builds where id = p_build_id for update;
  if not found then raise exception 'unknown build'; end if;
  if b.undone_at is not null then raise exception 'That build was already undone'; end if;
  if (select qty_on_hand from public.parts where sku = b.sku) < 1 then
    raise exception 'That trailer isn''t in stock any more, so its build can''t be undone';
  end if;
  update public.parts set qty_on_hand = qty_on_hand - 1, updated_at = now() where sku = b.sku;
  for r in select l->>'sku' as sku, (l->>'qty')::integer as qty from jsonb_array_elements(b.lines) l loop
    update public.parts set qty_on_hand = qty_on_hand + r.qty, updated_at = now() where sku = r.sku;
  end loop;
  update public.trailer_builds set undone_at = now(), undone_by = auth.uid() where id = b.id;
end $$;
revoke all on function public.build_trailer(bigint, jsonb, text, text, numeric), public.undo_trailer_build(bigint) from public, anon;
grant execute on function public.build_trailer(bigint, jsonb, text, text, numeric), public.undo_trailer_build(bigint) to authenticated;

-- Tanks (no costs yet) and the three finished trailers. price_per_sale: billing one at $0 is refused.
insert into public.parts (sku, name, category, fits, qty_on_hand, cost, price, price_per_sale, qbo_item_name) values
  ('TANK-1350-CONE', '1,350 gal Cone Tank with Stand', 'Plumbing', '{All}', 0, 0, 0, true, 'Tanks, Fittings:1350 Cone Bottom Tank W Stand'),
  ('TANK-345-BATCH', '345 gal Batch Tank', 'Plumbing', '{All}', 0, 0, 0, true, null),
  ('INDUCTOR-35', '35 gal Inductor', 'Plumbing', '{All}', 0, 0, 0, true, null),
  ('RSDE26-8K-BP', 'RS Trailers Drone Edition, 8K Bumper Pull, Spray Ready', 'Drone Trailer', '{All}', 0, 0, 0, true, null),
  ('RSDE28-8K-GN', 'RS Trailers Drone Edition, 8K Gooseneck, Spray Ready', 'Drone Trailer', '{All}', 0, 0, 0, true, null),
  ('RSDE28-10K-GN', 'RS Trailers Drone Edition, 10K Gooseneck, Spray Ready', 'Drone Trailer', '{All}', 0, 0, 0, true, null);

insert into public.trailer_models (sku, description)
select v.sku, v.lead || ' steel floor, 32 ft drone top deck. Includes 1,350 gal cone tank with stand, 345 gal batch tank, 35 gal inductor, pump without suction, hose and fittings, lights, labor and lock-down kit. Electrical not included.'
from (values
  ('RSDE26-8K-BP', '26 ft deckover trailer, 8K axles,'),
  ('RSDE28-8K-GN', '28 ft deckover trailer, 8K axles,'),
  ('RSDE28-10K-GN', '28 ft deckover trailer, tandem 10K axles,')) as v(sku, lead);

insert into public.trailer_model_lines (model_id, sku, qty, sort)
select m.id, v.sku, v.qty, v.sort from public.trailer_models m
join (values
  ('RSDE26-8K-BP', 'BPDO26-16 STDK', 1, 1), ('RSDE28-8K-GN', 'GNDO28-16 STDK', 1, 1), ('RSDE28-10K-GN', 'GNDO28-20 STDK', 1, 1),
  (null, 'FD-32', 1, 2), (null, 'TANK-1350-CONE', 1, 3), (null, 'TANK-345-BATCH', 1, 4), (null, 'INDUCTOR-35', 1, 5), (null, 'TMP-553', 1, 6),
  (null, 'QBO-656', 2, 7), (null, 'QBO-657', 2, 8), (null, 'QBO-658', 1, 9)
) as v(model_sku, sku, qty, sort) on v.model_sku is null or v.model_sku = m.sku;

-- Electrical varies by customer: the salesman's amount is folded into the
-- trailer's one price. Kept here too so it can be changed later.
alter table public.quote_lines add column electrical numeric not null default 0 check (electrical >= 0);

-- Electrical alone must not pass for a trailer price.
create function public.require_typed_quote_price() returns trigger
  language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select l.description into v_name from public.quote_lines l join public.parts p on p.sku = l.sku
   where l.quote_id = new.id and p.price_per_sale and l.unit_price - l.electrical <= 0 limit 1;
  if v_name is not null then raise exception 'Type in a price for "%" first', v_name; end if;
  return new;
end $$;
revoke all on function public.require_typed_quote_price() from public, anon, authenticated;
create trigger require_typed_quote_price before update of status on public.quotes
  for each row when (new.status = 'approved' and old.status is distinct from 'approved') execute function public.require_typed_quote_price();
