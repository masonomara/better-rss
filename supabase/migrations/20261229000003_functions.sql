-- Stored functions (RPCs).

-- Reading, timelines, and library

CREATE OR REPLACE FUNCTION public.get_timeline(p_before_sort_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 50, p_tag_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamp with time zone, sort_at timestamp with time zone, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, duration_s integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with mine as (
    select w.feed_id from public.follows w
    where w.user_id = (select auth.uid())
      and (p_tag_id is null or exists (
        select 1 from public.feed_tags t
        where t.tag_id = p_tag_id and t.feed_id = w.feed_id and t.user_id = (select auth.uid())))
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where p_tag_id is null and f.starter and f.merged_into is null
      and not exists (select 1 from public.follows w where w.user_id = (select auth.uid()))
  ), page as (
    select i.id, i.sort_at
    from sources s
    cross join lateral (
      select it.id, it.sort_at from public.items it
      where it.feed_id = s.feed_id
        and (p_before_sort_at is null or (it.sort_at, it.id) < (p_before_sort_at, p_before_id))
      order by it.sort_at desc, it.id desc
      limit least(p_limit, 100)
    ) i
    order by i.sort_at desc, i.id desc
    limit least(p_limit, 100)
  )
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_feed(p_feed_id uuid)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind, site_url text, health feed_health, last_success_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind, p.site_url, p.health,
         p.last_success_at
  from public.feeds_public p
  where p.id = coalesce((select f.merged_into from public.feeds f where f.id = p_feed_id), p_feed_id);
$function$;

CREATE OR REPLACE FUNCTION public.get_feed_items(p_feed_id uuid, p_before_sort_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 50)
 RETURNS TABLE(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamp with time zone, sort_at timestamp with time zone, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, duration_s integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$function$;

CREATE OR REPLACE FUNCTION public.get_follows()
 RETURNS TABLE(id uuid, title text, section text, image_url text, kind feed_kind, health feed_health, followed_at timestamp with time zone, url text, site_url text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at, f.url, f.site_url
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$function$;

CREATE OR REPLACE FUNCTION public.get_reader(p_item_id bigint)
 RETURNS TABLE(id bigint, url text, title text, author text, published_at timestamp with time zone, content_html text, feed_title text, first_seen_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title, i.first_seen_at
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_saved(p_list text)
 RETURNS TABLE(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamp with time zone, sort_at timestamp with time zone, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, saved_at timestamp with time zone, collection_id uuid, duration_s integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at, s.collection_id,
         c.duration_s
  from (
    select item_id, created_at, collection_id from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at, null::uuid from public.likes
    where p_list = 'likes' and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$function$;

CREATE OR REPLACE FUNCTION public.get_tags()
 RETURNS TABLE(id uuid, name text, feed_ids uuid[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select t.id, t.name, coalesce(array_agg(ft.feed_id) filter (where ft.feed_id is not null), '{}')
  from public.tags t
  left join public.feed_tags ft on ft.tag_id = t.id
  where t.user_id = (select auth.uid())
  group by t.id
  order by lower(t.name);
$function$;

CREATE OR REPLACE FUNCTION public.set_reading_position(p_timeline text, p_sort_at timestamp with time zone, p_item_id bigint)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id)
  values ((select auth.uid()), p_timeline, p_sort_at, p_item_id)
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
$function$;

CREATE OR REPLACE FUNCTION public.ensure_collection(p_id uuid, p_name text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.collections as c (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = c.name
  returning c.id;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_tag(p_id uuid, p_name text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.tags as t (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = t.name
  returning t.id;
$function$;

CREATE OR REPLACE FUNCTION public.request_refresh()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count int;
begin
  if auth.uid() is null then return 0; end if;

  insert into private.refresh_requests as r (user_id, requested_at) values (auth.uid(), now())
  on conflict (user_id) do update set requested_at = now()
  where r.requested_at < now() - interval '5 minutes';
  if not found then return 0; end if;

  update public.feeds f set next_fetch_at = now()
  where f.id in (select w.feed_id from public.follows w where w.user_id = auth.uid())
    and f.merged_into is null
    and f.next_fetch_at > now()
    and coalesce(f.last_fetched_at, '-infinity') < now() - interval '10 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end $function$;

-- Explore and search

CREATE OR REPLACE FUNCTION public.explore_popular(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by e.followers desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$function$;

CREATE OR REPLACE FUNCTION public.explore_random(p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by md5(e.id::text || coalesce((select auth.uid())::text, '') || current_date::text)
  limit least(p_limit, 50);
$function$;

CREATE OR REPLACE FUNCTION public.explore_topics()
 RETURNS TABLE(id uuid, slug text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select v.id, v.slug, v.name from private.visible_topics v
  order by v.followers desc, v.feeds desc, v.name
  limit 60;
$function$;

CREATE OR REPLACE FUNCTION public.topic_feeds(p_topic_id uuid, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.feed_topic_weights w
  join private.explore_feeds e on e.id = w.feed_id
  join public.feeds_public p on p.id = w.feed_id
  where w.topic_id = p_topic_id and w.weight >= 0.3
  order by e.followers desc, w.weight desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$function$;

CREATE OR REPLACE FUNCTION public.inline_suggestions(p_limit integer DEFAULT 3)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with mine as (
    select feed_id from public.follows where user_id = (select auth.uid())
  ), best as (
    select distinct on (w.topic_id) p.id, p.title, p.section, p.description, p.image_url, p.kind, e.followers
    from private.feed_topic_weights w
    join private.visible_topics t on t.id = w.topic_id
    join private.explore_feeds e on e.id = w.feed_id
    join public.feeds_public p on p.id = w.feed_id
    where w.weight >= 0.5
      and (select count(*) from mine) < 3
      and w.feed_id not in (select feed_id from mine)
    order by w.topic_id, e.followers desc, p.id
  )
  select distinct on (b.followers, b.id) b.id, b.title, b.section, b.description, b.image_url, b.kind
  from best b
  order by b.followers desc, b.id
  limit least(p_limit, 3);
$function$;

CREATE OR REPLACE FUNCTION public.search_feeds(p_query text, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with q as (
    select lower(trim(p_query)) as text,
           websearch_to_tsquery('simple', p_query) || websearch_to_tsquery('english', p_query) as ts
  ), hits as (
    select f.id,
           ts_rank(f.search_doc, q.ts) * 2
             + extensions.similarity(lower(coalesce(f.title_override, f.title)), q.text)
             + case when starts_with(f.site_host, q.text) then 1 else 0 end
             + case when exists (
                 select 1 from private.feed_topic_weights w join public.topics t on t.id = w.topic_id
                 where w.feed_id = f.id and w.weight >= 0.5 and lower(t.name) = q.text) then 0.5 else 0 end
             as score
    from public.feeds f, q
    where char_length(q.text) >= 2
      and f.merged_into is null
      and (f.search_doc @@ q.ts
           or lower(coalesce(f.title_override, f.title)) operator(extensions.%) q.text
           or starts_with(f.site_host, q.text)
           or exists (select 1 from private.feed_topic_weights w join public.topics t on t.id = w.topic_id
                      where w.feed_id = f.id and w.weight >= 0.5 and lower(t.name) = q.text))
      and (exists (select 1 from private.explore_feeds e where e.id = f.id)
           or exists (select 1 from public.follows w
                      where w.feed_id = f.id and w.user_id = (select auth.uid())))
  )
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from hits h
  join public.feeds_public p on p.id = h.id
  left join private.feed_followers c on c.feed_id = h.id
  order by h.score desc, coalesce(c.followers, 0) desc, p.id
  limit least(p_limit, 50);
$function$;

CREATE OR REPLACE FUNCTION public.search_topics(p_query text, p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, slug text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select v.id, v.slug, v.name
  from private.visible_topics v
  where char_length(trim(p_query)) >= 2
    and (strpos(lower(v.name), lower(trim(p_query))) > 0
         or extensions.similarity(lower(v.name), lower(trim(p_query))) > 0.3)
  order by extensions.similarity(lower(v.name), lower(trim(p_query))) desc, v.followers desc
  limit least(p_limit, 20);
$function$;

-- Accounts, guest merging, and Apple tokens

CREATE OR REPLACE FUNCTION public.set_profile(p_username text, p_nickname text)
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

CREATE OR REPLACE FUNCTION public.username_available(p_username text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)));
$function$;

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

CREATE OR REPLACE FUNCTION public.merge_guest(p_token uuid)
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

  insert into public.tags (user_id, name, created_at)
  select auth.uid(), g.name, g.created_at from public.tags g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

  insert into public.feed_tags (user_id, feed_id, tag_id)
  select auth.uid(), gft.feed_id, a.id
  from public.feed_tags gft
  join public.tags g on g.id = gft.tag_id
  join public.tags a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
  where gft.user_id = v_guest
  on conflict do nothing;

  insert into public.collections (user_id, name, created_at, icon, color)
  select auth.uid(), g.name, g.created_at, g.icon, g.color from public.collections g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

  insert into public.bookmarks (user_id, item_id, created_at, collection_id)
  select auth.uid(), b.item_id, b.created_at, a.id
  from public.bookmarks b
  left join public.collections g on g.id = b.collection_id
  left join public.collections a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
  where b.user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.likes (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.likes where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id, updated_at)
  select auth.uid(), g.timeline, g.top_sort_at, g.top_item_id, g.updated_at
  from public.reading_state g where g.user_id = v_guest
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);

  insert into public.preferences (user_id, text_size, theme, appearance, font, bold, customize, line_spacing,
                                  letter_spacing, word_spacing, margins, justify, tag_chips, updated_at)
  select auth.uid(), text_size, theme, appearance, font, bold, customize, line_spacing,
         letter_spacing, word_spacing, margins, justify, tag_chips, updated_at
  from public.preferences where user_id = v_guest
  on conflict (user_id) do nothing;

  insert into private.import_queue (user_id, url, title, tag, status, attempts, created_at, done_at)
  select auth.uid(), url, title, tag, status, attempts, created_at, done_at
  from private.import_queue where user_id = v_guest
  on conflict (user_id, url) do nothing;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $function$;

CREATE OR REPLACE FUNCTION public.prune_guests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count int;
begin
  delete from auth.users u
  where u.is_anonymous
    and u.created_at < now() - interval '365 days'
    and not exists (select 1 from public.follows w where w.user_id = u.id)
    and not exists (select 1 from public.bookmarks b where b.user_id = u.id)
    and not exists (select 1 from public.likes l where l.user_id = u.id)
    and not exists (select 1 from auth.sessions s where s.user_id = u.id
                    and greatest(s.updated_at, s.refreshed_at::timestamptz) > now() - interval '365 days');
  get diagnostics v_count = row_count;
  return v_count;
end $function$;

CREATE OR REPLACE FUNCTION public.store_apple_refresh_token(p_user_id uuid, p_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
  perform vault.create_secret(p_token, 'apple_refresh:' || p_user_id);
end $function$;

CREATE OR REPLACE FUNCTION public.read_apple_refresh_token(p_user_id uuid)
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select decrypted_secret from vault.decrypted_secrets where name = 'apple_refresh:' || p_user_id
$function$;

CREATE OR REPLACE FUNCTION public.delete_apple_refresh_token(p_user_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
$function$;

-- OPML imports

CREATE OR REPLACE FUNCTION public.import_opml(p_feeds jsonb)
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

CREATE OR REPLACE FUNCTION public.get_import_status()
 RETURNS TABLE(queued integer, followed integer, no_feed integer, failed integer, unresolved text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*) filter (where status = 'queued')::int,
         count(*) filter (where status = 'followed')::int,
         count(*) filter (where status = 'no_feed')::int,
         count(*) filter (where status = 'failed')::int,
         coalesce(array_agg(url order by url) filter (where status in ('no_feed', 'failed')), '{}')
  from private.import_queue
  where user_id = (select auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.dismiss_import_report()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update private.import_queue set status = 'reported'
  where user_id = (select auth.uid()) and status in ('no_feed', 'failed');
$function$;

CREATE OR REPLACE FUNCTION public.claim_imports(p_limit integer DEFAULT 10)
 RETURNS TABLE(id bigint, user_id uuid, url text, tag text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update private.import_queue q
  set attempts = q.attempts + 1, claimed_at = now()
  where q.id in (
    select c.id from private.import_queue c
    where c.status = 'queued' and c.attempts < 3
      and (c.claimed_at is null or c.claimed_at < now() - interval '5 minutes')
    order by c.created_at
    limit least(p_limit, 20)
    for update skip locked
  )
  returning q.id, q.user_id, q.url, q.tag;
$function$;

CREATE OR REPLACE FUNCTION public.finish_import(p_id bigint, p_status text, p_feed_id uuid DEFAULT NULL::uuid)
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

-- Feed ingestion, tagging, extraction, and workers

CREATE OR REPLACE FUNCTION public.find_feed(p_url text)
 RETURNS TABLE(id uuid, url text, etag text, last_modified text, content_hash text, last_fetched_at timestamp with time zone, fetch_interval_s integer, consecutive_errors integer, gone_since timestamp with time zone, fetch_ms_avg integer, redirect_url text, redirect_hits integer, followers bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
         f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
         f.redirect_url, f.redirect_hits,
         (select count(*) from public.follows w where w.feed_id = f.id)
  from public.feeds f
  where f.merged_into is null
    and (f.url = p_url
         or f.id = (select a.feed_id from public.feed_aliases a where a.url = p_url))
  order by f.url = p_url desc
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.claim_due_feeds(p_limit integer, p_lease_seconds integer DEFAULT 300)
 RETURNS TABLE(id uuid, url text, etag text, last_modified text, content_hash text, last_fetched_at timestamp with time zone, fetch_interval_s integer, consecutive_errors integer, gone_since timestamp with time zone, fetch_ms_avg integer, redirect_url text, redirect_hits integer, followers bigint)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with due as (
    select f.id
    from public.feeds f
    where f.next_fetch_at <= now()
      and f.merged_into is null
      and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))
    order by f.next_fetch_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f
  set next_fetch_at = now() + make_interval(secs => p_lease_seconds)
  from due
  where f.id = due.id
  returning f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
            f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
            f.redirect_url, f.redirect_hits,
            (select count(*) from public.follows w where w.feed_id = f.id);
$function$;

CREATE OR REPLACE FUNCTION public.ingest_feed(p_feed jsonb, p_items jsonb, p_aliases text[] DEFAULT '{}'::text[], p_feed_id uuid DEFAULT NULL::uuid)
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

CREATE OR REPLACE FUNCTION public.record_fetch(p_feed_id uuid, p_update jsonb)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update public.feeds set
    last_fetched_at    = now(),
    last_success_at    = case when (p_update->>'success')::boolean then now() else last_success_at end,
    last_status        = (p_update->>'last_status')::int,
    last_error         = p_update->>'last_error',
    fetch_interval_s   = (p_update->>'fetch_interval_s')::int,
    next_fetch_at      = (p_update->>'next_fetch_at')::timestamptz,
    consecutive_errors = (p_update->>'consecutive_errors')::int,
    gone_since         = (p_update->>'gone_since')::timestamptz,
    fetch_ms_avg       = (p_update->>'fetch_ms_avg')::int,
    health             = (p_update->>'health')::public.feed_health,
    redirect_url       = p_update->>'redirect_url',
    redirect_hits      = (p_update->>'redirect_hits')::int
  where id = p_feed_id;
$function$;

CREATE OR REPLACE FUNCTION public.move_feed_url(p_feed_id uuid, p_new_url text)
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

CREATE OR REPLACE FUNCTION public.allow_discover(p_user_id uuid, p_ip inet)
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

CREATE OR REPLACE FUNCTION public.note_requested_domain(p_domain text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$function$;

CREATE OR REPLACE FUNCTION public.claim_untagged_feeds(p_limit integer)
 RETURNS TABLE(id uuid, url text, site_host text, kind feed_kind, title text, section text, description text, categories text[], item_titles text[])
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

CREATE OR REPLACE FUNCTION public.topic_names()
 RETURNS TABLE(slug text, name text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select slug, name from public.topics where status in ('active', 'proposed') order by name;
$function$;

CREATE OR REPLACE FUNCTION public.record_tagging(p_feed_id uuid, p_result jsonb)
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

CREATE OR REPLACE FUNCTION public.article_source(p_item_id bigint)
 RETURNS TABLE(url text, kind feed_kind, content_html text, mode text, cached_ok boolean, cached_html text, cached_words integer, cached_score real, cached_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select i.url, f.kind, i.content_html,
         coalesce(r.mode, 'auto'::private.site_mode)::text,
         e.ok, e.html, e.words, e.score, e.extracted_at
  from public.items i
  join public.feeds f on f.id = i.feed_id
  left join private.site_rules r
    on r.host = regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '')
  left join private.extractions e on e.item_id = i.id
  where i.id = p_item_id;
$function$;

CREATE OR REPLACE FUNCTION public.allow_article(p_user_id uuid, p_ip inet)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from private.article_log where at < now() - interval '1 day';
  if (select count(*) from private.article_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.article_log
      where ip = p_ip and at > now() - interval '1 hour') >= 600 then
    return false;
  end if;
  insert into private.article_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.record_extraction(p_item_id bigint, p_result jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into private.extractions as e (item_id, ok, html, words, link_density, score, ms, reason)
  values (p_item_id, (p_result->>'ok')::boolean, p_result->>'html',
          coalesce((p_result->>'words')::int, 0), coalesce((p_result->>'link_density')::real, 1),
          coalesce((p_result->>'score')::real, 0), coalesce((p_result->>'ms')::int, 0),
          p_result->>'reason')
  on conflict (item_id) do update set
    ok = excluded.ok, html = excluded.html, words = excluded.words,
    link_density = excluded.link_density, score = excluded.score, ms = excluded.ms,
    reason = excluded.reason, extracted_at = now();
$function$;

CREATE OR REPLACE FUNCTION public.videos_missing_duration(p_limit integer DEFAULT 50)
 RETURNS TABLE(id bigint, url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select i.id, i.url from public.items i join public.feeds f on f.id = i.feed_id
  where f.kind = 'video' and i.duration_s is null and i.url is not null
    and i.first_seen_at > now() - interval '7 days'
  order by i.first_seen_at desc
  limit least(p_limit, 50);
$function$;

CREATE OR REPLACE FUNCTION public.record_durations(p_rows jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.items i set duration_s = (r->>'duration_s')::int
  from jsonb_array_elements(p_rows) r
  where i.id = (r->>'id')::bigint and i.duration_s is null;
$function$;

CREATE OR REPLACE FUNCTION public.log_worker_run(p_run jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms, bytes)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int, coalesce((p_run->>'bytes')::bigint, 0));
$function$;
