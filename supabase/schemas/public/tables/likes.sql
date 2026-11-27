CREATE TABLE "public"."likes" (
  "item_id"    bigint                   NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "likes_created_sane" CHECK ((created_at <= (now() + '00:05:00'::interval))),
  CONSTRAINT "likes_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT,
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "likes_pkey" PRIMARY KEY (user_id, item_id),
  CONSTRAINT "likes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

ALTER TABLE "public"."likes"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX likes_item ON public.likes USING btree (item_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."likes" TO "service_role";

CREATE POLICY "own likes" ON "public"."likes"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."likes" FROM "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."likes" TO "authenticated";

REVOKE ALL ON TABLE "public"."likes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."likes" TO "postgres";

REVOKE ALL ON TABLE "public"."likes" FROM "anon";
