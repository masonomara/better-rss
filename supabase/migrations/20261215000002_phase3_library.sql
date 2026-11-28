create table public.reading_state (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  timeline    text not null,
  top_sort_at timestamptz not null,
  top_item_id bigint not null,
  updated_at  timestamptz not null default now(),
  constraint reading_state_pkey primary key (user_id, timeline),
  constraint reading_state_timeline_check check (timeline ~ '^(feed|tag:[0-9a-f-]{36}|page:[0-9a-f-]{36})$')
);

alter table public.reading_state enable row level security;

create policy "own positions" on public.reading_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.set_reading_position(p_timeline text, p_sort_at timestamptz, p_item_id bigint)
returns void
language sql
set search_path to ''
as $function$
  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id)
  values ((select auth.uid()), p_timeline, p_sort_at, p_item_id)
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
$function$;

create table public.preferences (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text_size      smallint not null default 17,
  theme          text not null default 'white',
  appearance     text not null default 'system',
  font           text not null default 'charter',
  line_spacing   text not null default 'normal',
  letter_spacing text not null default 'normal',
  tag_chips      boolean not null default true,
  updated_at     timestamptz not null default now(),
  constraint preferences_pkey primary key (user_id),
  constraint preferences_text_size_check check (text_size between 14 and 24),
  constraint preferences_theme_check check (theme in ('white', 'paper', 'grey', 'night')),
  constraint preferences_appearance_check check (appearance in ('light', 'dark', 'system')),
  constraint preferences_font_check check (font in ('charter', 'iowan', 'georgia', 'sf', 'avenir', 'helvetica')),
  constraint preferences_line_spacing_check check (line_spacing in ('tight', 'normal', 'loose')),
  constraint preferences_letter_spacing_check check (letter_spacing in ('tight', 'normal', 'wide'))
);

alter table public.preferences enable row level security;

create policy "own preferences" on public.preferences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter table public.collections
  add column icon text not null default 'folder',
  add column color text not null default 'grey',
  add constraint collections_icon_check
    check (icon in ('folder', 'book', 'star', 'flag', 'coffee', 'code', 'music', 'globe')),
  add constraint collections_color_check
    check (color in ('grey', 'orange', 'green', 'blue', 'purple', 'pink'));

create or replace function public.merge_guest(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_guest uuid;
  v_moved int;
  v_rows  int;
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

  insert into public.tags (user_id, name, created_at)
  select auth.uid(), g.name, g.created_at from public.tags g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

  insert into public.feed_tags (user_id, feed_id, tag_id)
  select auth.uid(), gft.feed_id, a.id
  from public.feed_tags gft
  join public.tags g on g.id = gft.tag_id
  join public.tags a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
  where gft.user_id = v_guest
  on conflict do nothing;

  insert into public.collections (user_id, name, created_at, icon, color)
  select auth.uid(), g.name, g.created_at, g.icon, g.color from public.collections g where g.user_id = v_guest
  on conflict (user_id, lower(name)) do nothing;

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

  insert into public.preferences (user_id, text_size, theme, appearance, font, line_spacing,
                                  letter_spacing, tag_chips, updated_at)
  select auth.uid(), text_size, theme, appearance, font, line_spacing, letter_spacing, tag_chips, updated_at
  from public.preferences where user_id = v_guest
  on conflict (user_id) do nothing;

  insert into private.import_queue (user_id, url, title, tag, status, attempts, created_at, done_at)
  select auth.uid(), url, title, tag, status, attempts, created_at, done_at
  from private.import_queue where user_id = v_guest
  on conflict (user_id, url) do nothing;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $function$;
