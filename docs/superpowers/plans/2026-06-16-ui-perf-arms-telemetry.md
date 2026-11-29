# End-side UI performance ARMS reporting Implementation Plan

> Status (2026-07-15): Implemented, this article remains as a historical implementation plan. The current buried point contract is based on
> `docs/monitoring/performance-monitoring.md`, `docs/monitoring/performance-telemetry-catalog.md`
> and `packages/ui/src/lib/uiPerfArmsTelemetry.ts` shall prevail; the access paths such as `usePixCodeChat` below are implementation tracks.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four new performance points (first screen, first token, message time consumption, streaming pause) to the Electron renderer (UI) side, and report `group=ui_perf` on the existing ARMS `sendCustom` link.

**Architecture:** Create a new module-level singleton package `uiPerfArmsTelemetry.ts` (imitation of the existing module-level ARMS business buried helper), and the reporter is injected in `Root.tsx`. The first token/time-consuming reuse `usePixCodeChat` has been calculated and the `completionTelemetry` mirror is sent twice and does not move to `/report`; the first screen is monitored in `main.tsx` `pixcode-react-startup-ready`; the per-task timing status of the streaming pause is encapsulated in the telemetry module, and the handler is called in only one line. Take all, and swallow mistakes if you fail.

**Tech Stack:** TypeScript, React, Vitest, `IPlatformService.reportArmsCustomEvent` for `@pixcode/shared`.

---

## Design basis (spec)

`docs/superpowers/specs/2026-06-16-ui-perf-arms-telemetry-design.md`

## Key facts (verified)

- Reporting API: `platform.reportArmsCustomEvent({ name, group, value, properties })`, public dimensions are automatically completed by main handler(`desktopMainIpcRemote.ts:119`).
- `ArmsCustomEventPayload`(`@pixcode/shared`):`{ name: string; group: string; value?: number; properties?: Record<string, string | number | boolean | undefined> }`.
- Mirror point: `reportPromptCompletionTelemetry`, `completionTelemetry.eventExtraDetail` of `packages/ui/src/hooks/usePixCodeChat.ts:567-603` is included `time_to_first_token`, `duration_ms`, `status`, `model_name`; `completionTelemetry.taskId`, `completionTelemetry.messageId` available.
- First screen end event: `"pixcode-react-startup-ready"` on `window` (dispatched by `main.tsx:221`).
- Chunk arrival point: `agent_message_chunk` (line ~821) and `agent_thought_chunk` (line ~927) cases of `taskStreamEventHandlers.ts` both have local variables `taskId`.
- Final state cleanup points: `handleTaskCompleteEvent`(110), `handleTaskErrorEvent`(340) of `taskStreamEventTerminalHandlers.ts`.
- Test framework: Vitest (refer to `packages/ui/src/lib/*.test.ts`).

## File structure

| Documentation                                              | Responsibilities                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `packages/ui/src/lib/uiPerfArmsTelemetry.ts`               | **New**: singleton reporter + constant + 4 report functions + streaming pause per-task status |
| `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts`          | **New**:Single test                                                                           |
| `packages/ui/src/Root.tsx`                                 | Inject/clean reporter                                                                         |
| `packages/desktop/src/renderer/src/main.tsx`               | First screen starting point + end point reporting                                             |
| `packages/ui/src/hooks/usePixCodeChat.ts`                  | Mirroring first token/time-consuming to ARMS                                                  |
| `packages/ui/src/hooks/taskStreamEventHandlers.ts`         | chunk arrival call pause tracking                                                             |
| `packages/ui/src/hooks/taskStreamEventTerminalHandlers.ts` | Final state cleanup pause state                                                               |
| `docs/monitoring/performance-monitoring.md`                | Added ui_perf section                                                                         |

---

## Task 1: Create a new uiPerfArmsTelemetry module (reporter + constant + first screen/first token/time-consuming reporting)

**Files:**

- Create: `packages/ui/src/lib/uiPerfArmsTelemetry.ts`
- Test: `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts`

