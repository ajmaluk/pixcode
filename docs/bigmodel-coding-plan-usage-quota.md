# account provider Coding Plan Usage Quota Integration

Date: 2026-05-14

## Background

PixCode "Plan usage" needs to display users' real current GLM Coding Plan usage, rather than local session estimates. The current integration directly uses users' configured Z.AI / account provider provider API keys to query account provider quota interfaces, no longer depending on Z.AI OAuth tokens or changing existing login authentication flows.

## Interface

```http
GET <host>/api/monitor/usage/quota/limit
authorization: <complete API key>
```

Notes:

- Domestic hosts can use `https://account-provider.cn` or `https://api.anthropic.com`.
- Overseas / Z.AI hosts can use `https://api.z.ai`.
- Domestic and overseas interface paths, request methods, and return structures are consistent; the same key works on both hosts, with the main difference being possibly different `msg` copy languages.
- The `authorization` header passes the complete API key directly, in `<id>.<secret>` format.
- Do not add a `Bearer` prefix; adding `Bearer` to this interface fails authentication.
- PixCode by default preferentially reads the `builtin:pixcode` API key from current model provider configuration, then `builtin:account-provider`, then tries custom providers whose endpoints point to `account-provider.cn` or `api.z.ai`.
- `builtin:pixcode` or providers whose endpoints point to `api.z.ai` request `https://api.z.ai/api/monitor/usage/quota/limit` by default; other account provider providers request the current environment's account provider API main domain by default, production `https://account-provider.cn/api/monitor/usage/quota/limit`, `PIXCODE_ENV=test` `https://account-provider.cn/api/monitor/usage/quota/limit`.
- Local debugging can override through `PIXCODE_BIGMODEL_USAGE_API_KEY` or `BIGMODEL_USAGE_API_KEY`.
- Interface addresses can override through `PIXCODE_BIGMODEL_USAGE_QUOTA_URL` or `BIGMODEL_USAGE_QUOTA_URL`.

## Return Parsing

Successful response example:

```json
{
  "code": 200,
  "msg": "Operation successful",
  "data": {
    "limits": [
      {
        "type": "TOKENS_LIMIT",
        "unit": 3,
        "number": 5,
        "percentage": 1,
        "nextResetTime": 1778753640304
      },
      {
        "type": "TIME_LIMIT",
        "unit": 5,
        "number": 1,
        "usage": 100,
        "currentValue": 0,
        "remaining": 100,
        "percentage": 0,
        "nextResetTime": 1781345721976,
        "usageDetails": [
          { "modelCode": "search-prime", "usage": 0 },
          { "modelCode": "web-reader", "usage": 0 },
          { "modelCode": "zread", "usage": 0 }
        ]
      }
    ],
    "level": "lite"
  },
  "success": true
}
```

Field semantics:

| Field                              | Description                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `data.level`                       | GLM Coding Plan tier, for example `lite`, `pro`, `max`                                         |
| `unit=3`                           | Hour dimension, `number` denotes hour count                                                    |
| `unit=5`                           | Month dimension, `number` denotes month count                                                  |
| `unit=6`                           | Week dimension, `number` denotes week count                                                    |
| `TOKENS_LIMIT + unit=3 + number=5` | 5-hour prompt pool                                                                             |
| `TOKENS_LIMIT + unit=6 + number=1` | 1-week prompt pool; some accounts do not return it, and the frontend should hide missing items |
| `TIME_LIMIT + unit=5 + number=1`   | MCP / tool monthly quota pool                                                                  |
| `TIME_LIMIT.remaining`             | Remaining tool quota                                                                           |
| `TIME_LIMIT.percentage`            | Used tool quota ratio                                                                          |
| `TIME_LIMIT.nextResetTime`         | Next tool quota reset time, millisecond timestamp                                              |
| `TIME_LIMIT.usageDetails`          | Itemized tool quota usage, for example web search, web reading, open-source repository MCP     |

`nextResetTime` is optional. The frontend cannot use it to judge whether quota items are valid; when missing, hide only that item's reset time.

