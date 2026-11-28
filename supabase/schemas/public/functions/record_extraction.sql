CREATE OR REPLACE FUNCTION public.record_extraction (
  p_item_id bigint,
  p_result  jsonb
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into private.extractions as e (item_id, ok, html, words, link_density, score, ms, reason)
  values (p_item_id, (p_result->>'ok')::boolean, p_result->>'html',
          coalesce((p_result->>'words')::int, 0), coalesce((p_result->>'link_density')::real, 1),
          coalesce((p_result->>'score')::real, 0), coalesce((p_result->>'ms')::int, 0),
          p_result->>'reason')
  on conflict (item_id) do update set
    ok = excluded.ok, html = excluded.html, words = excluded.words,
    link_density = excluded.link_density, score = excluded.score, ms = excluded.ms,
    reason = excluded.reason, extracted_at = now();
$function$;

GRANT EXECUTE ON FUNCTION "public"."record_extraction"(bigint, jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_extraction"(bigint, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_extraction"(bigint, jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."record_extraction"(bigint, jsonb) FROM PUBLIC, "anon", "authenticated";
