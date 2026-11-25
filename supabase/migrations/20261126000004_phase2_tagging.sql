SET local check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.claim_untagged_feeds (
  p_limit integer
)
  RETURNS TABLE (
    id          uuid,
    url         text,
    site_host   text,
    kind        public.feed_kind,
    title       text,
    section     text,
    description text,
    categories  text[],
    item_titles text[]
  )
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  with due as (
    select f.id from public.feeds f
    where f.tagged_at is null and f.merged_into is null and f.last_success_at is not null
      and (f.tag_claimed_at is null or f.tag_claimed_at < now() - interval '15 minutes')
    order by f.explore_override desc nulls last, f.created_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f set tag_claimed_at = now()
  from due where f.id = due.id
  returning f.id, f.url, f.site_host, f.kind, coalesce(f.title_override, f.title), f.section,
            coalesce(f.description_override, f.description), f.categories,
            array(select i.title from public.items i
                  where i.feed_id = f.id and i.title <> ''
                  order by i.sort_at desc, i.id desc limit 10);
$function$;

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

CREATE OR REPLACE FUNCTION public.topic_names()
  RETURNS TABLE (
    slug text,
    name text
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select slug, name from public.topics where status in ('active', 'proposed') order by name;
$function$;
