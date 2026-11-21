create type public.feed_kind as enum ('article', 'video', 'podcast', 'social');

create table public.feeds (
  id              uuid primary key default gen_random_uuid(),
  url             text not null unique,
  site_url        text,
  kind            public.feed_kind not null default 'article',
  title_raw       text not null default '',
  title           text not null,
  section         text,
  description     text,
  image_url       text,
  etag            text,
  last_modified   text,
  content_hash    text,
  last_status     int,
  last_fetched_at timestamptz,
  last_success_at timestamptz,
  created_at      timestamptz not null default now()
);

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
  unique (feed_id, item_key)
);
create index items_feed_sort on public.items (feed_id, sort_at desc, id desc);

alter table public.feeds        enable row level security;
alter table public.feed_aliases enable row level security;
alter table public.items        enable row level security;

create policy "catalog is public" on public.feeds for select to anon, authenticated using (true);
create policy "catalog is public" on public.items for select to anon, authenticated using (true);
