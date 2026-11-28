CREATE TABLE "private"."worker_runs" (
  "id"         bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "started_at" timestamp with time zone NOT NULL DEFAULT now(),
  "claimed"    integer                  NOT NULL,
  "fetched"    integer                  NOT NULL,
  "unchanged"  integer                  NOT NULL,
  "failed"     integer                  NOT NULL,
  "throttled"  integer                  NOT NULL,
  "errors"     integer                  NOT NULL,
  "ms"         integer                  NOT NULL,
  "bytes"      bigint                   NOT NULL DEFAULT 0,
  CONSTRAINT "worker_runs_pkey" PRIMARY KEY (id)
);

CREATE INDEX worker_runs_started ON private.worker_runs USING btree (started_at);
