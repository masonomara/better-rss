CREATE OR REPLACE FUNCTION public.username_available (
  p_username text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)));
$function$;

GRANT EXECUTE ON FUNCTION "public"."username_available"(text) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."username_available"(text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."username_available"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."username_available"(text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."username_available"(text) FROM PUBLIC, "anon";
