CREATE TABLE "public"."preferences" (
  "text_size"      smallint                 NOT NULL DEFAULT 17,
  "theme"          text                     NOT NULL DEFAULT 'white'::text,
  "appearance"     text                     NOT NULL DEFAULT 'system'::text,
  "font"           text                     NOT NULL DEFAULT 'charter'::text,
  "line_spacing"   text                     NOT NULL DEFAULT 'normal'::text,
  "letter_spacing" text                     NOT NULL DEFAULT 'normal'::text,
  "tag_chips"      boolean                  NOT NULL DEFAULT true,
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "preferences_appearance_check" CHECK ((appearance = ANY (ARRAY['light'::text, 'dark'::text, 'system'::text]))),
  CONSTRAINT "preferences_font_check" CHECK ((font = ANY (ARRAY['charter'::text, 'iowan'::text, 'georgia'::text, 'sf'::text, 'avenir'::text, 'helvetica'::text]))),
  CONSTRAINT "preferences_letter_spacing_check" CHECK ((letter_spacing = ANY (ARRAY['tight'::text, 'normal'::text, 'wide'::text]))),
  CONSTRAINT "preferences_line_spacing_check" CHECK ((line_spacing = ANY (ARRAY['tight'::text, 'normal'::text, 'loose'::text]))),
  CONSTRAINT "preferences_text_size_check" CHECK (((text_size >= 14) AND (text_size <= 24))),
  CONSTRAINT "preferences_theme_check" CHECK ((theme = ANY (ARRAY['white'::text, 'paper'::text, 'grey'::text, 'night'::text]))),
  "user_id"        uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "preferences_pkey" PRIMARY KEY (user_id),
  CONSTRAINT "preferences_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

ALTER TABLE "public"."preferences"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."preferences" TO "service_role";

CREATE POLICY "own preferences" ON "public"."preferences"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."preferences" FROM "authenticated";

GRANT INSERT, SELECT, UPDATE ON TABLE "public"."preferences" TO "authenticated";

REVOKE ALL ON TABLE "public"."preferences" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."preferences" TO "postgres";

REVOKE ALL ON TABLE "public"."preferences" FROM "anon";
