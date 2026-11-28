CREATE TABLE "private"."site_rules" (
  "host" text NOT NULL,
  CONSTRAINT "site_rules_host_check" CHECK (((host = lower(host)) AND (host !~ '^www\.'::text))),
  CONSTRAINT "site_rules_pkey" PRIMARY KEY (host)
);

ALTER TABLE "private"."site_rules"
  ADD COLUMN "mode" private.site_mode NOT NULL;

ALTER TABLE "private"."site_rules"
  ADD COLUMN "note" text;

ALTER TABLE "private"."site_rules"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();
