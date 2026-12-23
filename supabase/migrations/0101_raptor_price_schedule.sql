-- Sunday night, 11 PM to 3 AM Central (Monday 05:00-08:55 UTC): 15 parts every
-- five minutes until every part has been checked. Later calls find nothing due.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.start_raptor_check(p_skus text[] default null) returns bigint
language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://nhhzcuwumpyopdatmpcz.supabase.co/functions/v1/raptor-prices',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-check-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'raptor_check_secret')),
    body := case when p_skus is null then '{}'::jsonb else jsonb_build_object('skus', p_skus) end)
$$;
revoke execute on function public.start_raptor_check(text[]) from public, anon, authenticated;

select cron.schedule('raptor-price-check', '*/5 5-8 * * 1', 'select public.start_raptor_check()');
