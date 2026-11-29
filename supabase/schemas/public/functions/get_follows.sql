CREATE OR REPLACE FUNCTION public.get_follows()
  RETURNS TABLE (
    id          uuid,
    title       text,
    section     text,
    image_url   text,
    kind        public.feed_kind,
    health      public.feed_health,
    followed_at timestamp with time zone,
    url         text,
    site_url    text
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at, f.url, f.site_url
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_follows"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_follows"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_follows"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_follows"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_follows"() FROM PUBLIC, "anon";
