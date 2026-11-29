CREATE TABLE "private"."article_log" (
  "id"      bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid                     NOT NULL,
  "ip"      inet,
  "at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "article_log_pkey" PRIMARY KEY (id)
);

CREATE INDEX article_log_ip ON private.article_log USING btree (ip, at);

CREATE INDEX article_log_user ON private.article_log USING btree (user_id, at);
