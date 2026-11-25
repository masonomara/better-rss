SET local check_function_bodies = off;

CREATE EXTENSION "pg_trgm" SCHEMA "extensions";

CREATE TABLE "private"."feed_reviews" (
  "feed_id"     uuid                     NOT NULL,
  "safety"      text                     NOT NULL,
  "categories"  text[]                   NOT NULL DEFAULT '{}'::text[],
  "model"       text                     NOT NULL,
  "reviewed_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "feed_reviews_pkey" PRIMARY KEY (feed_id),
  CONSTRAINT "feed_reviews_safety_check" CHECK ((safety = ANY (ARRAY['ok'::text, 'unsafe'::text, 'spam'::text])))
);

CREATE TABLE "public"."feed_topics" (
  "feed_id"  uuid NOT NULL,
  "topic_id" uuid NOT NULL
);

ALTER TABLE "public"."feed_topics"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."topics" (
  "id"   uuid NOT NULL DEFAULT gen_random_uuid(),
  "slug" text NOT NULL,
  "name" text NOT NULL,
  CONSTRAINT "topics_pkey" PRIMARY KEY (id),
  CONSTRAINT "topics_slug_check" CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)),
  CONSTRAINT "topics_slug_key" UNIQUE (slug)
);

ALTER TABLE "public"."topics"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."feeds"
  ADD COLUMN "explore_override" boolean;

ALTER TABLE "public"."feeds"
  ADD COLUMN "categories" text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE "public"."feeds"
  ADD COLUMN "tagged_at" timestamp WITH time zone;

ALTER TABLE "public"."feeds"
  ADD COLUMN "tag_claimed_at" timestamp WITH time zone;

ALTER TABLE "public"."feeds"
  ADD COLUMN "site_host" text GENERATED ALWAYS AS (lower("substring"(COALESCE(site_url, url), '^[a-z]+://(?:www\.)?([^/:?#]+)'::text))) STORED;

ALTER TABLE "public"."feeds"
  ADD COLUMN "search_doc" tsvector GENERATED ALWAYS AS
    (((setweight(to_tsvector('simple'::regconfig, COALESCE(title_override, title)), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, COALESCE(section, ''::text)),
    'B'::"char")) || setweight(to_tsvector('english'::regconfig, COALESCE(description_override, description, ''::text)), 'C'::"char"))) STORED;

CREATE TYPE "public"."topic_source" AS ENUM (
  'ai',
  'admin',
  'crowd'
);

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "source" public.topic_source NOT NULL;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "weight" real NOT NULL;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "model" text;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "assigned_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."topic_status" AS ENUM (
  'proposed',
  'active',
  'rejected',
  'merged'
);

ALTER TABLE "public"."topics"
  ADD COLUMN "status" public.topic_status NOT NULL DEFAULT 'proposed'::public.topic_status;

ALTER TABLE "public"."topics"
  ADD COLUMN "merged_into" uuid;

ALTER TABLE "public"."topics"
  ADD COLUMN "created_by" public.topic_source NOT NULL;

ALTER TABLE "public"."topics"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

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
                                   image_url, etag, last_modified, content_hash, categories)
    values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
            coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
            p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
            p_feed->>'last_modified', p_feed->>'content_hash',
            coalesce((select array_agg(c) from jsonb_array_elements_text(p_feed->'categories') c), '{}'))
    on conflict (url) do update set
      site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
      title = excluded.title, section = excluded.section, description = excluded.description,
      image_url = coalesce(excluded.image_url, f.image_url),
      etag = excluded.etag, last_modified = excluded.last_modified,
      content_hash = excluded.content_hash, categories = excluded.categories
    returning f.id into v_feed_id;
  else
    update public.feeds f set
      site_url = p_feed->>'site_url', kind = (p_feed->>'kind')::public.feed_kind,
      title_raw = coalesce(p_feed->>'title_raw', ''), title = p_feed->>'title',
      section = p_feed->>'section', description = p_feed->>'description',
      image_url = coalesce(p_feed->>'image_url', f.image_url),
      etag = p_feed->>'etag', last_modified = p_feed->>'last_modified',
      content_hash = p_feed->>'content_hash',
      categories = coalesce((select array_agg(c) from jsonb_array_elements_text(p_feed->'categories') c), '{}')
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

