select name, feeds, followers from private.visible_topics order by followers desc, feeds desc;

select t.name, t.slug, t.status, t.created_at, count(ft.feed_id) as feeds
from public.topics t left join public.feed_topics ft on ft.topic_id = t.id
where t.created_by = 'ai'
group by t.id
order by t.created_at desc;

select f.title, t.name, ft.weight, ft.model, ft.assigned_at
from public.feed_topics ft
join public.feeds f on f.id = ft.feed_id
join public.topics t on t.id = ft.topic_id
where ft.source = 'ai' and ft.weight < 0.5
order by ft.assigned_at desc;

select f.title, f.url, r.safety, r.categories, r.model, r.reviewed_at
from private.feed_reviews r join public.feeds f on f.id = r.feed_id
where r.safety <> 'ok'
order by r.reviewed_at desc;

select f.title, f.explore_override, r.safety, coalesce(c.followers, 0) as followers
from public.feeds f
left join private.feed_reviews r on r.feed_id = f.id
left join private.feed_followers c on c.feed_id = f.id
where f.merged_into is null and f.id not in (select id from private.explore_feeds)
order by followers desc;

select f.title, string_agg(t.name || ' ' || w.weight::numeric(3,2), ', ' order by w.weight desc) as topics
from private.feed_topic_weights w
join public.feeds f on f.id = w.feed_id
join public.topics t on t.id = w.topic_id
group by f.id
order by lower(f.title);

-- pin:    insert into public.feed_topics (feed_id, topic_id, source, weight)
--         select '<feed id>', id, 'admin', 1 from public.topics where slug = '<slug>'
--         on conflict (feed_id, topic_id, source) do update set weight = 1, assigned_at = now();
-- reject: the same with weight 0
-- topic:  update public.topics set status = 'active' where slug = '<slug>';   -- or 'rejected'
-- merge:  update public.topics set status = 'merged',
--           merged_into = (select id from public.topics where slug = '<into>') where slug = '<from>';
-- rename: update public.topics set name = '<Name>' where slug = '<slug>';
-- demote: update public.feeds set explore_override = false where id = '<feed id>';
-- re-tag: update public.feeds set tagged_at = null where id = '<feed id>';
