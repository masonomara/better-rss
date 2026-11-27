CREATE VIEW "public"."feeds_public" WITH (security_invoker=true) AS  SELECT id,
    url,
    site_url,
    kind,
    COALESCE(title_override, title) AS title,
    section,
    COALESCE(description_override, description) AS description,
    COALESCE(image_override, image_url) AS image_url,
    health,
    last_success_at,
    starter
   FROM public.feeds;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feeds_public" TO "anon", "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feeds_public" TO "service_role";

REVOKE ALL ON TABLE "public"."feeds_public" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feeds_public" TO "postgres";
