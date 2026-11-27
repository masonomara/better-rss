CREATE VIEW "private"."feed_followers" AS  SELECT w.feed_id,
    (count(*))::integer AS followers
   FROM (public.follows w
     JOIN auth.users u ON ((u.id = w.user_id)))
  WHERE ((NOT u.is_anonymous) OR (u.created_at < (now() - '2 days'::interval)))
  GROUP BY w.feed_id;
