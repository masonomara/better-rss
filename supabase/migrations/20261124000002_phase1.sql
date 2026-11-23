SET local check_function_bodies = off;

DROP FUNCTION "public"."find_feed"(text);

DROP FUNCTION "public"."ingest_feed"(jsonb, jsonb, text[]);

DROP FUNCTION "public"."touch_feed"(uuid, integer);

CREATE TABLE "private"."discover_log" (
  "id"      bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid                     NOT NULL,
  "ip"      inet,
  "at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "discover_log_pkey" PRIMARY KEY (id)
);

CREATE TABLE "private"."refresh_requests" (
  "user_id"      uuid                     NOT NULL,
  "requested_at" timestamp with time zone NOT NULL,
  CONSTRAINT "refresh_requests_pkey" PRIMARY KEY (user_id)
);

CREATE TABLE "private"."worker_runs" (
  "id"         bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "started_at" timestamp with time zone NOT NULL DEFAULT now(),
  "claimed"    integer                  NOT NULL,
  "fetched"    integer                  NOT NULL,
  "unchanged"  integer                  NOT NULL,
  "failed"     integer                  NOT NULL,
  "throttled"  integer                  NOT NULL,
  "errors"     integer                  NOT NULL,
  "ms"         integer                  NOT NULL,
  CONSTRAINT "worker_runs_pkey" PRIMARY KEY (id)
);

CREATE TABLE "public"."bookmarks" (
  "item_id"    bigint                   NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "bookmarks_created_sane" CHECK ((created_at <= (now() + '00:05:00'::interval))),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "bookmarks_pkey" PRIMARY KEY (user_id, item_id)
);

ALTER TABLE "public"."bookmarks"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."favorites" (
  "item_id"    bigint                   NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "favorites_created_sane" CHECK ((created_at <= (now() + '00:05:00'::interval))),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "favorites_pkey" PRIMARY KEY (user_id, item_id)
);

ALTER TABLE "public"."favorites"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."requested_domains" (
  "domain"            text                     NOT NULL,
  "requests"          integer                  NOT NULL DEFAULT 1,
  "last_requested_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "requested_domains_pkey" PRIMARY KEY (DOMAIN)
);

ALTER TABLE "public"."requested_domains"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."feeds"
  ADD COLUMN "title_override" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "description_override" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "image_override" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "starter" boolean NOT NULL DEFAULT false;

ALTER TABLE "public"."feeds"
  ADD COLUMN "last_error" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "fetch_interval_s" integer NOT NULL DEFAULT 3600;

ALTER TABLE "public"."feeds"
  ADD COLUMN "next_fetch_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."feeds"
  ADD COLUMN "consecutive_errors" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."feeds"
  ADD COLUMN "gone_since" timestamp WITH time zone;

ALTER TABLE "public"."feeds"
  ADD COLUMN "fetch_ms_avg" integer;

ALTER TABLE "public"."items"
  ADD COLUMN "reader_ready" boolean NOT NULL DEFAULT false;

CREATE TYPE "public"."feed_health" AS ENUM (
  'ok',
  'slow',
  'failing',
  'gone'
);

ALTER TABLE "public"."feeds"
  ADD COLUMN "health" public.feed_health NOT NULL DEFAULT 'ok'::public.feed_health;

ALTER TABLE "public"."feeds"
  ADD COLUMN "redirect_url" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "redirect_hits" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."feeds"
  ADD COLUMN "merged_into" uuid;

