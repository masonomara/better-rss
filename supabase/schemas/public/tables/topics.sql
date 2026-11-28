CREATE TABLE "public"."topics" (
  "id"   uuid NOT NULL DEFAULT gen_random_uuid(),
  "slug" text NOT NULL,
  "name" text NOT NULL,
  CONSTRAINT "topics_pkey" PRIMARY KEY (id),
  CONSTRAINT "topics_slug_check" CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)),
  CONSTRAINT "topics_slug_key" UNIQUE (slug)
);

ALTER TABLE "public"."topics"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."topics"
  ADD COLUMN "status" public.topic_status NOT NULL DEFAULT 'proposed'::public.topic_status;

ALTER TABLE "public"."topics"
  ADD COLUMN "merged_into" uuid;

ALTER TABLE "public"."topics"
  ADD COLUMN "created_by" public.topic_source NOT NULL;

ALTER TABLE "public"."topics"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."topics"
  ADD CONSTRAINT "topics_merged_into_fkey" FOREIGN KEY (merged_into) REFERENCES public.topics(id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."topics" TO "service_role";

REVOKE ALL ON TABLE "public"."topics" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."topics" TO "postgres";

REVOKE ALL ON TABLE "public"."topics" FROM "anon", "authenticated";
