grant usage on schema public to anon, authenticated, service_role;

grant select on public.feeds, public.items to anon, authenticated;
grant select, insert, update, delete on public.follows to authenticated;

grant all on public.feeds, public.feed_aliases, public.items, public.follows to service_role;
grant usage, select on all sequences in schema public to service_role;
