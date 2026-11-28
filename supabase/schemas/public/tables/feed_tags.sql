CREATE TABLE "public"."feed_tags" (
  "feed_id" uuid NOT NULL,
  "tag_id"  uuid NOT NULL,
  "user_id" uuid NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "feed_tags_pkey" PRIMARY KEY (user_id, feed_id, tag_id),
  CONSTRAINT "feed_tags_user_id_feed_id_fkey" FOREIGN KEY (user_id, feed_id) REFERENCES public.follows(user_id, feed_id) ON DELETE CASCADE,
  CONSTRAINT "feed_tags_tag_id_user_id_fkey" FOREIGN KEY (tag_id, user_id) REFERENCES public.tags(id, user_id) ON DELETE CASCADE
);

ALTER TABLE "public"."feed_tags"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX feed_tags_tag ON public.feed_tags USING btree (tag_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_tags" TO "service_role";

CREATE POLICY "own feed tags" ON "public"."feed_tags"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."feed_tags" FROM "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."feed_tags" TO "authenticated";

REVOKE ALL ON TABLE "public"."feed_tags" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feed_tags" TO "postgres";

REVOKE ALL ON TABLE "public"."feed_tags" FROM "anon";
