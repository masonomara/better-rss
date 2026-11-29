alter table private.worker_runs add column bytes bigint not null default 0;

create or replace function public.log_worker_run(p_run jsonb)
returns void
language sql
security definer
set search_path to ''
as $function$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms, bytes)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int, coalesce((p_run->>'bytes')::bigint, 0));
$function$;

create or replace function public.worker_status(p_days integer default 1)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'minutes',   p_days * 1440,
    'runs',      (select count(*) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'fetched',   (select coalesce(sum(fetched), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'unchanged', (select coalesce(sum(unchanged), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'failed',    (select coalesce(sum(failed), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'throttled', (select coalesce(sum(throttled), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'errors',    (select coalesce(sum(errors), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'max_ms',    (select coalesce(max(ms), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'bytes',     (select coalesce(sum(bytes), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'feeds',     (select count(*) from public.feeds f
                  where f.merged_into is null
                    and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))),
    'overdue',   (select count(*) from public.feeds f
                  where f.merged_into is null
                    and exists (select 1 from public.follows w where w.feed_id = f.id)
                    and f.next_fetch_at < now() - make_interval(secs => f.fetch_interval_s)),
    'items',     (select count(*) from public.items),
    'items_bytes', pg_total_relation_size('public.items'::regclass),
    'extractions', (select count(*) from private.extractions where extracted_at > now() - make_interval(days => p_days)),
    'extract_failed', (select count(*) from private.extractions where not ok and extracted_at > now() - make_interval(days => p_days)),
    'extract_p95_ms', (select coalesce(percentile_disc(0.95) within group (order by ms), 0) from private.extractions
                       where ok and extracted_at > now() - make_interval(days => p_days)),
    'health',    coalesce((select jsonb_object_agg(health, n) from
                    (select health, count(*) n from public.feeds where merged_into is null group by health) h), '{}'::jsonb)
  );
$function$;

create or replace function public.inline_suggestions(p_limit integer default 3)
returns table (
  id          uuid,
  title       text,
  section     text,
  description text,
  image_url   text,
  kind        public.feed_kind
)
language sql
stable
security definer
set search_path to ''
as $function$
  with mine as (
    select feed_id from public.follows where user_id = (select auth.uid())
  ), best as (
    select distinct on (w.topic_id) p.id, p.title, p.section, p.description, p.image_url, p.kind, e.followers
    from private.feed_topic_weights w
    join private.visible_topics t on t.id = w.topic_id
    join private.explore_feeds e on e.id = w.feed_id
    join public.feeds_public p on p.id = w.feed_id
    where w.weight >= 0.5
      and (select count(*) from mine) < 3
      and w.feed_id not in (select feed_id from mine)
    order by w.topic_id, e.followers desc, p.id
  )
  select distinct on (b.followers, b.id) b.id, b.title, b.section, b.description, b.image_url, b.kind
  from best b
  order by b.followers desc, b.id
  limit least(p_limit, 3);
$function$;
