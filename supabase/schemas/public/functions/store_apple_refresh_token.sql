CREATE OR REPLACE FUNCTION public.store_apple_refresh_token (
  p_user_id uuid,
  p_token   text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
  perform vault.create_secret(p_token, 'apple_refresh:' || p_user_id);
end $function$;

GRANT EXECUTE ON FUNCTION "public"."store_apple_refresh_token"(uuid, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."store_apple_refresh_token"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."store_apple_refresh_token"(uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."store_apple_refresh_token"(uuid, text) FROM PUBLIC, "anon", "authenticated";
