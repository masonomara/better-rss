CREATE TABLE "public"."topics" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "slug"        text                     NOT NULL,
  "name"        text                     NOT NULL,
  "status"      public.topic_status      NOT NULL DEFAULT 'proposed'::public.topic_status,
  "merged_into" uuid,
  "created_by"  public.topic_source      NOT NULL,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "topics_pkey" PRIMARY KEY (id),
  CONSTRAINT "topics_slug_key" UNIQUE (slug),
  CONSTRAINT "topics_slug_check" CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)),
  CONSTRAINT "topics_merged_into_fkey" FOREIGN KEY (merged_into) REFERENCES public.topics(id)
);

ALTER TABLE "public"."topics"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."topics" FROM "anon", "authenticated";

GRANT ALL ON TABLE "public"."topics" TO "service_role";