ALTER TABLE "private"."feed_reviews"
  ADD CONSTRAINT "feed_reviews_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE;

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE;

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_pkey" PRIMARY KEY (feed_id, topic_id, source);

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_weight_check" CHECK (((weight >= (0)::double precision) AND (weight <= (1)::double precision)));

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;

ALTER TABLE "public"."topics"
  ADD CONSTRAINT "topics_merged_into_fkey" FOREIGN KEY (merged_into) REFERENCES public.topics(id);

CREATE VIEW "private"."feed_followers" AS  SELECT w.feed_id,
    (count(*))::integer AS followers
   FROM (public.follows w
     JOIN auth.users u ON ((u.id = w.user_id)))
  WHERE ((NOT u.is_anonymous) OR (u.created_at < (now() - '2 days'::interval)))
  GROUP BY w.feed_id;

CREATE VIEW "private"."explore_feeds" AS  SELECT f.id,
    COALESCE(c.followers, 0) AS followers
   FROM ((public.feeds f
     LEFT JOIN private.feed_followers c ON ((c.feed_id = f.id)))
     LEFT JOIN private.feed_reviews r ON ((r.feed_id = f.id)))
  WHERE ((f.merged_into IS NULL) AND (f.health <> 'gone'::public.feed_health) AND COALESCE(f.explore_override, ((r.safety = 'ok'::text) AND (COALESCE(c.followers, 0) >= 2))));

CREATE VIEW "private"."feed_topic_weights" AS  SELECT ft.feed_id,
    COALESCE(t.merged_into, t.id) AS topic_id,
    max(ft.weight) AS weight
   FROM (public.feed_topics ft
     JOIN public.topics t ON ((t.id = ft.topic_id)))
  WHERE ((t.status <> 'rejected'::public.topic_status) AND ((ft.source = 'admin'::public.topic_source) OR (NOT (EXISTS ( SELECT 1
           FROM public.feed_topics a
          WHERE ((a.feed_id = ft.feed_id) AND (a.topic_id = ft.topic_id) AND (a.source = 'admin'::public.topic_source)))))))
  GROUP BY ft.feed_id, COALESCE(t.merged_into, t.id)
 HAVING (max(ft.weight) > (0)::double precision);

CREATE VIEW "private"."visible_topics" AS  SELECT t.id,
    t.slug,
    t.name,
    (count(*))::integer AS feeds,
    (sum(e.followers))::integer AS followers
   FROM ((public.topics t
     JOIN private.feed_topic_weights w ON (((w.topic_id = t.id) AND (w.weight >= (0.5)::double precision))))
     JOIN private.explore_feeds e ON ((e.id = w.feed_id)))
  WHERE (t.status = ANY (ARRAY['proposed'::public.topic_status, 'active'::public.topic_status]))
  GROUP BY t.id
 HAVING ((t.status = 'active'::public.topic_status) OR (count(*) >= 3));

CREATE INDEX feed_topics_topic ON public.feed_topics USING btree (topic_id);

CREATE INDEX feeds_search ON public.feeds USING gin (search_doc);

CREATE INDEX feeds_title_trgm ON public.feeds USING gin (lower(COALESCE(title_override, title)) extensions.gin_trgm_ops);

CREATE INDEX feeds_untagged ON public.feeds USING btree (created_at)
  WHERE ((tagged_at IS NULL) AND (merged_into IS NULL));

COMMENT ON EXTENSION "pg_trgm" IS 'text similarity measurement and index searching based on trigrams';
