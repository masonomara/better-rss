create table private.import_queue (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  url        text not null,
  title      text,
  tag        text,
  status     text not null default 'queued',
  attempts   smallint not null default 0,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  constraint import_queue_user_url_key unique (user_id, url),
  constraint import_queue_status_check check (status in ('queued', 'followed', 'no_feed', 'failed', 'reported'))
);

create index import_queue_due on private.import_queue (created_at) where status = 'queued';

create or replace function public.import_opml(p_feeds jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user     uuid := (select auth.uid());
  v_followed int := 0;
  v_queued   int := 0;
  v_feed     uuid;
  v_tag      uuid;
  r          record;
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_feeds) <> 'array' or jsonb_array_length(p_feeds) > 1000 then
    raise exception 'too many feeds' using errcode = '22023';
  end if;

  for r in
    select distinct on (x->>'url') x->>'url' as url, nullif(trim(x->>'title'), '') as title,
           nullif(trim(x->>'tag'), '') as tag
    from jsonb_array_elements(p_feeds) x
    where x->>'url' ~ '^https?://'
  loop
    select f.id into v_feed from public.find_feed(r.url) f;
    if v_feed is null then
      insert into private.import_queue (user_id, url, title, tag)
      values (v_user, r.url, r.title, left(r.tag, 40))
      on conflict (user_id, url) do update
        set status = 'queued', attempts = 0, tag = excluded.tag, done_at = null
        where private.import_queue.status in ('no_feed', 'failed', 'reported');
      v_queued := v_queued + 1;
      continue;
    end if;
    insert into public.follows (user_id, feed_id) values (v_user, v_feed) on conflict do nothing;
    if r.tag is not null then
      insert into public.tags as t (user_id, name) values (v_user, left(r.tag, 40))
      on conflict (user_id, lower(name)) do update set name = t.name
      returning t.id into v_tag;
      insert into public.feed_tags (user_id, feed_id, tag_id) values (v_user, v_feed, v_tag)
      on conflict do nothing;
    end if;
    v_followed := v_followed + 1;
  end loop;

  return jsonb_build_object('followed', v_followed, 'queued', v_queued);
end $function$;

create or replace function public.claim_imports(p_limit integer default 10)
returns table (id bigint, user_id uuid, url text, tag text)
language sql
security definer
set search_path to ''
as $function$
  update private.import_queue q
  set attempts = q.attempts + 1, claimed_at = now()
  where q.id in (
    select c.id from private.import_queue c
    where c.status = 'queued' and c.attempts < 3
      and (c.claimed_at is null or c.claimed_at < now() - interval '5 minutes')
    order by c.created_at
    limit least(p_limit, 20)
    for update skip locked
  )
  returning q.id, q.user_id, q.url, q.tag;
$function$;

create or replace function public.finish_import(p_id bigint, p_status text, p_feed_id uuid default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_row private.import_queue;
  v_tag uuid;
begin
  select * into v_row from private.import_queue where id = p_id;
  if v_row.id is null then
    return;
  end if;
  if p_status = 'followed' and p_feed_id is not null then
    insert into public.follows (user_id, feed_id) values (v_row.user_id, p_feed_id) on conflict do nothing;
    if v_row.tag is not null then
      insert into public.tags as t (user_id, name) values (v_row.user_id, v_row.tag)
      on conflict (user_id, lower(name)) do update set name = t.name
      returning t.id into v_tag;
      insert into public.feed_tags (user_id, feed_id, tag_id) values (v_row.user_id, p_feed_id, v_tag)
      on conflict do nothing;
    end if;
    update private.import_queue set status = 'followed', done_at = now() where id = p_id;
  elsif p_status = 'no_feed' or v_row.attempts >= 3 then
    update private.import_queue
    set status = case when p_status = 'no_feed' then 'no_feed' else 'failed' end, done_at = now()
    where id = p_id;
  else
    update private.import_queue set claimed_at = null where id = p_id;
  end if;
end $function$;

create or replace function public.get_import_status()
returns table (queued integer, followed integer, no_feed integer, failed integer, unresolved text[])
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*) filter (where status = 'queued')::int,
         count(*) filter (where status = 'followed')::int,
         count(*) filter (where status = 'no_feed')::int,
         count(*) filter (where status = 'failed')::int,
         coalesce(array_agg(url order by url) filter (where status in ('no_feed', 'failed')), '{}')
  from private.import_queue
  where user_id = (select auth.uid());
$function$;

create or replace function public.dismiss_import_report()
returns void
language sql
security definer
set search_path to ''
as $function$
  update private.import_queue set status = 'reported'
  where user_id = (select auth.uid()) and status in ('no_feed', 'failed');
$function$;
