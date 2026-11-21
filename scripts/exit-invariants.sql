do $$
begin
  if exists (select 1 from public.items group by feed_id, item_key having count(*) > 1) then
    raise exception 'duplicate item keys';
  end if;
  if exists (select 1 from public.items where sort_at > now()) then
    raise exception 'future sort_at';
  end if;
  if exists (select 1 from public.items where sort_at is null or first_seen_at is null) then
    raise exception 'items without sort_at or first_seen_at';
  end if;
  if exists (select 1 from public.items where title ~ '&(amp|lt|gt|quot|#[0-9]+);') then
    raise exception 'undecoded entities in item titles';
  end if;
  if exists (select 1 from public.feeds where title ~ '\||&(amp|lt|gt|#[0-9]+);') then
    raise exception 'dirty feed titles';
  end if;
  if not exists (select 1 from public.items) then
    raise exception 'no items stored';
  end if;
end $$;
