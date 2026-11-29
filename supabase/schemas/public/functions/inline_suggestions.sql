CREATE OR REPLACE FUNCTION public.inline_suggestions (
  p_limit integer DEFAULT 3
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
  with mine as (
    select feed_id from public.follows where user_id = (select auth.uid())
  ), best as (
    select distinct on (w.topic_id) p.id, p.title, p.section, p.description, p.image_url, p.kind, e.followers
    from private.feed_topic_weights w
    join private.visible_topics t on t.id = w.topic_id
    join private.explore_feeds e on e.id = w.feed_id
    join public.feeds_public p on p.id = w.feed_id
    where w.weight >= 0.5
      and (select count(*) from mine) < 3
      and w.feed_id not in (select feed_id from mine)
    order by w.topic_id, e.followers desc, p.id
  )
  select distinct on (b.followers, b.id) b.id, b.title, b.section, b.description, b.image_url, b.kind
  from best b
  order by b.followers desc, b.id
  limit least(p_limit, 3);
$function$;

GRANT EXECUTE ON FUNCTION "public"."inline_suggestions"(integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."inline_suggestions"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."inline_suggestions"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."inline_suggestions"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."inline_suggestions"(integer) FROM PUBLIC, "anon";
