-- Stored functions (RPCs).

-- Reading, timelines, and library

create or replace function public.get_timeline(p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50, p_tag_id uuid default null)
 returns table(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamptz, sort_at timestamptz, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, duration_s integer, media_url text)
 language sql
 stable security definer
 set search_path = ''
as $$
  with mine as (
    select w.feed_id from public.follows w
    join public.feeds f on f.id = w.feed_id
    where w.user_id = (select auth.uid())
      and (f.owner_id is null or f.owner_id = (select auth.uid()))
      and (p_tag_id is null or exists (
        select 1 from public.feed_tags t
        where t.tag_id = p_tag_id and t.feed_id = w.feed_id and t.user_id = (select auth.uid())))
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where p_tag_id is null and f.starter and f.merged_into is null and f.owner_id is null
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
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s, c.media_url
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$$;

create or replace function public.get_feed(p_feed_id uuid)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind, site_url text, health feed_health, last_success_at timestamptz, is_private boolean)
 language sql
 stable
 set search_path = ''
as $$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind, p.site_url, p.health,
         p.last_success_at, p.is_private
  from public.feeds_public p
  where p.id = coalesce((select f.merged_into from public.feeds f where f.id = p_feed_id), p_feed_id);
$$;

create or replace function public.get_feed_items(p_feed_id uuid, p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50)
 returns table(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamptz, sort_at timestamptz, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, duration_s integer, media_url text)
 language sql
 stable
 set search_path = ''
as $$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s, c.media_url
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$$;

create or replace function public.get_follows()
 returns table(id uuid, title text, section text, image_url text, kind feed_kind, health feed_health, followed_at timestamptz, url text, site_url text, is_private boolean)
 language sql
 stable
 set search_path = ''
as $$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at, f.url, f.site_url,
         f.is_private
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$$;

create or replace function public.get_reader(p_item_id bigint)
 returns table(id bigint, url text, title text, author text, published_at timestamptz, content_html text, feed_title text, first_seen_at timestamptz)
 language sql
 stable
 set search_path = ''
as $$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title, i.first_seen_at
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$$;

create or replace function public.get_saved(p_list text)
 returns table(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamptz, sort_at timestamptz, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, saved_at timestamptz, collection_id uuid, duration_s integer, media_url text)
 language sql
 stable
 set search_path = ''
as $$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at, s.collection_id,
         c.duration_s, c.media_url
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
$$;

create or replace function public.get_tags()
 returns table(id uuid, name text, feed_ids uuid[])
 language sql
 stable
 set search_path = ''
as $$
  select t.id, t.name, coalesce(array_agg(ft.feed_id) filter (where ft.feed_id is not null), '{}')
  from public.tags t
  left join public.feed_tags ft on ft.tag_id = t.id
  where t.user_id = (select auth.uid())
  group by t.id
  order by lower(t.name);
$$;

create or replace function public.set_reading_position(p_timeline text, p_sort_at timestamptz, p_item_id bigint)
 returns void
 language sql
 set search_path = ''
as $$
  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id)
  values ((select auth.uid()), p_timeline, p_sort_at, p_item_id)
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
$$;

-- Security invoker: RLS decides which items the caller may store a position for.
-- Newest p_at wins, so an offline replay never rewinds a newer position from another device.
create or replace function public.set_playback(p_item_id bigint, p_position_s integer, p_at timestamptz)
 returns void
 language sql
 set search_path = ''
as $$
  insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
  values ((select auth.uid()), p_item_id, greatest(p_position_s, 0), p_at)
  on conflict (user_id, item_id) do update
    set position_s = excluded.position_s, updated_at = excluded.updated_at
    where excluded.updated_at > p.updated_at;
$$;

create or replace function public.ensure_collection(p_id uuid, p_name text)
 returns uuid
 language sql
 set search_path = ''
