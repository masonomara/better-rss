CREATE TABLE "private"."discover_log" (
  "id"      bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid                     NOT NULL,
  "ip"      inet,
  "at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "discover_log_pkey" PRIMARY KEY (id)
);

CREATE INDEX discover_log_ip ON private.discover_log USING btree (ip, at);

CREATE INDEX discover_log_user ON private.discover_log USING btree (user_id, at);
