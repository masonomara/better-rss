CREATE OR REPLACE FUNCTION public.create_merge_token()
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_token uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is not true then
    raise exception 'only a guest can create a merge token' using errcode = '42501';
  end if;
  delete from private.merge_tokens where guest_id = auth.uid() or expires_at < now();
  insert into private.merge_tokens (guest_id) values (auth.uid()) returning token into v_token;
  return v_token;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."create_merge_token"() TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."create_merge_token"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_merge_token"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_merge_token"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."create_merge_token"() FROM PUBLIC, "anon";
