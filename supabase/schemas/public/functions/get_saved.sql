CREATE OR REPLACE FUNCTION public.get_saved (
  p_list text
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
    saved_at       timestamp with time zone,
    collection_id  uuid,
    duration_s     integer
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at, s.collection_id,
         c.duration_s
  from (
    select item_id, created_at, collection_id from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at, null::uuid from public.likes
    where p_list = 'likes' and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_saved"(text) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_saved"(text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_saved"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_saved"(text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_saved"(text) FROM PUBLIC, "anon";
