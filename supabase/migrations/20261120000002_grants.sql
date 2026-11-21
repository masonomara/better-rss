revoke insert, update, delete, truncate on public.feeds, public.items, public.feed_aliases
  from anon, authenticated;
revoke all on public.feed_aliases from anon, authenticated;
revoke all on public.follows from anon;

revoke execute on function
  public.find_feed(text),
  public.touch_feed(uuid, int),
  public.ingest_feed(jsonb, jsonb, text[]),
  public.store_apple_refresh_token(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.find_feed(text),
  public.touch_feed(uuid, int),
  public.ingest_feed(jsonb, jsonb, text[]),
  public.store_apple_refresh_token(uuid, text)
  to service_role;

revoke execute on function public.create_merge_token(), public.merge_guest(uuid) from public, anon;
grant execute on function public.create_merge_token(), public.merge_guest(uuid) to authenticated;
