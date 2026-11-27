CREATE TABLE "public"."feed_topics" (
  "feed_id"     uuid                     NOT NULL,
  "topic_id"    uuid                     NOT NULL,
  "source"      public.topic_source      NOT NULL,
  "weight"      real                     NOT NULL,
  "model"       text,
  "assigned_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "feed_topics_pkey" PRIMARY KEY (feed_id, topic_id, source),
  CONSTRAINT "feed_topics_weight_check" CHECK (((weight >= (0)::double precision) AND (weight <= (1)::double precision))),
  CONSTRAINT "feed_topics_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE,
  CONSTRAINT "feed_topics_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE
);

ALTER TABLE "public"."feed_topics"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX feed_topics_topic ON public.feed_topics USING btree (topic_id);

REVOKE ALL ON TABLE "public"."feed_topics" FROM "anon", "authenticated";

GRANT ALL ON TABLE "public"."feed_topics" TO "service_role";
