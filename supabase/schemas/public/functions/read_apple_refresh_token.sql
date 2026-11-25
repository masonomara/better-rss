CREATE OR REPLACE FUNCTION public.read_apple_refresh_token (
  p_user_id uuid
)
  RETURNS text
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select decrypted_secret from vault.decrypted_secrets where name = 'apple_refresh:' || p_user_id
$function$;

GRANT EXECUTE ON FUNCTION "public"."read_apple_refresh_token"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."read_apple_refresh_token"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."read_apple_refresh_token"(uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."read_apple_refresh_token"(uuid) FROM PUBLIC, "anon", "authenticated";
