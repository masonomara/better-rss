CREATE TABLE "private"."refresh_requests" (
  "user_id"      uuid                     NOT NULL,
  "requested_at" timestamp with time zone NOT NULL,
  CONSTRAINT "refresh_requests_pkey" PRIMARY KEY (user_id),
  CONSTRAINT "refresh_requests_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
