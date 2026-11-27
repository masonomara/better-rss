CREATE OR REPLACE FUNCTION public.claim_due_feeds (
  p_limit         integer,
  p_lease_seconds integer DEFAULT 300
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
  SET search_path TO ''
  AS $function$
  with due as (
    select f.id
    from public.feeds f
    where f.next_fetch_at <= now()
      and f.merged_into is null
      and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))
    order by f.next_fetch_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f
  set next_fetch_at = now() + make_interval(secs => p_lease_seconds)
  from due
  where f.id = due.id
  returning f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
            f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
            f.redirect_url, f.redirect_hits,
            (select count(*) from public.follows w where w.feed_id = f.id);
$function$;

GRANT EXECUTE ON FUNCTION "public"."claim_due_feeds"(integer, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_due_feeds"(integer, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."claim_due_feeds"(integer, integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."claim_due_feeds"(integer, integer) FROM PUBLIC, "anon", "authenticated";
