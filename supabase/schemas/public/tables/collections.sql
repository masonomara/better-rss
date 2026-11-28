CREATE TABLE "public"."collections" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"       text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "icon"       text                     NOT NULL DEFAULT 'folder'::text,
  "color"      text                     NOT NULL DEFAULT 'grey'::text,
  CONSTRAINT "collections_color_check" CHECK ((color = ANY (ARRAY['grey'::text, 'orange'::text, 'green'::text, 'blue'::text, 'purple'::text, 'pink'::text]))),
  CONSTRAINT "collections_icon_check"
    CHECK ((icon = ANY (ARRAY['folder'::text, 'book'::text, 'star'::text, 'flag'::text, 'coffee'::text, 'code'::text, 'music'::text, 'globe'::text]))),
  CONSTRAINT "collections_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 60))),
  CONSTRAINT "collections_pkey" PRIMARY KEY (id),
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "collections_id_user_id_key" UNIQUE (id, user_id),
  CONSTRAINT "collections_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

ALTER TABLE "public"."collections"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."collections" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collections" TO "service_role";

CREATE UNIQUE INDEX collections_user_name ON public.collections USING btree (user_id, lower(name));

CREATE POLICY "own collections" ON "public"."collections"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ("color") ON TABLE "public"."collections" FROM "authenticated";

GRANT UPDATE ("color") ON TABLE "public"."collections" TO "authenticated";

REVOKE ALL ("icon") ON TABLE "public"."collections" FROM "authenticated";

GRANT UPDATE ("icon") ON TABLE "public"."collections" TO "authenticated";

REVOKE ALL ("name") ON TABLE "public"."collections" FROM "authenticated";

GRANT UPDATE ("name") ON TABLE "public"."collections" TO "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."collections" TO "authenticated";

REVOKE ALL ON TABLE "public"."collections" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collections" TO "postgres";

REVOKE ALL ON TABLE "public"."collections" FROM "anon";
