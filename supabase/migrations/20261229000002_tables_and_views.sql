-- Tables, indexes, and views (public and private schemas).

create table public.feeds (
  id uuid not null default gen_random_uuid(),
  url text not null,
  site_url text,
  kind feed_kind not null default 'article'::feed_kind,
  title_raw text not null default ''::text,
  title text not null,
  section text,
  description text,
  image_url text,
  etag text,
  last_modified text,
  content_hash text,
  last_status integer,
  last_fetched_at timestamp with time zone,
  last_success_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  title_override text,
  description_override text,
  image_override text,
  starter boolean not null default false,
  last_error text,
  fetch_interval_s integer not null default 3600,
  next_fetch_at timestamp with time zone not null default now(),
  consecutive_errors integer not null default 0,
  gone_since timestamp with time zone,
  fetch_ms_avg integer,
  health feed_health not null default 'ok'::feed_health,
  redirect_url text,
  redirect_hits integer not null default 0,
  merged_into uuid,
  explore_override boolean,
  categories text[] not null default '{}'::text[],
  tagged_at timestamp with time zone,
  tag_claimed_at timestamp with time zone,
  site_host text generated always as (lower("substring"(COALESCE(site_url, url), '^[a-z]+://(?:www\.)?([^/:?#]+)'::text))) stored,
  search_doc tsvector generated always as (((setweight(to_tsvector('simple'::regconfig, COALESCE(title_override, title)), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, COALESCE(section, ''::text)), 'B'::"char")) || setweight(to_tsvector('english'::regconfig, COALESCE(description_override, description, ''::text)), 'C'::"char"))) stored,
  constraint feeds_pkey PRIMARY KEY (id),
  constraint feeds_url_key UNIQUE (url),
  constraint feeds_merged_into_fkey FOREIGN KEY (merged_into) REFERENCES feeds(id)
);

CREATE INDEX feeds_due ON public.feeds USING btree (next_fetch_at) WHERE (merged_into IS NULL);

CREATE INDEX feeds_search ON public.feeds USING gin (search_doc);

CREATE INDEX feeds_starter ON public.feeds USING btree (id) WHERE starter;

CREATE INDEX feeds_title_trgm ON public.feeds USING gin (lower(COALESCE(title_override, title)) extensions.gin_trgm_ops);

CREATE INDEX feeds_untagged ON public.feeds USING btree (created_at) WHERE ((tagged_at IS NULL) AND (merged_into IS NULL));

create table public.feed_aliases (
  url text not null,
  feed_id uuid not null,
  constraint feed_aliases_pkey PRIMARY KEY (url),
  constraint feed_aliases_feed_id_fkey FOREIGN KEY (feed_id) REFERENCES feeds(id) ON DELETE CASCADE
);

CREATE INDEX feed_aliases_feed ON public.feed_aliases USING btree (feed_id);

create table public.items (
  id bigint generated always as identity,
  feed_id uuid not null,
  item_key text not null,
  url text,
  title text not null default ''::text,
  summary text not null default ''::text,
  content_html text,
  image_url text,
  author text,
  published_at timestamp with time zone,
  first_seen_at timestamp with time zone not null,
  sort_at timestamp with time zone not null,
  reader_ready boolean not null default false,
  duration_s integer,
  constraint items_pkey PRIMARY KEY (id),
  constraint items_feed_id_item_key_key UNIQUE (feed_id, item_key),
  constraint items_duration_s_check CHECK ((duration_s >= 0)),
  constraint items_feed_id_fkey FOREIGN KEY (feed_id) REFERENCES feeds(id) ON DELETE CASCADE
);

CREATE INDEX items_feed_sort ON public.items USING btree (feed_id, sort_at DESC, id DESC);

create table public.topics (
  id uuid not null default gen_random_uuid(),
  slug text not null,
  name text not null,
  status topic_status not null default 'proposed'::topic_status,
  merged_into uuid,
  created_by topic_source not null,
  created_at timestamp with time zone not null default now(),
  constraint topics_pkey PRIMARY KEY (id),
  constraint topics_slug_key UNIQUE (slug),
  constraint topics_slug_check CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)),
  constraint topics_merged_into_fkey FOREIGN KEY (merged_into) REFERENCES topics(id)
);

