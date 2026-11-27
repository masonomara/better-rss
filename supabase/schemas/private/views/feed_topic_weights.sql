CREATE VIEW "private"."feed_topic_weights" AS  SELECT ft.feed_id,
    COALESCE(t.merged_into, t.id) AS topic_id,
    max(ft.weight) AS weight
   FROM (public.feed_topics ft
     JOIN public.topics t ON ((t.id = ft.topic_id)))
  WHERE ((t.status <> 'rejected'::public.topic_status) AND ((ft.source = 'admin'::public.topic_source) OR (NOT (EXISTS ( SELECT 1
           FROM public.feed_topics a
          WHERE ((a.feed_id = ft.feed_id) AND (a.topic_id = ft.topic_id) AND (a.source = 'admin'::public.topic_source)))))))
  GROUP BY ft.feed_id, COALESCE(t.merged_into, t.id)
 HAVING (max(ft.weight) > (0)::double precision);