## Plan Tier Display

The frontend uses only interface-returned `level` as the current real plan tier. Plan descriptions help users understand and do not substitute for interface return values:

| Tier | Prompt pool per 5 hours | MCP / tool monthly quota | Concurrency priority |
| ---- | ----------------------: | -----------------------: | -------------------- |
| Lite |         About 120 calls |          100 calls/month | Low                  |
| Pro  |         About 600 calls |         1000 calls/month | Medium               |
| Max  |        About 2400 calls |         4000 calls/month | High                 |

These values may adjust with platform policy; the latest descriptions follow official Z.AI / account provider usage descriptions.

## Frontend Display

Coding Plan remaining quotas in Model Provider, sidebar, and input-box context panels must use the same display conventions:

- Current plan tier: from `data.level`
- 5-hour pool: from `TOKENS_LIMIT + unit=3 + number=5` `percentage` and `nextResetTime`
- Weekly pool: from `TOKENS_LIMIT + unit=6 + number=1` `percentage` and `nextResetTime`
- Tool calls: from `TIME_LIMIT + unit=5 + number=1` `remaining / usage` and `nextResetTime`

The frontend displays only quota items returned by interfaces and identifiable by the above `type + unit + number`. When an item is missing, hide it, without falling back to `limits` array indexes or fixed rendering of three empty cards. Model Provider, sidebar, and context panels then keep consistent item counts under the same quota data.

Settings page "Usage Statistics" displays:

- Remaining tool quota
- Plan tier
- Next reset time
- Used ratio of the 5-hour prompt pool
- MCP / tool quota descriptions
- `usageDetails` itemized usage
- Local session usage statistics

When both Z.AI and account provider sources are enabled with configured API keys, settings-page "Usage Statistics" shows a source-switching control. Benefit cards, model usage, tool usage, and refresh operations all follow the currently selected source, avoiding implicitly showing only the first provider's data when both are configured.

Coding Plan "Usage Statistics" continues reusing the `getCodingPlanUsageSnapshot` / `useCodingPlanUsageStats` entry and cache policy, but internal data sources align with the official account provider personal usage page:

| Page area                    | Interface                                  | Description                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remaining quota card         | `/api/monitor/usage/quota/limit`           | Only for 5-hour, weekly, and MCP monthly quotas. `percentage` denotes used percentage; PixCode `Usage remaining` views must uniformly invert to remaining percentage.                                   |
| Token activity               | `/api/monitor/credit-usage/activity`       | Returns 365-day activity series and cumulative statistics. Used for the "Token Activity" heatmap plus cumulative Tokens, peak Tokens, cumulative usage duration, consecutive days, and other overviews. |
| Usage trends / usage details | `/api/monitor/credit-usage/usage-detail`   | Returns model and tool credit/Token/call series, Cache hit rates, total credits, and daily-average credits separately by `usageType=MODEL/MCP`.                                                         |
| System health                | `/api/monitor/usage/model-performance-day` | Returns Max&Pro / Lite peak-period average Decode speeds for system-health line charts.                                                                                                                 |

Old `/api/monitor/usage/model-usage` and `/api/monitor/usage/tool-usage` no longer serve as Coding Plan settings-page main data sources. At most they serve as compatibility fallbacks when backends do not return new credit data, without continuing to override Token activity, Cache hit rates, or credit statistics.

Coding Plan does not follow the settings-page top `All / 30d / 7d` App Usage analysis dimension. That dimension serves only local usage-statistics views; Coding Plan uses independent "Usage Details" ranges:

| Usage Details range | Request time range                               | Service-layer returned `granularity` | Service-layer returned `x_time` |
| ------------------- | ------------------------------------------------ | ------------------------------------ | ------------------------------- |
| Current day         | Current day 00:00:00 to 23:59:59                 | `hour`                               | `00:00:00` to `23:00:00`        |
| 7 days              | Most recent 7 natural days                       | `day`                                | Consecutive `YYYY-MM-DD` dates  |
| 30 days             | Most recent 30 natural days                      | `day`                                | Consecutive `YYYY-MM-DD` dates  |
| Custom dates        | User-selected natural-day range, at most 30 days | `day`                                | Consecutive `YYYY-MM-DD` dates  |

