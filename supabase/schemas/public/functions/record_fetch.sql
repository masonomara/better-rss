CREATE OR REPLACE FUNCTION public.record_fetch (
  p_feed_id uuid,
  p_update  jsonb
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  update public.feeds set
    last_fetched_at    = now(),
    last_success_at    = case when (p_update->>'success')::boolean then now() else last_success_at end,
    last_status        = (p_update->>'last_status')::int,
    last_error         = p_update->>'last_error',
    fetch_interval_s   = (p_update->>'fetch_interval_s')::int,
    next_fetch_at      = (p_update->>'next_fetch_at')::timestamptz,
    consecutive_errors = (p_update->>'consecutive_errors')::int,
    gone_since         = (p_update->>'gone_since')::timestamptz,
    fetch_ms_avg       = (p_update->>'fetch_ms_avg')::int,
    health             = (p_update->>'health')::public.feed_health,
    redirect_url       = p_update->>'redirect_url',
    redirect_hits      = (p_update->>'redirect_hits')::int
  where id = p_feed_id;
$function$;

GRANT EXECUTE ON FUNCTION "public"."record_fetch"(uuid, jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_fetch"(uuid, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_fetch"(uuid, jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."record_fetch"(uuid, jsonb) FROM PUBLIC, "anon", "authenticated";
