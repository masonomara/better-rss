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

  insert into public.favorites (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.favorites where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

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

create function public.read_apple_refresh_token(p_user_id uuid)
returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'apple_refresh:' || p_user_id
$$;