- [ ] **Step 1: Write failing tests**

Create `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts`:

```typescript
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArmsCustomEventPayload } from "@pixcode/shared";
import {
  UI_PERF_ARMS_GROUP,
  clearUiPerfArmsReporterForTest,
  reportUiFirstScreen,
  reportUiMessageComplete,
  reportUiFirstToken,
  setUiPerfArmsReporter,
} from "./uiPerfArmsTelemetry.js";

function makeReporter() {
  const calls: ArmsCustomEventPayload[] = [];
  return {
    calls,
    reportArmsCustomEvent: vi.fn(async (payload: ArmsCustomEventPayload) => {
      calls.push(payload);
    }),
  };
}

afterEach(() => {
  clearUiPerfArmsReporterForTest();
  vi.restoreAllMocks();
});

describe("uiPerfArmsTelemetry", () => {
  it("No error will be thrown silently when reporter is not injected", () => {
    expect(() => reportUiFirstScreen(1234)).not.toThrow();
  });

  it("reportUiFirstScreen constructs correct payload", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    reportUiFirstScreen(1234);
    expect(reporter.calls).toHaveLength(1);
    expect(reporter.calls[0]).toMatchObject({
      name: "perf_ui_first_screen",
      group: UI_PERF_ARMS_GROUP,
      value: 1234,
    });
  });

  it("reportUiFirstToken with model/talk_id/message_id", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    reportUiFirstToken({ ttftMs: 800, model: "glm-4", talkId: "t1", messageId: "m1" });
    expect(reporter.calls[0]).toMatchObject({
      name: "perf_ui_first_token",
      group: UI_PERF_ARMS_GROUP,
      value: 800,
      properties: { model: "glm-4", talk_id: "t1", message_id: "m1" },
    });
  });

  it("reportUiMessageComplete with result", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    reportUiMessageComplete({ durationMs: 5000, result: "success", talkId: "t1", messageId: "m1" });
    expect(reporter.calls[0]).toMatchObject({
      name: "perf_ui_message_complete",
      group: UI_PERF_ARMS_GROUP,
      value: 5000,
      properties: { result: "success", talk_id: "t1", message_id: "m1" },
    });
  });

  it("reporter throws an error and is swallowed and does not propagate upward", () => {
    const reporter = {
      reportArmsCustomEvent: vi.fn(() => {
        throw new Error("boom");
      }),
    };
    setUiPerfArmsReporter(reporter);
    expect(() => reportUiFirstScreen(1)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to confirm failure**

Run: `pnpm --filter @pixcode/ui exec vitest run src/lib/uiPerfArmsTelemetry.test.ts`
Expected: FAIL — module does not exist/export is undefined.

- [ ] **Step 3: Write implementation**

Create `packages/ui/src/lib/uiPerfArmsTelemetry.ts`:

```typescript
import type { ArmsCustomEventPayload, IPlatformService } from "@pixcode/shared";
import { logger } from "@/logger.js";

export const UI_PERF_ARMS_GROUP = "ui_perf";

export const UI_PERF_EVENT_FIRST_SCREEN = "perf_ui_first_screen";
export const UI_PERF_EVENT_FIRST_TOKEN = "perf_ui_first_token";
export const UI_PERF_EVENT_MESSAGE_COMPLETE = "perf_ui_message_complete";
export const UI_PERF_EVENT_STREAM_STALL = "perf_ui_stream_stall";

// If no new chunk is received after this interval (ms), it is regarded as a pause and reported; the value is still the real interval. Can be tightened according to online distribution.
export const STREAM_STALL_REPORT_THRESHOLD_MS = 3000;

type ArmsReporter = Pick<IPlatformService, "reportArmsCustomEvent">;

let armsReporter: ArmsReporter | null = null;

export function setUiPerfArmsReporter(reporter: ArmsReporter | null): void {
  armsReporter = reporter;
}

export function clearUiPerfArmsReporterForTest(): void {
  armsReporter = null;
  lastChunkAtByTask.clear();
}

