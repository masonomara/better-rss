CREATE OR REPLACE FUNCTION public.find_feed (
  p_url text
)
  RETURNS TABLE (
    id                 uuid,
    url                text,
    etag               text,
    last_modified      text,
    content_hash       text,
    last_fetched_at    timestamp with time zone,
    fetch_interval_s   integer,
    consecutive_errors integer,
    gone_since         timestamp with time zone,
    fetch_ms_avg       integer,
    redirect_url       text,
    redirect_hits      integer,
    followers          bigint
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
         f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
         f.redirect_url, f.redirect_hits,
         (select count(*) from public.follows w where w.feed_id = f.id)
  from public.feeds f
  where f.merged_into is null
    and (f.url = p_url
         or f.id = (select a.feed_id from public.feed_aliases a where a.url = p_url))
  order by f.url = p_url desc
  limit 1;
$function$;

GRANT EXECUTE ON FUNCTION "public"."find_feed"(text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."find_feed"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."find_feed"(text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."find_feed"(text) FROM PUBLIC, "anon", "authenticated";
