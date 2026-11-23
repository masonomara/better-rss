create table private.discover_log (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  ip      inet,
  at      timestamptz not null default now()
);
create index discover_log_user on private.discover_log (user_id, at);
create index discover_log_ip on private.discover_log (ip, at);

create function public.allow_discover(p_user_id uuid, p_ip inet)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.discover_log where at < now() - interval '1 day';
  if (select count(*) from private.discover_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.discover_log
      where ip = p_ip and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  insert into private.discover_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $$;

create table public.requested_domains (
  domain            text primary key,
  requests          int not null default 1,
  last_requested_at timestamptz not null default now()
);
alter table public.requested_domains enable row level security;

create function public.note_requested_domain(p_domain text)
returns void
language sql set search_path = '' as $$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$$;

create table private.worker_runs (
  id         bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  claimed    int not null,
  fetched    int not null,
  unchanged  int not null,
  failed     int not null,
  throttled  int not null,
  errors     int not null,
  ms         int not null
);
create index worker_runs_started on private.worker_runs (started_at);

create function public.log_worker_run(p_run jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int);
$$;

create function public.worker_status(p_days int default 1)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'minutes',   p_days * 1440,
    'runs',      (select count(*) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'fetched',   (select coalesce(sum(fetched), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'unchanged', (select coalesce(sum(unchanged), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'failed',    (select coalesce(sum(failed), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'throttled', (select coalesce(sum(throttled), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'errors',    (select coalesce(sum(errors), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'max_ms',    (select coalesce(max(ms), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'overdue',   (select count(*) from public.feeds f
                  where f.merged_into is null
                    and exists (select 1 from public.follows w where w.feed_id = f.id)
                    and f.next_fetch_at < now() - make_interval(secs => f.fetch_interval_s)),
    'health',    coalesce((select jsonb_object_agg(health, n) from
                    (select health, count(*) n from public.feeds where merged_into is null group by health) h), '{}'::jsonb)
  );
$$;
