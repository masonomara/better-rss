select pgmq.create('fetch_feeds');

create function public.claim_fetch_jobs(p_n int, p_vt_seconds int default 120)
returns table (msg_id bigint, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.message from pgmq.read('fetch_feeds', p_vt_seconds, p_n) r;
$$;

create function public.complete_fetch_job(p_msg_id bigint)
returns boolean
language sql security definer set search_path = '' as $$
  select pgmq.delete('fetch_feeds', p_msg_id);
$$;

revoke execute on function public.claim_fetch_jobs(int, int), public.complete_fetch_job(bigint)
  from public, anon, authenticated;
grant execute on function public.claim_fetch_jobs(int, int), public.complete_fetch_job(bigint)
  to service_role;