// Reason: ARMS belongs to the observation link, and the UI main process (starting/sending/rendering) must not be interrupted due to failure to bury the point.
function emit(payload: ArmsCustomEventPayload): void {
  if (!armsReporter) {
    return;
  }
  try {
    void Promise.resolve(armsReporter.reportArmsCustomEvent(payload)).catch((error) => {
      logger.warn("[ui-perf] ARMS reporting failed", { name: payload.name, error });
    });
  } catch (error) {
    logger.warn("[ui-perf] ARMS reported exception", { name: payload.name, error });
  }
}

export function reportUiFirstScreen(elapsedMs: number, phase?: string): void {
  emit({
    name: UI_PERF_EVENT_FIRST_SCREEN,
    group: UI_PERF_ARMS_GROUP,
    value: Math.max(0, Math.round(elapsedMs)),
    properties: { phase },
  });
}

export function reportUiFirstToken(params: {
  ttftMs: number;
  model?: string;
  talkId?: string;
  messageId?: string;
}): void {
  emit({
    name: UI_PERF_EVENT_FIRST_TOKEN,
    group: UI_PERF_ARMS_GROUP,
    value: Math.max(0, Math.round(params.ttftMs)),
    properties: { model: params.model, talk_id: params.talkId, message_id: params.messageId },
  });
}

export function reportUiMessageComplete(params: {
  durationMs: number;
  result: string;
  talkId?: string;
  messageId?: string;
}): void {
  emit({
    name: UI_PERF_EVENT_MESSAGE_COMPLETE,
    group: UI_PERF_ARMS_GROUP,
    value: Math.max(0, Math.round(params.durationMs)),
    properties: { result: params.result, talk_id: params.talkId, message_id: params.messageId },
  });
}

// Streaming pause: per-task records the arrival time of the previous text chunk. If the interval exceeds the threshold, the real interval is reported.
const lastChunkAtByTask = new Map<string, number>();

export function recordStreamChunkArrival(
  taskId: string,
  options?: { waitingTool?: boolean; now?: number },
): void {
  const now = options?.now ?? Date.now();
  const last = lastChunkAtByTask.get(taskId);
  lastChunkAtByTask.set(taskId, now);
  if (last === undefined) {
    return;
  }
  const gapMs = now - last;
  if (gapMs <= STREAM_STALL_REPORT_THRESHOLD_MS) {
    return;
  }
  emit({
    name: UI_PERF_EVENT_STREAM_STALL,
    group: UI_PERF_ARMS_GROUP,
    value: Math.round(gapMs),
    properties: {
      stall_ms: Math.round(gapMs),
      waiting_tool: options?.waitingTool ?? false,
      talk_id: taskId,
    },
  });
}

export function clearStreamStallTracking(taskId: string): void {
  lastChunkAtByTask.delete(taskId);
}
```

> Note: When the `phase`/`model` in `properties` is `undefined`, the `.filter(entry => entry[1] !== undefined)` of the main handler will be automatically eliminated, and there is no need to clean it up on the UI side.

- [ ] **Step 4: Run the test to confirm it passed**

Run: `pnpm --filter @pixcode/ui exec vitest run src/lib/uiPerfArmsTelemetry.test.ts`
Expected: PASS(5 use cases).

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/lib/uiPerfArmsTelemetry.ts packages/ui/src/lib/uiPerfArmsTelemetry.test.ts
git commit -m "feat(ui-perf): Added UI performance ARMS reporting encapsulation module"
```

---

## Task 2: Streaming pause tracking single test

**Files:**

- Test: `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts` (append)

- [ ] **Step 1: Add failed tests**

Append in `describe` of `uiPerfArmsTelemetry.test.ts`:

