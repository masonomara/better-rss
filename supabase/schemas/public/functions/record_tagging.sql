CREATE OR REPLACE FUNCTION public.record_tagging (
  p_feed_id uuid,
  p_result  jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_topic jsonb; v_topic_id uuid;
begin
  insert into private.feed_reviews (feed_id, safety, categories, model)
  values (p_feed_id, p_result->>'safety',
          array(select jsonb_array_elements_text(coalesce(p_result->'categories', '[]'::jsonb))),
          p_result->>'model')
  on conflict (feed_id) do update
  set safety = excluded.safety, categories = excluded.categories, model = excluded.model, reviewed_at = now();

  delete from public.feed_topics where feed_id = p_feed_id and source = 'ai';
  for v_topic in select * from jsonb_array_elements(p_result->'topics') loop
    insert into public.topics (slug, name, created_by)
    values (v_topic->>'slug', v_topic->>'name', 'ai')
    on conflict (slug) do nothing;
    select id into v_topic_id from public.topics where slug = v_topic->>'slug';
    insert into public.feed_topics (feed_id, topic_id, source, weight, model)
    values (p_feed_id, v_topic_id, 'ai', (v_topic->>'weight')::real, p_result->>'model');
  end loop;

  update public.feeds set tagged_at = now(), tag_claimed_at = null where id = p_feed_id;
end $function$;

GRANT EXECUTE ON FUNCTION "public"."record_tagging"(uuid, jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_tagging"(uuid, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_tagging"(uuid, jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "public"."record_tagging"(uuid, jsonb) FROM PUBLIC, "anon", "authenticated";
