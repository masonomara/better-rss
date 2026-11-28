CREATE TABLE "public"."feed_topics" (
  "feed_id"  uuid NOT NULL,
  "topic_id" uuid NOT NULL,
  CONSTRAINT "feed_topics_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE,
  CONSTRAINT "feed_topics_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE
);

ALTER TABLE "public"."feed_topics"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "source" public.topic_source NOT NULL;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "weight" real NOT NULL;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "model" text;

ALTER TABLE "public"."feed_topics"
  ADD COLUMN "assigned_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_pkey" PRIMARY KEY (feed_id, topic_id, source);

ALTER TABLE "public"."feed_topics"
  ADD CONSTRAINT "feed_topics_weight_check" CHECK (((weight >= (0)::double precision) AND (weight <= (1)::double precision)));

CREATE INDEX feed_topics_topic ON public.feed_topics USING btree (topic_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_topics" TO "service_role";

REVOKE ALL ON TABLE "public"."feed_topics" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_topics" TO "postgres";

REVOKE ALL ON TABLE "public"."feed_topics" FROM "anon", "authenticated";
