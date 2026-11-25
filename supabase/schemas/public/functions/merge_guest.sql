CREATE OR REPLACE FUNCTION public.merge_guest (
  p_token uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_guest uuid;
  v_moved int;
  v_rows  int;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'sign in before merging' using errcode = '42501';
  end if;

  delete from private.merge_tokens
  where token = p_token and expires_at > now()
  returning guest_id into v_guest;
  if v_guest is null then
    raise exception 'invalid or expired merge token' using errcode = '22023';
  end if;
  if v_guest = auth.uid() then
    return jsonb_build_object('moved', 0);
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select auth.uid(), feed_id, created_at from public.follows where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_moved = row_count;

  insert into public.bookmarks (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.bookmarks where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.favorites (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.favorites where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $function$;

GRANT EXECUTE ON FUNCTION "public"."merge_guest"(uuid) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."merge_guest"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."merge_guest"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."merge_guest"(uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."merge_guest"(uuid) FROM PUBLIC, "anon";