```typescript
import {
  recordStreamChunkArrival,
  clearStreamStallTracking,
  STREAM_STALL_REPORT_THRESHOLD_MS,
} from "./uiPerfArmsTelemetry.js";

describe("stream stall", () => {
  it("The first chunk is not reported (no preorder)", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordStreamChunkArrival("t1", { now: 1000 });
    expect(reporter.calls).toHaveLength(0);
  });

  it("No reporting if the interval does not exceed the threshold", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordStreamChunkArrival("t1", { now: 1000 });
    recordStreamChunkArrival("t1", { now: 1000 + STREAM_STALL_REPORT_THRESHOLD_MS });
    expect(reporter.calls).toHaveLength(0);
  });

  it("Real duration of interval exceeding threshold reporting", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordStreamChunkArrival("t1", { now: 1000 });
    recordStreamChunkArrival("t1", {
      now: 1000 + STREAM_STALL_REPORT_THRESHOLD_MS + 500,
      waitingTool: true,
    });
    expect(reporter.calls).toHaveLength(1);
    expect(reporter.calls[0]).toMatchObject({
      name: "perf_ui_stream_stall",
      value: STREAM_STALL_REPORT_THRESHOLD_MS + 500,
      properties: { waiting_tool: true, talk_id: "t1" },
    });
  });

  it("Reset after clearStreamStallTracking (the next chunk is regarded as the first)", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordStreamChunkArrival("t1", { now: 1000 });
    clearStreamStallTracking("t1");
    recordStreamChunkArrival("t1", { now: 100000 });
    expect(reporter.calls).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm --filter @pixcode/ui exec vitest run src/lib/uiPerfArmsTelemetry.test.ts`
Expected: PASS (all use cases, including 4 new ones). Implementation has been completed in Task 1, this task confirms the behavior.

- [ ] **Step 3: Submit**

```bash
git add packages/ui/src/lib/uiPerfArmsTelemetry.test.ts
git commit -m "test(ui-perf): override streaming pause tracking logic"
```

---

## Task 3: Inject reporter into Root.tsx

**Files:**

- Modify: `packages/ui/src/Root.tsx:73`(import)、`:150-157`(useEffect)

- [ ] **Step 1: Add import**

In `Root.tsx` add below the existing ARMS reporter import (near line 73):

```typescript
import { setUiPerfArmsReporter } from "@/lib/uiPerfArmsTelemetry.js";
```

- [ ] **Step 2: Inject/clean up in existing useEffect**

Change useEffect of `Root.tsx:150-157` to:

```typescript
useEffect(() => {
  // Existing reporter injection remains unchanged
  setMcpStorePlatform(platform);
  setUiPerfArmsReporter(platform);
  return () => {
    setMcpStorePlatform(null);
    setUiPerfArmsReporter(null);
  };
}, [platform]);
```

- [ ] **Step 3: Type checking**

Run: `pnpm --filter @pixcode/ui exec tsc --noEmit`
Expected: No new errors.

- [ ] **Step 4: Submit**

```bash
git add packages/ui/src/Root.tsx
git commit -m "feat(ui-perf): Root injection UI performance ARMS reporter"
```

---

## Task 4: Mirroring the first token/message takes ARMS

**Files:**

- Modify: `packages/ui/src/hooks/usePixCodeChat.ts:16` (import area), `:589-600` (after reportAppTelemetryEvent)

- [ ] **Step 1: Add import**

In `usePixCodeChat.ts`, add below `import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";` (line 16):

```typescript
import { reportUiFirstToken, reportUiMessageComplete } from "@/lib/uiPerfArmsTelemetry.js";
```

- [ ] **Step 2: Add ARMS reporting at the mirror point**

In `reportPromptCompletionTelemetry` of `usePixCodeChat.ts`, after the existing `await reportAppTelemetryEvent(...)` (line 589-600) is called and before the callback ends, append:

