SET local check_function_bodies = off;

DROP FUNCTION "public"."get_saved"(text);

CREATE TABLE "public"."collections" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"       text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "collections_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 60))),
  CONSTRAINT "collections_pkey" PRIMARY KEY (id),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "collections_id_user_id_key" UNIQUE (id, user_id)
);

ALTER TABLE "public"."collections"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."feed_tags" (
  "feed_id" uuid NOT NULL,
  "tag_id"  uuid NOT NULL,
  "user_id" uuid NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "feed_tags_pkey" PRIMARY KEY (user_id, feed_id, tag_id)
);

ALTER TABLE "public"."feed_tags"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "username"   text                     NOT NULL,
  "nickname"   text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "profiles_nickname_check" CHECK ((char_length(nickname) <= 50)),
  CONSTRAINT "profiles_username_check" CHECK ((username ~ '^[a-z0-9_]{3,20}$'::text)),
  CONSTRAINT "profiles_username_key" UNIQUE (username),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."tags" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"       text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "tags_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 40))),
  CONSTRAINT "tags_pkey" PRIMARY KEY (id),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "tags_id_user_id_key" UNIQUE (id, user_id)
);

ALTER TABLE "public"."tags"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."bookmarks"
  ADD COLUMN "collection_id" uuid;

CREATE OR REPLACE FUNCTION public.ensure_collection (
  p_id   uuid,
  p_name text
)
  RETURNS uuid
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.collections as c (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = c.name
  returning c.id;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_tag (
  p_id   uuid,
  p_name text
)
  RETURNS uuid
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.tags as t (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = t.name
  returning t.id;
$function$;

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
    saved_at       timestamp with time zone,
    collection_id  uuid
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at, s.collection_id
  from (
    select item_id, created_at, collection_id from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at, null::uuid from public.likes
    where p_list in ('likes', 'favorites') and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$function$;

CREATE OR REPLACE FUNCTION public.get_tags()
  RETURNS TABLE (
    id       uuid,
    name     text,
    feed_ids uuid[]
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select t.id, t.name, coalesce(array_agg(ft.feed_id) filter (where ft.feed_id is not null), '{}')
  from public.tags t
  left join public.feed_tags ft on ft.tag_id = t.id
  where t.user_id = (select auth.uid())
  group by t.id
  order by lower(t.name);
$function$;

CREATE OR REPLACE FUNCTION public.move_feed_url (
  p_feed_id uuid,
  p_new_url text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_old_url text;
  v_target  uuid;
begin
  select url into v_old_url from public.feeds where id = p_feed_id;
  select id into v_target from public.feeds
  where url = p_new_url and merged_into is null and id <> p_feed_id;

  if v_target is null then
    update public.feeds
    set url = p_new_url, redirect_url = null, redirect_hits = 0
    where id = p_feed_id;
    insert into public.feed_aliases (url, feed_id) values (v_old_url, p_feed_id)
    on conflict (url) do update set feed_id = excluded.feed_id;
    return p_feed_id;
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select user_id, v_target, created_at from public.follows where feed_id = p_feed_id
  on conflict do nothing;
  insert into public.feed_tags (user_id, feed_id, tag_id)
  select user_id, v_target, tag_id from public.feed_tags where feed_id = p_feed_id
  on conflict do nothing;
  delete from public.follows where feed_id = p_feed_id;

  update public.feed_aliases set feed_id = v_target where feed_id = p_feed_id;
  insert into public.feed_aliases (url, feed_id) values (v_old_url, v_target)
  on conflict (url) do update set feed_id = excluded.feed_id;

  update public.feeds t set starter = t.starter or s.starter
  from public.feeds s where t.id = v_target and s.id = p_feed_id;
  update public.feeds set merged_into = v_target, starter = false, redirect_url = null,
                          redirect_hits = 0
  where id = p_feed_id;
  return v_target;
end $function$;

CREATE OR REPLACE FUNCTION public.set_profile (
  p_username text,
  p_nickname text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_name text := lower(trim(p_username));
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'sign up before choosing a username' using errcode = '42501';
  end if;
  if v_name !~ '^[a-z0-9_]{3,20}$' or v_name = any (array[
       'admin', 'administrator', 'support', 'help', 'betterrss', 'better_rss', 'root', 'null',
       'undefined', 'api', 'www', 'about', 'privacy', 'terms', 'contact', 'delete', 'rss']) then
    raise exception 'invalid username' using errcode = '22023';
  end if;
  insert into public.profiles (user_id, username, nickname)
  values (auth.uid(), v_name, nullif(trim(p_nickname), ''))
  on conflict (user_id) do update set username = excluded.username, nickname = excluded.nickname;
end $function$;

CREATE OR REPLACE FUNCTION public.username_available (
  p_username text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)));
$function$;

CREATE INDEX bookmarks_collection ON public.bookmarks USING btree (collection_id)
  WHERE (collection_id IS NOT NULL);

CREATE INDEX feed_tags_tag ON public.feed_tags USING btree (tag_id);

ALTER TABLE "public"."bookmarks"
  ADD CONSTRAINT "bookmarks_collection" FOREIGN KEY (collection_id, user_id) REFERENCES public.collections(id, user_id) ON DELETE SET NULL (collection_id);

ALTER TABLE "public"."collections"
  ADD CONSTRAINT "collections_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX collections_user_name ON public.collections USING btree (user_id, lower(name));

CREATE POLICY "own collections" ON "public"."collections"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

ALTER TABLE "public"."feed_tags"
  ADD CONSTRAINT "feed_tags_user_id_feed_id_fkey" FOREIGN KEY (user_id, feed_id) REFERENCES public.follows(user_id, feed_id) ON DELETE CASCADE;

CREATE POLICY "own feed tags" ON "public"."feed_tags"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE POLICY "own profile" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

ALTER TABLE "public"."feed_tags"
  ADD CONSTRAINT "feed_tags_tag_id_user_id_fkey" FOREIGN KEY (tag_id, user_id) REFERENCES public.tags(id, user_id) ON DELETE CASCADE;

ALTER TABLE "public"."tags"
  ADD CONSTRAINT "tags_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX tags_user_name ON public.tags USING btree (user_id, lower(name));

CREATE POLICY "own tags" ON "public"."tags"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
