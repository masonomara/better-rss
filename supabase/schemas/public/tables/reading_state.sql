CREATE TABLE "public"."reading_state" (
  "timeline"    text                     NOT NULL,
  "top_sort_at" timestamp with time zone NOT NULL,
  "top_item_id" bigint                   NOT NULL,
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "reading_state_timeline_check" CHECK ((timeline ~ '^(feed|tag:[0-9a-f-]{36}|page:[0-9a-f-]{36})$'::text)),
  "user_id"     uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "reading_state_pkey" PRIMARY KEY (user_id, timeline),
  CONSTRAINT "reading_state_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

ALTER TABLE "public"."reading_state"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."reading_state" TO "service_role";

CREATE POLICY "own positions" ON "public"."reading_state"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."reading_state" FROM "authenticated";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."reading_state" TO "authenticated";

REVOKE ALL ON TABLE "public"."reading_state" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."reading_state" TO "postgres";

REVOKE ALL ON TABLE "public"."reading_state" FROM "anon";
