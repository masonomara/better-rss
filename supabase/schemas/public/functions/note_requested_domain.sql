CREATE OR REPLACE FUNCTION public.note_requested_domain (
  p_domain text
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$function$;

GRANT EXECUTE ON FUNCTION "public"."note_requested_domain"(text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."note_requested_domain"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."note_requested_domain"(text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."note_requested_domain"(text) FROM PUBLIC, "anon", "authenticated";
