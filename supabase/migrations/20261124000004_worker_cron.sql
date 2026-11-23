create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('feed-worker', '* * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/worker',
    headers := jsonb_build_object(
                 'content-type', 'application/json',
                 'x-worker-key', (select decrypted_secret from vault.decrypted_secrets
                                  where name = 'worker_key')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from public.feeds
                where next_fetch_at <= now() and merged_into is null)
$$);

select cron.schedule('prune-worker-runs', '17 3 * * *', $$
  delete from private.worker_runs where started_at < now() - interval '30 days'
$$);
