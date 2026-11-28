revoke all on table public.reading_state from anon, authenticated;
grant select, insert, update, delete on table public.reading_state to authenticated;
grant all on table public.reading_state to service_role;

revoke all on table public.preferences from anon, authenticated;
grant select, insert, update on table public.preferences to authenticated;
grant all on table public.preferences to service_role;

grant update (icon, color) on table public.collections to authenticated;

revoke all on function public.get_timeline(timestamptz, bigint, integer, uuid) from public;
grant execute on function public.get_timeline(timestamptz, bigint, integer, uuid) to anon, authenticated, service_role;
revoke all on function public.get_reader(bigint) from public;
grant execute on function public.get_reader(bigint) to anon, authenticated, service_role;

revoke all on function public.get_feed_items(uuid, timestamptz, bigint, integer) from public, anon;
grant execute on function public.get_feed_items(uuid, timestamptz, bigint, integer) to authenticated, service_role;
revoke all on function public.get_saved(text) from public, anon;
grant execute on function public.get_saved(text) to authenticated, service_role;
revoke all on function public.get_follows() from public, anon;
grant execute on function public.get_follows() to authenticated, service_role;

revoke all on function public.set_reading_position(text, timestamptz, bigint) from public, anon;
grant execute on function public.set_reading_position(text, timestamptz, bigint) to authenticated;
revoke all on function public.inline_suggestions(integer) from public, anon;
grant execute on function public.inline_suggestions(integer) to authenticated;
revoke all on function public.import_opml(jsonb) from public, anon;
grant execute on function public.import_opml(jsonb) to authenticated;
revoke all on function public.get_import_status() from public, anon;
grant execute on function public.get_import_status() to authenticated;
revoke all on function public.dismiss_import_report() from public, anon;
grant execute on function public.dismiss_import_report() to authenticated;

revoke all on function
  public.article_source(bigint), public.record_extraction(bigint, jsonb), public.allow_article(uuid, inet),
  public.videos_missing_duration(integer), public.record_durations(jsonb),
  public.claim_imports(integer), public.finish_import(bigint, text, uuid)
  from public, anon, authenticated;
grant execute on function
  public.article_source(bigint), public.record_extraction(bigint, jsonb), public.allow_article(uuid, inet),
  public.videos_missing_duration(integer), public.record_durations(jsonb),
  public.claim_imports(integer), public.finish_import(bigint, text, uuid)
  to service_role;
