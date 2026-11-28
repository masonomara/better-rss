CREATE OR REPLACE FUNCTION public.import_opml (
  p_feeds jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_user     uuid := (select auth.uid());
  v_followed int := 0;
  v_queued   int := 0;
  v_feed     uuid;
  v_tag      uuid;
  r          record;
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_feeds) <> 'array' or jsonb_array_length(p_feeds) > 1000 then
    raise exception 'too many feeds' using errcode = '22023';
  end if;

  for r in
    select distinct on (x->>'url') x->>'url' as url, nullif(trim(x->>'title'), '') as title,
           nullif(trim(x->>'tag'), '') as tag
    from jsonb_array_elements(p_feeds) x
    where x->>'url' ~ '^https?://'
  loop
    select f.id into v_feed from public.find_feed(r.url) f;
    if v_feed is null then
      insert into private.import_queue (user_id, url, title, tag)
      values (v_user, r.url, r.title, left(r.tag, 40))
      on conflict (user_id, url) do update
        set status = 'queued', attempts = 0, tag = excluded.tag, done_at = null
        where private.import_queue.status in ('no_feed', 'failed', 'reported');
      v_queued := v_queued + 1;
      continue;
    end if;
    insert into public.follows (user_id, feed_id) values (v_user, v_feed) on conflict do nothing;
    if r.tag is not null then
      insert into public.tags as t (user_id, name) values (v_user, left(r.tag, 40))
      on conflict (user_id, lower(name)) do update set name = t.name
      returning t.id into v_tag;
      insert into public.feed_tags (user_id, feed_id, tag_id) values (v_user, v_feed, v_tag)
      on conflict do nothing;
    end if;
    v_followed := v_followed + 1;
  end loop;

  return jsonb_build_object('followed', v_followed, 'queued', v_queued);
end $function$;

GRANT EXECUTE ON FUNCTION "public"."import_opml"(jsonb) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."import_opml"(jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."import_opml"(jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."import_opml"(jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."import_opml"(jsonb) FROM PUBLIC, "anon";
