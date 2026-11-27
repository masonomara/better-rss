CREATE TABLE "public"."collections" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  "name"       text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "collections_pkey" PRIMARY KEY (id),
  CONSTRAINT "collections_id_user_id_key" UNIQUE (id, user_id),
  CONSTRAINT "collections_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "collections_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 60)))
);

ALTER TABLE "public"."collections"
  ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX collections_user_name ON public.collections USING btree (user_id, lower(name));

CREATE POLICY "own collections" ON "public"."collections"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."collections" FROM "anon", "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."collections" TO "authenticated";

GRANT UPDATE (name) ON TABLE "public"."collections" TO "authenticated";

GRANT ALL ON TABLE "public"."collections" TO "service_role";
