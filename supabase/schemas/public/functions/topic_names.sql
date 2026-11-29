CREATE OR REPLACE FUNCTION public.topic_names()
  RETURNS TABLE (
    slug text,
    name text
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select slug, name from public.topics where status in ('active', 'proposed') order by name;
$function$;

GRANT EXECUTE ON FUNCTION "public"."topic_names"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."topic_names"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."topic_names"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."topic_names"() FROM PUBLIC, "anon", "authenticated";
