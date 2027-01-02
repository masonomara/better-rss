-- Narrow items_id_seq to what production has run on since before Phase 4: service_role may read and draw ids
-- (ingest_feed inserts items as the caller), nobody else touches it. Readers never insert items, so anon and
-- authenticated had no use for it. After this, production matches its migrations with no known drift.
-- Written to be safe to re-run.

revoke all on sequence public.items_id_seq from anon, authenticated;
revoke update on sequence public.items_id_seq from service_role;
