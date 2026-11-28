CREATE OR REPLACE FUNCTION public.claim_imports (
  p_limit integer DEFAULT 10
)
  RETURNS TABLE (
    id      bigint,
    user_id uuid,
    url     text,
    tag     text
  )
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  update private.import_queue q
  set attempts = q.attempts + 1, claimed_at = now()
  where q.id in (
    select c.id from private.import_queue c
    where c.status = 'queued' and c.attempts < 3
      and (c.claimed_at is null or c.claimed_at < now() - interval '5 minutes')
    order by c.created_at
    limit least(p_limit, 20)
    for update skip locked
  )
  returning q.id, q.user_id, q.url, q.tag;
$function$;

GRANT EXECUTE ON FUNCTION "public"."claim_imports"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_imports"(integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."claim_imports"(integer) TO "postgres";

REVOKE ALL ON FUNCTION "public"."claim_imports"(integer) FROM PUBLIC, "anon", "authenticated";
