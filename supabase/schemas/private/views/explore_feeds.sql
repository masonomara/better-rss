CREATE VIEW "private"."explore_feeds" AS  SELECT f.id,
    COALESCE(c.followers, 0) AS followers
   FROM ((public.feeds f
     LEFT JOIN private.feed_followers c ON ((c.feed_id = f.id)))
     LEFT JOIN private.feed_reviews r ON ((r.feed_id = f.id)))
  WHERE ((f.merged_into IS NULL) AND (f.health <> 'gone'::public.feed_health) AND COALESCE(f.explore_override, ((r.safety = 'ok'::text) AND (COALESCE(c.followers, 0) >= 2))));
