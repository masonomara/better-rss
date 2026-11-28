CREATE TABLE "private"."extractions" (
  "item_id"      bigint                   NOT NULL,
  "ok"           boolean                  NOT NULL,
  "html"         text,
  "words"        integer                  NOT NULL DEFAULT 0,
  "link_density" real                     NOT NULL DEFAULT 1,
  "score"        real                     NOT NULL DEFAULT 0,
  "ms"           integer                  NOT NULL DEFAULT 0,
  "reason"       text,
  "extracted_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "extractions_ok_html" CHECK ((ok = (html IS NOT NULL))),
  CONSTRAINT "extractions_pkey" PRIMARY KEY (item_id),
  CONSTRAINT "extractions_item_id_fkey" FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE
);

CREATE INDEX extractions_extracted_at ON private.extractions USING btree (extracted_at);
