CREATE OR REPLACE FUNCTION public.claim_untagged_feeds (
  p_limit integer
)
  RETURNS TABLE (
    id          uuid,
    url         text,
    site_host   text,
    kind        public.feed_kind,
    title       text,
    section     text,
    description text,
    categories  text[],
    item_titles text[]
  )
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  with due as (
    select f.id from public.feeds f
    where f.tagged_at is null and f.merged_into is null and f.last_success_at is not null
      and (f.tag_claimed_at is null or f.tag_claimed_at < now() - interval '15 minutes')
    order by f.explore_override desc nulls last, f.created_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f set tag_claimed_at = now()
  from due where f.id = due.id
  returning f.id, f.url, f.site_host, f.kind, coalesce(f.title_override, f.title), f.section,
            coalesce(f.description_override, f.description), f.categories,
            array(select i.title from public.items i
                  where i.feed_id = f.id and i.title <> ''
                  order by i.sort_at desc, i.id desc limit 10);
$function$;

GRANT EXECUTE ON FUNCTION "public"."claim_untagged_feeds"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_untagged_feeds"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."claim_untagged_feeds"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."claim_untagged_feeds"(integer) FROM PUBLIC, "anon", "authenticated";
