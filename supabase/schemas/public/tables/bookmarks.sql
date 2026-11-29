CREATE TABLE "public"."bookmarks" (
  "item_id"       bigint                   NOT NULL,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "collection_id" uuid,
  CONSTRAINT "bookmarks_created_sane" CHECK ((created_at <= (now() + '00:05:00'::interval))),
  CONSTRAINT "bookmarks_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT,
  "user_id"       uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "bookmarks_pkey" PRIMARY KEY (user_id, item_id),
  CONSTRAINT "bookmarks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "bookmarks_collection" FOREIGN KEY (collection_id, user_id) REFERENCES public.collections(id, user_id) ON DELETE SET NULL (collection_id)
);

ALTER TABLE "public"."bookmarks"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX bookmarks_collection ON public.bookmarks USING btree (collection_id)
  WHERE (collection_id IS NOT NULL);

CREATE INDEX bookmarks_item ON public.bookmarks USING btree (item_id);

REVOKE ALL ON TABLE "public"."bookmarks" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."bookmarks" TO "service_role";

CREATE POLICY "own bookmarks" ON "public"."bookmarks"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ("collection_id") ON TABLE "public"."bookmarks" FROM "authenticated";

GRANT UPDATE ("collection_id") ON TABLE "public"."bookmarks" TO "authenticated";

REVOKE ALL ("created_at") ON TABLE "public"."bookmarks" FROM "authenticated";

GRANT UPDATE ("created_at") ON TABLE "public"."bookmarks" TO "authenticated";

REVOKE ALL ("item_id") ON TABLE "public"."bookmarks" FROM "authenticated";

GRANT UPDATE ("item_id") ON TABLE "public"."bookmarks" TO "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."bookmarks" TO "authenticated";

REVOKE ALL ON TABLE "public"."bookmarks" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."bookmarks" TO "postgres";

REVOKE ALL ON TABLE "public"."bookmarks" FROM "anon";
