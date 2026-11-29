# Apply usage data source to angent database - achieve plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Data source of the Applied Use panel from the Local Session JSON File + Character Estimate" Replace the whole article with pixcode Agent SQLite Library `model_usage` / `turn_usage` / `tool_usage`) real statistics, and new real token splits, reliability indicators, tool use blocks.

**Architecture:** angent sub-process internal SQL Acoustics repo Pure function bilder assembly snapshot (bootstream) Add PixCode Protocol Method `usage/stats`(shared schema + bootstrap handler) `usageStatsService` I'm sorry. `pixcodeAgentService` Take protocol to take number (%)packages/services) UI redraw 4 blocks (packages/ui). Aggregation is placed on the side of angent and is naturally subject to a 30-day retention period.

**Tech Stack:** TypeScript, Node.js `node:sqlite` (`DatabaseSync`), zod, React, vitest, lucide-react, recharts.

**Spec:** `docs/superpowers/specs/2026-06-02-app-usage-db-migration-design.md`

---

## Key engagements (cross-the-board, name must be consistent)

- Type of new time frame: `AppUsageRange = "7d" | "30d"`(App Usage special,** not used** `UsageStatsRange` The latter still serves Plan/monitor Path.
- New protocol method constant name: `usageStats` method string `"usage/stats"`.
- Angent side read only the polymer port method: `UsageStorePort.queryAppUsage(input: AppUsageQueryInput): Promise<AppUsageQueryResult>`.
- Pure function builter: `buildAppUsageSnapshot(result, opts): AppUsageSnapshot`, in `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/usage-stats-builder.ts`.
- Time zone by "fixed offset" date: `tzOffsetMs`(calculated and downloaded by Handler with Intl), `dayIndex = floor((started_at + tzOffsetMs) / 86400000)`. DST There are minor errors in the boundary that are acceptable (as noted in the note).

## File structure (create/ modify)

**Phase 0 — DTO**

- Modify `packages/shared/src/usage-stats.ts` – Delete character estimation type, add App Usage zod scheme + type + `AppUsageRange`.

**Phase 1 — angent Level**

- Modify `apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts` - Add `AppUsageQueryInput` / `AppUsageQueryResult` Wait for the Raw type + `queryAppUsage` Port method.
- Modify `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts` - Add `queryAppUsage(db, input)` It's... SQL Aggregation.
- Modify `apps/pixcode-cli/packages/adapters/src/storage/session-store/sqlite-session-store.ts` - Agent. `queryAppUsage`.
- Test `apps/pixcode-cli/packages/adapters/tests/usage-query.test.ts` - Repo Aggregation.

**Phase 2 — Builder + protocol**

- Create `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/usage-stats-builder.ts` — Pure function bilder + `tzOffsetMs` Assistant.
- Test `apps/pixcode-cli/packages/bootstrap/tests/usage-stats-builder.test.ts`.
- Modify `packages/shared/src/pixcode-protocol/index.ts` - Registration `usageStats` Method +Participation/Result Schema.
- Modify `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` — `usageStats` handler.
- Modify `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server.ts` — dispatch case.
- Modify `packages/services/src/pixcode-agent/pixcodeAgentService.ts` (+ its type/interface file) - `getAppUsageStats` Method.

**Phase 3 — Hosting Services**

- Modify `packages/services/src/usage-stats/usageStatsService.ts` - Rewrite `getAppUsageSnapshot` Take the deal.
- Modify `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts` - Injection `pixcodeAgentService`.
- Delete `packages/services/src/usage-stats/usageStatsAggregator.ts`,`repo/sessionUsageRepo.ts`,`usageStatsSeries.ts`(if it exists).
- Modify `packages/services/src/usage-stats/usageStats.ts` — `getAppUsageSnapshot` Type of participation modified `AppUsageRequest`(range: AppUsageRange).

**Phase 4 — UI**

- Modify `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`,`usageStatsUiParts.tsx`,`AppUsageDailyModelBarChart.tsx`,`packages/ui/src/hooks/useUsageStats.ts`, i18n messages files.

---

## Phase 0 — Shared DTO

### Task 0: Add App Usage DTO(zod schema+type)

**Files:**

- Modify: `packages/shared/src/usage-stats.ts`

- [ ] **Step 1: Confirm zod available at top of file and add schema paragraph**

Yes. `packages/shared/src/usage-stats.ts` ** Top** and Import (if Existing) `import { z } from "zod"` Skip:

```typescript
import { z } from "zod";
```

- [ ] **Step 2: Delete the associated export of character estimates**

Delete these (they belong to the old local estimate pipe and are not sourced after migration):

- `export const ESTIMATED_TOKEN_CHAR_DIVISOR = 3;`(line 1)
- `export function estimateTokensFromCharacterCount(...) { ... }`(end of document full)
- Interface `UsageStatsDailyModelUsage` / `UsageStatsDailyModelUsageItem`(replaced by new App Usage type)
- `AppUsageSnapshot` Old definitions (lines 130-134) and old `AppUsageRequest`(lines 24-27)

> `UsageStatsSnapshot` / `UsageStatsSummary` / `UsageStatsHeatmap*` / `UsageStatsModelUsage` Waiting for Coding Plan/monitor and `getSnapshot` Use, ** Retention remains unchanged**. `UsageStatsRange` Reservations.

- [ ] **Step 3: Add zod scheme and type of App Usage**

In Document (Coding) Plan Before the paragraph, insert the following:

```typescript
//──App Usage (actual statistics of agent database)────────────────────────────────
export const APP_USAGE_RANGES = ["7d", "30d"] as const;
export type AppUsageRange = (typeof APP_USAGE_RANGES)[number];

export const appUsageFavoriteModelSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
  share: z.number(),
});

export const appUsageSummarySchema = z.object({
  totalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  reasoningTokens: z.number(),
  cacheCreationTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheHitRate: z.number(),
  totalSessions: z.number(),
  totalTurns: z.number(),
  toolCallCount: z.number(),
  toolErrorRate: z.number(),
  modelErrorRate: z.number(),
  avgTimeToFirstTokenMs: z.number().nullable(),
  avgTurnDurationMs: z.number().nullable(),
  activeDays: z.number(),
  currentStreakDays: z.number(),
  favoriteModel: appUsageFavoriteModelSchema.nullable(),
});

export const appUsageHeatmapCellSchema = z.object({
  date: z.string(),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  totalTokens: z.number(),
  turnCount: z.number(),
  toolCallCount: z.number(),
});

export const appUsageHeatmapWeekSchema = z.object({
  weekIndex: z.number(),
  days: z.array(appUsageHeatmapCellSchema.nullable()),
});

export const appUsageHeatmapSchema = z.object({
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  maxTokens: z.number(),
  weeks: z.array(appUsageHeatmapWeekSchema),
});

export const appUsageDailyModelItemSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
});

export const appUsageDailyModelUsageSchema = z.object({
  date: z.string(),
  models: z.array(appUsageDailyModelItemSchema),
});

export const appUsageModelUsageSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  requestCount: z.number(),
  share: z.number(),
});

export const appUsageToolUsageSchema = z.object({
  toolName: z.string(),
  callCount: z.number(),
  errorCount: z.number(),
  errorRate: z.number(),
  avgDurationMs: z.number().nullable(),
});

export const appUsageSnapshotSchema = z.object({
  range: z.enum(APP_USAGE_RANGES),
  generatedAt: z.number(),
  timeZone: z.string(),
  source: z.literal("agent-db"),
  summary: appUsageSummarySchema,
  heatmap: appUsageHeatmapSchema,
  dailyModelUsage: z.array(appUsageDailyModelUsageSchema),
  models: z.array(appUsageModelUsageSchema),
  tools: z.array(appUsageToolUsageSchema),
});

export type AppUsageSummary = z.infer<typeof appUsageSummarySchema>;
export type AppUsageHeatmapCell = z.infer<typeof appUsageHeatmapCellSchema>;
export type AppUsageHeatmapWeek = z.infer<typeof appUsageHeatmapWeekSchema>;
export type AppUsageHeatmap = z.infer<typeof appUsageHeatmapSchema>;
export type AppUsageDailyModelItem = z.infer<typeof appUsageDailyModelItemSchema>;
export type AppUsageDailyModelUsage = z.infer<typeof appUsageDailyModelUsageSchema>;
export type AppUsageModelUsage = z.infer<typeof appUsageModelUsageSchema>;
export type AppUsageToolUsage = z.infer<typeof appUsageToolUsageSchema>;
export type AppUsageFavoriteModel = z.infer<typeof appUsageFavoriteModelSchema>;
export type AppUsageSnapshot = z.infer<typeof appUsageSnapshotSchema>;

export interface AppUsageRequest {
  range: AppUsageRange;
  timeZone?: string;
}
```

- [ ] **Step 4: Confirm Shared Barrel Export**

Confirmed. `packages/shared/src/usage-stats.ts` Already `packages/shared/src/index.ts` Re-export (search) `usage-stats`). If it is. `export * from "./usage-stats.js"` No change is required.

