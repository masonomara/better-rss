CREATE TABLE "public"."requested_domains" (
  "domain"            text                     NOT NULL,
  "requests"          integer                  NOT NULL DEFAULT 1,
  "last_requested_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "requested_domains_pkey" PRIMARY KEY (DOMAIN)
);

ALTER TABLE "public"."requested_domains"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."requested_domains" TO "service_role";

REVOKE ALL ON TABLE "public"."requested_domains" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."requested_domains" TO "postgres";

REVOKE ALL ON TABLE "public"."requested_domains" FROM "anon", "authenticated";
