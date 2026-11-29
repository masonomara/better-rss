CREATE OR REPLACE FUNCTION public.dismiss_import_report()
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  update private.import_queue set status = 'reported'
  where user_id = (select auth.uid()) and status in ('no_feed', 'failed');
$function$;

GRANT EXECUTE ON FUNCTION "public"."dismiss_import_report"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."dismiss_import_report"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."dismiss_import_report"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."dismiss_import_report"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."dismiss_import_report"() FROM PUBLIC, "anon";
