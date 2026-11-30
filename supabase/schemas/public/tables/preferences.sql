CREATE TABLE "public"."preferences" (
  "text_size"      smallint                 NOT NULL DEFAULT 17,
  "theme"          text                     NOT NULL DEFAULT 'original'::text,
  "appearance"     text                     NOT NULL DEFAULT 'system'::text,
  "font"           text                     NOT NULL DEFAULT 'charter'::text,
  "line_spacing"   smallint                 NOT NULL DEFAULT 2,
  "letter_spacing" smallint                 NOT NULL DEFAULT 0,
  "tag_chips"      boolean                  NOT NULL DEFAULT true,
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "bold"           boolean                  NOT NULL DEFAULT false,
  "customize"      boolean                  NOT NULL DEFAULT false,
  "word_spacing"   smallint                 NOT NULL DEFAULT 0,
  "margins"        smallint                 NOT NULL DEFAULT 2,
  "justify"        boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "preferences_appearance_check" CHECK ((appearance = ANY (ARRAY['light'::text, 'dark'::text, 'system'::text]))),
  CONSTRAINT "preferences_font_check" CHECK ((font = ANY (ARRAY['athelas'::text, 'charter'::text, 'georgia'::text, 'iowan'::text, 'palatino'::text, 'sf'::text, 'seravek'::text, 'times'::text]))),
  CONSTRAINT "preferences_letter_spacing_check" CHECK (((letter_spacing >= 0) AND (letter_spacing <= 4))),
  CONSTRAINT "preferences_line_spacing_check" CHECK (((line_spacing >= 0) AND (line_spacing <= 4))),
  CONSTRAINT "preferences_margins_check" CHECK (((margins >= 0) AND (margins <= 4))),
  CONSTRAINT "preferences_text_size_check" CHECK (((text_size >= 14) AND (text_size <= 24))),
  CONSTRAINT "preferences_theme_check" CHECK ((theme = ANY (ARRAY['original'::text, 'quiet'::text, 'paper'::text, 'bold'::text, 'calm'::text, 'focus'::text]))),
  CONSTRAINT "preferences_word_spacing_check" CHECK (((word_spacing >= 0) AND (word_spacing <= 4))),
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
