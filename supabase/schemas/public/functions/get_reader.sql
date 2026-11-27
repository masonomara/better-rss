CREATE OR REPLACE FUNCTION public.get_reader (
  p_item_id bigint
)
  RETURNS TABLE (
    id           bigint,
    url          text,
    title        text,
    author       text,
    published_at timestamp with time zone,
    content_html text,
    feed_title   text
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$function$;

GRANT EXECUTE ON FUNCTION "public"."get_reader"(bigint) TO PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."get_reader"(bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_reader"(bigint) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_reader"(bigint) TO "postgres";
