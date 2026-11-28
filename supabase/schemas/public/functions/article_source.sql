CREATE OR REPLACE FUNCTION public.article_source (
  p_item_id bigint
)
  RETURNS TABLE (
    url          text,
    kind         public.feed_kind,
    content_html text,
    mode         text,
    cached_ok    boolean,
    cached_html  text,
    cached_words integer,
    cached_score real,
    cached_at    timestamp with time zone
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select i.url, f.kind, i.content_html,
         coalesce(r.mode, 'auto'::private.site_mode)::text,
         e.ok, e.html, e.words, e.score, e.extracted_at
  from public.items i
  join public.feeds f on f.id = i.feed_id
  left join private.site_rules r
    on r.host = regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '')
  left join private.extractions e on e.item_id = i.id
  where i.id = p_item_id;
$function$;

GRANT EXECUTE ON FUNCTION "public"."article_source"(bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."article_source"(bigint) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."article_source"(bigint) TO "postgres";

REVOKE ALL ON FUNCTION "public"."article_source"(bigint) FROM PUBLIC, "anon", "authenticated";
