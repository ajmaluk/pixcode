# Usage Statistics App Usage / Coding Plan Split

## Data retention

App usage's `model_usage`, `turn_usage`, and `tool_usage` are retained permanently and are no longer automatically cleaned after 30 days.
Writes, updates, startup, and queries do not delete data by record age. The full overview reads all retained data; 7 days / 30 days
only limit the query range. Existing active session deletion or data-clearing behavior is unchanged. No database migration is needed, and data already cleaned by old versions cannot be recovered.
For the CLI contract and acceptance, see [Usage Observability](../apps/pixcode-cli/docs/design/v2/usage-observability.md).

## Goal

The settings page's "Usage statistics" is split into two independent chains:

- App Usage: reads only local session history and displays in-product usage activity.
- Coding Plan: reads only the currently selected Coding Plan provider and displays plan quotas and monitor usage.

Coding Plan does not fall back to App Usage, local sessions, ordinary provider API Keys, or environment-variable keys.

## Top layout

```text
Usage statistics    [ App Usage | Coding Plan | Project A | Project B ]
App Usage:  [ all-time summary ] [ 30d / 7d ]
Coding Plan:                         [ today / 7d / 30d ]
```

- The main tabs expand account-level statistics sources: `App Usage`, personal Coding Plan, and each subscribed Team Plan project.
- The Coding Plan tab no longer follows the current workspace connection method; the current selection of API Key, Start Plan, or Team Plan does not hide the personal / team usage sources the account already owns.
- App Usage's full overview is fixed above the time-range control.
- Coding Plan's time range stays `today` / `7d` / `30d` and does not use App Usage's full-overview caliber.

## App Usage

```text
[ Cumulative token count ] [ Peak token count ] [ Longest chat duration ] [ Current streak days ] [ Longest streak days ]

Compact token values in Chinese summary metrics need to retain one space between the number and the unit (for example `3.7 100 million`), consistent with the unit spacing of duration and day-count metrics; other token scenarios emphasizing compact display are unaffected by this rule.
  // Fixedly reads the full data within the current usage DB retention range, unaffected by the time-range switch below.

[ Token Activity / Calendar Grid ]                  [ Daily / Weekly / Cumulative ]
  // independent range control, reads range=all, first row is Sunday, bottom row shows month labels.
  // Daily: one cell is one day. Weekly: one column is that week's total. Cumulative: one column is total through that week.

[ Time range: 7d / 30d ]

[ Daily Token Trend Chart ]

[ Model Usage Pie Chart ]
  donut chart                                model name + tokens + percent
```

- The trend chart's plotting area retains a 24px safe area on both left and right, ensuring the first and last date ticks display completely on both desktop and mobile Web without being clipped by SVG boundaries; the time-range tabs below use a pill style sized to align with task tabs.
- The full overview row sits above the time-range control and uses the App Usage snapshot with `range=all`; it displays only aggregate metrics and does not change the 7d/30d chart window below.
- The full overview row uses no outer frame, and the container uses `rounded-xl`; in desktop horizontal layout, independent `w-px h-7` vertical lines separate the metrics, without using border classes for separation.
- Token activity sits below the full overview and uses an independent Daily / Weekly / Cumulative range switch; it reads heatmap data with `range=all` and is unaffected by the Last 7 days / Last 30 days chart range below.
- The token activity grid fixedly displays the most recent 52 natural weeks, uniformly aligned by natural week with the first row being Sunday; 52 columns equally divide the container without horizontal scrolling, and months are shown at the bottom. Weekly mode fills the whole column bottom-up by weekly total, and Cumulative mode fills the whole column bottom-up by cumulative Tokens through that week; in these two modes, hovering any cell highlights the whole column, with the tooltip anchored to the whole-column container. The tooltip uses a two-line structure: the first line shows the date/week range, and the second line shows the Token count and message turn count.
- Longest chat duration sums `duration_ms` of completed turns within the same session and takes the maximum, avoiding mistaking a single turn's elapsed time for the whole chat duration.

Data source: local session repo aggregation.

## Coding Plan

```text
[ PixCode | account provider ]   // shown only when both Coding Plan accounts are available

[ 5-hour remaining quota ]      [ Weekly remaining quota ]        [ Tool calls ]
  remaining percent      remaining percent     remaining percent
  remaining progress     remaining progress    remaining progress
  Reset time (shown uniformly as month/day + time only on the Usage stats settings page, for example "Sep 16 23:00"; not shown when nextResetTime is missing)

The Coding Plan status card in the settings page's Model Providers also displays the same set of quota remaining amounts. The three progress bars must reuse the usage chart palette in order:

- 5-hour quota: `--color-usage-chart-1`
- Weekly quota: `--color-usage-chart-2`
- Tool calls (monthly): `--color-usage-chart-3`
- PixCode MCP daily quota: `--color-usage-chart-5` (chart palette warm yellow)

The Start Plan balance card keeps its success-state green and does not follow the Coding Plan multi-color quota palette.

Model usage
[ Total Token consumption ] [ Top Model 1 ] [ Top Model 2 ] [ Top Model 3 ... ]
[ Multi-line Model Usage Chart ]

Tool usage
[ Web search MCP ] [ Web page reading MCP ] [ Open-source repository MCP ... ]
[ Multi-line Tool Usage Chart ]
```

Data sources:

- quota: the plan quota cards. `percentage` is the used ratio returned by the server, and the frontend must invert it to display as a remaining-quota percentage.
- `/api/monitor/usage/model-usage`: model usage trends and summaries.
- `/api/monitor/usage/tool-usage`: tool usage trends and summaries.

Only the new monitor fields are used: `x_time`, `granularity`, `modelDataList`, `modelSummaryList`, `toolDataList`, `toolSummaryList`.

## Provider / Source rules

An available Coding Plan provider must satisfy:

- The provider id is `zaiCodingPlan` or `account-providerCodingPlan`.
- The provider is enabled.
- The provider apiKey is non-empty.

- Personal Coding Plan sources come from active entitlements, with the tab label defaulting to `Coding Plan`; if multiple personal sources exist simultaneously, they may be distinguished by provider name.
- Team Plan sources come from subscribed enterprise plan projects, with the tab label using only the organization name; when the organization name is missing, the project name, organization / project ID, product name, or `Team Plan` is not used as a fallback.
- Team Plan requests must carry `organizationId` / `projectId`; personal Coding Plan requests carry no team context.