create table public.feed_topics (
  feed_id uuid not null,
  topic_id uuid not null,
  source topic_source not null,
  weight real not null,
  model text,
  assigned_at timestamp with time zone not null default now(),
  constraint feed_topics_pkey PRIMARY KEY (feed_id, topic_id, source),
  constraint feed_topics_weight_check CHECK (((weight >= (0)::double precision) AND (weight <= (1)::double precision))),
  constraint feed_topics_feed_id_fkey FOREIGN KEY (feed_id) REFERENCES feeds(id) ON DELETE CASCADE,
  constraint feed_topics_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
);

CREATE INDEX feed_topics_topic ON public.feed_topics USING btree (topic_id);

create table public.requested_domains (
  domain text not null,
  requests integer not null default 1,
  last_requested_at timestamp with time zone not null default now(),
  constraint requested_domains_pkey PRIMARY KEY (domain)
);

create table public.profiles (
  username text not null,
  nickname text,
  created_at timestamp with time zone not null default now(),
  user_id uuid not null default auth.uid(),
  constraint profiles_pkey PRIMARY KEY (user_id),
  constraint profiles_username_key UNIQUE (username),
  constraint profiles_nickname_check CHECK ((char_length(nickname) <= 50)),
  constraint profiles_username_check CHECK ((username ~ '^[a-z0-9_]{3,20}$'::text)),
  constraint profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

create table public.preferences (
  user_id uuid not null default auth.uid(),
  text_size smallint not null default 17,
  theme text not null default 'original'::text,
  appearance text not null default 'system'::text,
  font text not null default 'charter'::text,
  line_spacing smallint not null default 2,
  letter_spacing smallint not null default 0,
  tag_chips boolean not null default true,
  updated_at timestamp with time zone not null default now(),
  bold boolean not null default false,
  customize boolean not null default false,
  word_spacing smallint not null default 0,
  margins smallint not null default 2,
  justify boolean not null default false,
  constraint preferences_pkey PRIMARY KEY (user_id),
  constraint preferences_appearance_check CHECK ((appearance = ANY (ARRAY['light'::text, 'dark'::text, 'system'::text]))),
  constraint preferences_font_check CHECK ((font = ANY (ARRAY['athelas'::text, 'charter'::text, 'georgia'::text, 'iowan'::text, 'palatino'::text, 'sf'::text, 'seravek'::text, 'times'::text]))),
  constraint preferences_letter_spacing_check CHECK (((letter_spacing >= 0) AND (letter_spacing <= 4))),
  constraint preferences_line_spacing_check CHECK (((line_spacing >= 0) AND (line_spacing <= 4))),
  constraint preferences_margins_check CHECK (((margins >= 0) AND (margins <= 4))),
  constraint preferences_text_size_check CHECK (((text_size >= 14) AND (text_size <= 24))),
  constraint preferences_theme_check CHECK ((theme = ANY (ARRAY['original'::text, 'quiet'::text, 'paper'::text, 'bold'::text, 'calm'::text, 'focus'::text]))),
  constraint preferences_word_spacing_check CHECK (((word_spacing >= 0) AND (word_spacing <= 4))),
  constraint preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

create table public.follows (
  user_id uuid not null default auth.uid(),
  feed_id uuid not null,
  created_at timestamp with time zone not null default now(),
  constraint follows_pkey PRIMARY KEY (user_id, feed_id),
  constraint follows_feed_id_fkey FOREIGN KEY (feed_id) REFERENCES feeds(id) ON DELETE CASCADE,
  constraint follows_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX follows_feed ON public.follows USING btree (feed_id);

create table public.tags (
  id uuid not null default gen_random_uuid(),
  name text not null,
  created_at timestamp with time zone not null default now(),
  user_id uuid not null default auth.uid(),
  constraint tags_pkey PRIMARY KEY (id),
  constraint tags_id_user_id_key UNIQUE (id, user_id),
  constraint tags_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 40))),
  constraint tags_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX tags_user_name ON public.tags USING btree (user_id, lower(name));

create table public.feed_tags (
  feed_id uuid not null,
  tag_id uuid not null,
  user_id uuid not null default auth.uid(),
  constraint feed_tags_pkey PRIMARY KEY (user_id, feed_id, tag_id),
  constraint feed_tags_tag_id_user_id_fkey FOREIGN KEY (tag_id, user_id) REFERENCES tags(id, user_id) ON DELETE CASCADE,
  constraint feed_tags_user_id_feed_id_fkey FOREIGN KEY (user_id, feed_id) REFERENCES follows(user_id, feed_id) ON DELETE CASCADE
);

CREATE INDEX feed_tags_tag ON public.feed_tags USING btree (tag_id);

create table public.collections (
  id uuid not null default gen_random_uuid(),
  name text not null,
  created_at timestamp with time zone not null default now(),
  user_id uuid not null default auth.uid(),
  icon text not null default 'folder'::text,
  color text not null default 'grey'::text,
  constraint collections_pkey PRIMARY KEY (id),
  constraint collections_id_user_id_key UNIQUE (id, user_id),
  constraint collections_color_check CHECK ((color = ANY (ARRAY['grey'::text, 'orange'::text, 'green'::text, 'blue'::text, 'purple'::text, 'pink'::text]))),
  constraint collections_icon_check CHECK ((icon = ANY (ARRAY['folder'::text, 'book'::text, 'star'::text, 'flag'::text, 'coffee'::text, 'code'::text, 'music'::text, 'globe'::text]))),
  constraint collections_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 60))),
  constraint collections_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX collections_user_name ON public.collections USING btree (user_id, lower(name));

