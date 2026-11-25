CREATE OR REPLACE FUNCTION public.move_feed_url (
  p_feed_id uuid,
  p_new_url text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_old_url text;
  v_target  uuid;
begin
  select url into v_old_url from public.feeds where id = p_feed_id;
  select id into v_target from public.feeds
  where url = p_new_url and merged_into is null and id <> p_feed_id;

  if v_target is null then
    update public.feeds
    set url = p_new_url, redirect_url = null, redirect_hits = 0
    where id = p_feed_id;
    insert into public.feed_aliases (url, feed_id) values (v_old_url, p_feed_id)
    on conflict (url) do update set feed_id = excluded.feed_id;
    return p_feed_id;
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select user_id, v_target, created_at from public.follows where feed_id = p_feed_id
  on conflict do nothing;
  insert into public.feed_tags (user_id, feed_id, tag_id)
  select user_id, v_target, tag_id from public.feed_tags where feed_id = p_feed_id
  on conflict do nothing;
  delete from public.follows where feed_id = p_feed_id;

  update public.feed_aliases set feed_id = v_target where feed_id = p_feed_id;
  insert into public.feed_aliases (url, feed_id) values (v_old_url, v_target)
  on conflict (url) do update set feed_id = excluded.feed_id;

  update public.feeds t set starter = t.starter or s.starter
  from public.feeds s where t.id = v_target and s.id = p_feed_id;
  update public.feeds set merged_into = v_target, starter = false, redirect_url = null,
                          redirect_hits = 0
  where id = p_feed_id;
  return v_target;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."move_feed_url"(uuid, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."move_feed_url"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."move_feed_url"(uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."move_feed_url"(uuid, text) FROM PUBLIC, "anon", "authenticated";
