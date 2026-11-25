alter table public.favorites rename to likes;
alter table public.likes rename constraint favorites_pkey to likes_pkey;
alter table public.likes rename constraint favorites_created_sane to likes_created_sane;
alter table public.likes rename constraint favorites_item_id_fkey to likes_item_id_fkey;
alter table public.likes rename constraint favorites_user_id_fkey to likes_user_id_fkey;
alter index public.favorites_item rename to likes_item;
alter policy "own favorites" on public.likes rename to "own likes";

create view public.favorites with (security_invoker = true) as
  select user_id, item_id, created_at from public.likes;

revoke all on public.favorites from anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;

CREATE OR REPLACE FUNCTION public.get_saved (
  p_list text
)
  RETURNS TABLE (
    id             bigint,
    feed_id        uuid,
    url            text,
    title          text,
    summary        text,
    image_url      text,
    published_at   timestamp with time zone,
    sort_at        timestamp with time zone,
    reader_ready   boolean,
    feed_title     text,
    feed_image_url text,
    feed_kind      public.feed_kind,
    saved_at       timestamp with time zone
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at
  from (
    select item_id, created_at from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at from public.likes
    where p_list in ('likes', 'favorites') and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$function$;

CREATE OR REPLACE FUNCTION public.merge_guest (
  p_token uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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

  insert into public.bookmarks (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.bookmarks where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.likes (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.likes where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $function$;
