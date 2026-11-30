-- One-off: merge two real accounts into one, for a person who signed up twice
-- (for example once with Apple and once with Google). Modelled on public.merge_guest.
--
-- 1. Find the two user ids. Run this on its own first; it lists every real account with how it signs in
--    and its collections, so the one holding "recipes" is easy to spot:
--      select u.id, u.email, u.raw_app_meta_data->'providers' as providers, u.created_at,
--             (select string_agg(c.name, ', ') from public.collections c where c.user_id = u.id) as collections,
--             (select count(*) from public.bookmarks b where b.user_id = u.id) as bookmarks
--      from auth.users u where not coalesce(u.is_anonymous, false) order by u.created_at;
-- 2. Paste the two ids over <KEEP_ID> (the account to keep) and <DROP_ID> (the account to merge in and
--    delete) on the two lines just below "declare", keeping the quotes.
-- 3. Run the whole script. It ends in ROLLBACK, so nothing changes; read the NOTICE lines.
-- 4. When the notices look right, change the last line to COMMIT and run again.
--
-- The kept account wins where both have something: its username, settings and reading position
-- (unless the other is further ahead). Collections and tags merge by name. A bookmark in both
-- keeps the kept account's collection, or takes the other's if it had none. The dropped account's
-- sign-in identities move over, so both Apple and Google sign in to the kept account afterwards.

begin;

do $merge$
declare
  keep_text constant text := '<KEEP_ID>';
  drop_text constant text := '<DROP_ID>';
  keep uuid;
  drop_id uuid;
  apple_token text;
  n int;
begin
  if keep_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or drop_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Replace <KEEP_ID> and <DROP_ID> near the top of the script with the two user ids (step 1 finds them), keeping the quotes';
  end if;
  keep := keep_text::uuid;
  drop_id := drop_text::uuid;

  if keep = drop_id then
    raise exception 'KEEP and DROP are the same account';
  end if;
  if (select count(*) from auth.users where id in (keep, drop_id) and not coalesce(is_anonymous, false)) <> 2 then
    raise exception 'both ids must be existing, non-guest accounts';
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select keep, feed_id, created_at from public.follows where user_id = drop_id
  on conflict do nothing;
  get diagnostics n = row_count;
  raise notice 'follows moved: %', n;

  insert into public.tags (user_id, name, created_at)
  select keep, g.name, g.created_at from public.tags g where g.user_id = drop_id
  on conflict (user_id, lower(name)) do nothing;

  insert into public.feed_tags (user_id, feed_id, tag_id)
  select keep, gft.feed_id, a.id
  from public.feed_tags gft
  join public.tags g on g.id = gft.tag_id
  join public.tags a on a.user_id = keep and lower(a.name) = lower(g.name)
  where gft.user_id = drop_id
  on conflict do nothing;
  get diagnostics n = row_count;
  raise notice 'feed tags moved: %', n;

  insert into public.collections (user_id, name, created_at, icon, color)
  select keep, g.name, g.created_at, g.icon, g.color from public.collections g where g.user_id = drop_id
  on conflict (user_id, lower(name)) do nothing;
  get diagnostics n = row_count;
  raise notice 'collections moved: %', n;

  insert into public.bookmarks as b (user_id, item_id, created_at, collection_id)
  select keep, d.item_id, d.created_at, a.id
  from public.bookmarks d
  left join public.collections g on g.id = d.collection_id
  left join public.collections a on a.user_id = keep and lower(a.name) = lower(g.name)
  where d.user_id = drop_id
  on conflict (user_id, item_id) do update
    set collection_id = coalesce(b.collection_id, excluded.collection_id);
  get diagnostics n = row_count;
  raise notice 'bookmarks moved or filed: %', n;

  insert into public.likes (user_id, item_id, created_at)
  select keep, item_id, created_at from public.likes where user_id = drop_id
  on conflict do nothing;
  get diagnostics n = row_count;
  raise notice 'likes moved: %', n;

  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id, updated_at)
  select keep, g.timeline, g.top_sort_at, g.top_item_id, g.updated_at
  from public.reading_state g where g.user_id = drop_id
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);

  insert into public.preferences (user_id, text_size, theme, appearance, font, bold, customize, line_spacing,
                                  letter_spacing, word_spacing, margins, justify, tag_chips, updated_at)
  select keep, text_size, theme, appearance, font, bold, customize, line_spacing,
         letter_spacing, word_spacing, margins, justify, tag_chips, updated_at
  from public.preferences where user_id = drop_id
  on conflict (user_id) do nothing;

  insert into private.import_queue (user_id, url, title, tag, status, attempts, created_at, done_at)
  select keep, url, title, tag, status, attempts, created_at, done_at
  from private.import_queue where user_id = drop_id
  on conflict (user_id, url) do nothing;

  if not exists (select 1 from public.profiles where user_id = keep) then
    update public.profiles set user_id = keep where user_id = drop_id;
    get diagnostics n = row_count;
    raise notice 'username moved: %', n;
  end if;

  select decrypted_secret into apple_token from vault.decrypted_secrets where name = 'apple_refresh:' || drop_id;
  if apple_token is not null then
    if not exists (select 1 from vault.secrets where name = 'apple_refresh:' || keep) then
      perform public.store_apple_refresh_token(keep, apple_token);
    end if;
    delete from vault.secrets where name = 'apple_refresh:' || drop_id;
  end if;

  update auth.identities set user_id = keep where user_id = drop_id;
  get diagnostics n = row_count;
  raise notice 'sign-in identities moved: %', n;

  update auth.users u
  set raw_app_meta_data = jsonb_set(
    coalesce(u.raw_app_meta_data, '{}'),
    '{providers}',
    (select to_jsonb(array_agg(distinct p order by p)) from (
       select jsonb_array_elements_text(coalesce(raw_app_meta_data->'providers', '[]')) as p
       from auth.users where id in (keep, drop_id)) all_providers))
  where u.id = keep;

  delete from auth.users where id = drop_id;
  raise notice 'deleted account %', drop_id;
end
$merge$;

rollback;
