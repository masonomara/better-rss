select regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '') as host,
       count(*) as opens,
       count(*) filter (where not e.ok) as failed,
       round(avg(e.score) filter (where e.ok)::numeric, 2) as avg_score,
       string_agg(distinct e.reason, ', ') filter (where not e.ok) as reasons
from private.extractions e join public.items i on i.id = e.item_id
group by 1 having count(*) >= 5
order by failed desc, avg_score asc nulls first
limit 30;

select i.title, i.url, e.words, round(e.score::numeric, 2) as score, e.ms
from private.extractions e join public.items i on i.id = e.item_id
where e.ok
order by e.score asc
limit 20;

select host, mode, note, updated_at from private.site_rules order by updated_at desc;

-- never extract (use the feed's own text, or the browser):
-- insert into private.site_rules (host, mode, note) values ('<host>', 'feed', '<why>')
-- on conflict (host) do update set mode = excluded.mode, note = excluded.note, updated_at = now();

-- always open the site (publisher opt-out):
-- insert into private.site_rules (host, mode, note) values ('<host>', 'browser', '<why>')
-- on conflict (host) do update set mode = excluded.mode, note = excluded.note, updated_at = now();

-- forget a host's cached extractions after changing its rule:
-- delete from private.extractions e using public.items i
-- where i.id = e.item_id and regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '') = '<host>';