```typescript
// Mirror to ARMS (group=ui_perf): Do not change the above /report link, only double the additional.
const detail = completionTelemetry.eventExtraDetail;
const ttft = Number(detail.time_to_first_token);
if (Number.isFinite(ttft)) {
  reportUiFirstToken({
    ttftMs: ttft,
    model: detail.model_name || undefined,
    talkId: completionTelemetry.taskId,
    messageId: completionTelemetry.messageId,
  });
}
const durationMs = Number(detail.duration_ms);
if (Number.isFinite(durationMs)) {
  reportUiMessageComplete({
    durationMs,
    result: detail.status ?? statusToReport,
    talkId: completionTelemetry.taskId,
    messageId: completionTelemetry.messageId,
  });
}
```

> Each field of `eventExtraDetail` is `string` (see `messageTelemetry.ts:634-650`), use `Number()` to convert back to a numerical value. `model_name`/`status` is already a string.

- [ ] **Step 3: Type checking**

Run: `pnpm --filter @pixcode/ui exec tsc --noEmit`
Expected: No new errors.

- [ ] **Step 4: Regression Testing**

Run: `pnpm --filter @pixcode/ui exec vitest run src/lib`
Expected: PASS (existing tests such as messageTelemetry are not affected).

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/hooks/usePixCodeChat.ts
git commit -m "feat(ui-perf): Mirroring the first token/message takes ARMS"
```

---

## Task 5: Track streaming pauses when chunk arrives

**Files:**

- Modify: `packages/ui/src/hooks/taskStreamEventHandlers.ts:12` (near the import area), `agent_message_chunk` case(~821), `agent_thought_chunk` case(~927)

- [ ] **Step 1: Add import**

Add the following in the import area at the top of `taskStreamEventHandlers.ts` (near the `messageTelemetry` import where `recordPromptFirstToken` is located):

```typescript
import { recordStreamChunkArrival } from "@/lib/uiPerfArmsTelemetry.js";
```

- [ ] **Step 2: Call in agent_message_chunk case**

In the `case "agent_message_chunk":` block of `taskStreamEventHandlers.ts`, next to the existing `recordPromptFirstToken(taskId);` (line ~865), add:

```typescript
recordStreamChunkArrival(taskId, { waitingTool: false });
```

- [ ] **Step 3: Call in agent_thought_chunk case**

Within the `case "agent_thought_chunk":` block (line ~927), append the same line symmetrically to message_chunk:

```typescript
recordStreamChunkArrival(taskId, { waitingTool: false });
```

> Explanation: Text/Thinking When the chunk arrives, it is regarded as "the flow is still advancing". No body chunks during `tool_call`/`tool_call_update` is expected behavior; `waiting_tool` for pause events is fixed to `false` (pure chunk interval) in this period, and the root cause of distinguishing other tools is left to the future (spec future item). This issue first collects the real pause distribution.

- [ ] **Step 4: Type checking**

Run: `pnpm --filter @pixcode/ui exec tsc --noEmit`
Expected: No new errors.

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/hooks/taskStreamEventHandlers.ts
git commit -m "feat(ui-perf): chunk arrival tracking streaming pause"
```

---

## Task 6: Final state cleanup pause tracking state

**Files:**

- Modify: `packages/ui/src/hooks/taskStreamEventTerminalHandlers.ts`(import area + `handleTaskCompleteEvent`:110 / `handleTaskErrorEvent`:340)

- [ ] **Step 1: Add import**

Add the following in the import area at the top of `taskStreamEventTerminalHandlers.ts`:

```typescript
import { clearStreamStallTracking } from "@/lib/uiPerfArmsTelemetry.js";
```

- [ ] **Step 2: Clean up in task_complete**

In `handleTaskCompleteEvent`, there is already `reportPromptCompletionTelemetry(taskId, "success", promptFinishedAt, event.usage);` (line 251) and then append:

```typescript
clearStreamStallTracking(taskId);
```

- [ ] **Step 3: Clean up in task_error**

Within `handleTaskErrorEvent`, append at the end of the function (`reportPromptCompletionTelemetry(taskId, "fail", Date.now());` after line 469):

```typescript
clearStreamStallTracking(taskId);
```

