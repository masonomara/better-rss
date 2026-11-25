CREATE TABLE "public"."feeds" (
  "id"       uuid NOT NULL DEFAULT gen_random_uuid(),
  "url"      text NOT NULL,
  "site_url" text,
  CONSTRAINT "feeds_pkey" PRIMARY KEY (id),
  CONSTRAINT "feeds_url_key" UNIQUE (url)
);

ALTER TABLE "public"."feeds"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."feeds"
  ADD COLUMN "kind" public.feed_kind NOT NULL DEFAULT 'article'::public.feed_kind;

ALTER TABLE "public"."feeds"
  ADD COLUMN "title_raw" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "title" text NOT NULL;

ALTER TABLE "public"."feeds"
  ADD COLUMN "section" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "description" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "image_url" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "etag" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "last_modified" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "content_hash" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "last_status" integer;

ALTER TABLE "public"."feeds"
  ADD COLUMN "last_fetched_at" timestamp WITH time zone;

ALTER TABLE "public"."feeds"
  ADD COLUMN "last_success_at" timestamp WITH time zone;

ALTER TABLE "public"."feeds"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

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

ALTER TABLE "public"."feeds"
  ADD COLUMN "health" public.feed_health NOT NULL DEFAULT 'ok'::public.feed_health;

ALTER TABLE "public"."feeds"
  ADD COLUMN "redirect_url" text;

ALTER TABLE "public"."feeds"
  ADD COLUMN "redirect_hits" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."feeds"
  ADD COLUMN "merged_into" uuid;

ALTER TABLE "public"."feeds"
  ADD CONSTRAINT "feeds_merged_into_fkey" FOREIGN KEY (merged_into) REFERENCES public.feeds(id);

CREATE INDEX feeds_due ON public.feeds USING btree (next_fetch_at)
  WHERE (merged_into IS NULL);

CREATE INDEX feeds_starter ON public.feeds USING btree (id)
  WHERE starter;

CREATE POLICY "catalog is public" ON "public"."feeds"
  FOR SELECT
  TO "anon", "authenticated"
  USING (true);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feeds" TO "service_role";

REVOKE ALL ON TABLE "public"."feeds" FROM "anon";

GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE "public"."feeds" TO "anon";

REVOKE ALL ON TABLE "public"."feeds" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE "public"."feeds" TO "authenticated";

REVOKE ALL ON TABLE "public"."feeds" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feeds" TO "postgres";
