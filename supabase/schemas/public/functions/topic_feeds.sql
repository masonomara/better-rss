CREATE OR REPLACE FUNCTION public.topic_feeds (
  p_topic_id uuid,
  p_limit    integer DEFAULT 30,
  p_offset   integer DEFAULT 0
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
  from private.feed_topic_weights w
  join private.explore_feeds e on e.id = w.feed_id
  join public.feeds_public p on p.id = w.feed_id
  where w.topic_id = p_topic_id and w.weight >= 0.3
  order by e.followers desc, w.weight desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$function$;

GRANT EXECUTE ON FUNCTION "public"."topic_feeds"(uuid, integer, integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."topic_feeds"(uuid, integer, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."topic_feeds"(uuid, integer, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."topic_feeds"(uuid, integer, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."topic_feeds"(uuid, integer, integer) FROM PUBLIC, "anon";
