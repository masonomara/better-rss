CREATE TABLE "private"."merge_tokens" (
  "token"      uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "guest_id"   uuid                     NOT NULL,
  "expires_at" timestamp with time zone NOT NULL DEFAULT (now() + '00:15:00'::interval),
  CONSTRAINT "merge_tokens_guest_id_fkey" FOREIGN KEY (guest_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "merge_tokens_pkey" PRIMARY KEY (token)
);

ALTER TABLE "private"."merge_tokens"
  ENABLE ROW LEVEL SECURITY;
