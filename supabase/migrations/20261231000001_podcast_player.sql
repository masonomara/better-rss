-- Phase 3: in-app podcast player (docs/08-podcast-player-plan.md).
-- Written to be safe to re-run.

-- Enclosures on items, and the item_cards column the app plays from.
alter table public.items add column if not exists media_url text;
alter table public.items add column if not exists media_type text;

create or replace view public.item_cards with (security_invoker = true) as
  select i.id,
         i.feed_id,
         i.url,
         i.title,
         i.summary,
         i.image_url,
         i.published_at,
         i.sort_at,
         i.reader_ready,
         f.title as feed_title,
         f.image_url as feed_image_url,
         f.kind as feed_kind,
         i.duration_s,
         i.media_url
  from public.items i
  join public.feeds_public f on f.id = i.feed_id;

-- Per-user, per-episode playback position.
create table if not exists public.playback_state (
  user_id uuid not null default auth.uid(),
  item_id bigint not null,
  position_s integer not null,
  updated_at timestamptz not null default now(),
  constraint playback_state_pkey primary key (user_id, item_id),
  constraint playback_state_position_s_check check (position_s >= 0),
  constraint playback_state_updated_sane check (updated_at <= now() + interval '5 minutes'),
  constraint playback_state_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade,
  constraint playback_state_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index if not exists playback_state_item on public.playback_state (item_id);
create index if not exists playback_state_recent on public.playback_state (user_id, updated_at desc);

alter table public.playback_state enable row level security;
drop policy if exists "own playback" on public.playback_state;
create policy "own playback" on public.playback_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.items i
      join public.feeds f on f.id = i.feed_id
      where i.id = item_id and (f.owner_id is null or f.owner_id = (select auth.uid()))
    )
  );

revoke all on public.playback_state from anon, authenticated;
grant all on public.playback_state to service_role;
grant select, insert on public.playback_state to authenticated;
grant update (position_s, updated_at) on public.playback_state to authenticated;

-- Card readers gain media_url. A new return type needs drop and create, so their grants are restated below.
drop function if exists public.get_timeline(timestamptz, bigint, integer, uuid);
drop function if exists public.get_feed_items(uuid, timestamptz, bigint, integer);
drop function if exists public.get_saved(text);

create function public.get_timeline(p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50, p_tag_id uuid default null)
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

create function public.get_feed_items(p_feed_id uuid, p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50)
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

create function public.get_saved(p_list text)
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

revoke all on function
  public.get_timeline(timestamptz, bigint, integer, uuid),
  public.get_feed_items(uuid, timestamptz, bigint, integer),
  public.get_saved(text),
  public.set_playback(bigint, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.get_timeline(timestamptz, bigint, integer, uuid),
  public.get_feed_items(uuid, timestamptz, bigint, integer),
  public.get_saved(text),
  public.set_playback(bigint, integer, timestamptz)
  to service_role;
grant execute on function public.get_timeline(timestamptz, bigint, integer, uuid) to anon, authenticated;
grant execute on function
  public.get_feed_items(uuid, timestamptz, bigint, integer),
  public.get_saved(text),
  public.set_playback(bigint, integer, timestamptz)
  to authenticated;

-- Podcasts skip unchanged bodies, so clear their validators: the next refresh re-parses every
-- podcast and backfills media_url and duration_s on its newest items.
update public.feeds set content_hash = null, etag = null, last_modified = null where kind = 'podcast';
