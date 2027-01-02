-- Local only: lets pg_cron reach the worker on this machine. Production sets these Vault secrets by hand.
-- worker_key must match WORKER_KEY in supabase/functions/.env.
select vault.create_secret('http://kong:8000', 'project_url');
select vault.create_secret('local-worker-key', 'worker_key');
