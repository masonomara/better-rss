create extension if not exists pgmq;
create schema if not exists private;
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
create table public.follows (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  feed_id    uuid not null references public.feeds on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, feed_id)
);
create index follows_feed on public.follows (feed_id);

alter table public.follows enable row level security;

create policy "own follows" on public.follows for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create function public.find_feed(p_url text)
returns table (id uuid, url text, etag text, last_modified text, content_hash text)
language sql stable set search_path = '' as $$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash
  from public.feeds f where f.url = p_url
  union all
  select f.id, f.url, f.etag, f.last_modified, f.content_hash
  from public.feed_aliases a join public.feeds f on f.id = a.feed_id where a.url = p_url
  limit 1;
$$;

create function public.touch_feed(p_feed_id uuid, p_status int)
returns table (title text, url text, total bigint)
language sql set search_path = '' as $$
  with touched as (
    update public.feeds
    set last_status = p_status, last_fetched_at = now(), last_success_at = now()
    where id = p_feed_id
    returning public.feeds.title, public.feeds.url
  )
  select t.title, t.url, (select count(*) from public.items where feed_id = p_feed_id)
  from touched t;
$$;

create function public.ingest_feed(p_feed jsonb, p_items jsonb, p_aliases text[] default '{}')
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_feed_id  uuid;
  v_inserted int;
  v_updated  int;
begin
  insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                 image_url, etag, last_modified, content_hash, last_status,
                                 last_fetched_at, last_success_at)
  values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
          coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
          p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
          p_feed->>'last_modified', p_feed->>'content_hash', (p_feed->>'last_status')::int,
          now(), now())
  on conflict (url) do update set
    site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
    title = excluded.title, section = excluded.section, description = excluded.description,
    image_url = excluded.image_url, etag = excluded.etag, last_modified = excluded.last_modified,
    content_hash = excluded.content_hash, last_status = excluded.last_status,
    last_fetched_at = now(), last_success_at = now()
  returning f.id into v_feed_id;

  insert into public.feed_aliases (url, feed_id)
  select a, v_feed_id from unnest(p_aliases) as a
  where a is distinct from p_feed->>'url'
  on conflict (url) do nothing;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $$;
create table private.merge_tokens (
  token      uuid primary key default gen_random_uuid(),
  guest_id   uuid not null references auth.users on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table private.merge_tokens enable row level security;

create function public.create_merge_token()
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is not true then
    raise exception 'only a guest can create a merge token' using errcode = '42501';
  end if;
  delete from private.merge_tokens where guest_id = auth.uid() or expires_at < now();
  insert into private.merge_tokens (guest_id) values (auth.uid()) returning token into v_token;
  return v_token;
end $$;

create function public.merge_guest(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_guest uuid;
  v_moved int;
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

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $$;

create function public.store_apple_refresh_token(p_user_id uuid, p_token text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
  perform vault.create_secret(p_token, 'apple_refresh:' || p_user_id);
end $$;
