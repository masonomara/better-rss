CREATE TABLE "public"."favorites" (
  "item_id"    bigint                   NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "favorites_created_sane" CHECK ((created_at <= (now() + '00:05:00'::interval))),
  CONSTRAINT "favorites_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT,
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "favorites_pkey" PRIMARY KEY (user_id, item_id),
  CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

ALTER TABLE "public"."favorites"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX favorites_item ON public.favorites USING btree (item_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."favorites" TO "service_role";

CREATE POLICY "own favorites" ON "public"."favorites"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."favorites" FROM "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."favorites" TO "authenticated";

REVOKE ALL ON TABLE "public"."favorites" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."favorites" TO "postgres";

REVOKE ALL ON TABLE "public"."favorites" FROM "anon";