> The `user_interrupt` branch (line 420) and `fail` are in `handleTaskErrorEvent`, and the cleanup at line 469 covers the normal error path; if `user_interrupt` returns early, the same line `clearStreamStallTracking(taskId);` is also appended before its `return`. When implementing, confirm whether 420 returns: If it returns, add a line after 420.

- [ ] **Step 4: Type checking + regression**

Run: `pnpm --filter @pixcode/ui exec tsc --noEmit && pnpm --filter @pixcode/ui exec vitest run src/lib src/hooks`
Expected: No new type errors; test PASS.

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/hooks/taskStreamEventTerminalHandlers.ts
git commit -m "feat(ui-perf): Message final state cleanup streaming pause tracking"
```

---

## Task 7: First screen time-consuming reporting (main.tsx)

**Files:**

- Modify: `packages/desktop/src/renderer/src/main.tsx` (top of module + listener at the end of module)

- [ ] **Step 1: Remember the starting point at the top of the module**

After the `main.tsx` import section and at the top level of the module (before any synchronous initialization) add:

```typescript
import { reportUiFirstScreen } from "@pixcode/ui";

// Starting point of first screen: renderer module is loaded early. The end point is "pixcode-react-startup-ready" dispatched after React commit.
const uiFirstScreenStartedAt =
  typeof performance?.now === "function" ? performance.now() : Date.now();
```

> Confirm that `reportUiFirstScreen` is exported from the `@pixcode/ui` package. If it is not exported, add `export { reportUiFirstScreen } from "./lib/uiPerfArmsTelemetry.js";` in `packages/ui/src/index.ts` (or corresponding barrel). When implementing, first grep `packages/ui/src/index.ts` to confirm the export method.

- [ ] **Step 2: Monitor endpoint events and report them**

Add a one-time listener at the top level of the `main.tsx` module (near the `StartupReadyNotifier` definition and where the module is loaded and executed):

```typescript
// First screen end point: dispatched by StartupReadyNotifier after React commit. One-time monitoring, the reporter has been injected in the Root mount at this time.
window.addEventListener(
  "pixcode-react-startup-ready",
  () => {
    const now = typeof performance?.now === "function" ? performance.now() : Date.now();
    reportUiFirstScreen(now - uiFirstScreenStartedAt);
  },
  { once: true },
);
```

- [ ] **Step 3: Confirm export + type check**

Run: `grep -n "uiPerfArmsTelemetry\|reportUiFirstScreen" packages/ui/src/index.ts`
If there is no output, press Step 1 to add barrel and export.
Run: `pnpm --filter @pixcode/desktop exec tsc --noEmit`
Expected: No new errors.

- [ ] **Step 4: Submit**

```bash
git add packages/ui/src/index.ts packages/desktop/src/renderer/src/main.tsx
git commit -m "feat(ui-perf): Report first screen interactive time"
```

---

## Task 8: Update monitoring documents

**Files:**

- Modify: `docs/monitoring/performance-monitoring.md`

- [ ] **Step 1: Add a new section ui_perf**

In `performance-monitoring.md`, after "P0 Network and Communication Metrics" and before "ARMS Kanban Recommendations", insert:

```markdown
## P0 client-side UI performance indicators

The hidden point on the renderer (UI) side is reported via `reportArmsCustomEvent` → IPC → `armsRum.sendCustom`. Event `group=ui_perf`, name prefix `perf_ui_`. Full mining (100%). The public dimensions are automatically completed by the main IPC handler (`app_version` / `arms_env` / `device_mid` / `platform` / `renderer_id`).

### Event List

| event                      | `value`                        | source                                                                | key properties                          |
| -------------------------- | ------------------------------ | --------------------------------------------------------------------- | --------------------------------------- |
| `perf_ui_first_screen`     | First screen time in ms        | renderer module loading → `pixcode-react-startup-ready`(React commit) | `phase`(optional)                       |
| `perf_ui_first_token`      | First token delay ms           | `time_to_first_token` that mirrors `message_completion`               | `model` / `talk_id` / `message_id`      |
| `perf_ui_message_complete` | End-to-end message duration ms | `duration_ms` that mirrors `message_completion`                       | `result` / `talk_id` / `message_id`     |
| `perf_ui_stream_stall`     | Real pause duration ms         | Streaming adjacent text chunk interval > 3000ms                       | `stall_ms` / `waiting_tool` / `talk_id` |