- [ ] **Step 5: Compiled Validation**

Run: `cd packages/shared && npx tsc --noEmit` Expected: PASS(If there is an old reference, `estimateTokensFromCharacterCount` Old `AppUsageSnapshot` We'll follow up. Task Fix it; This step requires only a sared pack of its own type of self-conformity.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/usage-stats.ts
git commit -m "feat(usage): add app usage db-backed DTO schemas"
```

---

## Phase 1 — angent Database Reader

### Task 1: captates add raw query type and port method

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts`

- [ ] **Step 1: In `UsageStorePort` Insert Raw Query Type Before**

Yes. `export interface UsageStorePort {`(approximately line 595)** Before the words "and"** insert the following:

```typescript
export interface AppUsageQueryInput {
  /** Lower bound (unix ms) with (since, until]. */
  since: number;
  /** Upper bound (unix ms), usually now. */
  until: number;
  /** The fixed offset (ms) of the calling end's time zone relative to UTC, used to bucket based on the local day. */
  tzOffsetMs: number;
}

export interface AppUsageTotalsRow {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  modelRequestCount: number;
  modelErrorCount: number;
  avgTimeToFirstTokenMs: number | null;
}

export interface AppUsageTurnTotalsRow {
  totalSessions: number;
  totalTurns: number;
  avgTurnDurationMs: number | null;
}

export interface AppUsageToolTotalsRow {
  toolCallCount: number;
  toolErrorCount: number;
}

export interface AppUsageModelRow {
  modelId: string | null;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
}

export interface AppUsageToolRow {
  toolName: string;
  callCount: number;
  errorCount: number;
  avgDurationMs: number | null;
}

export interface AppUsageDayRow {
  dayIndex: number;
  totalTokens: number;
  turnCount: number;
  toolCallCount: number;
}

export interface AppUsageDayModelRow {
  dayIndex: number;
  modelId: string | null;
  totalTokens: number;
}

export interface AppUsageQueryResult {
  totals: AppUsageTotalsRow;
  turnTotals: AppUsageTurnTotalsRow;
  toolTotals: AppUsageToolTotalsRow;
  models: AppUsageModelRow[];
  tools: AppUsageToolRow[];
  days: AppUsageDayRow[];
  dayModels: AppUsageDayModelRow[];
}
```

- [ ] **Step 2: Add read-only methods to port interface**

Modify `UsageStorePort`(line 595-600), add the following line:

```typescript
export interface UsageStorePort {
  recordModelUsage(input: ModelUsageRecord): Promise<void>;
  upsertTurnUsage(input: TurnUsageRecord): Promise<void>;
  upsertToolUsage(input: ToolUsageRecord): Promise<void>;
  pruneUsage(input?: { beforeTime?: number }): Promise<void>;
  queryAppUsage(input: AppUsageQueryInput): Promise<AppUsageQueryResult>;
}
```

- [ ] **Step 3: Compiled Authentication**

Run: `cd apps/pixcode-cli/packages/contracts && npx tsc --noEmit` Expected: PASS(Accomplishment class) `SqliteSessionStore` Failures to achieve the new method will be reported in its package, not in the capats package, step PASS).

- [ ] **Step 4: Commit**

```bash
git add apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts
git commit -m "feat(contracts): add app usage read port + raw query types"
```

---

### Task 2: achieves SQL Aggregation + Proxy (first written test)

**Files:**

- Test: `apps/pixcode-cli/packages/adapters/tests/usage-query.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/storage/session-store/sqlite-session-store.ts`

- [ ] **Step 1: Writing Failed Test**

Create `apps/pixcode-cli/packages/adapters/tests/usage-query.test.ts`:

```typescript
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createProjectId,
  createSessionId,
  createToolCallId,
  createTraceId,
  createTurnId,
} from "@pixcode/contracts";
import { createSqliteSessionStore } from "../src/storage/index.js";

const DAY = 24 * 60 * 60 * 1000;

describe("queryAppUsage", () => {
  it("aggregates tokens, tools, and per-day buckets within range", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-usage-query-"));
    const dbPath = join(tempRoot, "session.sqlite");
    const store = createSqliteSessionStore({ dbPath });
    const sessionID = createSessionId("uq");
    const turnID = createTurnId("uq-turn");
    const now = 1_900_000_000_000; // Fixed reference to avoid relying on Date.now()
    try {
      await store.createSession({
        id: sessionID,
        projectID: createProjectId("uq"),
        slug: "uq",
        directory: tempRoot,
        title: "uq",
        version: "0.1.0",
      });
      await store.recordModelUsage({
        id: "m1",
        logicalRequestId: "r1",
        sessionID,
        turnID,
        traceID: createTraceId(),
        querySource: "main_turn",
        providerID: "p",
        modelID: "model-a",
        status: "completed",
        startedAt: now - 1 * DAY,
        timeToFirstTokenMs: 100,
        inputTokens: 10,
        outputTokens: 5,
        cacheReadInputTokens: 80,
        cacheCreationInputTokens: 5,
        computedTotalTokens: 100,
      });
      await store.recordModelUsage({
        id: "m2",
        logicalRequestId: "r2",
        sessionID,
        turnID,
        querySource: "main_turn",
        providerID: "p",
        modelID: "model-a",
        status: "error",
        startedAt: now - 2 * DAY,
        inputTokens: 4,
        outputTokens: 0,
        computedTotalTokens: 4,
      });
      await store.upsertTurnUsage({
        sessionID,
        turnID,
        status: "completed",
        startedAt: now - 1 * DAY,
        durationMs: 2000,
        computedTotalTokens: 100,
      });
      await store.upsertToolUsage({
        id: "t1",
        sessionID,
        turnID,
        toolCallID: createToolCallId("c1"),
        toolName: "Read",
        status: "completed",
        startedAt: now - 1 * DAY,
        durationMs: 50,
      });
      await store.upsertToolUsage({
        id: "t2",
        sessionID,
        turnID,
        toolCallID: createToolCallId("c2"),
        toolName: "Read",
        status: "error",
        startedAt: now - 1 * DAY,
        durationMs: 150,
      });

      const result = await store.queryAppUsage({
        since: now - 30 * DAY,
        until: now,
        tzOffsetMs: 0,
      });

      expect(result.totals.totalTokens).toBe(104);
      expect(result.totals.inputTokens).toBe(14);
      expect(result.totals.cacheReadTokens).toBe(80);
      expect(result.totals.modelRequestCount).toBe(2);
      expect(result.totals.modelErrorCount).toBe(1);
      expect(result.turnTotals.totalSessions).toBe(1);
      expect(result.turnTotals.totalTurns).toBe(1);
      expect(result.toolTotals.toolCallCount).toBe(2);
      expect(result.toolTotals.toolErrorCount).toBe(1);

      const readTool = result.tools.find((t) => t.toolName === "Read");
      expect(readTool).toMatchObject({ toolName: "Read", callCount: 2, errorCount: 1 });
      expect(readTool?.avgDurationMs).toBe(100);

      const modelA = result.models.find((m) => m.modelId === "model-a");
      expect(modelA).toMatchObject({ modelId: "model-a", totalTokens: 104, requestCount: 2 });

      // Two model_usages fall on two different local days
      expect(result.days.length).toBe(2);
      const dayWithTurn = result.days.find((d) => d.turnCount === 1);
      expect(dayWithTurn?.totalTokens).toBe(100);
      expect(dayWithTurn?.toolCallCount).toBe(2);

      expect(result.dayModels.some((d) => d.modelId === "model-a" && d.totalTokens === 100)).toBe(
        true,
      );
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});
```

