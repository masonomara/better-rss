grant select on public.feeds_public, public.item_cards to anon, authenticated;
revoke all on public.bookmarks, public.favorites from anon, authenticated;
grant select, insert, delete on public.bookmarks, public.favorites to authenticated;
grant all on public.bookmarks, public.favorites, public.requested_domains to service_role;
revoke all on public.requested_domains from anon, authenticated;

grant execute on function
  public.get_timeline(timestamptz, bigint, int), public.get_reader(bigint)
  to anon, authenticated;
grant execute on function
  public.get_saved(text), public.get_follows(), public.request_refresh()
  to authenticated;
revoke execute on function
  public.get_saved(text), public.get_follows(), public.request_refresh()
  from public, anon;

revoke execute on function
  public.find_feed(text), public.claim_due_feeds(int, int), public.record_fetch(uuid, jsonb),
  public.move_feed_url(uuid, text), public.ingest_feed(jsonb, jsonb, text[], uuid),
  public.allow_discover(uuid, inet), public.note_requested_domain(text),
  public.log_worker_run(jsonb), public.worker_status(int)
  from public, anon, authenticated;
grant execute on function
  public.find_feed(text), public.claim_due_feeds(int, int), public.record_fetch(uuid, jsonb),
  public.move_feed_url(uuid, text), public.ingest_feed(jsonb, jsonb, text[], uuid),
  public.allow_discover(uuid, inet), public.note_requested_domain(text),
  public.log_worker_run(jsonb), public.worker_status(int)
  to service_role;
