-- Sunday night, 11 PM to 3 AM Central (Monday 05:00-08:55 UTC): 15 parts every
-- five minutes until every part has been checked. Later calls find nothing due.
create extension if not exists pg_cron;
select cron.schedule('raptor-price-check', '*/5 5-8 * * 1', 'select public.start_raptor_check()');