### Description and boundaries

- **First token/message time consuming**: No new timing is added, the calculated value of `messageTelemetry.finalizePromptTelemetry()` is reused, and the `usePixCodeChat.reportPromptCompletionTelemetry` image is sent to ARMS; the `message_completion` link and dashboard of `/report` are not affected.
- **Streaming Stall**: `value` is the real chunk interval (non-threshold), and the threshold `STREAM_STALL_REPORT_THRESHOLD_MS=3000` is only used as a reporting gate. The root cause of the chunk interval >3s may be in the upstream (model inference/network), and is not necessarily caused by client rendering lag; but from the user's perspective, "the interface does not move for a long time" is perceptible, so it is reported. Subsequently, the threshold will be tightened based on online distribution.
- **Rendering lag (longTask)**: Automatically collected by ARMS Browser SDK (`browserCollectors.longTask`), no need to manually bury the point here.

Constant (code): `STREAM_STALL_REPORT_THRESHOLD_MS=3000` (`packages/ui/src/lib/uiPerfArmsTelemetry.ts`).
```

- [ ] **Step 2: Implement index append**

Add a row to the "Implementing Index" table at the end of the article:

```markdown
| P0 client-side UI performance reporting | `packages/ui/src/lib/uiPerfArmsTelemetry.ts` |
```

- [ ] **Step 3: Submit**

```bash
git add docs/monitoring/performance-monitoring.md
git commit -m "docs: Monitoring documentation adds end-side UI performance indicators"
```

---

## Task 9: Full verification

- [ ] **Step 1: All-inclusive type checking + testing**

Run: `pnpm --filter @pixcode/ui exec tsc --noEmit && pnpm --filter @pixcode/desktop exec tsc --noEmit && pnpm --filter @pixcode/ui exec vitest run`
Expected: No type errors; all tests PASS.

- [ ] **Step 2: Local build verification (development package, `arms_env=local`)**

Refer to `docs/monitoring/performance-monitoring.md` for local verification checklist:

- Start the application → main log `[arms] beforeReport` appears `custom:perf_ui_first_screen`.
- Send a message and complete → `custom:perf_ui_first_token`, `custom:perf_ui_message_complete` appears.
- Use slow model or breakpoint to create >3s chunk interval → appear `custom:perf_ui_stream_stall`, value is the real interval.
- Regression: `message_completion` of `/report` is still reported normally.

> For the startup method, see user memory `pixcode-desktop-dev-startup.md` (pnpm 10.33.2 + ELECTRON_MIRROR domestic mirror).

- [ ] **Step 3: Final submission (if there are fine-tuning during verification)**

```bash
git add -A
git commit -m "chore(ui-perf): End of local verification of client-side UI performance report"
```

---

## Self-Review check conclusion

- **Spec coverage**: Four events (first_screen/first_token/message_complete/stream_stall) respectively correspond to Task 7/4/4/5; encapsulation Task 1; injection Task 3; cleanup Task 6; document Task 8; full mining without switch has been implemented (no sampling code); failure to swallow errors is implemented in `emit()`. ✅
- **Placeholder Scan**: No TODO/TBD; each modification step includes complete code. The two "implementation confirmations" (Task 6 user_interrupt return, Task 7 barrel export) are real code fact verification points. Confirmation commands and back-up actions have been given, not placeholders. ✅
- **Same type**: `setUiPerfArmsReporter`/`reportUiFirstScreen`/`reportUiFirstToken`/`reportUiMessageComplete`/`recordStreamChunkArrival`/`clearStreamStallTracking`/`UI_PERF_ARMS_GROUP`/`STREAM_STALL_REPORT_THRESHOLD_MS` The naming is consistent throughout. ✅
