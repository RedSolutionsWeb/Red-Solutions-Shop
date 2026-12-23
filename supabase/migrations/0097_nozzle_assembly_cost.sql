-- The rear nozzle assembly carried the gasket's $4.73 cost; QuickBooks has $299.25.
do $$
declare n int;
begin
  perform set_config('shop.receiving_cost', 'on', true);
  update public.parts set cost = 299.25 where sku = '758-000012' and cost = 4.73;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 cost, got %', n; end if;
  perform set_config('shop.receiving_cost', '', true);
end $$;