CREATE OR REPLACE FUNCTION public.allow_discover (
  p_user_id uuid,
  p_ip      inet
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from private.discover_log where at < now() - interval '1 day';
  if (select count(*) from private.discover_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.discover_log
      where ip = p_ip and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  insert into private.discover_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_due_feeds (
  p_limit         integer,
  p_lease_seconds integer DEFAULT 300
)
  RETURNS TABLE (
    id                 uuid,
    url                text,
    etag               text,
    last_modified      text,
    content_hash       text,
    last_fetched_at    timestamp with time zone,
    fetch_interval_s   integer,
    consecutive_errors integer,
    gone_since         timestamp with time zone,
    fetch_ms_avg       integer,
    redirect_url       text,
    redirect_hits      integer,
    followers          bigint
  )
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  with due as (
    select f.id
    from public.feeds f
    where f.next_fetch_at <= now()
      and f.merged_into is null
      and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))
    order by f.next_fetch_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f
  set next_fetch_at = now() + make_interval(secs => p_lease_seconds)
  from due
  where f.id = due.id
  returning f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
            f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
            f.redirect_url, f.redirect_hits,
            (select count(*) from public.follows w where w.feed_id = f.id);
$function$;

CREATE OR REPLACE FUNCTION public.find_feed (
  p_url text
)
  RETURNS TABLE (
    id                 uuid,
    url                text,
    etag               text,
    last_modified      text,
    content_hash       text,
    last_fetched_at    timestamp with time zone,
    fetch_interval_s   integer,
    consecutive_errors integer,
    gone_since         timestamp with time zone,
    fetch_ms_avg       integer,
    redirect_url       text,
    redirect_hits      integer,
    followers          bigint
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
         f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
         f.redirect_url, f.redirect_hits,
         (select count(*) from public.follows w where w.feed_id = f.id)
  from public.feeds f
  where f.merged_into is null
    and (f.url = p_url
         or f.id = (select a.feed_id from public.feed_aliases a where a.url = p_url))
  order by f.url = p_url desc
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_follows()
  RETURNS TABLE (
    id          uuid,
    title       text,
    section     text,
    image_url   text,
    kind        public.feed_kind,
    health      public.feed_health,
    followed_at timestamp with time zone
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$function$;

CREATE OR REPLACE FUNCTION public.get_reader (
  p_item_id bigint
)
  RETURNS TABLE (
    id           bigint,
    url          text,
    title        text,
    author       text,
    published_at timestamp with time zone,
    content_html text,
    feed_title   text
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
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
    select item_id, created_at from public.favorites
    where p_list = 'favorites' and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$function$;

CREATE OR REPLACE FUNCTION public.get_timeline (
  p_before_sort_at timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_before_id      bigint                   DEFAULT NULL::bigint,
  p_limit          integer                  DEFAULT 50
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
    feed_kind      public.feed_kind
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.ingest_feed (
  p_feed    jsonb,
  p_items   jsonb,
  p_aliases text[] DEFAULT '{}'::text[],
  p_feed_id uuid   DEFAULT NULL::uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_feed_id  uuid := p_feed_id;
  v_inserted int;
  v_updated  int;
begin
  if v_feed_id is null then
    insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                   image_url, etag, last_modified, content_hash)
    values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
            coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
            p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
            p_feed->>'last_modified', p_feed->>'content_hash')
    on conflict (url) do update set
      site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
      title = excluded.title, section = excluded.section, description = excluded.description,
      image_url = coalesce(excluded.image_url, f.image_url),
      etag = excluded.etag, last_modified = excluded.last_modified,
      content_hash = excluded.content_hash
    returning f.id into v_feed_id;
  else
    update public.feeds f set
      site_url = p_feed->>'site_url', kind = (p_feed->>'kind')::public.feed_kind,
      title_raw = coalesce(p_feed->>'title_raw', ''), title = p_feed->>'title',
      section = p_feed->>'section', description = p_feed->>'description',
      image_url = coalesce(p_feed->>'image_url', f.image_url),
      etag = p_feed->>'etag', last_modified = p_feed->>'last_modified',
      content_hash = p_feed->>'content_hash'
    where f.id = v_feed_id;
  end if;

  insert into public.feed_aliases (url, feed_id)
  select a, v_feed_id from unnest(p_aliases) as a
  where a is distinct from p_feed->>'url'
  on conflict (url) do nothing;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz,
      reader_ready boolean)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at,
                                   reader_ready)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at, coalesce(reader_ready, false)
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at,
      reader_ready = excluded.reader_ready
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at,
           i.reader_ready)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at, excluded.reader_ready)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $function$;

