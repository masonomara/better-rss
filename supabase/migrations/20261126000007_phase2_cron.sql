select cron.schedule('tag-feeds', '*/10 * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/tagger',
    headers := jsonb_build_object(
                 'content-type', 'application/json',
                 'x-worker-key', (select decrypted_secret from vault.decrypted_secrets
                                  where name = 'worker_key')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from public.feeds f
                where f.tagged_at is null and f.merged_into is null and f.last_success_at is not null)
$$);

select cron.schedule('prune-guests', '23 4 * * 0', $$
  select public.prune_guests()
$$);
