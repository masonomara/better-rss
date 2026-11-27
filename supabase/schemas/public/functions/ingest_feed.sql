CREATE OR REPLACE FUNCTION public.ingest_feed (
  p_feed    jsonb,
  p_items   jsonb,
  p_aliases text[] DEFAULT '{}'::text[],
  p_feed_id uuid   DEFAULT NULL::uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_feed_id  uuid := p_feed_id;
  v_inserted int;
  v_updated  int;
begin
  if v_feed_id is null then
    insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                   image_url, etag, last_modified, content_hash, categories)
    values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
            coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
            p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
            p_feed->>'last_modified', p_feed->>'content_hash',
            coalesce((select array_agg(c) from jsonb_array_elements_text(p_feed->'categories') c), '{}'))
    on conflict (url) do update set
      site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
      title = excluded.title, section = excluded.section, description = excluded.description,
      image_url = coalesce(excluded.image_url, f.image_url),
      etag = excluded.etag, last_modified = excluded.last_modified,
      content_hash = excluded.content_hash, categories = excluded.categories
    returning f.id into v_feed_id;
  else
    update public.feeds f set
      site_url = p_feed->>'site_url', kind = (p_feed->>'kind')::public.feed_kind,
      title_raw = coalesce(p_feed->>'title_raw', ''), title = p_feed->>'title',
      section = p_feed->>'section', description = p_feed->>'description',
      image_url = coalesce(p_feed->>'image_url', f.image_url),
      etag = p_feed->>'etag', last_modified = p_feed->>'last_modified',
      content_hash = p_feed->>'content_hash',
      categories = coalesce((select array_agg(c) from jsonb_array_elements_text(p_feed->'categories') c), '{}')
    where f.id = v_feed_id;
  end if;

  insert into public.feed_aliases (url, feed_id)
  select a, v_feed_id from unnest(p_aliases) as a
  where a is distinct from p_feed->>'url'
  on conflict (url) do nothing;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz,
      reader_ready boolean)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at,
                                   reader_ready)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at, coalesce(reader_ready, false)
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at,
      reader_ready = excluded.reader_ready
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at,
           i.reader_ready)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at, excluded.reader_ready)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $function$;

GRANT EXECUTE ON FUNCTION "public"."ingest_feed"(jsonb, jsonb, text[], uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."ingest_feed"(jsonb, jsonb, text[], uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."ingest_feed"(jsonb, jsonb, text[], uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."ingest_feed"(jsonb, jsonb, text[], uuid) FROM PUBLIC, "anon", "authenticated";