as $$
  insert into public.collections as c (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = c.name
  returning c.id;
$$;

create or replace function public.ensure_tag(p_id uuid, p_name text)
 returns uuid
 language sql
 set search_path = ''
as $$
  insert into public.tags as t (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = t.name
  returning t.id;
$$;

create or replace function public.request_refresh()
 returns integer
 language plpgsql
 security definer
 set search_path = ''
as $$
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
end $$;

-- Explore and search

create or replace function public.explore_popular(p_limit integer default 20, p_offset integer default 0)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 language sql
 stable security definer
 set search_path = ''
as $$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by e.followers desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$$;

create or replace function public.explore_random(p_limit integer default 20)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 language sql
 stable security definer
 set search_path = ''
as $$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.explore_feeds e
  join public.feeds_public p on p.id = e.id
  where not exists (select 1 from public.follows w
                    where w.user_id = (select auth.uid()) and w.feed_id = e.id)
  order by md5(e.id::text || coalesce((select auth.uid())::text, '') || current_date::text)
  limit least(p_limit, 50);
$$;

create or replace function public.explore_topics()
 returns table(id uuid, slug text, name text)
 language sql
 stable security definer
 set search_path = ''
as $$
  select v.id, v.slug, v.name from private.visible_topics v
  order by v.followers desc, v.feeds desc, v.name
  limit 60;
$$;

create or replace function public.topic_feeds(p_topic_id uuid, p_limit integer default 30, p_offset integer default 0)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 language sql
 stable security definer
 set search_path = ''
as $$
  select p.id, p.title, p.section, p.description, p.image_url, p.kind
  from private.feed_topic_weights w
  join private.explore_feeds e on e.id = w.feed_id
  join public.feeds_public p on p.id = w.feed_id
  where w.topic_id = p_topic_id and w.weight >= 0.3
  order by e.followers desc, w.weight desc, lower(p.title), p.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$$;

create or replace function public.inline_suggestions(p_limit integer default 3)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 language sql
 stable security definer
 set search_path = ''
as $$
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
$$;

create or replace function public.search_feeds(p_query text, p_limit integer default 20)
 returns table(id uuid, title text, section text, description text, image_url text, kind feed_kind)
 language sql
 stable security definer
 set search_path = ''
as $$
  with q as (
    select lower(trim(p_query)) as text,
           websearch_to_tsquery('simple', p_query) || websearch_to_tsquery('english', p_query) as ts
  ), topic_hits as (
    select distinct w.feed_id
    from private.feed_topic_weights w
    join public.topics t on t.id = w.topic_id, q
    where char_length(q.text) >= 2 and w.weight >= 0.5 and lower(t.name) = q.text
  ), hits as (
    select f.id,
           ts_rank(f.search_doc, q.ts) * 2
             + extensions.similarity(lower(coalesce(f.title_override, f.title)), q.text)
             + case when starts_with(f.site_host, q.text) then 1 else 0 end
             + case when f.id in (select feed_id from topic_hits) then 0.5 else 0 end
             as score
    from public.feeds f, q
    where char_length(q.text) >= 2
      and f.merged_into is null
      and (f.owner_id is null or f.owner_id = (select auth.uid()))
      and (f.search_doc @@ q.ts
           or lower(coalesce(f.title_override, f.title)) operator(extensions.%) q.text
           or starts_with(f.site_host, q.text)
           or f.id in (select feed_id from topic_hits))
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
$$;

create or replace function public.search_topics(p_query text, p_limit integer default 5)
 returns table(id uuid, slug text, name text)
 language sql
 stable security definer
 set search_path = ''
as $$
  with q as (select lower(trim(p_query)) as text)
  select v.id, v.slug, v.name
  from private.visible_topics v, q
  where char_length(q.text) >= 2
    and (strpos(lower(v.name), q.text) > 0
         or extensions.similarity(lower(v.name), q.text) > 0.3)
  order by extensions.similarity(lower(v.name), q.text) desc, v.followers desc
  limit least(p_limit, 20);
$$;

-- Accounts, guest merging, and Apple tokens

create or replace function public.create_merge_token()
 returns uuid
 language plpgsql
 security definer
 set search_path = ''
as $$
declare v_token uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is not true then
    raise exception 'only a guest can create a merge token' using errcode = '42501';
  end if;
  delete from private.merge_tokens where guest_id = auth.uid() or expires_at < now();
  insert into private.merge_tokens (guest_id) values (auth.uid()) returning token into v_token;
  return v_token;
end $$;

create or replace function public.merge_guest(p_token uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_guest uuid;
  v_moved int := 0;
  v_rows  int;
  v_gfeed record;
  v_afeed uuid;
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

  -- Create tags and collections before remapping private-feed bookmarks and feed_tags.
  insert into public.tags (user_id, name, created_at)
  select auth.uid(), g.name, g.created_at from public.tags g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

  insert into public.collections (user_id, name, created_at, icon, color)
  select auth.uid(), g.name, g.created_at, g.icon, g.color from public.collections g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

  -- Transfer or merge guest's private feeds before copying remaining library rows.
  for v_gfeed in
    select id, url from public.feeds where owner_id = v_guest
  loop
    select coalesce(merged_into, id) into v_afeed from public.feeds
    where owner_id = auth.uid() and url = v_gfeed.url;
    while v_afeed is not null and exists (
      select 1 from public.feeds where id = v_afeed and merged_into is not null
    ) loop
      select merged_into into v_afeed from public.feeds where id = v_afeed;
    end loop;

    if v_afeed is null then
      update public.feeds set owner_id = auth.uid() where id = v_gfeed.id;
    else
      -- Move guest's saved items whose item_key does not exist on the account's copy.
      update public.items gi
      set feed_id = v_afeed
      where gi.feed_id = v_gfeed.id
        and (exists (select 1 from public.bookmarks b where b.user_id = v_guest and b.item_id = gi.id)
             or exists (select 1 from public.likes l where l.user_id = v_guest and l.item_id = gi.id))
        and not exists (
          select 1 from public.items ai where ai.feed_id = v_afeed and ai.item_key = gi.item_key
        );

      -- Remap guest bookmarks/likes on overlapping item_keys to account's item IDs.
      insert into public.bookmarks (user_id, item_id, created_at, collection_id)
      select auth.uid(), ai.id, b.created_at, a.id
      from public.bookmarks b
      join public.items gi on gi.id = b.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      left join public.collections g on g.id = b.collection_id
      left join public.collections a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
      where b.user_id = v_guest
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_moved := v_moved + v_rows;
      delete from public.bookmarks b
      using public.items gi
      where b.user_id = v_guest and b.item_id = gi.id and gi.feed_id = v_gfeed.id;

      insert into public.likes (user_id, item_id, created_at)
      select auth.uid(), ai.id, l.created_at
      from public.likes l
      join public.items gi on gi.id = l.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      where l.user_id = v_guest
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_moved := v_moved + v_rows;
      delete from public.likes l
      using public.items gi
      where l.user_id = v_guest and l.item_id = gi.id and gi.feed_id = v_gfeed.id;

      -- Copy follow, feed_tags, and per-feed reading_state onto v_afeed before deleting v_gfeed.
      insert into public.follows (user_id, feed_id, created_at)
      select auth.uid(), v_afeed, w.created_at
      from public.follows w
      where w.user_id = v_guest and w.feed_id = v_gfeed.id
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_moved := v_moved + v_rows;

      insert into public.feed_tags (user_id, feed_id, tag_id)
      select auth.uid(), v_afeed, a.id
      from public.feed_tags gft
      join public.tags g on g.id = gft.tag_id
      join public.tags a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
      where gft.user_id = v_guest and gft.feed_id = v_gfeed.id
      on conflict do nothing;

      insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id, updated_at)
      select auth.uid(), 'page:' || v_afeed::text, g.top_sort_at, g.top_item_id, g.updated_at
      from public.reading_state g
      where g.user_id = v_guest and g.timeline = 'page:' || v_gfeed.id::text
      on conflict (user_id, timeline) do update
        set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
        where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
      delete from public.reading_state
      where user_id = v_guest and timeline = 'page:' || v_gfeed.id::text;

      insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
      select auth.uid(), ai.id, g.position_s, g.updated_at
      from public.playback_state g
      join public.items gi on gi.id = g.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      where g.user_id = v_guest
      on conflict (user_id, item_id) do update
        set position_s = excluded.position_s, updated_at = excluded.updated_at
        where excluded.updated_at > p.updated_at;

      update public.feeds set merged_into = v_afeed where merged_into = v_gfeed.id;
      delete from public.feeds where id = v_gfeed.id;
    end if;
  end loop;

  insert into public.follows (user_id, feed_id, created_at)
  select auth.uid(), feed_id, created_at from public.follows where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.feed_tags (user_id, feed_id, tag_id)
  select auth.uid(), gft.feed_id, a.id
  from public.feed_tags gft
  join public.tags g on g.id = gft.tag_id
  join public.tags a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
  where gft.user_id = v_guest
  on conflict do nothing;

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

  insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
  select auth.uid(), g.item_id, g.position_s, g.updated_at
  from public.playback_state g where g.user_id = v_guest
  on conflict (user_id, item_id) do update
    set position_s = excluded.position_s, updated_at = excluded.updated_at
    where excluded.updated_at > p.updated_at;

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
end $$;

create or replace function public.prune_guests()
 returns integer
 language plpgsql
 security definer
 set search_path = ''
as $$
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
end $$;

create or replace function public.store_apple_refresh_token(p_user_id uuid, p_token text)
 returns void
 language plpgsql
 security definer
 set search_path = ''
as $$
begin
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
  perform vault.create_secret(p_token, 'apple_refresh:' || p_user_id);
end $$;

create or replace function public.read_apple_refresh_token(p_user_id uuid)
 returns text
 language sql
 security definer
 set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'apple_refresh:' || p_user_id
$$;

create or replace function public.delete_apple_refresh_token(p_user_id uuid)
 returns void
 language sql
 security definer
 set search_path = ''
as $$
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
$$;

-- OPML imports

create or replace function private.follow_with_tag(p_user_id uuid, p_feed_id uuid, p_tag text)
 returns void
 language plpgsql
 set search_path = ''
as $$
declare v_tag uuid;
begin
  insert into public.follows (user_id, feed_id) values (p_user_id, p_feed_id) on conflict do nothing;
  if p_tag is not null then
    insert into public.tags as t (user_id, name) values (p_user_id, left(p_tag, 40))
    on conflict (user_id, lower(name)) do update set name = t.name
    returning t.id into v_tag;
    insert into public.feed_tags (user_id, feed_id, tag_id) values (p_user_id, p_feed_id, v_tag)
    on conflict do nothing;
  end if;
end $$;

create or replace function public.import_opml(p_feeds jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_user     uuid := (select auth.uid());
  v_followed int := 0;
  v_queued   int := 0;
  v_feed     uuid;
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
    select f.id into v_feed from public.find_feed(r.url, v_user) f;
    if v_feed is null then
      insert into private.import_queue (user_id, url, title, tag)
      values (v_user, r.url, r.title, left(r.tag, 40))
      on conflict (user_id, url) do update
        set status = 'queued', attempts = 0, tag = excluded.tag, done_at = null
        where private.import_queue.status in ('no_feed', 'failed', 'reported');
      v_queued := v_queued + 1;
      continue;
    end if;
    perform private.follow_with_tag(v_user, v_feed, r.tag);
    v_followed := v_followed + 1;
  end loop;

  return jsonb_build_object('followed', v_followed, 'queued', v_queued);
end $$;

create or replace function public.get_import_status()
 returns table(queued integer, followed integer, no_feed integer, failed integer, unresolved text[])
 language sql
 stable security definer
 set search_path = ''
as $$
  select count(*) filter (where status = 'queued')::int,
         count(*) filter (where status = 'followed')::int,
         count(*) filter (where status = 'no_feed')::int,
         count(*) filter (where status = 'failed')::int,
         coalesce(array_agg(url order by url) filter (where status in ('no_feed', 'failed')), '{}')
  from private.import_queue
  where user_id = (select auth.uid());
$$;

create or replace function public.dismiss_import_report()
 returns void
 language sql
 security definer
 set search_path = ''
as $$
  update private.import_queue set status = 'reported'
  where user_id = (select auth.uid()) and status in ('no_feed', 'failed');
$$;

create or replace function public.claim_imports(p_limit integer default 10)
 returns table(id bigint, user_id uuid, url text, tag text)
 language sql
 security definer
 set search_path = ''
as $$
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
$$;

create or replace function public.finish_import(p_id bigint, p_status text, p_feed_id uuid default null)
 returns void
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_row private.import_queue;
begin
  select * into v_row from private.import_queue where id = p_id;
  if v_row.id is null then
    return;
  end if;
  if p_status = 'followed' and p_feed_id is not null then
    perform private.follow_with_tag(v_row.user_id, p_feed_id, v_row.tag);
    update private.import_queue set status = 'followed', done_at = now() where id = p_id;
  elsif p_status = 'no_feed' or v_row.attempts >= 3 then
    update private.import_queue
    set status = case when p_status = 'no_feed' then 'no_feed' else 'failed' end, done_at = now()
    where id = p_id;
  else
    update private.import_queue set claimed_at = null where id = p_id;
  end if;
end $$;

-- Feed ingestion, tagging, extraction, and workers

create or replace function public.find_feed(p_url text, p_user_id uuid default null)
 returns table(id uuid, url text, etag text, last_modified text, content_hash text, last_fetched_at timestamptz, fetch_interval_s integer, consecutive_errors integer, gone_since timestamptz, fetch_ms_avg integer, redirect_url text, redirect_hits integer, followers bigint, owner_id uuid)
 language sql
 stable
 set search_path = ''
as $$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
         f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
         f.redirect_url, f.redirect_hits,
         (select count(*) from public.follows w where w.feed_id = f.id),
         f.owner_id
  from public.feeds f
  where f.merged_into is null
    and (
      (p_user_id is not null and f.owner_id = p_user_id and f.url = p_url)
      or (f.owner_id is null and (
        f.url = p_url
        or f.id = (select a.feed_id from public.feed_aliases a where a.url = p_url)
      ))
    )
  order by (f.owner_id is not null) desc, f.url = p_url desc
  limit 1;
$$;

create or replace function public.claim_due_feeds(p_limit integer, p_lease_seconds integer default 300)
 returns table(id uuid, url text, etag text, last_modified text, content_hash text, last_fetched_at timestamptz, fetch_interval_s integer, consecutive_errors integer, gone_since timestamptz, fetch_ms_avg integer, redirect_url text, redirect_hits integer, followers bigint, owner_id uuid)
 language sql
 set search_path = ''
as $$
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
            (select count(*) from public.follows w where w.feed_id = f.id),
            f.owner_id;
$$;

create or replace function public.ingest_feed(p_feed jsonb, p_items jsonb, p_aliases text[] default '{}', p_feed_id uuid default null, p_owner_id uuid default null)
 returns jsonb
 language plpgsql
 set search_path = ''
as $$
declare
  v_feed_id    uuid := p_feed_id;
  v_owner_id   uuid := p_owner_id;
  v_categories text[] := array(select jsonb_array_elements_text(coalesce(p_feed->'categories', '[]'::jsonb)));
  v_inserted   int;
  v_updated    int;
begin
  if v_feed_id is null then
    insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                   image_url, etag, last_modified, content_hash, categories, owner_id)
    values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
            coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
            p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
            p_feed->>'last_modified', p_feed->>'content_hash', v_categories, p_owner_id)
    on conflict (url, owner_id) do update set
      site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
      title = excluded.title, section = excluded.section, description = excluded.description,
      image_url = coalesce(excluded.image_url, f.image_url),
      etag = excluded.etag, last_modified = excluded.last_modified,
      content_hash = excluded.content_hash, categories = excluded.categories
    returning f.id, f.owner_id into v_feed_id, v_owner_id;
  else
    update public.feeds f set
      site_url = p_feed->>'site_url', kind = (p_feed->>'kind')::public.feed_kind,
      title_raw = coalesce(p_feed->>'title_raw', ''), title = p_feed->>'title',
      section = p_feed->>'section', description = p_feed->>'description',
      image_url = coalesce(p_feed->>'image_url', f.image_url),
      etag = p_feed->>'etag', last_modified = p_feed->>'last_modified',
      content_hash = p_feed->>'content_hash', categories = v_categories
    where f.id = v_feed_id
    returning f.owner_id into v_owner_id;
  end if;

  if v_owner_id is null then
    insert into public.feed_aliases (url, feed_id)
    select a, v_feed_id from unnest(p_aliases) as a
    where a is distinct from p_feed->>'url'
    on conflict (url) do nothing;
  end if;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz,
      reader_ready boolean, media_url text, media_type text, duration_s integer)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at,
                                   reader_ready, media_url, media_type, duration_s)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at, coalesce(reader_ready, false),
           media_url, media_type, duration_s
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at,
      reader_ready = excluded.reader_ready,
      media_url = excluded.media_url, media_type = excluded.media_type,
      -- Keep a stored duration (e.g. a YouTube one from record_durations) when the feed has none.
      duration_s = coalesce(excluded.duration_s, i.duration_s)
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at,
           i.reader_ready, i.media_url, i.media_type, i.duration_s)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at, excluded.reader_ready,
           excluded.media_url, excluded.media_type, coalesce(excluded.duration_s, i.duration_s))
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $$;

