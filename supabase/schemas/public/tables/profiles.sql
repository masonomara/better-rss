CREATE TABLE "public"."profiles" (
  "user_id"    uuid                     NOT NULL DEFAULT auth.uid(),
  "username"   text                     NOT NULL,
  "nickname"   text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (user_id),
  CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "profiles_username_key" UNIQUE (username),
  CONSTRAINT "profiles_username_check" CHECK ((username ~ '^[a-z0-9_]{3,20}$'::text)),
  CONSTRAINT "profiles_nickname_check" CHECK ((char_length(nickname) <= 50))
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own profile" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."profiles" FROM "anon", "authenticated";

GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";

GRANT ALL ON TABLE "public"."profiles" TO "service_role";
