create function public.read_apple_refresh_token(p_user_id uuid)
returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'apple_refresh:' || p_user_id
$$;

revoke execute on function public.read_apple_refresh_token(uuid) from public, anon, authenticated;
grant execute on function public.read_apple_refresh_token(uuid) to service_role;