create or replace function public.record_fetch(p_feed_id uuid, p_update jsonb)
 returns void
 language sql
 set search_path = ''
as $$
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
$$;

create or replace function public.move_feed_url(p_feed_id uuid, p_new_url text)
 returns uuid
 language plpgsql
 set search_path = ''
as $$
declare
  v_old_url  text;
  v_owner_id uuid;
  v_target   uuid;
begin
  select url, owner_id into v_old_url, v_owner_id from public.feeds where id = p_feed_id;
  select id into v_target from public.feeds
  where url = p_new_url
    and owner_id is not distinct from v_owner_id
    and merged_into is null
    and id <> p_feed_id;

  if v_target is null then
    update public.feeds
    set url = p_new_url, redirect_url = null, redirect_hits = 0
    where id = p_feed_id;
    if v_owner_id is null then
      insert into public.feed_aliases (url, feed_id) values (v_old_url, p_feed_id)
      on conflict (url) do update set feed_id = excluded.feed_id;
    end if;
    return p_feed_id;
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select user_id, v_target, created_at from public.follows where feed_id = p_feed_id
  on conflict do nothing;
  insert into public.feed_tags (user_id, feed_id, tag_id)
  select user_id, v_target, tag_id from public.feed_tags where feed_id = p_feed_id
  on conflict do nothing;
  delete from public.follows where feed_id = p_feed_id;

  if v_owner_id is null then
    update public.feed_aliases set feed_id = v_target where feed_id = p_feed_id;
    insert into public.feed_aliases (url, feed_id) values (v_old_url, v_target)
    on conflict (url) do update set feed_id = excluded.feed_id;
  end if;

  update public.feeds t set starter = t.starter or s.starter
  from public.feeds s where t.id = v_target and s.id = p_feed_id;
  update public.feeds set merged_into = v_target, starter = false, redirect_url = null,
                          redirect_hits = 0
  where id = p_feed_id;
  return v_target;
