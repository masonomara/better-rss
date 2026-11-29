alter table public.items
  add column duration_s integer,
  add constraint items_duration_s_check check (duration_s >= 0);

create or replace view public.item_cards with (security_invoker = true) as
  select i.id, i.feed_id, i.url, i.title, i.summary, i.image_url, i.published_at, i.sort_at,
         i.reader_ready, f.title as feed_title, f.image_url as feed_image_url, f.kind as feed_kind,
         i.duration_s
  from public.items i join public.feeds_public f on f.id = i.feed_id;

drop function public.get_timeline(timestamptz, bigint, integer);

create function public.get_timeline(
  p_before_sort_at timestamptz default null,
  p_before_id      bigint      default null,
  p_limit          integer     default 50,
  p_tag_id         uuid        default null
)
returns table (
  id             bigint,
  feed_id        uuid,
  url            text,
  title          text,
  summary        text,
  image_url      text,
  published_at   timestamptz,
  sort_at        timestamptz,
  reader_ready   boolean,
  feed_title     text,
  feed_image_url text,
  feed_kind      public.feed_kind,
  duration_s     integer
)
language sql
stable
security definer
set search_path to ''
as $function$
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

drop function public.get_feed_items(uuid, timestamptz, bigint, integer);

create function public.get_feed_items(
  p_feed_id        uuid,
  p_before_sort_at timestamptz default null,
  p_before_id      bigint      default null,
  p_limit          integer     default 50
)
returns table (
  id             bigint,
  feed_id        uuid,
  url            text,
  title          text,
  summary        text,
  image_url      text,
  published_at   timestamptz,
  sort_at        timestamptz,
  reader_ready   boolean,
  feed_title     text,
  feed_image_url text,
  feed_kind      public.feed_kind,
  duration_s     integer
)
language sql
stable
set search_path to ''
as $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, c.duration_s
  from public.item_cards c
  where c.feed_id = p_feed_id
    and (p_before_sort_at is null or (c.sort_at, c.id) < (p_before_sort_at, p_before_id))
  order by c.sort_at desc, c.id desc
  limit least(p_limit, 100);
$function$;

drop function public.get_saved(text);

create function public.get_saved(p_list text)
returns table (
  id             bigint,
  feed_id        uuid,
  url            text,
  title          text,
  summary        text,
  image_url      text,
  published_at   timestamptz,
  sort_at        timestamptz,
  reader_ready   boolean,
  feed_title     text,
  feed_image_url text,
  feed_kind      public.feed_kind,
  saved_at       timestamptz,
  collection_id  uuid,
  duration_s     integer
)
language sql
stable
set search_path to ''
as $function$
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

drop function public.get_reader(bigint);

create function public.get_reader(p_item_id bigint)
returns table (
  id            bigint,
  url           text,
  title         text,
  author        text,
  published_at  timestamptz,
  content_html  text,
  feed_title    text,
  first_seen_at timestamptz
)
language sql
stable
set search_path to ''
as $function$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title, i.first_seen_at
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$function$;

drop function public.get_follows();

create function public.get_follows()
returns table (
  id          uuid,
  title       text,
  section     text,
  image_url   text,
  kind        public.feed_kind,
  health      public.feed_health,
  followed_at timestamptz,
  url         text,
  site_url    text
)
language sql
stable
set search_path to ''
as $function$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at, f.url, f.site_url
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$function$;

create or replace function public.videos_missing_duration(p_limit integer default 50)
returns table (id bigint, url text)
language sql
stable
security definer
set search_path to ''
as $function$
  select i.id, i.url from public.items i join public.feeds f on f.id = i.feed_id
  where f.kind = 'video' and i.duration_s is null and i.url is not null
    and i.first_seen_at > now() - interval '7 days'
  order by i.first_seen_at desc
  limit least(p_limit, 50);
$function$;

create or replace function public.record_durations(p_rows jsonb)
returns void
language sql
security definer
set search_path to ''
as $function$
  update public.items i set duration_s = (r->>'duration_s')::int
  from jsonb_array_elements(p_rows) r
  where i.id = (r->>'id')::bigint and i.duration_s is null;
$function$;
