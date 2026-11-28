select date_trunc('day', u.created_at) as day,
       count(*) as guests,
       count(*) filter (where not exists (select 1 from public.follows f where f.user_id = u.id)) as idle
from auth.users u
where u.is_anonymous and u.created_at > now() - interval '14 days'
group by 1
order by 1 desc;

-- Compare guests per day with App Store installs per day (App Store Connect → Analytics).
-- Ten times installs for two days running means bots: turn on Turnstile (plan §20.5).
