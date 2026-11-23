create type public.feed_kind as enum ('article', 'video', 'podcast', 'social');
create type public.feed_health as enum ('ok', 'slow', 'failing', 'gone');

create table public.feeds (
  id                    uuid primary key default gen_random_uuid(),
  url                   text not null unique,
  site_url              text,
  kind                  public.feed_kind not null default 'article',
  title_raw             text not null default '',
  title                 text not null,
  section               text,
  description           text,
  image_url             text,

  title_override        text,
  description_override  text,
  image_override        text,
  starter               boolean not null default false,

  etag                  text,
  last_modified         text,
  content_hash          text,
  last_status           int,
  last_error            text,
  last_fetched_at       timestamptz,
  last_success_at       timestamptz,

  fetch_interval_s      int not null default 3600,
  next_fetch_at         timestamptz not null default now(),
  consecutive_errors    int not null default 0,
  gone_since            timestamptz,
  fetch_ms_avg          int,
  health                public.feed_health not null default 'ok',
  redirect_url          text,
  redirect_hits         int not null default 0,
  merged_into           uuid references public.feeds,

  created_at            timestamptz not null default now()
);
create index feeds_due on public.feeds (next_fetch_at) where merged_into is null;
create index feeds_starter on public.feeds (id) where starter;

create table public.feed_aliases (
  url     text primary key,
  feed_id uuid not null references public.feeds on delete cascade
);
create index feed_aliases_feed on public.feed_aliases (feed_id);

create table public.items (
  id            bigint generated always as identity primary key,
  feed_id       uuid not null references public.feeds on delete cascade,
  item_key      text not null,
  url           text,
  title         text not null default '',
  summary       text not null default '',
  content_html  text,
  image_url     text,
  author        text,
  published_at  timestamptz,
  first_seen_at timestamptz not null,
  sort_at       timestamptz not null,
  reader_ready  boolean not null default false,
  unique (feed_id, item_key)
);
create index items_feed_sort on public.items (feed_id, sort_at desc, id desc);

alter table public.feeds        enable row level security;
alter table public.feed_aliases enable row level security;
alter table public.items        enable row level security;

create policy "catalog is public" on public.feeds for select to anon, authenticated using (true);
create policy "catalog is public" on public.items for select to anon, authenticated using (true);

create view public.feeds_public with (security_invoker = true) as
select id, url, site_url, kind,
       coalesce(title_override, title)             as title,
       section,
       coalesce(description_override, description) as description,
       coalesce(image_override, image_url)         as image_url,
       health, last_success_at, starter
from public.feeds;

create view public.item_cards with (security_invoker = true) as
select i.id, i.feed_id, i.url, i.title, i.summary, i.image_url,
       i.published_at, i.sort_at, i.reader_ready,
       f.title as feed_title, f.image_url as feed_image_url, f.kind as feed_kind
from public.items i
join public.feeds_public f on f.id = i.feed_id;
