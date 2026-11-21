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