end $$;

create or replace function public.allow_discover(p_user_id uuid, p_ip inet)
 returns boolean
 language plpgsql
 security definer
 set search_path = ''
as $$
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
end $$;

create or replace function public.note_requested_domain(p_domain text)
 returns void
 language sql
 set search_path = ''
as $$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$$;

create or replace function public.claim_untagged_feeds(p_limit integer)
 returns table(id uuid, url text, site_host text, kind feed_kind, title text, section text, description text, categories text[], item_titles text[])
 language sql
 set search_path = ''
as $$
  with due as (
    select f.id from public.feeds f
    where f.tagged_at is null and f.merged_into is null and f.owner_id is null and f.last_success_at is not null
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
$$;

create or replace function public.topic_names()
 returns table(slug text, name text)
 language sql
 stable
 set search_path = ''
as $$
  select slug, name from public.topics where status in ('active', 'proposed') order by name;
$$;

create or replace function public.record_tagging(p_feed_id uuid, p_result jsonb)
 returns void
 language plpgsql
 security definer
 set search_path = ''
as $$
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
end $$;

create or replace function public.article_source(p_item_id bigint, p_user_id uuid)
 returns table(url text, kind feed_kind, content_html text, mode text, cached_ok boolean, cached_html text, cached_words integer, cached_score real, cached_at timestamptz)
 language sql
 stable security definer
 set search_path = ''
as $$
  select i.url, f.kind, i.content_html,
         coalesce(r.mode, 'auto'::private.site_mode)::text,
         e.ok, e.html, e.words, e.score, e.extracted_at
  from public.items i
  join public.feeds f on f.id = i.feed_id
  left join private.site_rules r
    on r.host = regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '')
  left join private.extractions e on e.item_id = i.id
  where i.id = p_item_id
    and (f.owner_id is null or f.owner_id = p_user_id);
