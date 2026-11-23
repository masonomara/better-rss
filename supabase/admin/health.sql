select health, count(*) from public.feeds where merged_into is null group by 1 order by 1;

select title, url, health, consecutive_errors, last_error, last_status, last_success_at
from public.feeds
where health <> 'ok' and merged_into is null
order by health desc, consecutive_errors desc;
