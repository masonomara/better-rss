CREATE OR REPLACE FUNCTION public.set_reading_position (
  p_timeline text,
  p_sort_at  timestamp with time zone,
  p_item_id  bigint
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id)
  values ((select auth.uid()), p_timeline, p_sort_at, p_item_id)
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
$function$;

GRANT EXECUTE ON FUNCTION "public"."set_reading_position"(text, timestamp WITH time zone, bigint) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_reading_position"(text, timestamp WITH time zone, bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_reading_position"(text, timestamp WITH time zone, bigint) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_reading_position"(text, timestamp WITH time zone, bigint) TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_reading_position"(text, timestamp WITH time zone, bigint) FROM PUBLIC, "anon";
