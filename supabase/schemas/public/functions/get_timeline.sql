CREATE OR REPLACE FUNCTION public.get_timeline (
  p_before_sort_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id      bigint                   DEFAULT NULL::bigint,
  p_limit          integer                  DEFAULT 50,
  p_tag_id         uuid                     DEFAULT NULL::uuid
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
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  with mine as (
    select w.feed_id from public.follows w
    where w.user_id = (select auth.uid())
      and (p_tag_id is null or exists (
        select 1 from public.feed_tags t
        where t.tag_id = p_tag_id and t.feed_id = w.feed_id and t.user_id = (select auth.uid())))
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where p_tag_id is null and f.starter and f.merged_into is null
      and not exists (select 1 from public.follows w where w.user_id = (select auth.uid()))
  ), page as (
    select i.id, i.sort_at
    from sources s
    cross join lateral (
      select it.id, it.sort_at from public.items it
      where it.feed_id = s.feed_id
        and (p_before_sort_at is null or (it.sort_at, it.id) < (p_before_sort_at, p_before_id))
      order by it.sort_at desc, it.id desc
      limit least(p_limit, 100)
    ) i
    order by i.sort_at desc, i.id desc
    limit least(p_limit, 100)
  )
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_timeline"(timestamp WITH time zone, bigint, integer, uuid) TO "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_timeline"(timestamp WITH time zone, bigint, integer, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_timeline"(timestamp WITH time zone, bigint, integer, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_timeline"(timestamp WITH time zone, bigint, integer, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_timeline"(timestamp WITH time zone, bigint, integer, uuid) TO "postgres";
