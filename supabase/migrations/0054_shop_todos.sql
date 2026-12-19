-- Shop to-do list: owner posts tasks, any staff member can see them and
-- check them off once done.

create table public.todos (
  id bigint generated always as identity primary key,
  text text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references public.profiles(id)
);

alter table public.todos enable row level security;

create policy "staff can view todos" on public.todos
  for select using (is_staff());

create policy "owner can post todos" on public.todos
  for insert with check (is_owner() and created_by = auth.uid());

create policy "staff can check off todos" on public.todos
  for update using (is_staff()) with check (is_staff());

create policy "owner can delete todos" on public.todos
  for delete using (is_owner());

revoke all on public.todos from public;
grant select, insert, update, delete on public.todos to authenticated;
