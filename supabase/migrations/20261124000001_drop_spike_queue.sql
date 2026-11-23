drop function public.claim_fetch_jobs(int, int);
drop function public.complete_fetch_job(bigint);
select pgmq.drop_queue('fetch_feeds');
drop extension if exists pgmq;
