CREATE OR REPLACE FUNCTION public.request_refresh()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_count int;
begin
  if auth.uid() is null then return 0; end if;

  insert into private.refresh_requests as r (user_id, requested_at) values (auth.uid(), now())
  on conflict (user_id) do update set requested_at = now()
  where r.requested_at < now() - interval '5 minutes';
  if not found then return 0; end if;

  update public.feeds f set next_fetch_at = now()
  where f.id in (select w.feed_id from public.follows w where w.user_id = auth.uid())
    and f.merged_into is null
    and f.next_fetch_at > now()
    and coalesce(f.last_fetched_at, '-infinity') < now() - interval '10 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."request_refresh"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."request_refresh"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."request_refresh"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."request_refresh"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."request_refresh"() FROM PUBLIC, "anon";
