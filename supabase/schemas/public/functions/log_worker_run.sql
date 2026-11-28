CREATE OR REPLACE FUNCTION public.log_worker_run (
  p_run jsonb
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms, bytes)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int, coalesce((p_run->>'bytes')::bigint, 0));
$function$;

GRANT EXECUTE ON FUNCTION "public"."log_worker_run"(jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."log_worker_run"(jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."log_worker_run"(jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."log_worker_run"(jsonb) FROM PUBLIC, "anon", "authenticated";