The service layer aligns model and tool series by returned `x_time`; when monitor lacks a time bucket, fill 0, and frontend charts consume data only by `x_time` index without inferring time axes themselves.

"Usage Details" charts must split into two tab levels following the official account provider personal usage page:

| Level-1 tab        | Level-2 tab | Chart convention         | Data source                                                                                    |
| ------------------ | ----------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| Credit consumption | Model       | Model credit consumption | `usageType=MODEL` `totalCreditsUsage`, merging cached / uncached / output credits when missing |
| Credit consumption | Tool        | Tool credit consumption  | `usageType=MCP` `creditsUsage`                                                                 |
| Usage consumption  | Model       | Token usage              | `usageType=MODEL` `totalTokensUsage`, merging cached / uncached / output tokens when missing   |
| Usage consumption  | Tool        | Call count               | `usageType=MCP` `mcpCallCount` / `usageCount`                                                  |

"Usage Details" chart forms align with the official account provider personal usage page:

- Use bar charts, not line charts.
- Model-dimension bars stack in three segments: cached input / uncached input / output; model names remain legend toggles, without treating "cached / uncached / output" as standalone models.
- Tool dimensions have no cached / uncached / output splits and render bar charts directly by tool series.

Legends display above charts:

- "Total consumption" totals currently visible series; clicking restores all series.
- Each model / tool item shows its name and current-convention total; clicking hides or shows that series.
- When only one series remains visible, the last series cannot be hidden.
- When ranges have no data, show empty states without rendering empty charts.

"Usage Details" KPIs come from `summary` returned by interfaces corresponding to current level-2 tabs, displaying:

- Cache hit rate
- Total credits
- Daily-average credits
- If interfaces return `trend`, show rise/fall percentages beside card titles.

`credit-usage/activity` is unaffected by `current day / 7 days / 30 days` ranges, fixedly reading the most recent 365 natural days, with the frontend switching on the same 52-week grid:

| Token Activity tab | Cell convention                                                           | Hover copy                                                                   |
| ------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Daily              | Current-day Tokens and message/call turns                                 | `{date}\n{tokens} tokens · {turns} message turns`                            |
| Weekly             | Single-column 7-day totals, first row Sunday                              | `Week of {date}\n{tokens} tokens · {turns} message turns`                    |
| Cumulative         | Cumulative values through that week, hover still highlights whole columns | `Cumulative through week of {date}\n{tokens} tokens · {turns} message turns` |

"System Health" uses independent ranges, without following "Usage Details":

| System Health range | Request time range          | Page display          |
| ------------------- | --------------------------- | --------------------- |
| Last 7 days         | Most recent 7 natural days  | Selected by default   |
| Last 30 days        | Most recent 30 natural days | Manual user switching |

System-health line charts show two series:

- `proMaxDecodeSpeed`: Max&Pro peak-period average Decode speed
- `liteDecodeSpeed`: Lite peak-period average Decode speed
- Y-axis unit is `tokens/s`
- Tooltips show each series' `tokens/s` values following official pages.

All date boundaries generate from caller-passed `timeZone`. Desktop local, Web, and mobile remote control all read through the same UsageStatsService dependency-injection entry; the service layer must not substitute host default time zones for request time zones.

## Error Handling

- No Z.AI / account provider API key configured: display "No API key found for quota queries".
- Interfaces return "current user has no coding plan": display "No valid Coding Plan yet".
- Other errors: display interface error information and allow manual user refresh.

## Architecture Boundaries

- The UI layer obtains data only through the `useUsageEntitlement` hook.
- The service layer accesses account provider quota interfaces through `account providerUsageQuotaProvider`.
- API key sources still follow existing model provider configuration services, without changing Z.AI OAuth login, logout, refresh, or user authentication logic.
- Desktop local flows and remote workspace flows both pass the same usage stats service through dependency injection, avoiding UI direct access to local files or credentials.
