CREATE TABLE "public"."feed_aliases" (
  "url"     text NOT NULL,
  "feed_id" uuid NOT NULL,
  CONSTRAINT "feed_aliases_pkey" PRIMARY KEY (url),
  CONSTRAINT "feed_aliases_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE
);

ALTER TABLE "public"."feed_aliases"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX feed_aliases_feed ON public.feed_aliases USING btree (feed_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_aliases" TO "service_role";

REVOKE ALL ON TABLE "public"."feed_aliases" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_aliases" TO "postgres";

REVOKE ALL ON TABLE "public"."feed_aliases" FROM "anon", "authenticated";
