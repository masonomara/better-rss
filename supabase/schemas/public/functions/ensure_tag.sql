CREATE OR REPLACE FUNCTION public.ensure_tag (
  p_id   uuid,
  p_name text
)
  RETURNS uuid
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.tags as t (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = t.name
  returning t.id;
$function$;

GRANT EXECUTE ON FUNCTION "public"."ensure_tag"(uuid, text) TO "authenticated";

GRANT EXECUTE ON FUNCTION "public"."ensure_tag"(uuid, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."ensure_tag"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."ensure_tag"(uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "public"."ensure_tag"(uuid, text) FROM PUBLIC, "anon";
