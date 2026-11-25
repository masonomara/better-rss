SET local check_function_bodies = off;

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

CREATE OR REPLACE FUNCTION public.explore_random (
  p_limit integer DEFAULT 20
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
  order by md5(e.id::text || coalesce((select auth.uid())::text, '') || current_date::text)
  limit least(p_limit, 50);
$function$;

CREATE OR REPLACE FUNCTION public.explore_topics()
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

CREATE OR REPLACE FUNCTION public.get_feed (
  p_feed_id uuid
)
  RETURNS TABLE (
    id              uuid,
    title           text,
    section         text,
    description     text,
    image_url       text,
    kind            public.feed_kind,
    site_url        text,
    health          public.feed_health,
    last_success_at timestamp with time zone
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind, p.site_url, p.health,
         p.last_success_at
  from public.feeds_public p
  where p.id = coalesce((select f.merged_into from public.feeds f where f.id = p_feed_id), p_feed_id);
$function$;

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
    feed_kind      public.feed_kind
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$function$;

CREATE OR REPLACE FUNCTION public.search_feeds (
  p_query text,
  p_limit integer DEFAULT 20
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
  with q as (
    select lower(trim(p_query)) as text,
           websearch_to_tsquery('simple', p_query) || websearch_to_tsquery('english', p_query) as ts
  ), hits as (
    select f.id,
           ts_rank(f.search_doc, q.ts) * 2
             + extensions.similarity(lower(coalesce(f.title_override, f.title)), q.text)
             + case when starts_with(f.site_host, q.text) then 1 else 0 end
             + case when exists (
                 select 1 from private.feed_topic_weights w join public.topics t on t.id = w.topic_id
                 where w.feed_id = f.id and w.weight >= 0.5 and lower(t.name) = q.text) then 0.5 else 0 end
             as score
    from public.feeds f, q
    where char_length(q.text) >= 2
      and f.merged_into is null
      and (f.search_doc @@ q.ts
           or lower(coalesce(f.title_override, f.title)) operator(extensions.%) q.text
           or starts_with(f.site_host, q.text)
           or exists (select 1 from private.feed_topic_weights w join public.topics t on t.id = w.topic_id
                      where w.feed_id = f.id and w.weight >= 0.5 and lower(t.name) = q.text))
      and (exists (select 1 from private.explore_feeds e where e.id = f.id)
           or exists (select 1 from public.follows w
                      where w.feed_id = f.id and w.user_id = (select auth.uid())))
  )
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from hits h
  join public.feeds_public p on p.id = h.id
  left join private.feed_followers c on c.feed_id = h.id
  order by h.score desc, coalesce(c.followers, 0) desc, p.id
  limit least(p_limit, 50);
$function$;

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
