CREATE OR REPLACE FUNCTION public.get_feed (
  p_feed_id uuid
)
  RETURNS TABLE (
    id              uuid,
    title           text,
    section         text,
    description     text,
    image_url       text,
    kind            public.feed_kind,
    site_url        text,
    health          public.feed_health,
    last_success_at timestamp with time zone
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind, p.site_url, p.health,
         p.last_success_at
  from public.feeds_public p
  where p.id = coalesce((select f.merged_into from public.feeds f where f.id = p_feed_id), p_feed_id);
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_feed"(uuid) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_feed"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_feed"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_feed"(uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_feed"(uuid) FROM PUBLIC, "anon";