- [ ] **Step 2: Run confirmation failed**

Run: `cd apps/pixcode-cli && npx vitest run packages/adapters/tests/usage-query.test.ts` Expected: FAIL(`store.queryAppUsage is not a function`).

- [ ] **Step 3: Achieved in repo `queryAppUsage`**

Yes. `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts` End `function integer` Before) add:

```typescript
import type {
  AppUsageQueryInput,
  AppUsageQueryResult,
  AppUsageDayRow,
  AppUsageDayModelRow,
  AppUsageModelRow,
  AppUsageToolRow,
} from "@pixcode/contracts";

// Description: Use fixed offset tzOffsetMs according to the local day return bucket, dayIndex = floor((started_at + off)/DAY).
// DST cross-day boundaries have a maximum error of 1 hour, which is acceptable for usage statistics.
export async function queryAppUsage(
  db: DatabaseSync,
  input: AppUsageQueryInput,
): Promise<AppUsageQueryResult> {
  const { since, until, tzOffsetMs } = input;
  const DAY_MS = 86_400_000;

  const totals = db
    .prepare(
      `select
         coalesce(sum(computed_total_tokens), 0) as totalTokens,
         coalesce(sum(input_tokens), 0) as inputTokens,
         coalesce(sum(output_tokens), 0) as outputTokens,
         coalesce(sum(reasoning_tokens), 0) as reasoningTokens,
         coalesce(sum(cache_creation_input_tokens), 0) as cacheCreationTokens,
         coalesce(sum(cache_read_input_tokens), 0) as cacheReadTokens,
         count(*) as modelRequestCount,
         coalesce(sum(case when status = 'error' then 1 else 0 end), 0) as modelErrorCount,
         avg(time_to_first_token_ms) as avgTimeToFirstTokenMs
       from model_usage
       where started_at >= ? and started_at <= ?`,
    )
    .get(since, until) as Record<string, number | null>;

  const turnTotals = db
    .prepare(
      `select
         count(distinct session_id) as totalSessions,
         count(*) as totalTurns,
         avg(case when status = 'completed' then duration_ms else null end) as avgTurnDurationMs
       from turn_usage
       where started_at >= ? and started_at <= ?`,
    )
    .get(since, until) as Record<string, number | null>;

  const toolTotals = db
    .prepare(
      `select
         count(*) as toolCallCount,
         coalesce(sum(case when status = 'error' then 1 else 0 end), 0) as toolErrorCount
       from tool_usage
       where started_at >= ? and started_at <= ?`,
    )
    .get(since, until) as Record<string, number>;

  const models = db
    .prepare(
      `select
         model_id as modelId,
         coalesce(sum(computed_total_tokens), 0) as totalTokens,
         coalesce(sum(input_tokens), 0) as inputTokens,
         coalesce(sum(output_tokens), 0) as outputTokens,
         count(*) as requestCount
       from model_usage
       where started_at >= ? and started_at <= ?
       group by model_id
       order by totalTokens desc`,
    )
    .all(since, until) as AppUsageModelRow[];

  const tools = db
    .prepare(
      `select
         tool_name as toolName,
         count(*) as callCount,
         coalesce(sum(case when status = 'error' then 1 else 0 end), 0) as errorCount,
         avg(duration_ms) as avgDurationMs
       from tool_usage
       where started_at >= ? and started_at <= ?
       group by tool_name
       order by callCount desc`,
    )
    .all(since, until) as AppUsageToolRow[];

  const days = db
    .prepare(
      `select
         cast((started_at + ?) / ? as integer) as dayIndex,
         coalesce(sum(computed_total_tokens), 0) as totalTokens,
         0 as turnCount,
         0 as toolCallCount
       from model_usage
       where started_at >= ? and started_at <= ?
       group by dayIndex`,
    )
    .all(tzOffsetMs, DAY_MS, since, until) as AppUsageDayRow[];

  const turnDays = db
    .prepare(
      `select cast((started_at + ?) / ? as integer) as dayIndex, count(*) as turnCount
       from turn_usage
       where started_at >= ? and started_at <= ?
       group by dayIndex`,
    )
    .all(tzOffsetMs, DAY_MS, since, until) as Array<{ dayIndex: number; turnCount: number }>;

  const toolDays = db
    .prepare(
      `select cast((started_at + ?) / ? as integer) as dayIndex, count(*) as toolCallCount
       from tool_usage
       where started_at >= ? and started_at <= ?
       group by dayIndex`,
    )
    .all(tzOffsetMs, DAY_MS, since, until) as Array<{ dayIndex: number; toolCallCount: number }>;

  // Merge three categories of daily statistics into the same dayIndex
  const dayMap = new Map<number, AppUsageDayRow>();
  for (const row of days) {
    dayMap.set(row.dayIndex, { ...row, turnCount: 0, toolCallCount: 0 });
  }
  for (const row of turnDays) {
    const existing = dayMap.get(row.dayIndex) ?? {
      dayIndex: row.dayIndex,
      totalTokens: 0,
      turnCount: 0,
      toolCallCount: 0,
    };
    existing.turnCount = row.turnCount;
    dayMap.set(row.dayIndex, existing);
  }
  for (const row of toolDays) {
    const existing = dayMap.get(row.dayIndex) ?? {
      dayIndex: row.dayIndex,
      totalTokens: 0,
      turnCount: 0,
      toolCallCount: 0,
    };
    existing.toolCallCount = row.toolCallCount;
    dayMap.set(row.dayIndex, existing);
  }

  const dayModels = db
    .prepare(
      `select
         cast((started_at + ?) / ? as integer) as dayIndex,
         model_id as modelId,
         coalesce(sum(computed_total_tokens), 0) as totalTokens
       from model_usage
       where started_at >= ? and started_at <= ?
       group by dayIndex, model_id`,
    )
    .all(tzOffsetMs, DAY_MS, since, until) as AppUsageDayModelRow[];

  return {
    totals: {
      totalTokens: Number(totals.totalTokens ?? 0),
      inputTokens: Number(totals.inputTokens ?? 0),
      outputTokens: Number(totals.outputTokens ?? 0),
      reasoningTokens: Number(totals.reasoningTokens ?? 0),
      cacheCreationTokens: Number(totals.cacheCreationTokens ?? 0),
      cacheReadTokens: Number(totals.cacheReadTokens ?? 0),
      modelRequestCount: Number(totals.modelRequestCount ?? 0),
      modelErrorCount: Number(totals.modelErrorCount ?? 0),
      avgTimeToFirstTokenMs:
        totals.avgTimeToFirstTokenMs == null ? null : Number(totals.avgTimeToFirstTokenMs),
    },
    turnTotals: {
      totalSessions: Number(turnTotals.totalSessions ?? 0),
      totalTurns: Number(turnTotals.totalTurns ?? 0),
      avgTurnDurationMs:
        turnTotals.avgTurnDurationMs == null ? null : Number(turnTotals.avgTurnDurationMs),
    },
    toolTotals: {
      toolCallCount: Number(toolTotals.toolCallCount ?? 0),
      toolErrorCount: Number(toolTotals.toolErrorCount ?? 0),
    },
    models: models.map((m) => ({
      modelId: m.modelId ?? null,
      totalTokens: Number(m.totalTokens),
      inputTokens: Number(m.inputTokens),
      outputTokens: Number(m.outputTokens),
      requestCount: Number(m.requestCount),
    })),
    tools: tools.map((t) => ({
      toolName: t.toolName,
      callCount: Number(t.callCount),
      errorCount: Number(t.errorCount),
      avgDurationMs: t.avgDurationMs == null ? null : Number(t.avgDurationMs),
    })),
    days: [...dayMap.values()].sort((a, b) => a.dayIndex - b.dayIndex),
    dayModels: dayModels.map((d) => ({
      dayIndex: Number(d.dayIndex),
      modelId: d.modelId ?? null,
      totalTokens: Number(d.totalTokens),
    })),
  };
}
```

