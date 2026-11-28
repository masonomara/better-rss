CREATE OR REPLACE FUNCTION public.get_tags()
  RETURNS TABLE (
    id       uuid,
    name     text,
    feed_ids uuid[]
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select t.id, t.name, coalesce(array_agg(ft.feed_id) filter (where ft.feed_id is not null), '{}')
  from public.tags t
  left join public.feed_tags ft on ft.tag_id = t.id
  where t.user_id = (select auth.uid())
  group by t.id
  order by lower(t.name);
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_tags"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_tags"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_tags"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_tags"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_tags"() FROM PUBLIC, "anon";
