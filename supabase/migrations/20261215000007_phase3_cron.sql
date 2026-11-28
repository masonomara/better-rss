select cron.schedule_in_database('prune-extractions', '41 4 * * *', '
  delete from private.extractions
  where (ok and extracted_at < now() - interval ''30 days'')
     or (not ok and extracted_at < now() - interval ''1 day'')
', 'postgres', NULL, true);

select cron.schedule_in_database('import-feeds', '* * * * *', '
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = ''project_url'')
               || ''/functions/v1/importer'',
    headers := jsonb_build_object(
                 ''content-type'', ''application/json'',
                 ''x-worker-key'', (select decrypted_secret from vault.decrypted_secrets
                                  where name = ''worker_key'')),
    body    := ''{}''::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from private.import_queue q where q.status = ''queued'' and q.attempts < 3)
', 'postgres', NULL, true);
