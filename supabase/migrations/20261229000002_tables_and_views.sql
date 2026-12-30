-- Tables, indexes, and views (public and private schemas).

create table public.feeds (
  id uuid not null default gen_random_uuid(),
  url text not null,
  site_url text,
  kind public.feed_kind not null default 'article',
  title_raw text not null default '',
  title text not null,
  section text,
  description text,
  image_url text,
  etag text,
  last_modified text,
  content_hash text,
  last_status integer,
  last_fetched_at timestamptz,
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  title_override text,
  description_override text,
  image_override text,
  starter boolean not null default false,
  last_error text,
  fetch_interval_s integer not null default 3600,
  next_fetch_at timestamptz not null default now(),
  consecutive_errors integer not null default 0,
  gone_since timestamptz,
  fetch_ms_avg integer,
  health public.feed_health not null default 'ok',
  redirect_url text,
  redirect_hits integer not null default 0,
  merged_into uuid,
  explore_override boolean,
  categories text[] not null default '{}',
  tagged_at timestamptz,
  tag_claimed_at timestamptz,
  owner_id uuid,
  site_host text generated always as (lower(substring(coalesce(site_url, url) from '^[a-z]+://(?:www\.)?([^/:?#]+)'))) stored,
  search_doc tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title_override, title)), 'A') ||
    setweight(to_tsvector('simple', coalesce(section, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description_override, description, '')), 'C')
  ) stored,
  constraint feeds_pkey primary key (id),
  constraint feeds_url_owner_key unique nulls not distinct (url, owner_id),
  constraint feeds_merged_into_fkey foreign key (merged_into) references public.feeds(id),
  constraint feeds_owner_id_fkey foreign key (owner_id) references auth.users(id) on delete cascade
);

create index feeds_due on public.feeds (next_fetch_at) where merged_into is null;
create index feeds_owner on public.feeds (owner_id) where owner_id is not null;
create index feeds_search on public.feeds using gin (search_doc);
create index feeds_starter on public.feeds (id) where starter;
create index feeds_title_trgm on public.feeds using gin (lower(coalesce(title_override, title)) extensions.gin_trgm_ops);
create index feeds_untagged on public.feeds (created_at) where tagged_at is null and merged_into is null and owner_id is null;

create table public.feed_aliases (
  url text not null,
  feed_id uuid not null,
  constraint feed_aliases_pkey primary key (url),
  constraint feed_aliases_feed_id_fkey foreign key (feed_id) references public.feeds(id) on delete cascade
);

create index feed_aliases_feed on public.feed_aliases (feed_id);

create table public.items (
  id bigint generated always as identity,
  feed_id uuid not null,
  item_key text not null,
  url text,
  title text not null default '',
  summary text not null default '',
  content_html text,
  image_url text,
  author text,
  published_at timestamptz,
  first_seen_at timestamptz not null,
  sort_at timestamptz not null,
  reader_ready boolean not null default false,
  duration_s integer,
  media_url text,
  media_type text,
  constraint items_pkey primary key (id),
  constraint items_feed_id_item_key_key unique (feed_id, item_key),
  constraint items_duration_s_check check (duration_s >= 0),
  constraint items_feed_id_fkey foreign key (feed_id) references public.feeds(id) on delete cascade
);

create index items_feed_sort on public.items (feed_id, sort_at desc, id desc);

