CREATE OR REPLACE FUNCTION public.worker_status (
  p_days integer DEFAULT 1
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'minutes',   p_days * 1440,
    'runs',      (select count(*) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'fetched',   (select coalesce(sum(fetched), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'unchanged', (select coalesce(sum(unchanged), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'failed',    (select coalesce(sum(failed), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'throttled', (select coalesce(sum(throttled), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'errors',    (select coalesce(sum(errors), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'max_ms',    (select coalesce(max(ms), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'bytes',     (select coalesce(sum(bytes), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'feeds',     (select count(*) from public.feeds f
                  where f.merged_into is null
                    and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))),
    'overdue',   (select count(*) from public.feeds f
                  where f.merged_into is null
                    and exists (select 1 from public.follows w where w.feed_id = f.id)
                    and f.next_fetch_at < now() - make_interval(secs => f.fetch_interval_s)),
    'items',     (select count(*) from public.items),
    'items_bytes', pg_total_relation_size('public.items'::regclass),
    'extractions', (select count(*) from private.extractions where extracted_at > now() - make_interval(days => p_days)),
    'extract_failed', (select count(*) from private.extractions where not ok and extracted_at > now() - make_interval(days => p_days)),
    'extract_p95_ms', (select coalesce(percentile_disc(0.95) within group (order by ms), 0) from private.extractions
                       where ok and extracted_at > now() - make_interval(days => p_days)),
    'health',    coalesce((select jsonb_object_agg(health, n) from
                    (select health, count(*) n from public.feeds where merged_into is null group by health) h), '{}'::jsonb)
  );
$function$;

GRANT EXECUTE ON FUNCTION "public"."worker_status"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."worker_status"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."worker_status"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."worker_status"(integer) FROM PUBLIC, "anon", "authenticated";
