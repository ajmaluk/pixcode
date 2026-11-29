# Application conversion: data source migration to pixcode angent database

Date: 2026-06-02 Branch: feat/new-agent

> 2026-11-06 Update: This document records the historical design at the time of migration. The original 30-day automatic clean-up strategy was cancelled and three scales were permanently maintained; 7 days / 30 days as query range only. Current data retention and display engagements [Application of quantity specifications](../../usage-stats-app-coding-plan-split.md) and [CLI Usage contract](../../../apps/pixcode-cli/docs/design/v2/usage-observability.md) Yes.

## Background and objectives

App Usage panel currently contains all data from** local session JSON Documentation**`~/.pixcode/sessions/*.json`), through host process `usageStatsAggregator.ts` Use "charts / 3"** to estimate ** token to aggregate into three blocks: summary, hot attempt, trend, support for all / 7d/30d time filters.

pixcode Angent has added an observationable database (movement) `0010_usage_observability`), three table records **real ** data used:

- `model_usage` — Real token (input/ output/ reading/ writing), provider/model Query_source, status, delay TTFT, try again, wrong
- `turn_usage` - By user rotation, including tool call/ error, token, delay
- `tool_usage` - Every tool called: toolname, approval status, read-only/destructive, time-consuming, output bytes, error
- Retention period of 30 days (in `USAGE_RETENTION_DAYS = 30`, Auto-Delete)

**Target**: Replace the data source of the application panel** with the data of the application database** and remove the character estimate pipe and use the new data to supplement the real token split, tool use statistics, reliability indicators.

## Key decision-making (confirmed with users)

1. **Retention conflict Interface fit 30 days**: time filter from `all / 7d / 30d` was replaced by `7d / 30d` (Diggle "all" out) The heat is trying to shrink from 52 weeks to 30 days. Do not change the database retention period.
2. ** New range of indicators**: real Token split + tool use statistics + quality/reliability indicators. ** Not ** Query_source split (main dialogue/ compression/sub) agent/workflow).
3. ** Thermal attempt to form 30 days calendar** (approximately 5 columns, GitHub format), per cell = the actual token total on the day.
4. ** Take a number path PixCode Protocol**: Add protocol method by angent side SQL Summarize and send back.

## Structures and data flows

Host process** does not directly hold SQLite of** anent; Agent is an independent sub-process, and the host can only pass. PixCode Protocol(stdio JSON-RPC) Data requested (available) `session/list`,`session/messages` This is how it works. Aggregation on the side of **agent (%2)SQL)**, instead of pulling the original line back to the host to recalculate - the stdio transfer, the natural belt 30-day window.

```
Old: useAppUsageStats → usageStatsService.getAppUsageSnapshot()
        → readPersistedSessionFiles(~/.pixcode/sessions/*.json) [Delete]
        → buildUsageStatsSnapshot() Number of characters/3 Estimated [Delete]

New: useAppUsageStats → usageStatsService.getAppUsageSnapshot()
        → pixcodeProtocolClient.request("usage/stats", {range,timeZone}) [New protocol method]
        → [agent sub-process] handler → SessionStore added read method
        → SQL GROUP BY aggregate model_usage / turn_usage / tool_usage [real data]
        → Return AppUsageSnapshot
```

** Option (not adopted)**: Host process read only the same `default.db` Documentation. Reason for rejection: Same DB, schema double-check with angent and go against the "New Code" PixCode Photo by Flickr user Protocol.

## Change in indicators

### Summary (Summary)

Fixed 8 cards. Maps are as follows:

| Old card                       | Processing      | New card                                              | Data sources                                         |
| ------------------------------ | --------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Token Usage (chart/3 estimate) | To be real.     | **Real Token** (total, subheading input/output/cache) | `model_usage.computed_total_tokens` Wait.            |
| Messages                       | Delete, Replace | ** Round of dialogue**                                | `turn_usage` Lines                                   |
| Number of sessions             | Reservations    | Number of sessions                                    | distinct `session_id`                                |
| Active Days                    | Reservations    | Active Days                                           | distinct day(`started_at`)                           |
| Current/maximum continuous     | Merge           | **Sustained active days** (30 days)                   | day(`started_at`)                                    |
| Peak Period                    | Delete          | ** Cacherate**                                        | `cache_read / (input + cache_creation + cache_read)` |
| Most commonly used models      | Reservations    | Most commonly used models (token by real)             | `model_usage` GROUP BY model                         |
| —                              | Add             | ** Tool call** (total + error rate)                   | `tool_usage`                                         |
| —                              | Add             | **Reliability** (model error rate / average) TTFT)    | `model_usage.status`,`time_to_first_token_ms`        |

