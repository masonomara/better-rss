CREATE OR REPLACE FUNCTION public.allow_discover (
  p_user_id uuid,
  p_ip      inet
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from private.discover_log where at < now() - interval '1 day';
  if (select count(*) from private.discover_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.discover_log
      where ip = p_ip and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  insert into private.discover_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."allow_discover"(uuid, inet) TO "service_role";

REVOKE ALL ON FUNCTION "public"."allow_discover"(uuid, inet) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."allow_discover"(uuid, inet) TO "postgres";

REVOKE ALL ON FUNCTION "public"."allow_discover"(uuid, inet) FROM PUBLIC, "anon", "authenticated";
