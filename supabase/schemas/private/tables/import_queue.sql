CREATE TABLE "private"."import_queue" (
  "id"         bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id"    uuid                     NOT NULL,
  "url"        text                     NOT NULL,
  "title"      text,
  "tag"        text,
  "status"     text                     NOT NULL DEFAULT 'queued'::text,
  "attempts"   smallint                 NOT NULL DEFAULT 0,
  "claimed_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "done_at"    timestamp with time zone,
  CONSTRAINT "import_queue_pkey" PRIMARY KEY (id),
  CONSTRAINT "import_queue_status_check" CHECK ((status = ANY (ARRAY['queued'::text, 'followed'::text, 'no_feed'::text, 'failed'::text, 'reported'::text]))),
  CONSTRAINT "import_queue_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "import_queue_user_url_key" UNIQUE (user_id, url)
);

CREATE INDEX import_queue_due ON private.import_queue USING btree (created_at)
  WHERE (status = 'queued'::text);
