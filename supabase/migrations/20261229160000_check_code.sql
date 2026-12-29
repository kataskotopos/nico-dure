-- La usa la función "entrar" antes de crear el usuario de un teléfono. Solo el servidor puede llamarla.
create function public.check_code(p_code text) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.invites where code = upper(regexp_replace(p_code, '[^0-9A-Za-z]', '', 'g'))) $$;
revoke all on function public.check_code(text) from public, anon, authenticated;
grant execute on function public.check_code(text) to service_role;
