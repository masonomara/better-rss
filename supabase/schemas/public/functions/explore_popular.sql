CREATE OR REPLACE FUNCTION public.explore_popular (
  p_limit  integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
  RETURNS TABLE (
    id          uuid,
    title       text,
    section     text,
    description text,
    image_url   text,
    kind        public.feed_kind
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by e.followers desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$function$;

GRANT EXECUTE ON FUNCTION "public"."explore_popular"(integer, integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."explore_popular"(integer, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."explore_popular"(integer, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."explore_popular"(integer, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."explore_popular"(integer, integer) FROM PUBLIC, "anon";
