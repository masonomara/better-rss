CREATE OR REPLACE FUNCTION public.explore_random (
  p_limit integer DEFAULT 20
)
  RETURNS TABLE (
    id          uuid,
    title       text,
    section     text,
    description text,
    image_url   text,
    kind        public.feed_kind
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by md5(e.id::text || coalesce((select auth.uid())::text, '') || current_date::text)
  limit least(p_limit, 50);
$function$;

GRANT EXECUTE ON FUNCTION "public"."explore_random"(integer) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."explore_random"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."explore_random"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."explore_random"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."explore_random"(integer) FROM PUBLIC, "anon";
