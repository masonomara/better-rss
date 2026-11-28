CREATE OR REPLACE FUNCTION public.prune_guests()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_count int;
begin
  delete from auth.users u
  where u.is_anonymous
    and u.created_at < now() - interval '365 days'
    and not exists (select 1 from public.follows w where w.user_id = u.id)
    and not exists (select 1 from public.bookmarks b where b.user_id = u.id)
    and not exists (select 1 from public.likes l where l.user_id = u.id)
    and not exists (select 1 from auth.sessions s where s.user_id = u.id
                    and greatest(s.updated_at, s.refreshed_at::timestamptz) > now() - interval '365 days');
  get diagnostics v_count = row_count;
  return v_count;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."prune_guests"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."prune_guests"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."prune_guests"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."prune_guests"() FROM PUBLIC, "anon", "authenticated";
