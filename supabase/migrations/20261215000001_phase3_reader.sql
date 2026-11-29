create type private.site_mode as enum ('auto', 'feed', 'browser');

create table private.site_rules (
  host       text primary key check (host = lower(host) and host !~ '^www\.'),
  mode       private.site_mode not null,
  note       text,
  updated_at timestamptz not null default now()
);

create table private.extractions (
  item_id      bigint primary key references public.items (id) on delete cascade,
  ok           boolean not null,
  html         text,
  words        integer not null default 0,
  link_density real not null default 1,
  score        real not null default 0,
  ms           integer not null default 0,
  reason       text,
  extracted_at timestamptz not null default now(),
  constraint extractions_ok_html check (ok = (html is not null))
);

create index extractions_extracted_at on private.extractions (extracted_at);

create table private.article_log (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  ip      inet,
  at      timestamptz not null default now()
);

create index article_log_user on private.article_log (user_id, at);
create index article_log_ip on private.article_log (ip, at);

create or replace function public.article_source(p_item_id bigint)
returns table (
  url          text,
  kind         public.feed_kind,
  content_html text,
  mode         text,
  cached_ok    boolean,
  cached_html  text,
  cached_words integer,
  cached_score real,
  cached_at    timestamptz
)
language sql
stable
security definer
set search_path to ''
as $function$
  select i.url, f.kind, i.content_html,
         coalesce(r.mode, 'auto'::private.site_mode)::text,
         e.ok, e.html, e.words, e.score, e.extracted_at
  from public.items i
  join public.feeds f on f.id = i.feed_id
  left join private.site_rules r
    on r.host = regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '')
  left join private.extractions e on e.item_id = i.id
  where i.id = p_item_id;
$function$;

create or replace function public.record_extraction(p_item_id bigint, p_result jsonb)
returns void
language sql
security definer
set search_path to ''
as $function$
  insert into private.extractions as e (item_id, ok, html, words, link_density, score, ms, reason)
  values (p_item_id, (p_result->>'ok')::boolean, p_result->>'html',
          coalesce((p_result->>'words')::int, 0), coalesce((p_result->>'link_density')::real, 1),
          coalesce((p_result->>'score')::real, 0), coalesce((p_result->>'ms')::int, 0),
          p_result->>'reason')
  on conflict (item_id) do update set
    ok = excluded.ok, html = excluded.html, words = excluded.words,
    link_density = excluded.link_density, score = excluded.score, ms = excluded.ms,
    reason = excluded.reason, extracted_at = now();
$function$;

create or replace function public.allow_article(p_user_id uuid, p_ip inet)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
begin
  delete from private.article_log where at < now() - interval '1 day';
  if (select count(*) from private.article_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.article_log
      where ip = p_ip and at > now() - interval '1 hour') >= 600 then
    return false;
  end if;
  insert into private.article_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $function$;
