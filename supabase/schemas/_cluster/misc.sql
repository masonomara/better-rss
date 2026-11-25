SELECT cron.schedule_in_database('feed-worker', '* * * * *', '
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = ''project_url'')
               || ''/functions/v1/worker'',
    headers := jsonb_build_object(
                 ''content-type'', ''application/json'',
                 ''x-worker-key'', (select decrypted_secret from vault.decrypted_secrets
                                  where name = ''worker_key'')),
    body    := ''{}''::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from public.feeds f
                where f.next_fetch_at <= now() and f.merged_into is null
                  and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id)))
', 'postgres', NULL, true);

SELECT cron.schedule_in_database('prune-worker-runs', '17 3 * * *', '
  delete from private.worker_runs where started_at < now() - interval ''30 days''
', 'postgres', NULL, true);

SELECT cron.schedule_in_database('tag-feeds', '*/10 * * * *', '
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = ''project_url'')
               || ''/functions/v1/tagger'',
    headers := jsonb_build_object(
                 ''content-type'', ''application/json'',
                 ''x-worker-key'', (select decrypted_secret from vault.decrypted_secrets
                                  where name = ''worker_key'')),
    body    := ''{}''::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from public.feeds f
                where f.tagged_at is null and f.merged_into is null and f.last_success_at is not null)
', 'postgres', NULL, true);

SELECT cron.schedule_in_database('prune-guests', '23 4 * * 0', '
  select public.prune_guests()
', 'postgres', NULL, true);
