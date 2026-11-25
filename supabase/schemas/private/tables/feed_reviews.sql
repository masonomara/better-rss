CREATE TABLE "private"."feed_reviews" (
  "feed_id"     uuid                     NOT NULL,
  "safety"      text                     NOT NULL,
  "categories"  text[]                   NOT NULL DEFAULT '{}'::text[],
  "model"       text                     NOT NULL,
  "reviewed_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "feed_reviews_pkey" PRIMARY KEY (feed_id),
  CONSTRAINT "feed_reviews_safety_check" CHECK ((safety = ANY (ARRAY['ok'::text, 'unsafe'::text, 'spam'::text]))),
  CONSTRAINT "feed_reviews_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE
);