- [ ] **Step 4: In sqlite-session-store New proxy approach**

Yes. `apps/pixcode-cli/packages/adapters/src/storage/session-store/sqlite-session-store.ts` In addition to the fact that it is not possible for the government to be able to use the Internet, it is not possible to use the Internet as a tool for the public. `pruneUsage` After that), add:

```typescript
async queryAppUsage(
  input: import("@pixcode/contracts").AppUsageQueryInput,
): Promise<import("@pixcode/contracts").AppUsageQueryResult> {
  return usageRepository.queryAppUsage(this.db, input);
}
```

> If the top of the file is already `import * as usageRepository from "./repositories/usage.js";` and centralizes the iport type, and replaces it with the pre-existing import style at the top, which is consistent with the adjacent approach.

- [ ] **Step 5: Run test to pass**

Run: `cd apps/pixcode-cli && npx vitest run packages/adapters/tests/usage-query.test.ts` Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts \
        apps/pixcode-cli/packages/adapters/src/storage/session-store/sqlite-session-store.ts \
        apps/pixcode-cli/packages/adapters/tests/usage-query.test.ts
git commit -m "feat(adapters): aggregate app usage from sqlite usage tables"
```

---

## Phase 2 — Builder + Protocol

### Task 3: Pure function bilder (first written test)

**Files:**

- Test: `apps/pixcode-cli/packages/bootstrap/tests/usage-stats-builder.test.ts`
- Create: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/usage-stats-builder.ts`

- [ ] **Step 1: Writing Failed Test**

Create `apps/pixcode-cli/packages/bootstrap/tests/usage-stats-builder.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import type { AppUsageQueryResult } from "@pixcode/contracts";
import {
  buildAppUsageSnapshot,
  resolveTzOffsetMs,
} from "../src/pixcode-protocol/usage-stats-builder.js";

const DAY = 86_400_000;

function emptyResult(): AppUsageQueryResult {
  return {
    totals: {
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      modelRequestCount: 0,
      modelErrorCount: 0,
      avgTimeToFirstTokenMs: null,
    },
    turnTotals: { totalSessions: 0, totalTurns: 0, avgTurnDurationMs: null },
    toolTotals: { toolCallCount: 0, toolErrorCount: 0 },
    models: [],
    tools: [],
    days: [],
    dayModels: [],
  };
}

describe("buildAppUsageSnapshot", () => {
  it("computes summary, cache hit rate, error rates and pads heatmap days", () => {
    const until = 7 * DAY; // tzOffset 0 → dayIndex 7 == until today
    const since = until - 7 * DAY;
    const result = emptyResult();
    result.totals = {
      totalTokens: 1000,
      inputTokens: 100,
      outputTokens: 200,
      reasoningTokens: 0,
      cacheCreationTokens: 100,
      cacheReadTokens: 600,
      modelRequestCount: 10,
      modelErrorCount: 2,
      avgTimeToFirstTokenMs: 120,
    };
    result.turnTotals = { totalSessions: 3, totalTurns: 12, avgTurnDurationMs: 1500 };
    result.toolTotals = { toolCallCount: 20, toolErrorCount: 5 };
    result.models = [
      { modelId: "a", totalTokens: 800, inputTokens: 80, outputTokens: 160, requestCount: 8 },
      { modelId: "b", totalTokens: 200, inputTokens: 20, outputTokens: 40, requestCount: 2 },
    ];
    result.tools = [
      { toolName: "Read", callCount: 12, errorCount: 2, avgDurationMs: 50 },
      { toolName: "Bash", callCount: 8, errorCount: 3, avgDurationMs: 300 },
    ];
    // Active for two consecutive days, aligned at the end until today
    result.days = [
      { dayIndex: 6, totalTokens: 400, turnCount: 5, toolCallCount: 8 },
      { dayIndex: 7, totalTokens: 600, turnCount: 7, toolCallCount: 12 },
    ];
    result.dayModels = [
      { dayIndex: 7, modelId: "a", totalTokens: 500 },
      { dayIndex: 7, modelId: "b", totalTokens: 100 },
    ];

    const snapshot = buildAppUsageSnapshot(result, {
      range: "7d",
      timeZone: "UTC",
      tzOffsetMs: 0,
      generatedAt: until,
      since,
      until,
    });

    expect(snapshot.source).toBe("agent-db");
    expect(snapshot.summary.totalTokens).toBe(1000);
    // cacheHitRate = cacheRead / (input + cacheCreation + cacheRead) = 600/800
    expect(snapshot.summary.cacheHitRate).toBeCloseTo(0.75, 5);
    expect(snapshot.summary.modelErrorRate).toBeCloseTo(0.2, 5);
    expect(snapshot.summary.toolErrorRate).toBeCloseTo(0.25, 5);
    expect(snapshot.summary.totalSessions).toBe(3);
    expect(snapshot.summary.totalTurns).toBe(12);
    expect(snapshot.summary.activeDays).toBe(2);
    expect(snapshot.summary.currentStreakDays).toBe(2);
    expect(snapshot.summary.favoriteModel?.modelId).toBe("a");
    expect(snapshot.summary.favoriteModel?.share).toBeCloseTo(0.8, 5);

    //The heatmap covers 8 days (since..until inclusive), and missing days are compensated for level 0
    const cells = snapshot.heatmap.weeks.flatMap((w) => w.days).filter((c) => c !== null);
    expect(cells.length).toBe(8);
    expect(snapshot.heatmap.maxTokens).toBe(600);

    // trend: until there are two models on the day
    const lastDay = snapshot.dailyModelUsage.at(-1);
    expect(lastDay?.models.length).toBe(2);

    expect(snapshot.models[0].share).toBeCloseTo(0.8, 5);
    expect(snapshot.tools[0].errorRate).toBeCloseTo(2 / 12, 5);
  });

  it("resolveTzOffsetMs returns a finite offset for a named zone", () => {
    const off = resolveTzOffsetMs("UTC", 0);
    expect(off).toBe(0);
    expect(Number.isFinite(resolveTzOffsetMs("America/New_York", 0))).toBe(true);
  });
});
```

- [ ] **Step 2: Run confirmation failed**

Run: `cd apps/pixcode-cli && npx vitest run packages/bootstrap/tests/usage-stats-builder.test.ts` Expected: FAIL(modules do not exist).

- [ ] **Step 3: Realize builder**

Create `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/usage-stats-builder.ts`:

