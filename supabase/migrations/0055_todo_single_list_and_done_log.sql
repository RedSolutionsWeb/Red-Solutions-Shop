-- Replace the per-item checklist with what was actually wanted: one
-- shared block of text that the owner posts/edits as a whole (so
-- formatting/structure stays exactly as typed), plus a separate feed
-- where any staff member types in what they got done.

drop table public.todos;

create table public.todo_list (
  id boolean primary key default true check (id),
  text text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.todo_list (id, text) values (true, '');

alter table public.todo_list enable row level security;

create policy "staff can view todo list" on public.todo_list
  for select using (is_staff());

create policy "owner can edit todo list" on public.todo_list
  for update using (is_owner()) with check (is_owner());

revoke all on public.todo_list from public;
grant select, update on public.todo_list to authenticated;

create table public.todo_done_log (
  id bigint generated always as identity primary key,
  text text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.todo_done_log enable row level security;

create policy "staff can view done log" on public.todo_done_log
  for select using (is_staff());

create policy "staff can log done items" on public.todo_done_log
  for insert with check (is_staff() and created_by = auth.uid());

create policy "owner can delete done log entries" on public.todo_done_log
  for delete using (is_owner());

revoke all on public.todo_done_log from public;
grant select, insert, delete on public.todo_done_log to authenticated;
