CREATE VIEW "public"."favorites" WITH (security_invoker=true) AS  SELECT user_id,
    item_id,
    created_at
   FROM public.likes;

REVOKE ALL ON TABLE "public"."favorites" FROM "anon";

REVOKE ALL ON TABLE "public"."favorites" FROM "authenticated";

GRANT DELETE, INSERT, SELECT ON TABLE "public"."favorites" TO "authenticated";
