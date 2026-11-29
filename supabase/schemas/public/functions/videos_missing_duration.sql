CREATE OR REPLACE FUNCTION public.videos_missing_duration (
  p_limit integer DEFAULT 50
)
  RETURNS TABLE (
    id  bigint,
    url text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select i.id, i.url from public.items i join public.feeds f on f.id = i.feed_id
  where f.kind = 'video' and i.duration_s is null and i.url is not null
    and i.first_seen_at > now() - interval '7 days'
  order by i.first_seen_at desc
  limit least(p_limit, 50);
$function$;

GRANT EXECUTE ON FUNCTION "public"."videos_missing_duration"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."videos_missing_duration"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."videos_missing_duration"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."videos_missing_duration"(integer) FROM PUBLIC, "anon", "authenticated";
