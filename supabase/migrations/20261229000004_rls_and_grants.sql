-- Row Level Security policies and explicit role grants.

-- Enable RLS on all public tables and private.merge_tokens.
alter table public.feeds enable row level security;
alter table public.feed_aliases enable row level security;
alter table public.items enable row level security;
alter table public.topics enable row level security;
alter table public.feed_topics enable row level security;
alter table public.requested_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
alter table public.follows enable row level security;
alter table public.tags enable row level security;
alter table public.feed_tags enable row level security;
alter table public.collections enable row level security;
alter table public.bookmarks enable row level security;
alter table public.likes enable row level security;
alter table public.reading_state enable row level security;
alter table public.playback_state enable row level security;
alter table private.merge_tokens enable row level security;

-- RLS policies
create policy "catalog is public" on public.feeds
  for select to anon, authenticated using (owner_id is null or owner_id = (select auth.uid()));
create policy "catalog is public" on public.items
  for select to anon, authenticated using (
    exists (
      select 1 from public.feeds f
      where f.id = feed_id and (f.owner_id is null or f.owner_id = (select auth.uid()))
    )
  );

create policy "own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  );
create policy "own preferences" on public.preferences
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own follows" on public.follows
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.feeds f
      where f.id = feed_id and (f.owner_id is null or f.owner_id = (select auth.uid()))
    )
  );
create policy "own tags" on public.tags
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own feed tags" on public.feed_tags
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own collections" on public.collections
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own bookmarks" on public.bookmarks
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
create policy "own likes" on public.likes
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
create policy "own positions" on public.reading_state
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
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

-- Schema and sequence grants
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to service_role;

-- Table and view grants (revoke default privileges first, then grant explicitly)
revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;

-- Public read-only catalog (explicit column grant hides operational/redirect fields)
grant select (
  id, url, site_url, kind, title, title_override, section, description,
  description_override, image_url, image_override, health, last_success_at,
  starter, merged_into, owner_id
) on public.feeds to anon, authenticated;
grant select on public.items, public.feeds_public, public.item_cards
  to anon, authenticated;

-- Authenticated user tables
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update on public.preferences to authenticated;
grant select, insert, update, delete on public.follows, public.reading_state to authenticated;
grant select, insert, delete on public.tags, public.feed_tags, public.collections, public.bookmarks, public.likes
  to authenticated;
grant update (name) on public.tags to authenticated;
grant update (name, icon, color) on public.collections to authenticated;
grant update (item_id, collection_id, created_at) on public.bookmarks to authenticated;
grant select, insert on public.playback_state to authenticated;
grant update (position_s, updated_at) on public.playback_state to authenticated;

-- Function execute grants (revoke default privileges first, then allowlist explicitly)
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Callable by anon and authenticated
grant execute on function
  public.get_timeline(timestamptz, bigint, integer, uuid),
  public.get_reader(bigint)
  to anon, authenticated;

-- Callable by authenticated only
grant execute on function
  public.create_merge_token(),
  public.dismiss_import_report(),
  public.ensure_collection(uuid, text),
  public.ensure_tag(uuid, text),
  public.explore_popular(integer, integer),
  public.explore_random(integer),
  public.explore_topics(),
  public.get_feed(uuid),
  public.get_feed_items(uuid, timestamptz, bigint, integer),
  public.get_follows(),
  public.get_import_status(),
  public.get_saved(text),
  public.get_tags(),
  public.import_opml(jsonb),
  public.inline_suggestions(integer),
  public.merge_guest(uuid),
  public.request_refresh(),
  public.search_feeds(text, integer),
  public.search_topics(text, integer),
  public.set_playback(bigint, integer, timestamptz),
  public.set_reading_position(text, timestamptz, bigint),
  public.topic_feeds(uuid, integer, integer)
  to authenticated;
