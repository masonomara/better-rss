CREATE OR REPLACE FUNCTION public.search_topics (
  p_query text,
  p_limit integer DEFAULT 5
)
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
  select v.id, v.slug, v.name
  from private.visible_topics v
  where char_length(trim(p_query)) >= 2
    and (strpos(lower(v.name), lower(trim(p_query))) > 0
         or extensions.similarity(lower(v.name), lower(trim(p_query))) > 0.3)
  order by extensions.similarity(lower(v.name), lower(trim(p_query))) desc, v.followers desc
  limit least(p_limit, 20);
$function$;

GRANT EXECUTE ON FUNCTION "public"."search_topics"(text, integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."search_topics"(text, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."search_topics"(text, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."search_topics"(text, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."search_topics"(text, integer) FROM PUBLIC, "anon";
