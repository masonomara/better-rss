-- Scheduled pg_cron jobs.

select cron.schedule('feed-worker', '* * * * *', $$
  select private.call_worker()
  where exists (select 1 from public.feeds f
                where f.next_fetch_at <= now() and f.merged_into is null
                  and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id)))
$$);

select cron.schedule('import-feeds', '* * * * *', $$
  select private.call_worker('/importer')
  where exists (select 1 from private.import_queue q where q.status = 'queued' and q.attempts < 3)
$$);

select cron.schedule('tag-feeds', '*/10 * * * *', $$
  select private.call_worker('/tagger')
  where exists (select 1 from public.feeds f
                where f.tagged_at is null and f.merged_into is null
                  and f.owner_id is null and f.last_success_at is not null)
$$);

select cron.schedule('prune-worker-runs', '17 3 * * *', $$
  delete from private.worker_runs where started_at < now() - interval '30 days'
$$);

select cron.schedule('prune-guests', '23 4 * * 0', $$
  select public.prune_guests()
$$);

select cron.schedule('prune-extractions', '41 4 * * *', $$
  delete from private.extractions
  where (ok and extracted_at < now() - interval '30 days')
     or (not ok and extracted_at < now() - interval '1 day')
$$);

select cron.schedule('prune-private-feeds', '11 5 * * *', $$
  delete from public.feeds f
  where f.owner_id is not null
    and coalesce(f.last_fetched_at, f.created_at) < now() - interval '30 days'
    and not exists (select 1 from public.follows w where w.feed_id = f.id)
    and not exists (
      select 1 from public.items i
      where i.feed_id = f.id
        and (exists (select 1 from public.bookmarks b where b.item_id = i.id)
             or exists (select 1 from public.likes l where l.item_id = i.id))
    )
$$);
