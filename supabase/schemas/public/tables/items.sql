CREATE TABLE "public"."items" (
  "id"            bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "feed_id"       uuid                     NOT NULL,
  "item_key"      text                     NOT NULL,
  "url"           text,
  "title"         text                     NOT NULL DEFAULT ''::text,
  "summary"       text                     NOT NULL DEFAULT ''::text,
  "content_html"  text,
  "image_url"     text,
  "author"        text,
  "published_at"  timestamp with time zone,
  "first_seen_at" timestamp with time zone NOT NULL,
  "sort_at"       timestamp with time zone NOT NULL,
  "reader_ready"  boolean                  NOT NULL DEFAULT false,
  "duration_s"    integer,
  CONSTRAINT "items_duration_s_check" CHECK ((duration_s >= 0)),
  CONSTRAINT "items_feed_id_fkey" FOREIGN KEY (feed_id) REFERENCES public.feeds(id) ON DELETE CASCADE,
  CONSTRAINT "items_feed_id_item_key_key" UNIQUE (feed_id, item_key),
  CONSTRAINT "items_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."items"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX items_feed_sort ON public.items USING btree (feed_id, sort_at DESC, id DESC);

CREATE POLICY "catalog is public" ON "public"."items"
  FOR SELECT
  TO "anon", "authenticated"
  USING (true);

REVOKE ALL ON SEQUENCE "public"."items_id_seq" FROM "anon";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."items_id_seq" TO "anon";

REVOKE ALL ON SEQUENCE "public"."items_id_seq" FROM "authenticated";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."items_id_seq" TO "authenticated";

REVOKE ALL ON SEQUENCE "public"."items_id_seq" FROM "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."items_id_seq" TO "postgres";

REVOKE ALL ON SEQUENCE "public"."items_id_seq" FROM "service_role";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."items_id_seq" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."items" TO "service_role";

REVOKE ALL ON TABLE "public"."items" FROM "anon";

GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE "public"."items" TO "anon";

REVOKE ALL ON TABLE "public"."items" FROM "authenticated";

GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE "public"."items" TO "authenticated";

REVOKE ALL ON TABLE "public"."items" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."items" TO "postgres";
