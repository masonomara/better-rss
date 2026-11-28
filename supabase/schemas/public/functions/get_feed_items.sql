CREATE OR REPLACE FUNCTION public.get_feed_items (
  p_feed_id        uuid,
  p_before_sort_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id      bigint                   DEFAULT NULL::bigint,
  p_limit          integer                  DEFAULT 50
)
  RETURNS TABLE (
    id             bigint,
    feed_id        uuid,
    url            text,
    title          text,
    summary        text,
    image_url      text,
    published_at   timestamp with time zone,
    sort_at        timestamp with time zone,
    reader_ready   boolean,
    feed_title     text,
    feed_image_url text,
    feed_kind      public.feed_kind,
    duration_s     integer
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_feed_items"(uuid, timestamp WITH time zone, bigint, integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_feed_items"(uuid, timestamp WITH time zone, bigint, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_feed_items"(uuid, timestamp WITH time zone, bigint, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_feed_items"(uuid, timestamp WITH time zone, bigint, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_feed_items"(uuid, timestamp WITH time zone, bigint, integer) FROM PUBLIC, "anon";
