CREATE TABLE "public"."tags" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  "name"       text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "tags_pkey" PRIMARY KEY (id),
  CONSTRAINT "tags_id_user_id_key" UNIQUE (id, user_id),
  CONSTRAINT "tags_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "tags_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 40)))
);

ALTER TABLE "public"."tags"
  ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX tags_user_name ON public.tags USING btree (user_id, lower(name));

CREATE POLICY "own tags" ON "public"."tags"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."tags" FROM "anon", "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."tags" TO "authenticated";

GRANT UPDATE (name) ON TABLE "public"."tags" TO "authenticated";

GRANT ALL ON TABLE "public"."tags" TO "service_role";
