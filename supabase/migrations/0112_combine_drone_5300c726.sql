-- R-1033 was typed with the short serial of the same REDAIR drone as R-1009.
do $$
begin
  update public.tickets set serial = '5300C726' where id = 'R-1033' and lower(trim(serial)) = 'c726';
  if not found then raise exception 'R-1033 changed since it was checked'; end if;
end $$;
