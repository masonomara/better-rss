CREATE OR REPLACE FUNCTION public.finish_import (
  p_id      bigint,
  p_status  text,
  p_feed_id uuid DEFAULT NULL::uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_row private.import_queue;
  v_tag uuid;
begin
  select * into v_row from private.import_queue where id = p_id;
  if v_row.id is null then
    return;
  end if;
  if p_status = 'followed' and p_feed_id is not null then
    insert into public.follows (user_id, feed_id) values (v_row.user_id, p_feed_id) on conflict do nothing;
    if v_row.tag is not null then
      insert into public.tags as t (user_id, name) values (v_row.user_id, v_row.tag)
      on conflict (user_id, lower(name)) do update set name = t.name
      returning t.id into v_tag;
      insert into public.feed_tags (user_id, feed_id, tag_id) values (v_row.user_id, p_feed_id, v_tag)
      on conflict do nothing;
    end if;
    update private.import_queue set status = 'followed', done_at = now() where id = p_id;
  elsif p_status = 'no_feed' or v_row.attempts >= 3 then
    update private.import_queue
    set status = case when p_status = 'no_feed' then 'no_feed' else 'failed' end, done_at = now()
    where id = p_id;
  else
    update private.import_queue set claimed_at = null where id = p_id;
  end if;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."finish_import"(bigint, text, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."finish_import"(bigint, text, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."finish_import"(bigint, text, uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."finish_import"(bigint, text, uuid) FROM PUBLIC, "anon", "authenticated";