```typescript
import type { AppUsageQueryResult } from "@pixcode/contracts";
import type {
  AppUsageHeatmap,
  AppUsageHeatmapCell,
  AppUsageHeatmapWeek,
  AppUsageRange,
  AppUsageSnapshot,
} from "@pixcode/shared";

const DAY_MS = 86_400_000;

export interface BuildAppUsageOptions {
  range: AppUsageRange;
  timeZone: string;
  tzOffsetMs: number;
  generatedAt: number;
  since: number;
  until: number;
}

/** Use Intl to calculate the offset (ms) of timeZone relative to UTC at atMs. Fallback to 0 if it cannot be parsed. */
export function resolveTzOffsetMs(timeZone: string, atMs: number): number {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = dtf.formatToParts(new Date(atMs));
    const lookup = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(
      lookup("year"),
      lookup("month") - 1,
      lookup("day"),
      lookup("hour"),
      lookup("minute"),
      lookup("second"),
    );
    return asUtc - Math.trunc(atMs / 1000) * 1000;
  } catch {
    return 0;
  }
}

function dayIndexToDate(dayIndex: number): string {
  // dayIndex*DAY is the time when "local midnight is considered UTC", and its UTC calendar component is the local date.
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
}

function levelFor(tokens: number, max: number): AppUsageHeatmapCell["level"] {
  if (tokens <= 0 || max <= 0) return 0;
  const ratio = tokens / max;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
}

export function buildAppUsageSnapshot(
  result: AppUsageQueryResult,
  opts: BuildAppUsageOptions,
): AppUsageSnapshot {
  const { totals, turnTotals, toolTotals } = result;

  const cacheDenom = totals.inputTokens + totals.cacheCreationTokens + totals.cacheReadTokens;
  const cacheHitRate = cacheDenom > 0 ? totals.cacheReadTokens / cacheDenom : 0;
  const modelErrorRate =
    totals.modelRequestCount > 0 ? totals.modelErrorCount / totals.modelRequestCount : 0;
  const toolErrorRate =
    toolTotals.toolCallCount > 0 ? toolTotals.toolErrorCount / toolTotals.toolCallCount : 0;

  // Token mapping by day, used for activeDays / streak / heatmap
  const dayTokenMap = new Map<
    number,
    { totalTokens: number; turnCount: number; toolCallCount: number }
  >();
  for (const d of result.days) {
    dayTokenMap.set(d.dayIndex, {
      totalTokens: d.totalTokens,
      turnCount: d.turnCount,
      toolCallCount: d.toolCallCount,
    });
  }

  const startDayIndex = Math.floor((opts.since + opts.tzOffsetMs) / DAY_MS);
  const endDayIndex = Math.floor((opts.until + opts.tzOffsetMs) / DAY_MS);

  let activeDays = 0;
  let currentStreakDays = 0;
  let streakBroken = false;
  for (let di = endDayIndex; di >= startDayIndex; di--) {
    const tokens = dayTokenMap.get(di)?.totalTokens ?? 0;
    if (tokens > 0) {
      activeDays++;
      if (!streakBroken) currentStreakDays++;
    } else if (!streakBroken) {
      streakBroken = true;
    }
  }

  const maxTokens = result.days.reduce((m, d) => Math.max(m, d.totalTokens), 0);

  // heatmap: from startDayIndex to endDayIndex, sliced ​​by 7-day week (consistent with existing GitHub formula)
  const weeks: AppUsageHeatmapWeek[] = [];
  let week: Array<AppUsageHeatmapCell | null> = [];
  for (let di = startDayIndex; di <= endDayIndex; di++) {
    const day = dayTokenMap.get(di);
    week.push({
      date: dayIndexToDate(di),
      level: levelFor(day?.totalTokens ?? 0, maxTokens),
      totalTokens: day?.totalTokens ?? 0,
      turnCount: day?.turnCount ?? 0,
      toolCallCount: day?.toolCallCount ?? 0,
    });
    if (week.length === 7) {
      weeks.push({ weekIndex: weeks.length, days: week });
      week = [];
    }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null);
    weeks.push({ weekIndex: weeks.length, days: week });
  }

  const heatmap: AppUsageHeatmap = {
    startDate: dayIndexToDate(startDayIndex),
    endDate: dayIndexToDate(endDayIndex),
    maxTokens,
    weeks,
  };

  // trend: aggregate dayModels by day
  const dailyMap = new Map<number, Map<string | null, number>>();
  for (const dm of result.dayModels) {
    const inner = dailyMap.get(dm.dayIndex) ?? new Map();
    inner.set(dm.modelId, (inner.get(dm.modelId) ?? 0) + dm.totalTokens);
    dailyMap.set(dm.dayIndex, inner);
  }
  const dailyModelUsage = [];
  for (let di = startDayIndex; di <= endDayIndex; di++) {
    const inner = dailyMap.get(di);
    dailyModelUsage.push({
      date: dayIndexToDate(di),
      models: inner
        ? [...inner.entries()].map(([modelId, totalTokens]) => ({ modelId, totalTokens }))
        : [],
    });
  }

  // Model ranking + favorite
  const totalModelTokens = result.models.reduce((s, m) => s + m.totalTokens, 0);
  const models = result.models.map((m) => ({
    modelId: m.modelId,
    totalTokens: m.totalTokens,
    inputTokens: m.inputTokens,
    outputTokens: m.outputTokens,
    requestCount: m.requestCount,
    share: totalModelTokens > 0 ? m.totalTokens / totalModelTokens : 0,
  }));
  const favoriteModel =
    models.length > 0
      ? { modelId: models[0].modelId, totalTokens: models[0].totalTokens, share: models[0].share }
      : null;

  const tools = result.tools.map((t) => ({
    toolName: t.toolName,
    callCount: t.callCount,
    errorCount: t.errorCount,
    errorRate: t.callCount > 0 ? t.errorCount / t.callCount : 0,
    avgDurationMs: t.avgDurationMs,
  }));

  return {
    range: opts.range,
    generatedAt: opts.generatedAt,
    timeZone: opts.timeZone,
    source: "agent-db",
    summary: {
      totalTokens: totals.totalTokens,
      inputTokens: totals.inputTokens,
      outputTokens: totals.outputTokens,
      reasoningTokens: totals.reasoningTokens,
      cacheCreationTokens: totals.cacheCreationTokens,
      cacheReadTokens: totals.cacheReadTokens,
      cacheHitRate,
      totalSessions: turnTotals.totalSessions,
      totalTurns: turnTotals.totalTurns,
      toolCallCount: toolTotals.toolCallCount,
      toolErrorRate,
      modelErrorRate,
      avgTimeToFirstTokenMs: totals.avgTimeToFirstTokenMs,
      avgTurnDurationMs: turnTotals.avgTurnDurationMs,
      activeDays,
      currentStreakDays,
      favoriteModel,
    },
    heatmap,
    dailyModelUsage,
    models,
    tools,
  };
}
```

- [ ] **Step 4: Run test to pass**

Run: `cd apps/pixcode-cli && npx vitest run packages/bootstrap/tests/usage-stats-builder.test.ts` Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/usage-stats-builder.ts \
        apps/pixcode-cli/packages/bootstrap/tests/usage-stats-builder.test.ts
git commit -m "feat(bootstrap): pure app usage snapshot builder"
```

---

### Task 4: Method of agreement `usage/stats`(schema + handler + dispatch + host agentService)

**Files:**

- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`(and its parameter/interface type definition file)

- [ ] **Step 1: Add Method in Shared Protocol Files and Schema**

Yes. `packages/shared/src/pixcode-protocol/index.ts`:

(a) `pixcodeProtocolMethods` Object (approximately 1687 rows), in `promptEnhance` Add a line near:

```typescript
  usageStats: "usage/stats",
```

(b) In the schema defined area (and `pixcodeSessionListParamsSchema` In the same paragraph, about 1255 lines) add schema and quote Task Zero `appUsageSnapshotSchema`:

```typescript
import { appUsageSnapshotSchema, APP_USAGE_RANGES } from "../usage-stats.js";

export const pixcodeUsageStatsParamsSchema = z
  .object({
    range: z.enum(APP_USAGE_RANGES),
    timeZone: z.string().optional(),
  })
  .strict();
export type PixCodeUsageStatsParams = z.infer<typeof pixcodeUsageStatsParamsSchema>;

export const pixcodeUsageStatsResultSchema = appUsageSnapshotSchema;
export type PixCodeUsageStatsResult = z.infer<typeof pixcodeUsageStatsResultSchema>;
```

> If `index.ts` From `../usage-stats.js` Imports other symbols and merges them into the same article.