$$;

create or replace function public.allow_article(p_user_id uuid, p_ip inet)
 returns boolean
 language plpgsql
 security definer
 set search_path = ''
as $$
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
end $$;

create or replace function public.record_extraction(p_item_id bigint, p_result jsonb)
 returns void
 language sql
 security definer
 set search_path = ''
as $$
  insert into private.extractions as e (item_id, ok, html, words, link_density, score, ms, reason)
  values (p_item_id, (p_result->>'ok')::boolean, p_result->>'html',
          coalesce((p_result->>'words')::int, 0), coalesce((p_result->>'link_density')::real, 1),
          coalesce((p_result->>'score')::real, 0), coalesce((p_result->>'ms')::int, 0),
          p_result->>'reason')
  on conflict (item_id) do update set
    ok = excluded.ok, html = excluded.html, words = excluded.words,
    link_density = excluded.link_density, score = excluded.score, ms = excluded.ms,
    reason = excluded.reason, extracted_at = now();
$$;

create or replace function public.videos_missing_duration(p_limit integer default 50)
 returns table(id bigint, url text)
 language sql
 stable security definer
 set search_path = ''
as $$
  select i.id, i.url from public.items i join public.feeds f on f.id = i.feed_id
  where f.kind = 'video' and i.duration_s is null and i.url is not null
    and i.first_seen_at > now() - interval '7 days'
  order by i.first_seen_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.record_durations(p_rows jsonb)
 returns void
 language sql
 security definer
 set search_path = ''
as $$
  update public.items i set duration_s = (r->>'duration_s')::int
  from jsonb_array_elements(p_rows) r
  where i.id = (r->>'id')::bigint and i.duration_s is null;
$$;

create or replace function public.log_worker_run(p_run jsonb)
 returns void
 language sql
 security definer
 set search_path = ''
as $$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms, bytes)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int, coalesce((p_run->>'bytes')::bigint, 0));
$$;

create or replace function private.call_worker(p_path text default '')
 returns bigint
 language sql
 set search_path = ''
as $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/worker' || p_path,
    headers := jsonb_build_object(
                 'content-type', 'application/json',
                 'x-worker-key', (select decrypted_secret from vault.decrypted_secrets
                                  where name = 'worker_key')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 1000);
$$;