> Candidate 9 to 8. Default trade-offs: retain "continuously active days" and "reliability" because "tool calls" have been fully developed in block 4, save one in the summary to control at 8; This could be fine-tuned to achieve this without affecting the structure.

### Hotmap

- ** Delete: **: 52 week calendar, based on number of characters `activityScore`.
- ** Replaced ** \*\*: 30 days calendar cell (approximately 5 columns), each dark colour = the same day `computed_total_tokens`; Toltip displays token/ rotation/ utility calls.

### Trend

- ** Retains ** Structures (daily column maps stacked by model) with data converted to real token `computed_total_tokens`).
- Time-screened to remove "all" `7d / 30d`; Simplified sub-barrel (7d per day, 30d per day).

### New Block 4: Tool Use (Tool Usage)

- From `tool_usage`, Top Tool Line: Number of calls, error rate, average time.
- Horizontal bar + small table.

## Related documents

### Agent Side (take + Aggregation)

- `apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts` — `UsageStorePort` Add read-only aggregation method (currently only written) and type of result.
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts` - Add SQL Aggregation query (in%1)GROUP By day / Model / tool, with 30 days +range filter.
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/sqlite-session-store.ts` - Agent's new reading method.
- `packages/shared/src/pixcode-protocol/index.ts` - New protocol approach `usage/stats` +Zod Participation/Result Schema, registered to `pixcodeProtocolMethods`.
- angent servicer side handler (and `session/list` Co-location) - Processing `usage/stats`.

### Host service side (for data sources)

- `packages/services/src/usage-stats/usageStatsService.ts` — `getAppUsageSnapshot()` Change it. `pixcodeProtocolClient` / `pixcodeAgentService`.
- ** Delete:**`usageStatsAggregator.ts`,`repo/sessionUsageRepo.ts`,`usageStatsSeries.ts`, Character estimation constant (`ESTIMATED_TOKEN_CHAR_DIVISOR`,`estimateTokensFromCharacterCount` Wait.
- `packages/shared/src/usage-stats.ts` — Update type: Remove the character/ estimate field, add token split/ Cache Cache / Tool / Reliability field.

### UI Side

- `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx` - A collection of new summary cards; Range tabs delete "all" (in English)`UsageStatsRange` was replaced by `"7d" | "30d"`).
- `packages/ui/src/settings/usage-stats/usageStatsUiParts.tsx` - 30 days of hot-hot attempts; Adds tools to use block components.
- `packages/ui/src/settings/usage-stats/AppUsageDailyModelBarChart.tsx` - True token.
- i18nkeys Add & Delete `settings.usage.range.all` \_Other Organiser

### Don't move.

- Programming Suite (Coding) Plan The whole tab, account program monitor API That line stays the same.

## Test

- **Agent SQL Aggregation**: memory SQLite injected known `model_usage` / `turn_usage` / `tool_usage` All right, acclaim the coding results (simulation) `repositories/usage.ts` (c) Existing tests).
- **Strategic level**: `usage/stats` schema input/result round-trip validation.
- ** Host service**: mock protocol client, asserted `getAppUsageSnapshot` field map correctly.
- **UI**: snapshot rendering (summary card / 30 day heat striving / trend / tool table).

## Risks and attention

- The 30-day retention period means that the panel will never see earlier data; The UI case should state "nearly 30 days".
- Real token is not comparable to the old character estimate, and it is expected that the historical numbers will be "faults" after migration.
- `turn_usage` The term "round" is different from the old word "messages" and the text needs to be adjusted accordingly.
- Angent is not running / DB is empty and the panel needs to be empty and wrong (reused) `UsageStatsErrorNotice`).