(c) In the method of schema contractual mapping of objects (approximately row 1731, `[pixcodeProtocolMethods.sessionList]: {...}` (para.) and (para.

```typescript
[pixcodeProtocolMethods.usageStats]: {
  params: pixcodeUsageStatsParamsSchema,
  result: pixcodeUsageStatsResultSchema,
},
```

- [ ] **Step 2: Write Handler**

Yes. `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` Simulate `listSessions`(approximately 114 lines) plus:

```typescript
import {
  pixcodeUsageStatsParamsSchema,
  // ...existing import
} from "@pixcode/shared";
import { buildAppUsageSnapshot, resolveTzOffsetMs } from "./usage-stats-builder.js";

const APP_USAGE_RANGE_DAYS: Record<string, number> = { "7d": 7, "30d": 30 };

export async function getUsageStats(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeUsageStatsParamsSchema, rawParams ?? {});
  const timeZone = params.timeZone ?? "UTC";
  const until = Date.now();
  const tzOffsetMs = resolveTzOffsetMs(timeZone, until);
  const rangeDays = APP_USAGE_RANGE_DAYS[params.range] ?? 30;
  const since = until - rangeDays * 86_400_000;

  if (!context.deps.sessionStore) {
    // No sessionStore (should not happen): Return an empty snapshot instead of throwing an error, so that the UI can display an empty state.
    return buildAppUsageSnapshot(
      {
        totals: {
          totalTokens: 0,
          inputTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          modelRequestCount: 0,
          modelErrorCount: 0,
          avgTimeToFirstTokenMs: null,
        },
        turnTotals: { totalSessions: 0, totalTurns: 0, avgTurnDurationMs: null },
        toolTotals: { toolCallCount: 0, toolErrorCount: 0 },
        models: [],
        tools: [],
        days: [],
        dayModels: [],
      },
      { range: params.range, timeZone, tzOffsetMs, generatedAt: until, since, until },
    );
  }

  const result = await context.deps.sessionStore.queryAppUsage({ since, until, tzOffsetMs });
  return buildAppUsageSnapshot(result, {
    range: params.range,
    timeZone,
    tzOffsetMs,
    generatedAt: until,
    since,
    until,
  });
}
```

> Confirmed. `context.deps.sessionStore` \_Other Organiser `queryAppUsage`(Task 1 Already `UsageStorePort` Add. If `sessionStore` Type is a combination interface to ensure that it inherits/incorporates `UsageStorePort`.

- [ ] **Step 3: Add case**

Yes. `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server.ts` It's... `dispatchRequest` Switch (approximately 99 lines), imitation `sessionList` Add:

```typescript
    case pixcodeProtocolMethods.usageStats:
      return await getUsageStats(this.context, request.params);
```

and at the top of the file from `./server-operations.js` Add the name Import `getUsageStats`.

- [ ] **Step 4: Host pixcodeAgentService Add `getAppUsageStats`**

Yes. `packages/services/src/pixcode-agent/pixcodeAgentService.ts` Simulate `listSessions`(approximately 382 lines) Add:

```typescript
async getAppUsageStats(params: PixCodeAgentAppUsageParams) {
  const client = await getClient(params);
  return client.request(
    pixcodeProtocolMethods.usageStats,
    { range: params.range, timeZone: params.timeZone },
    pixcodeUsageStatsResultSchema,
  );
},
```

At the top of this file Import add `pixcodeUsageStatsResultSchema`(from `@pixcode/shared`).

Define Parameter Type `PixCodeAgentAppUsageParams`(Stand next to this service existing parameter type, reuse it) `PixCodeAgentWorkspaceTarget` Base category:

```typescript
export interface PixCodeAgentAppUsageParams extends PixCodeAgentWorkspaceTarget {
  range: AppUsageRange;
  timeZone?: string;
}
```

And... `IPixCodeAgentService` Interface (the interface declaration file for service) plus:

```typescript
getAppUsageStats(params: PixCodeAgentAppUsageParams): Promise<AppUsageSnapshot>;
```

> `AppUsageRange` / `AppUsageSnapshot` From `@pixcode/shared` Imports.

> ** Structure description (deliverable)**: usage table in global session library `~/.pixcode/sessions/default.db`) Any workspace query is full-scope data. `getAppUsageStats` Continue `getClient(params)` Get the current active workspace's clint; It needs one. `PixCodeAgentWorkspaceTarget`. Host service (%)Task 5) will enter the current active workspace target, with other `pixcodeAgentService` Call the same.

- [ ] **Step 5: Type compiler validation**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/shared && npx tsc --noEmit -p apps/pixcode-cli/packages/bootstrap` Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/pixcode-protocol/index.ts \
        apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts \
        apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server.ts \
        packages/services/src/pixcode-agent/pixcodeAgentService.ts
git commit -m "feat(protocol): add usage/stats method end to end"
```

---

## Phase 3 — Host Service For Source

### Task 5: Rewrite `usageStatsService.getAppUsageSnapshot` Go protocol + delete old pipe

**Files:**

- Modify: `packages/services/src/usage-stats/usageStats.ts`
- Modify: `packages/services/src/usage-stats/usageStatsService.ts`
- Modify: `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts`
- Delete: `packages/services/src/usage-stats/usageStatsAggregator.ts`,`packages/services/src/usage-stats/repo/sessionUsageRepo.ts`,`packages/services/src/usage-stats/usageStatsSeries.ts`(Existing, delete)

- [ ] **Step 1: Update the interface input type**

`packages/services/src/usage-stats/usageStats.ts` Line 15 `getAppUsageSnapshot` Participation `AppUsageRequest` It is now a new type. range: AppUsageRange, Task \* Changed. Confirms the document's iport `AppUsageRequest` / `AppUsageSnapshot` From `@pixcode/shared` The new definition is sufficient and no change in the signature text is required.

- [ ] **Step 2: Change `createUsageStatsService` Dependence and methodology**

`packages/services/src/usage-stats/usageStatsService.ts`:

(a) Dependence on interfaces plus `pixcodeAgentService`:

```typescript
interface UsageStatsServiceDependencies {
  apiClient: ApiClient;
  modelProviderService: IModelProviderService;
  credentialService?: Pick<ICredentialService, "load">;
  env?: NodeJS.ProcessEnv;
  pixcodeAgentService: Pick<IPixCodeAgentService, "getAppUsageStats">;
  /** Resolve the currently active workspace target (consistent with other agent calls). */
  resolveActiveWorkspaceTarget: () => PixCodeAgentWorkspaceTarget;
}
```

(b) Top Import:

```typescript
import type {
  IPixCodeAgentService,
  PixCodeAgentWorkspaceTarget,
} from "../pixcode-agent/pixcodeAgentService.js";
```

(c) Rewriting `getAppUsageSnapshot`(replaces rows 45-52):

```typescript
async getAppUsageSnapshot(request: AppUsageRequest): Promise<AppUsageSnapshot> {
  //App Usage now reads the real statistics of the agent database (model_usage/turn_usage/tool_usage),
  // Retrieve via PixCode Protocol usage/stats. No more reading local session JSON estimates.
  const target = dependencies.resolveActiveWorkspaceTarget();
  return dependencies.pixcodeAgentService.getAppUsageStats({
    ...target,
    range: request.range,
    timeZone: request.timeZone,
  });
},
```

(d) Delete top pairs of files `readPersistedSessionFiles` / `buildUsageStatsSnapshot` The import.

- [ ] **Step 3: Delete old local polymer line files**

```bash
git rm packages/services/src/usage-stats/usageStatsAggregator.ts \
       packages/services/src/usage-stats/repo/sessionUsageRepo.ts \
       packages/services/src/usage-stats/usageStatsSeries.ts
```

> Skip this article if a document does not exist. Again. `grep -rn "usageStatsAggregator\|sessionUsageRepo\|usageStatsSeries\|estimateTokensFromCharacterCount\|buildUsageStatsSnapshot" packages/` Clean up all the remnants. import/Quoted (includes old test files, deleted or rewritten).

- [ ] **Step 4: Injecting dependency in host**

`packages/desktop/src/host/remoteWorkspaceServiceCollection.ts` Replace lines 98-105 with the following:

```typescript
      .register(
        IUsageStatsService,
        createUsageStatsService({
          apiClient: localApiClient,
          modelProviderService: localModelProviderService,
          credentialService: localCredentialService,
          pixcodeAgentService: params.connectionServices.pixcodeAgentService,
          resolveActiveWorkspaceTarget: params.resolveActiveWorkspaceTarget,
        }),
      )
```

> `params.resolveActiveWorkspaceTarget` If current params are not provided: in `createRemoteWorkspaceServiceCollection` , which is entered by the caller (which already holds the current workspace context). Continue `buildWorkspaceRef` / Existing workspace target construction logic - Search other parts of this document `params.connectionServices.pixcodeAgentService` Call upstream, confirm the workspace target source after access.

- [ ] **Step 5: Compiled Validation**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/services && npx tsc --noEmit -p packages/desktop` Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/services/src/usage-stats packages/desktop/src/host/remoteWorkspaceServiceCollection.ts
git commit -m "feat(services): app usage reads agent db via protocol; drop local estimator"
```

---

## Phase 4 — UI Repainting

> Note: UI Changes to `AppUsageSnapshot` The new structure will prevail. All `formatCompactNumber` / `formatPercent` / `UsageMetricCard` / `UsageEmptyState` / `resolveModelLabel` Reuse `usageStatsUiParts.tsx` Available export.

### Task 6: Time frame change 7 d/30d +hook type

**Files:**

- Modify: `packages/ui/src/settings/usage-stats/usageStatsUiParts.tsx`
- Modify: `packages/ui/src/hooks/useUsageStats.ts`
- Modify: `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`

- [ ] **Step 1: `RANGE_OPTIONS` Change to App Usage Range**

Yes. `usageStatsUiParts.tsx` Found it. `RANGE_OPTIONS` Replace the definition with the following:

```typescript
import type { AppUsageRange } from "@pixcode/shared";
export const RANGE_OPTIONS: AppUsageRange[] = ["7d", "30d"];
```

- [ ] **Step 2: `useAppUsageStats` Pixmap Type Change `AppUsageRange`**

`packages/ui/src/hooks/useUsageStats.ts`: Put `useAppUsageStats(range: UsageStatsRange)` For (line 163) read `range: AppUsageRange`, and at top Import add `AppUsageRange`(from `@pixcode/shared`).`useUsageStats` / `useCodingPlanUsageStats` Hold `UsageStatsRange` / `CodingPlanUsageRange` Don't move.

- [ ] **Step 3: Panel Defaults and Tabs Type**

`AppUsagePanel.tsx`:

- Line 32 `useState<UsageStatsRange>("all")` → `useState<AppUsageRange>("30d")`.
- Import (line 17)`UsageStatsRange` → `AppUsageRange`.
- `AppUsageRangeTabs` & Type of props `UsageStatsRange` → `AppUsageRange`(line 209-211).

- [ ] **Step 4: Compiled validation (local)**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/ui` Expected: It's still gonna follow up. Task Unfinished report summary/hot attempt field error - this step only confirms no type error associated with renge (neglected) summary/heatmap Field class error, next Task Fix it.

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/hooks/useUsageStats.ts packages/ui/src/settings/usage-stats/usageStatsUiParts.tsx packages/ui/src/settings/usage-stats/AppUsagePanel.tsx
git commit -m "feat(ui): app usage range 7d/30d"
```

---

### Task 7: Change of summary cards to real indicators

**Files:**

- Modify: `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`

- [ ] **Step 1: Replace Summary Card Grid**

Take lines 75-76. `favoriteModel` / `peakHour` The value should read:

```typescript
const summary = snapshot.summary;
const favoriteModel = summary.favoriteModel;
```

I'll take the entire line of 87-168. `<div className="grid ...">…</div>` Replace the summary card grid with the following 8 cards (the icon from the lucide-react , imported in rows 1-10; Add `Wrench`,`AlertTriangle`,`Timer`,`Database` To import:

```tsx
<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
  <UsageMetricCard
    icon={Flame}
    label={intl.formatMessage({ id: "settings.usage.totalTokens" })}
    value={formatCompactNumber(locale, summary.totalTokens)}
    helper={intl.formatMessage(
      { id: "settings.usage.tokenBreakdown" },
      {
        input: formatCompactNumber(locale, summary.inputTokens),
        output: formatCompactNumber(locale, summary.outputTokens),
      },
    )}
  />
  <UsageMetricCard
    icon={Database}
    label={intl.formatMessage({ id: "settings.usage.cacheHitRate" })}
    value={formatPercent(locale, summary.cacheHitRate)}
  />
  <UsageMetricCard
    icon={Activity}
    label={intl.formatMessage({ id: "settings.usage.sessions" })}
    value={formatCompactNumber(locale, summary.totalSessions)}
  />
  <UsageMetricCard
    icon={MessageSquare}
    label={intl.formatMessage({ id: "settings.usage.turns" })}
    value={formatCompactNumber(locale, summary.totalTurns)}
  />
  <UsageMetricCard
    icon={Wrench}
    label={intl.formatMessage({ id: "settings.usage.toolCalls" })}
    value={formatCompactNumber(locale, summary.toolCallCount)}
    helper={intl.formatMessage(
      { id: "settings.usage.errorRate" },
      { rate: formatPercent(locale, summary.toolErrorRate) },
    )}
  />
  <UsageMetricCard
    icon={AlertTriangle}
    label={intl.formatMessage({ id: "settings.usage.modelErrorRate" })}
    value={formatPercent(locale, summary.modelErrorRate)}
  />
  <UsageMetricCard
    icon={Timer}
    label={intl.formatMessage({ id: "settings.usage.avgTtft" })}
    value={
      summary.avgTimeToFirstTokenMs == null
        ? "--"
        : `${formatCompactNumber(locale, Math.round(summary.avgTimeToFirstTokenMs))}ms`
    }
  />
  <UsageMetricCard
    icon={Activity}
    label={intl.formatMessage({ id: "settings.usage.favoriteModel" })}
    value={
      favoriteModel
        ? formatFavoriteModelMetricValue(resolveModelLabel(intl, favoriteModel.modelId))
        : "--"
    }
    valueSize="sm"
    helper={
      favoriteModel
        ? intl.formatMessage(
            { id: "settings.usage.favoriteModelShare" },
            { share: formatPercent(locale, favoriteModel.share) },
          )
        : undefined
    }
  />
</div>
```

Update rows 1-10 iport:

```typescript
import {
  Activity,
  AlertTriangle,
  Database,
  Flame,
  MessageSquare,
  RefreshCcw,
  Timer,
  Wrench,
} from "lucide-react";
```

> Remove Disused `CalendarDays`,`Gauge`,`TrendingUp`,`Zap`(Unless the hot drive/trend is still used, tsc will be the subject of misreporting).

- [ ] **Step 2: Compilation Validation**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/ui` Expected: Summary of errors in the relevant field disappearing; The remaining heat attempts/trend errors follow up Task Fix.

- [ ] **Step 3: Commit**

```bash
git add packages/ui/src/settings/usage-stats/AppUsagePanel.tsx
git commit -m "feat(ui): real-token summary cards for app usage"
```

---

### Task 8: Hot try to change 30 days (field fit)

**Files:**

- Modify: `packages/ui/src/settings/usage-stats/usageStatsUiParts.tsx`
- Modify: `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`

- [ ] **Step 1: `UsageHeatmap` props Matches with Cell Fields**

`usageStatsUiParts.tsx` Medium `UsageHeatmap` Component:

- props `weeks` Type from `UsageStatsHeatmapWeek[]` was replaced by `AppUsageHeatmapWeek[]`(import from) `@pixcode/shared`).
- Cell tooltip and colour: Use `cell.totalTokens`(Replacement of original) `totalEstimatedTokens`/`activityScore`, tooltip script to new i18n:

```tsx
title={intl.formatMessage(
  { id: "settings.usage.heatmapCell" },
  {
    date: cell.date,
    tokens: formatCompactNumber(locale, cell.totalTokens),
    turns: cell.turnCount,
  },
)}
```

- `level` Fields remain semantic (0-4) and colour maps are maintained.
- Delete Right `monthLabels` Dependence (no such field in the new structure); If the current component is rendered the month label, it is not rendered or is based on `weeks[i].days[0]?.date` Self-guide (optional, 30-day range of the month label is not very meaningful and it is recommended that the month label block be removed directly).

- [ ] **Step 2: No change in panel rendering**

`AppUsagePanel.tsx` Lines 170-176 `<UsageHeatmap weeks={snapshot.heatmap.weeks} .../>` Maintain; Confirmed. `snapshot.heatmap.weeks` It is now a new structure (Yes).

- [ ] **Step 3: Compiled Authentication**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/ui` Expected: The hot try field error disappears.

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/settings/usage-stats/usageStatsUiParts.tsx packages/ui/src/settings/usage-stats/AppUsagePanel.tsx
git commit -m "feat(ui): 30-day token heatmap"
```

---

### Task 9: Real token + model line fields fit

**Files:**

- Modify: `packages/ui/src/settings/usage-stats/AppUsageDailyModelBarChart.tsx`
- Modify: `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`

- [ ] **Step 1: trend map take value change `totalTokens`**

`AppUsageDailyModelBarChart.tsx`: Read `snapshot.dailyModelUsage[].models[].totalEstimatedTokens` The location should read `totalTokens`(new) `AppUsageDailyModelItem` field). No change in the logic of the sub-barrel/stack. `snapshot.dailyModelUsage` Type `AppUsageDailyModelUsage[]`.

- [ ] **Step 2: Model line fields fit**

`AppUsagePanel.tsx` It's... `AppUsageModelRanking`(line 235-274):

- `model.inputEstimatedTokens` → `model.inputTokens`
- `model.outputEstimatedTokens` → `model.outputTokens`
- `model.share` No change;`resolveModelLabel(intl, model.modelId)` No change.

- [ ] **Step 3: Compiled Authentication**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/ui` Expected: The trend/line field error disappears.

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/settings/usage-stats/AppUsageDailyModelBarChart.tsx packages/ui/src/settings/usage-stats/AppUsagePanel.tsx
git commit -m "feat(ui): real-token trend and model ranking"
```

---

### Task 10: New Tools Use Block

**Files:**

- Modify: `packages/ui/src/settings/usage-stats/AppUsagePanel.tsx`

- [ ] **Step 1: Add `AppUsageToolUsageSection` Component**

Yes. `AppUsagePanel.tsx` At the end, add:

```tsx
function AppUsageToolUsageSection({ snapshot }: { snapshot: AppUsageSnapshot }) {
  const { intl, locale } = usePixCodeIntl();
  const tools = snapshot.tools;
  const maxCalls = tools.reduce((m, t) => Math.max(m, t.callCount), 0);

  return (
    <section className="space-y-3 rounded-lg bg-surface p-4">
      <h3 className="text-sm font-medium text-foreground">
        {intl.formatMessage({ id: "settings.usage.toolUsageTitle" })}
      </h3>
      {tools.length === 0 ? (
        <UsageEmptyState
          title={intl.formatMessage({ id: "settings.usage.emptyTitle" })}
          description={intl.formatMessage({ id: "settings.usage.emptyDescription" })}
        />
      ) : (
        <div className="space-y-2">
          {tools.map((tool) => (
            <div
              key={tool.toolName}
              className="grid gap-2 border-b border-border/70 py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-sm text-foreground">{tool.toolName}</div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-border/40">
                  <div
                    className="h-full rounded bg-primary/70"
                    style={{ width: `${maxCalls > 0 ? (tool.callCount / maxCalls) * 100 : 0}%` }}
                  />
                </div>
              </div>
              <div className="text-xs text-foreground-subtle">
                {formatCompactNumber(locale, tool.callCount)}{" "}
                {intl.formatMessage({ id: "settings.usage.toolCallsUnit" })}
                {tool.avgDurationMs == null
                  ? null
                  : ` · ${formatCompactNumber(locale, Math.round(tool.avgDurationMs))}ms`}
              </div>
              <div className="text-right text-sm font-medium text-foreground">
                {intl.formatMessage(
                  { id: "settings.usage.errorRate" },
                  { rate: formatPercent(locale, tool.errorRate) },
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Insert blocks at panel rendering**

Yes. `AppUsagePanel` Return, line 179 `<AppUsageModelRanking snapshot={snapshot} />` After which:

```tsx
<AppUsageToolUsageSection snapshot={snapshot} />
```

- [ ] **Step 3: Compiled Authentication**

Run: `cd /Users/dev/workspace/z-code && npx tsc --noEmit -p packages/ui` Expected: PASS(UI package without type error).

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/settings/usage-stats/AppUsagePanel.tsx
git commit -m "feat(ui): tool usage section"
```

---

### Task 11: i18n (add or delete)

**Files:**

- Modify: Chinese English message file for UI (search) `settings.usage.totalTokens` Positioning, usually. `packages/ui/src/i18n/messages/{zh,en}.*`)

- [ ] **Step 1: Positioning messages files**

Run: `grep -rln "settings.usage.totalTokens" packages/ui/src` Note the path of two files, both of which are active.

- [ ] **Step 2: Add a new key (Chinese + English)**

Add the following key (for example, in Chinese, English for English):

```
"settings.usage.tokenBreakdown": "Input {input} · Output {output}",
"settings.usage.cacheHitRate": "cache hit rate",
"settings.usage.turns": "Conversation turns",
"settings.usage.toolCalls": "Tool Calls",
"settings.usage.errorRate": "Error rate {rate}",
"settings.usage.modelErrorRate": "Request error rate",
"settings.usage.avgTtft": "Average first word delay",
"settings.usage.heatmapCell": "{date}: {tokens} tokens · {turns} rounds",
"settings.usage.toolUsageTitle": "Tool usage",
"settings.usage.toolCallsUnit": "times",
```

Document in English:

```
"settings.usage.tokenBreakdown": "{input} in · {output} out",
"settings.usage.cacheHitRate": "Cache hit rate",
"settings.usage.turns": "Turns",
"settings.usage.toolCalls": "Tool calls",
"settings.usage.errorRate": "Error {rate}",
"settings.usage.modelErrorRate": "Request error rate",
"settings.usage.avgTtft": "Avg TTFT",
"settings.usage.heatmapCell": "{date}: {tokens} tokens · {turns} turns",
"settings.usage.toolUsageTitle": "Tool usage",
"settings.usage.toolCallsUnit": "calls",
```

- [ ] **Step 3: Delete key**

Delete (after confirmation that there are no other references): `settings.usage.messages`,`settings.usage.currentStreak`,`settings.usage.longestStreak`,`settings.usage.peakHour`,`settings.usage.peakHourTokens`,`settings.usage.range.all`.

Run: `grep -rn "settings.usage.range.all\|settings.usage.peakHour\|settings.usage.messages\b" packages/ui/src` Expected: Only the message file is hit (no component references), delete it.

- [ ] **Step 4: Compile +int + Full Test**

Run: `cd /Users/dev/workspace/z-code && npm run lint && npm test` Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/i18n
git commit -m "feat(ui): app usage i18n keys"
```

---

## End validation

- [ ] **Step 1: full weight lint + test**

Run: `cd /Users/dev/workspace/z-code && npm run lint && npm test` Expected: PASS.

- [ ] **Step 2: Residual Reference Scan**

Run: `grep -rn "estimateTokensFromCharacterCount\|totalEstimatedTokens\|activityScore\|readPersistedSessionFiles\|usageStatsAggregator" packages/ apps/ --include=*.ts --include=*.tsx` Expected: No business code hit (only) spec/plan Document or Coding Plan It's all yours. `totalEstimatedTokens` If it exists, the judgement is retained).

- [ ] **Step 3: Manual connection (optional, verify skills)**

Start application, open settings Use statistical application quantity, confirm:7 d/30d Switch, outline 8 cards with real values, 30-day heat drive, trend real token, tool use blocks.

---

## Self-inspection (planned vs spec)

- **Data flows (%)PixCode Protocol)**: Task 1-5 Overrides the links of contractszaadapszatstream handlerszaed schemahost service.✓
- ** Delete character estimate pipe**: Task 0 (type)+ Task 5 (deletion of document/citation).✓
- ** Summary 8 Card (real) token/Cache Cache Cache Cache Cache Cache Cache Cache Cache Cache Cache/Coustal/Tirl/Tool/ Error Rate/TTFT/Most commonly used models**: Task 7.✓
- **30 Day heats trying **: Task 3(builder weeks)+ Task 8(UI).✓
- **Real token trend**: Task 3(dailyModelUsage)+ Task 9.✓
- **Putting blocks**: Task 2(SQL)+ Task 3(tools)+ Task 10(UI).✓
- **Reliability indicators**: Task 2/3(errorRate/TTFT/durations)+ Task 7.✓
- ** Time filter 7 d/30d Remove "all"**: Task 6 + Task 11 (deleted) range.all).✓
- **30 Day Reserve / Empty State **: handler empty sessionStore Back + Existing `UsageStatsErrorNotice`/`UsageEmptyState`.✓
- **Coding Plan / Monitor Freeze**: Only App Usage Path, `UsageStatsRange`/`getSnapshot` Reservations.✓
