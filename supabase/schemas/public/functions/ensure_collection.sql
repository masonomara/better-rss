CREATE OR REPLACE FUNCTION public.ensure_collection (
  p_id uuid,
  p_name text
)
  RETURNS uuid
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  insert into public.collections as c (id, name) values (p_id, trim(p_name))
  on conflict (user_id, lower(name)) do update set name = c.name
  returning c.id;
$function$;

REVOKE ALL ON FUNCTION "public"."ensure_collection"(uuid, text) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."ensure_collection"(uuid, text) TO "authenticated";
