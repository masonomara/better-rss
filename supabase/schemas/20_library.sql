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

create table public.bookmarks (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    bigint not null references public.items on delete restrict,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id),
  constraint bookmarks_created_sane check (created_at <= now() + interval '5 minutes')
);
create index bookmarks_item on public.bookmarks (item_id);

create table public.favorites (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    bigint not null references public.items on delete restrict,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id),
  constraint favorites_created_sane check (created_at <= now() + interval '5 minutes')
);
create index favorites_item on public.favorites (item_id);

alter table public.bookmarks enable row level security;
alter table public.favorites enable row level security;

create policy "own bookmarks" on public.bookmarks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own favorites" on public.favorites for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.get_timeline(p_before_sort_at timestamptz default null,
                                    p_before_id bigint default null,
                                    p_limit int default 50)
returns table (id bigint, feed_id uuid, url text, title text, summary text, image_url text,
               published_at timestamptz, sort_at timestamptz, reader_ready boolean,
               feed_title text, feed_image_url text, feed_kind public.feed_kind)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select w.feed_id from public.follows w where w.user_id = (select auth.uid())
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where f.starter and f.merged_into is null and (select count(*) from mine) < 3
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
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$$;

create function public.get_saved(p_list text)
returns table (id bigint, feed_id uuid, url text, title text, summary text, image_url text,
               published_at timestamptz, sort_at timestamptz, reader_ready boolean,
               feed_title text, feed_image_url text, feed_kind public.feed_kind,
               saved_at timestamptz)
language sql stable set search_path = '' as $$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at
  from (
    select item_id, created_at from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at from public.favorites
    where p_list = 'favorites' and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$$;

create function public.get_follows()
returns table (id uuid, title text, section text, image_url text, kind public.feed_kind,
               health public.feed_health, followed_at timestamptz)
language sql stable set search_path = '' as $$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$$;

create function public.get_reader(p_item_id bigint)
returns table (id bigint, url text, title text, author text, published_at timestamptz,
               content_html text, feed_title text)
language sql stable set search_path = '' as $$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$$;

create table private.refresh_requests (
  user_id      uuid primary key references auth.users on delete cascade,
  requested_at timestamptz not null
);

create function public.request_refresh()
returns int
language plpgsql security definer set search_path = '' as $$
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
