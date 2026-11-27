CREATE OR REPLACE FUNCTION public.explore_topics ()
  RETURNS TABLE (
    id   uuid,
    slug text,
    name text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select v.id, v.slug, v.name from private.visible_topics v
  order by v.followers desc, v.feeds desc, v.name
  limit 60;
$function$;

REVOKE ALL ON FUNCTION "public"."explore_topics"() FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."explore_topics"() TO "authenticated";
