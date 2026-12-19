-- Dead-code and advisor cleanup from a full backend audit:
-- 1. is_tech() was defined and granted but never called anywhere (no RLS
--    policy, no RPC, no frontend .rpc() call) -- drop it.
-- 2. Four RLS policies called auth.uid() directly in their qual/check,
--    which Postgres re-evaluates per row; wrapping it as
--    (select auth.uid()) lets it evaluate once per statement instead.
--    Same behavior, cheaper on large tables.

drop function public.is_tech();

drop policy "dealer_users_self" on public.dealer_users;
create policy "dealer_users_self" on public.dealer_users
  for select using (id = (select auth.uid()));

drop policy "staff can submit feedback" on public.feedback;
create policy "staff can submit feedback" on public.feedback
  for insert with check (is_staff() and reported_by = (select auth.uid()));

drop policy "push_subscriptions_own" on public.push_subscriptions;
create policy "push_subscriptions_own" on public.push_subscriptions
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy "staff can log done items" on public.todo_done_log;
create policy "staff can log done items" on public.todo_done_log
  for insert with check (is_staff() and created_by = (select auth.uid()));
