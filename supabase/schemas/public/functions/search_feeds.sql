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

GRANT EXECUTE ON FUNCTION "public"."search_feeds"(text, integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."search_feeds"(text, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."search_feeds"(text, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."search_feeds"(text, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."search_feeds"(text, integer) FROM PUBLIC, "anon";
