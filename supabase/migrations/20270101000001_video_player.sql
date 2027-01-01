-- Phase 4: in-app video player and the YouTube Shorts filter (docs/10-video-player-plan.md).
-- Written to be safe to re-run.

-- A Short: YouTube links it as /shorts/<id>. Backup for a /watch link: a known length of 1–60 s.
-- Never null, so `not is_youtube_short(...)` never drops a row by accident.
create or replace function public.is_youtube_short(p_url text, p_duration_s integer)
 returns boolean
 language sql
 immutable
 set search_path = ''
as $$
  select coalesce(p_url, '') ~ '^https://(www\.|m\.)?youtube\.com/shorts/'
      or (coalesce(p_url, '') ~ '^https://(www\.|m\.)?youtube\.com/watch'
          and coalesce(p_duration_s between 1 and 60, false));
$$;

-- Card readers gain p_shorts. A new signature needs drop and create, so their grants are restated below.
-- Shorts are skipped inside the per-feed scan, before the limit, so pages stay full and the cursor holds.
drop function if exists public.get_timeline(timestamptz, bigint, integer, uuid);
drop function if exists public.get_feed_items(uuid, timestamptz, bigint, integer);

create or replace function public.get_timeline(p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50, p_tag_id uuid default null, p_shorts boolean default false)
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
        and (p_shorts or not public.is_youtube_short(it.url, it.duration_s))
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

create or replace function public.get_feed_items(p_feed_id uuid, p_before_sort_at timestamptz default null, p_before_id bigint default null, p_limit integer default 50, p_shorts boolean default false)
 returns table(id bigint, feed_id uuid, url text, title text, summary text, image_url text, published_at timestamptz, sort_at timestamptz, reader_ready boolean, feed_title text, feed_image_url text, feed_kind feed_kind, duration_s integer, media_url text)
 language sql
 stable
 set search_path = ''
as $$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s, c.media_url
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_shorts or not public.is_youtube_short(c.url, c.duration_s))
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$$;

-- A synced preference, next to tag_chips.
alter table public.preferences add column if not exists show_shorts boolean not null default false;

-- merge_guest copies preferences column by column; this is the Phase 3 body with show_shorts added.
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
                                  letter_spacing, word_spacing, margins, justify, tag_chips, show_shorts, updated_at)
  select auth.uid(), text_size, theme, appearance, font, bold, customize, line_spacing,
         letter_spacing, word_spacing, margins, justify, tag_chips, show_shorts, updated_at
  from public.preferences where user_id = v_guest
  on conflict (user_id) do nothing;

  insert into private.import_queue (user_id, url, title, tag, status, attempts, created_at, done_at)
  select auth.uid(), url, title, tag, status, attempts, created_at, done_at
  from private.import_queue where user_id = v_guest
  on conflict (user_id, url) do nothing;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $$;


-- Grants restated for the new signatures. is_youtube_short needs execute for the invoker-rights get_feed_items.
revoke all on function
  public.get_timeline(timestamptz, bigint, integer, uuid, boolean),
  public.get_feed_items(uuid, timestamptz, bigint, integer, boolean),
  public.is_youtube_short(text, integer)
  from public, anon, authenticated;
grant execute on function public.get_timeline(timestamptz, bigint, integer, uuid, boolean) to anon, authenticated, service_role;
grant execute on function
  public.get_feed_items(uuid, timestamptz, bigint, integer, boolean),
  public.is_youtube_short(text, integer)
  to authenticated, service_role;
