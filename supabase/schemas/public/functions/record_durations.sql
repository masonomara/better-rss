CREATE OR REPLACE FUNCTION public.record_durations (
  p_rows jsonb
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  update public.items i set duration_s = (r->>'duration_s')::int
  from jsonb_array_elements(p_rows) r
  where i.id = (r->>'id')::bigint and i.duration_s is null;
$function$;

GRANT EXECUTE ON FUNCTION "public"."record_durations"(jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_durations"(jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_durations"(jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."record_durations"(jsonb) FROM PUBLIC, "anon", "authenticated";