CREATE OR REPLACE FUNCTION public.log_worker_run (
  p_run jsonb
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int);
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

  insert into public.favorites (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.favorites where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  delete from auth.users where id = v_guest and is_anonymous;
  return jsonb_build_object('moved', v_moved);
end $function$;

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

CREATE OR REPLACE FUNCTION public.note_requested_domain (
  p_domain text
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$function$;

CREATE OR REPLACE FUNCTION public.record_fetch (
  p_feed_id uuid,
  p_update  jsonb
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  update public.feeds set
    last_fetched_at    = now(),
    last_success_at    = case when (p_update->>'success')::boolean then now() else last_success_at end,
    last_status        = (p_update->>'last_status')::int,
    last_error         = p_update->>'last_error',
    fetch_interval_s   = (p_update->>'fetch_interval_s')::int,
    next_fetch_at      = (p_update->>'next_fetch_at')::timestamptz,
    consecutive_errors = (p_update->>'consecutive_errors')::int,
    gone_since         = (p_update->>'gone_since')::timestamptz,
    fetch_ms_avg       = (p_update->>'fetch_ms_avg')::int,
    health             = (p_update->>'health')::public.feed_health,
    redirect_url       = p_update->>'redirect_url',
    redirect_hits      = (p_update->>'redirect_hits')::int
  where id = p_feed_id;
$function$;

CREATE OR REPLACE FUNCTION public.request_refresh()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.worker_status (
  p_days integer DEFAULT 1
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'minutes',   p_days * 1440,
    'runs',      (select count(*) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'fetched',   (select coalesce(sum(fetched), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'unchanged', (select coalesce(sum(unchanged), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'failed',    (select coalesce(sum(failed), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'throttled', (select coalesce(sum(throttled), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'errors',    (select coalesce(sum(errors), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'max_ms',    (select coalesce(max(ms), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'overdue',   (select count(*) from public.feeds f
                  where f.merged_into is null
                    and exists (select 1 from public.follows w where w.feed_id = f.id)
                    and f.next_fetch_at < now() - make_interval(secs => f.fetch_interval_s)),
    'health',    coalesce((select jsonb_object_agg(health, n) from
                    (select health, count(*) n from public.feeds where merged_into is null group by health) h), '{}'::jsonb)
  );
$function$;

ALTER TABLE "private"."refresh_requests"
  ADD CONSTRAINT "refresh_requests_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."bookmarks"
  ADD CONSTRAINT "bookmarks_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT;

ALTER TABLE "public"."favorites"
  ADD CONSTRAINT "favorites_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT;

ALTER TABLE "public"."feeds"
  ADD CONSTRAINT "feeds_merged_into_fkey" FOREIGN KEY (merged_into) REFERENCES public.feeds(id);

CREATE VIEW "public"."feeds_public" WITH (security_invoker=true) AS  SELECT id,
    url,
    site_url,
    kind,
    COALESCE(title_override, title) AS title,
    section,
    COALESCE(description_override, description) AS description,
    COALESCE(image_override, image_url) AS image_url,
    health,
    last_success_at,
    starter
   FROM public.feeds;

CREATE VIEW "public"."item_cards" WITH (security_invoker=true) AS  SELECT i.id,
    i.feed_id,
    i.url,
    i.title,
    i.summary,
    i.image_url,
    i.published_at,
    i.sort_at,
    i.reader_ready,
    f.title AS feed_title,
    f.image_url AS feed_image_url,
    f.kind AS feed_kind
   FROM (public.items i
     JOIN public.feeds_public f ON ((f.id = i.feed_id)));

CREATE INDEX discover_log_ip ON private.discover_log USING btree (ip, at);

CREATE INDEX discover_log_user ON private.discover_log USING btree (user_id, at);

CREATE INDEX worker_runs_started ON private.worker_runs USING btree (started_at);

CREATE INDEX bookmarks_item ON public.bookmarks USING btree (item_id);

CREATE INDEX favorites_item ON public.favorites USING btree (item_id);

CREATE INDEX feeds_due ON public.feeds USING btree (next_fetch_at)
  WHERE (merged_into IS NULL);

CREATE INDEX feeds_starter ON public.feeds USING btree (id)
  WHERE starter;

ALTER TABLE "public"."bookmarks"
  ADD CONSTRAINT "bookmarks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE POLICY "own bookmarks" ON "public"."bookmarks"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

ALTER TABLE "public"."favorites"
  ADD CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE POLICY "own favorites" ON "public"."favorites"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
