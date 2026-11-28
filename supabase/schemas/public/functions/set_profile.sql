CREATE OR REPLACE FUNCTION public.set_profile (
  p_username text,
  p_nickname text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_name text := lower(trim(p_username));
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'sign up before choosing a username' using errcode = '42501';
  end if;
  if v_name !~ '^[a-z0-9_]{3,20}$' or v_name = any (array[
       'admin', 'administrator', 'support', 'help', 'betterrss', 'better_rss', 'root', 'null',
       'undefined', 'api', 'www', 'about', 'privacy', 'terms', 'contact', 'delete', 'rss']) then
    raise exception 'invalid username' using errcode = '22023';
  end if;
  insert into public.profiles (user_id, username, nickname)
  values (auth.uid(), v_name, nullif(trim(p_nickname), ''))
  on conflict (user_id) do update set username = excluded.username, nickname = excluded.nickname;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."set_profile"(text, text) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_profile"(text, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_profile"(text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_profile"(text, text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_profile"(text, text) FROM PUBLIC, "anon";
