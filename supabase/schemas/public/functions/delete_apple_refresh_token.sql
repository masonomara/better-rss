CREATE OR REPLACE FUNCTION public.delete_apple_refresh_token (
  p_user_id uuid
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
$function$;

REVOKE ALL ON FUNCTION "public"."delete_apple_refresh_token"(uuid) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."delete_apple_refresh_token"(uuid) TO "service_role";