create table public.topics (
  id uuid not null default gen_random_uuid(),
  slug text not null,
  name text not null,
  status public.topic_status not null default 'proposed',
  created_by public.topic_source not null,
  created_at timestamptz not null default now(),
  constraint topics_pkey primary key (id),
  constraint topics_slug_key unique (slug),
  constraint topics_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table public.feed_topics (
  feed_id uuid not null,
  topic_id uuid not null,
  source public.topic_source not null,
  weight real not null,
  model text,
  assigned_at timestamptz not null default now(),
  constraint feed_topics_pkey primary key (feed_id, topic_id, source),
  constraint feed_topics_weight_check check (weight >= 0 and weight <= 1),
  constraint feed_topics_feed_id_fkey foreign key (feed_id) references public.feeds(id) on delete cascade,
  constraint feed_topics_topic_id_fkey foreign key (topic_id) references public.topics(id) on delete cascade
);

create index feed_topics_topic on public.feed_topics (topic_id);

create table public.requested_domains (
  domain text not null,
  requests integer not null default 1,
  last_requested_at timestamptz not null default now(),
  constraint requested_domains_pkey primary key (domain)
);

create table public.profiles (
  user_id uuid not null default auth.uid(),
  preferred_name text,
  avatar_data text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_pkey primary key (user_id),
  constraint profiles_preferred_name_check check (
    preferred_name is null or (char_length(trim(preferred_name)) >= 1 and char_length(preferred_name) <= 50)
  ),
  constraint profiles_avatar_data_check check (
    avatar_data is null or (
      char_length(avatar_data) <= 100000
      and avatar_data ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
    )
  ),
  constraint profiles_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create table public.preferences (
  user_id uuid not null default auth.uid(),
  text_size smallint not null default 17,
  theme text not null default 'original',
  appearance text not null default 'system',
  font text not null default 'charter',
  line_spacing smallint not null default 2,
  letter_spacing smallint not null default 0,
  tag_chips boolean not null default true,
  updated_at timestamptz not null default now(),
  bold boolean not null default false,
  customize boolean not null default false,
  word_spacing smallint not null default 0,
  margins smallint not null default 2,
  justify boolean not null default false,
  constraint preferences_pkey primary key (user_id),
  constraint preferences_appearance_check check (appearance in ('light', 'dark', 'system')),
  constraint preferences_font_check check (font in ('athelas', 'charter', 'georgia', 'iowan', 'palatino', 'sf', 'seravek', 'times')),
  constraint preferences_letter_spacing_check check (letter_spacing between 0 and 4),
  constraint preferences_line_spacing_check check (line_spacing between 0 and 4),
  constraint preferences_margins_check check (margins between 0 and 4),
  constraint preferences_text_size_check check (text_size between 14 and 24),
  constraint preferences_theme_check check (theme in ('original', 'quiet', 'paper', 'bold', 'calm', 'focus')),
  constraint preferences_word_spacing_check check (word_spacing between 0 and 4),
  constraint preferences_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create table public.follows (
  user_id uuid not null default auth.uid(),
  feed_id uuid not null,
  created_at timestamptz not null default now(),
  constraint follows_pkey primary key (user_id, feed_id),
  constraint follows_feed_id_fkey foreign key (feed_id) references public.feeds(id) on delete cascade,
  constraint follows_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index follows_feed on public.follows (feed_id);

create table public.tags (
  id uuid not null default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  constraint tags_pkey primary key (id),
  constraint tags_id_user_id_key unique (id, user_id),
  constraint tags_name_check check (char_length(trim(name)) between 1 and 40),
  constraint tags_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create unique index tags_user_name on public.tags (user_id, lower(name));

create table public.feed_tags (
  feed_id uuid not null,
  tag_id uuid not null,
  user_id uuid not null default auth.uid(),
  constraint feed_tags_pkey primary key (user_id, feed_id, tag_id),
  constraint feed_tags_tag_id_user_id_fkey foreign key (tag_id, user_id) references public.tags(id, user_id) on delete cascade,
  constraint feed_tags_user_id_feed_id_fkey foreign key (user_id, feed_id) references public.follows(user_id, feed_id) on delete cascade
);

create index feed_tags_tag on public.feed_tags (tag_id);

create table public.collections (
  id uuid not null default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  icon text not null default 'folder',
  color text not null default 'grey',
  constraint collections_pkey primary key (id),
  constraint collections_id_user_id_key unique (id, user_id),
  constraint collections_color_check check (color in ('grey', 'orange', 'green', 'blue', 'purple', 'pink')),
  constraint collections_icon_check check (icon in ('folder', 'book', 'star', 'flag', 'coffee', 'code', 'music', 'globe')),
  constraint collections_name_check check (char_length(trim(name)) between 1 and 60),
  constraint collections_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create unique index collections_user_name on public.collections (user_id, lower(name));

create table public.bookmarks (
  item_id bigint not null,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  collection_id uuid,
  constraint bookmarks_pkey primary key (user_id, item_id),
  constraint bookmarks_created_sane check (created_at <= now() + interval '5 minutes'),
  constraint bookmarks_collection foreign key (collection_id, user_id) references public.collections(id, user_id) on delete set null (collection_id),
  constraint bookmarks_item_id_fkey foreign key (item_id) references public.items(id) on delete no action,
  constraint bookmarks_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index bookmarks_collection on public.bookmarks (collection_id) where collection_id is not null;
create index bookmarks_item on public.bookmarks (item_id);

create table public.likes (
  item_id bigint not null,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  constraint likes_pkey primary key (user_id, item_id),
  constraint likes_created_sane check (created_at <= now() + interval '5 minutes'),
  constraint likes_item_id_fkey foreign key (item_id) references public.items(id) on delete no action,
  constraint likes_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index likes_item on public.likes (item_id);

create table public.reading_state (
  user_id uuid not null default auth.uid(),
  timeline text not null,
  top_sort_at timestamptz not null,
  top_item_id bigint not null,
  updated_at timestamptz not null default now(),
  constraint reading_state_pkey primary key (user_id, timeline),
  constraint reading_state_timeline_check check (timeline ~ '^(feed|tag:[0-9a-f-]{36}|page:[0-9a-f-]{36})$'),
  constraint reading_state_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create table public.playback_state (
  user_id uuid not null default auth.uid(),
  item_id bigint not null,
  position_s integer not null,
  updated_at timestamptz not null default now(),
  constraint playback_state_pkey primary key (user_id, item_id),
  constraint playback_state_position_s_check check (position_s >= 0),
  constraint playback_state_updated_sane check (updated_at <= now() + interval '5 minutes'),
  constraint playback_state_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade,
  constraint playback_state_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index playback_state_item on public.playback_state (item_id);
create index playback_state_recent on public.playback_state (user_id, updated_at desc);

create table private.merge_tokens (
  token uuid not null default gen_random_uuid(),
  guest_id uuid not null,
  expires_at timestamptz not null default now() + interval '15 minutes',
  constraint merge_tokens_pkey primary key (token),
  constraint merge_tokens_guest_id_fkey foreign key (guest_id) references auth.users(id) on delete cascade
);

create table private.discover_log (
  id bigint generated always as identity,
  user_id uuid not null,
  ip inet,
  at timestamptz not null default now(),
  constraint discover_log_pkey primary key (id)
);

create index discover_log_ip on private.discover_log (ip, at);
create index discover_log_user on private.discover_log (user_id, at);

create table private.article_log (
  id bigint generated always as identity,
  user_id uuid not null,
  ip inet,
  at timestamptz not null default now(),
  constraint article_log_pkey primary key (id)
);

create index article_log_ip on private.article_log (ip, at);
create index article_log_user on private.article_log (user_id, at);

create table private.refresh_requests (
  user_id uuid not null,
  requested_at timestamptz not null,
  constraint refresh_requests_pkey primary key (user_id),
  constraint refresh_requests_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create table private.worker_runs (
  id bigint generated always as identity,
  started_at timestamptz not null default now(),
  claimed integer not null,
  fetched integer not null,
  unchanged integer not null,
  failed integer not null,
  throttled integer not null,
  errors integer not null,
  ms integer not null,
  bytes bigint not null default 0,
  constraint worker_runs_pkey primary key (id)
);

create index worker_runs_started on private.worker_runs (started_at);

create table private.feed_reviews (
  feed_id uuid not null,
  safety text not null,
  categories text[] not null default '{}',
  model text not null,
  reviewed_at timestamptz not null default now(),
  constraint feed_reviews_pkey primary key (feed_id),
  constraint feed_reviews_safety_check check (safety in ('ok', 'unsafe', 'spam')),
  constraint feed_reviews_feed_id_fkey foreign key (feed_id) references public.feeds(id) on delete cascade
);

create table private.site_rules (
  host text not null,
  mode private.site_mode not null,
  note text,
  updated_at timestamptz not null default now(),
  constraint site_rules_pkey primary key (host),
  constraint site_rules_host_check check (host = lower(host) and host !~ '^www\.')
);

insert into private.site_rules (host, mode, note) values
  ('marginalrevolution.com', 'feed', 'Full posts are in the RSS feed; short posts extract poorly'),
  ('ycombinator.com', 'feed', 'Full posts are in the RSS feed; Ghost hero figcaption duplicates body');

create table private.extractions (
  item_id bigint not null,
  ok boolean not null,
  html text,
  words integer not null default 0,
  link_density real not null default 1,
  score real not null default 0,
  ms integer not null default 0,
  reason text,
  extracted_at timestamptz not null default now(),
  constraint extractions_pkey primary key (item_id),
  constraint extractions_ok_html check (ok = (html is not null)),
  constraint extractions_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade
);

create index extractions_extracted_at on private.extractions (extracted_at);

create table private.import_queue (
  id bigint generated always as identity,
  user_id uuid not null,
  url text not null,
  title text,
  tag text,
  status text not null default 'queued',
  attempts smallint not null default 0,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  constraint import_queue_pkey primary key (id),
  constraint import_queue_user_url_key unique (user_id, url),
  constraint import_queue_status_check check (status in ('queued', 'followed', 'no_feed', 'failed', 'reported')),
  constraint import_queue_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);

create index import_queue_due on private.import_queue (created_at) where status = 'queued';

-- Views

create view public.feeds_public with (security_invoker = true) as
  select id,
         url,
         site_url,
         kind,
         coalesce(title_override, title) as title,
         section,
         coalesce(description_override, description) as description,
         coalesce(image_override, image_url) as image_url,
         health,
         last_success_at,
         starter,
         (owner_id is not null) as is_private
  from public.feeds;

create view public.item_cards with (security_invoker = true) as
  select i.id,
         i.feed_id,
         i.url,
         i.title,
         i.summary,
         i.image_url,
         i.published_at,
         i.sort_at,
         i.reader_ready,
         f.title as feed_title,
         f.image_url as feed_image_url,
         f.kind as feed_kind,
         i.duration_s,
         i.media_url
  from public.items i
  join public.feeds_public f on f.id = i.feed_id;

create view private.feed_followers as
  select w.feed_id,
         count(*)::integer as followers
  from public.follows w
  join auth.users u on u.id = w.user_id
  where not u.is_anonymous or u.created_at < now() - interval '2 days'
  group by w.feed_id;

create view private.explore_feeds as
  select f.id,
         coalesce(c.followers, 0) as followers
  from public.feeds f
  left join private.feed_followers c on c.feed_id = f.id
  left join private.feed_reviews r on r.feed_id = f.id
  where f.merged_into is null
    and f.owner_id is null
    and f.health <> 'gone'
    and coalesce(f.explore_override, r.safety = 'ok' and coalesce(c.followers, 0) >= 2);

create view private.feed_topic_weights as
  select ft.feed_id,
         ft.topic_id,
         max(ft.weight) as weight
  from public.feed_topics ft
  join public.topics t on t.id = ft.topic_id
  where t.status <> 'rejected'
    and (ft.source = 'admin' or not exists (
      select 1 from public.feed_topics a
      where a.feed_id = ft.feed_id and a.topic_id = ft.topic_id and a.source = 'admin'))
  group by ft.feed_id, ft.topic_id
  having max(ft.weight) > 0;

create view private.visible_topics as
  select t.id,
         t.slug,
         t.name,
         count(*)::integer as feeds,
         sum(e.followers)::integer as followers
  from public.topics t
  join private.feed_topic_weights w on w.topic_id = t.id and w.weight >= 0.5
  join private.explore_feeds e on e.id = w.feed_id
  where t.status in ('proposed', 'active')
  group by t.id
  having t.status = 'active' or count(*) >= 3;
