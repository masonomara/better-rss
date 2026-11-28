CREATE OR REPLACE FUNCTION public.get_import_status()
  RETURNS TABLE (
    queued     integer,
    followed   integer,
    no_feed    integer,
    failed     integer,
    unresolved text[]
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select count(*) filter (where status = 'queued')::int,
         count(*) filter (where status = 'followed')::int,
         count(*) filter (where status = 'no_feed')::int,
         count(*) filter (where status = 'failed')::int,
         coalesce(array_agg(url order by url) filter (where status in ('no_feed', 'failed')), '{}')
  from private.import_queue
  where user_id = (select auth.uid());
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_import_status"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_import_status"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_import_status"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_import_status"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_import_status"() FROM PUBLIC, "anon";