create table public.bookmarks (
  item_id bigint not null,
  created_at timestamp with time zone not null default now(),
  user_id uuid not null default auth.uid(),
  collection_id uuid,
  constraint bookmarks_pkey PRIMARY KEY (user_id, item_id),
  constraint bookmarks_created_sane CHECK ((created_at <= (now() + '00:05:00'::interval))),
  constraint bookmarks_collection FOREIGN KEY (collection_id, user_id) REFERENCES collections(id, user_id) ON DELETE SET NULL (collection_id),
  constraint bookmarks_item_id_fkey FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE RESTRICT,
  constraint bookmarks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX bookmarks_collection ON public.bookmarks USING btree (collection_id) WHERE (collection_id IS NOT NULL);

CREATE INDEX bookmarks_item ON public.bookmarks USING btree (item_id);

create table public.likes (
  item_id bigint not null,
  created_at timestamp with time zone not null default now(),
  user_id uuid not null default auth.uid(),
  constraint likes_pkey PRIMARY KEY (user_id, item_id),
  constraint likes_created_sane CHECK ((created_at <= (now() + '00:05:00'::interval))),
  constraint likes_item_id_fkey FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE RESTRICT,
  constraint likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX likes_item ON public.likes USING btree (item_id);

create table public.reading_state (
  user_id uuid not null default auth.uid(),
  timeline text not null,
  top_sort_at timestamp with time zone not null,
  top_item_id bigint not null,
  updated_at timestamp with time zone not null default now(),
  constraint reading_state_pkey PRIMARY KEY (user_id, timeline),
  constraint reading_state_timeline_check CHECK ((timeline ~ '^(feed|tag:[0-9a-f-]{36}|page:[0-9a-f-]{36})$'::text)),
  constraint reading_state_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

create table private.merge_tokens (
  token uuid not null default gen_random_uuid(),
  guest_id uuid not null,
  expires_at timestamp with time zone not null default (now() + '00:15:00'::interval),
  constraint merge_tokens_pkey PRIMARY KEY (token),
  constraint merge_tokens_guest_id_fkey FOREIGN KEY (guest_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

create table private.discover_log (
  id bigint generated always as identity,
  user_id uuid not null,
  ip inet,
  at timestamp with time zone not null default now(),
  constraint discover_log_pkey PRIMARY KEY (id)
);

CREATE INDEX discover_log_ip ON private.discover_log USING btree (ip, at);

CREATE INDEX discover_log_user ON private.discover_log USING btree (user_id, at);

create table private.article_log (
  id bigint generated always as identity,
  user_id uuid not null,
  ip inet,
  at timestamp with time zone not null default now(),
  constraint article_log_pkey PRIMARY KEY (id)
);

CREATE INDEX article_log_ip ON private.article_log USING btree (ip, at);

CREATE INDEX article_log_user ON private.article_log USING btree (user_id, at);

create table private.refresh_requests (
  user_id uuid not null,
  requested_at timestamp with time zone not null,
  constraint refresh_requests_pkey PRIMARY KEY (user_id),
  constraint refresh_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

create table private.worker_runs (
  id bigint generated always as identity,
  started_at timestamp with time zone not null default now(),
  claimed integer not null,
  fetched integer not null,
  unchanged integer not null,
  failed integer not null,
  throttled integer not null,
  errors integer not null,
  ms integer not null,
  bytes bigint not null default 0,
  constraint worker_runs_pkey PRIMARY KEY (id)
);

CREATE INDEX worker_runs_started ON private.worker_runs USING btree (started_at);

create table private.feed_reviews (
  feed_id uuid not null,
  safety text not null,
  categories text[] not null default '{}'::text[],
  model text not null,
  reviewed_at timestamp with time zone not null default now(),
  constraint feed_reviews_pkey PRIMARY KEY (feed_id),
  constraint feed_reviews_safety_check CHECK ((safety = ANY (ARRAY['ok'::text, 'unsafe'::text, 'spam'::text]))),
  constraint feed_reviews_feed_id_fkey FOREIGN KEY (feed_id) REFERENCES feeds(id) ON DELETE CASCADE
);

create table private.site_rules (
  host text not null,
  mode private.site_mode not null,
  note text,
  updated_at timestamp with time zone not null default now(),
  constraint site_rules_pkey PRIMARY KEY (host),
  constraint site_rules_host_check CHECK (((host = lower(host)) AND (host !~ '^www\.'::text)))
);

create table private.extractions (
  item_id bigint not null,
  ok boolean not null,
  html text,
  words integer not null default 0,
  link_density real not null default 1,
  score real not null default 0,
  ms integer not null default 0,
  reason text,
  extracted_at timestamp with time zone not null default now(),
  constraint extractions_pkey PRIMARY KEY (item_id),
  constraint extractions_ok_html CHECK ((ok = (html IS NOT NULL))),
  constraint extractions_item_id_fkey FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

CREATE INDEX extractions_extracted_at ON private.extractions USING btree (extracted_at);

create table private.import_queue (
  id bigint generated always as identity,
  user_id uuid not null,
  url text not null,
  title text,
  tag text,
  status text not null default 'queued'::text,
  attempts smallint not null default 0,
  claimed_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  done_at timestamp with time zone,
  constraint import_queue_pkey PRIMARY KEY (id),
  constraint import_queue_user_url_key UNIQUE (user_id, url),
  constraint import_queue_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'followed'::text, 'no_feed'::text, 'failed'::text, 'reported'::text]))),
  constraint import_queue_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX import_queue_due ON private.import_queue USING btree (created_at) WHERE (status = 'queued'::text);

-- Views

create view public.feeds_public with (security_invoker=true) as
 SELECT id,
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
   FROM feeds;

create view public.item_cards with (security_invoker=true) as
 SELECT i.id,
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
    f.kind AS feed_kind,
    i.duration_s
   FROM items i
     JOIN feeds_public f ON f.id = i.feed_id;

create view private.feed_followers as
 SELECT w.feed_id,
    count(*)::integer AS followers
   FROM follows w
     JOIN auth.users u ON u.id = w.user_id
  WHERE NOT u.is_anonymous OR u.created_at < (now() - '2 days'::interval)
  GROUP BY w.feed_id;

create view private.explore_feeds as
 SELECT f.id,
    COALESCE(c.followers, 0) AS followers
   FROM feeds f
     LEFT JOIN private.feed_followers c ON c.feed_id = f.id
     LEFT JOIN private.feed_reviews r ON r.feed_id = f.id
  WHERE f.merged_into IS NULL AND f.health <> 'gone'::feed_health AND COALESCE(f.explore_override, r.safety = 'ok'::text AND COALESCE(c.followers, 0) >= 2);

create view private.feed_topic_weights as
 SELECT ft.feed_id,
    COALESCE(t.merged_into, t.id) AS topic_id,
    max(ft.weight) AS weight
   FROM feed_topics ft
     JOIN topics t ON t.id = ft.topic_id
  WHERE t.status <> 'rejected'::topic_status AND (ft.source = 'admin'::topic_source OR NOT (EXISTS ( SELECT 1
           FROM feed_topics a
          WHERE a.feed_id = ft.feed_id AND a.topic_id = ft.topic_id AND a.source = 'admin'::topic_source)))
  GROUP BY ft.feed_id, (COALESCE(t.merged_into, t.id))
 HAVING max(ft.weight) > 0::double precision;

create view private.visible_topics as
 SELECT t.id,
    t.slug,
    t.name,
    count(*)::integer AS feeds,
    sum(e.followers)::integer AS followers
   FROM topics t
     JOIN private.feed_topic_weights w ON w.topic_id = t.id AND w.weight >= 0.5::double precision
     JOIN private.explore_feeds e ON e.id = w.feed_id
  WHERE t.status = ANY (ARRAY['proposed'::topic_status, 'active'::topic_status])
  GROUP BY t.id
 HAVING t.status = 'active'::topic_status OR count(*) >= 3;
