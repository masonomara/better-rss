CREATE VIEW "private"."visible_topics" AS  SELECT t.id,
    t.slug,
    t.name,
    (count(*))::integer AS feeds,
    (sum(e.followers))::integer AS followers
   FROM ((public.topics t
     JOIN private.feed_topic_weights w ON (((w.topic_id = t.id) AND (w.weight >= (0.5)::double precision))))
     JOIN private.explore_feeds e ON ((e.id = w.feed_id)))
  WHERE (t.status = ANY (ARRAY['proposed'::public.topic_status, 'active'::public.topic_status]))
  GROUP BY t.id
 HAVING ((t.status = 'active'::public.topic_status) OR (count(*) >= 3));
