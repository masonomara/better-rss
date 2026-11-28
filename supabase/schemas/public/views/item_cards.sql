CREATE VIEW "public"."item_cards" WITH (security_invoker=true) AS  SELECT i.id,
    i.feed_id,
    i.url,
    i.title,
    i.summary,
    i.image_url,
    i.published_at,
    i.sort_at,
    i.reader_ready,
    f.title AS feed_title,
    f.image_url AS feed_image_url,
    f.kind AS feed_kind,
    i.duration_s
   FROM (public.items i
     JOIN public.feeds_public f ON ((f.id = i.feed_id)));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."item_cards" TO "anon", "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."item_cards" TO "service_role";

REVOKE ALL ON TABLE "public"."item_cards" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."item_cards" TO "postgres";
