# Worker cost per 1,000 feeds

Filled in from production after 14 days at 100 % of the 1.0 rollout.

```
ENV_FILE=.env.production pnpm cost:report --days 14 --plan 25 --compute <invoice> --egress-gb <invoice GB> --neurons <monthly neurons> --other <invoice>
```

Formula (per month, scaled to 30 days):

```
monthly        = plan + compute + egress GB × price + invocations / 1e6 × price + neurons over the free 300,000 × price + other
per_1000_feeds = monthly × 1000 / feeds with followers or starters
```

Publisher bytes fetched by the worker are inbound and not billed as egress; the report prints them for reference.

## Result

| | |
|---|---|
| Window | |
| Feeds | |
| Fetches per day | |
| Invocations per month | |
| Egress (invoice) | |
| Workers AI neurons per month | |
| Monthly total | |
| **Per 1,000 feeds per month** | |
