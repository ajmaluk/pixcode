# Start to be able to enter the time-consuming and buried points in stages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the startup link of "Process Creation → User Can Input" on the desktop into 7 independent time-consuming segments, report them to ARMS, and replace `perf_ui_first_screen` which only tests the renderer rendering segment.

**Architecture:** The main process records the epoch millisecond mark at four times (anchor `process.getCreationTime()` + three `Date.now()`), and injects it into the renderer through the query string of the main window loadURL; the renderer records another three times (bundle execution/React commit/start access control clearing), and calculates the 7-segment difference at the moment the access control is cleared and sends an ARMS event each. Serialization/parsing/calculation logic is concentrated in pure functions for single testing.

**Tech Stack:** TypeScript, Electron (main/preload/renderer), React, Vitest. Reuse the existing `reportArmsCustomEvent` → IPC → `armsRum.sendCustom` link.

## Global Constraints

- Event `group` is unified into `"ui_perf"` (constant `UI_PERF_ARMS_GROUP`, already exists, reused).
- All `value` are clamped to non-negative integers ms via `Math.max(0, Math.round(...))`.
- Failure to bury the point will never block the startup of the main process: all reports are internal try/catch, only `logger.warn`.
- The total duration `> LAUNCH_TO_INPUT_SANITY_MAX_MS` (300000) is discarded in batches and not reported.
- The anchor point is missing (`getCreationTime()` returns null / query does not parse out marks) and the entire batch is skipped.
- The total link will not be reported if you are not logged in (WelcomeScreen) (the premise "can input" is not true).
- Each renderer process cold start is only reported once.
- loadURL query parameter name prefix constant `LAUNCH_MARKS_QUERY_KEY = "pixcodeLaunchMarks"`.
- Test run: Use `pnpm exec vitest run <file>` for single test; type check `pnpm typecheck`.

---

### Task 1: Shared launch marks serialization/parsing (`@pixcode/shared`)

**Files:**

- Create: `packages/shared/src/launchMarks.ts`
- Modify: `packages/shared/src/index.ts:111` (appended after `collectTelemetryRendererContext` is exported)
- Test: `packages/shared/test/launchMarks.test.ts`

**Interfaces:**

- Produces:
  - `interface LaunchMarks { createdAt: number; mainStart: number; appReady: number; loadUrl: number }`
  - `const LAUNCH_MARKS_QUERY_KEY = "pixcodeLaunchMarks"`
  - `serializeLaunchMarks(marks: LaunchMarks): string` — Returns a URL-safe string (JSON)
  - `parseLaunchMarks(raw: string | null | undefined): LaunchMarks | null` — returns null for illegal/missing fields

- [ ] **Step 1: Write the failing test**

```ts
// packages/shared/test/launchMarks.test.ts
import { describe, expect, it } from "vitest";
import {
  LAUNCH_MARKS_QUERY_KEY,
  parseLaunchMarks,
  serializeLaunchMarks,
} from "../src/launchMarks.js";

describe("launchMarks", () => {
  const marks = { createdAt: 1000, mainStart: 1100, appReady: 1300, loadUrl: 1500 };

  it("round-trips through serialize/parse", () => {
    expect(parseLaunchMarks(serializeLaunchMarks(marks))).toEqual(marks);
  });

  it("query key constant is stable", () => {
    expect(LAUNCH_MARKS_QUERY_KEY).toBe("pixcodeLaunchMarks");
  });

  it("Illegal input returns null", () => {
    expect(parseLaunchMarks(null)).toBeNull();
    expect(parseLaunchMarks(undefined)).toBeNull();
    expect(parseLaunchMarks("not-json")).toBeNull();
    expect(parseLaunchMarks(JSON.stringify({ createdAt: 1 }))).toBeNull();
  });

  it("The field is not a number and returns null", () => {
    expect(
      parseLaunchMarks(JSON.stringify({ createdAt: "x", mainStart: 1, appReady: 1, loadUrl: 1 })),
    ).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/shared/test/launchMarks.test.ts`
Expected: FAIL (`Cannot find module ../src/launchMarks.js`)

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/shared/src/launchMarks.ts

/** Four startup moments (epoch milliseconds) collected by the main process. The renderer calculates the stage time accordingly. */
export interface LaunchMarks {
  /** process.getCreationTime(): process creation (anchor T0) */
  createdAt: number;
  /** main/index.ts module top Date.now() (T1) */
  mainStart: number;
  /** app.whenReady callback entry Date.now() (T2) */
  appReady: number;
  /** Date.now() (T3) in the main window loadWindow before loadURL */
  loadUrl: number;
}

/** The parameter name carrying launch marks in the main window loadURL query string */
export const LAUNCH_MARKS_QUERY_KEY = "pixcodeLaunchMarks";

export function serializeLaunchMarks(marks: LaunchMarks): string {
  return JSON.stringify(marks);
}

export function parseLaunchMarks(raw: string | null | undefined): LaunchMarks | null {
  if (raw == null || raw === "") {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed == null || typeof parsed !== "object") {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const keys: (keyof LaunchMarks)[] = ["createdAt", "mainStart", "appReady", "loadUrl"];
  const result = {} as LaunchMarks;
  for (const key of keys) {
    const value = record[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return null;
    }
    result[key] = value;
  }
  return result;
}
```

- [ ] **Step 4: Add barrel export**

`packages/shared/src/index.ts`, after line 111 `export { collectTelemetryRendererContext } from "./telemetry.js";` append:

```ts
export type { LaunchMarks } from "./launchMarks.js";
export { LAUNCH_MARKS_QUERY_KEY, parseLaunchMarks, serializeLaunchMarks } from "./launchMarks.js";
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run packages/shared/test/launchMarks.test.ts`
Expected: PASS (4 use cases)

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/launchMarks.ts packages/shared/src/index.ts packages/shared/test/launchMarks.test.ts
git commit -m "feat(shared): launch marks serialization/parsing"
```

---

### Task 2: 7-segment reporting and calculation logic (`uiPerfArmsTelemetry.ts`), abandoned first_screen

**Files:**

- Modify: `packages/ui/src/lib/uiPerfArmsTelemetry.ts`
- Modify: `packages/ui/src/index.ts:84`
- Test: `packages/ui/test/uiPerfArmsTelemetry.test.ts`

**Interfaces:**

- Consumes: `LaunchMarks` from `@pixcode/shared` (Task 1)
- Produces:
  - Constant `LAUNCH_TO_INPUT_SANITY_MAX_MS = 300000`
  - Event name constant:`UI_PERF_EVENT_LAUNCH_TO_INPUT="perf_ui_launch_to_input"`,`UI_PERF_EVENT_LAUNCH_ELECTRON_INIT="perf_ui_launch_electron_init_ms"`,`UI_PERF_EVENT_LAUNCH_APP_READY="perf_ui_launch_app_ready_ms"`,`UI_PERF_EVENT_LAUNCH_WINDOW="perf_ui_launch_window_ms"`,`UI_PERF_EVENT_LAUNCH_RENDERER_LOAD="perf_ui_launch_renderer_load_ms"`,`UI_PERF_EVENT_LAUNCH_REACT_COMMIT="perf_ui_launch_react_commit_ms"`,`UI_PERF_EVENT_LAUNCH_STARTUP_GATE="perf_ui_launch_startup_gate_ms"`
  - `interface LaunchToInputTimings { marks: LaunchMarks; rendererStart: number; reactCommit: number; inputReady: number; sessionId: string }`
  - `reportUiLaunchToInput(timings: LaunchToInputTimings): void` — Calculate 7 segments, do sentinel verification, and send ≤7 items
- Removes: `UI_PERF_EVENT_FIRST_SCREEN`, `reportUiFirstScreen`, `pendingFirstScreenPayload` and `setUiPerfArmsReporter` internal reissue branches

- [ ] **Step 1: Rewrite the test file**

Complete replacement of `packages/ui/test/uiPerfArmsTelemetry.test.ts` (delete first_screen / temporary storage reissue use case, add launch use case; first_token / message_complete / stream_stall use case remains as is):

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArmsCustomEventPayload } from "@pixcode/shared";
import {
  LAUNCH_TO_INPUT_SANITY_MAX_MS,
  STREAM_STALL_REPORT_THRESHOLD_MS,
  UI_PERF_ARMS_GROUP,
  UI_PERF_EVENT_LAUNCH_ELECTRON_INIT,
  UI_PERF_EVENT_LAUNCH_REACT_COMMIT,
  UI_PERF_EVENT_LAUNCH_STARTUP_GATE,
  UI_PERF_EVENT_LAUNCH_TO_INPUT,
  clearStreamStallTracking,
  clearUiPerfArmsReporterForTest,
  recordStreamChunkArrival,
  reportUiFirstToken,
  reportUiLaunchToInput,
  reportUiMessageComplete,
  setUiPerfArmsReporter,
} from "@/lib/uiPerfArmsTelemetry.js";

function makeReporter() {
  const calls: ArmsCustomEventPayload[] = [];
  return {
    calls,
    reportArmsCustomEvent: vi.fn(async (payload: ArmsCustomEventPayload) => {
      calls.push(payload);
    }),
  };
}

function makeTimings(
  overrides?: Partial<{
    createdAt: number;
    mainStart: number;
    appReady: number;
    loadUrl: number;
    rendererStart: number;
    reactCommit: number;
    inputReady: number;
  }>,
) {
  const base = {
    createdAt: 1000,
    mainStart: 1600, // electron_init = 600
    appReady: 1780, // app_ready = 180
    loadUrl: 2020, // window = 240
    rendererStart: 2930, // renderer_load = 910
    reactCommit: 3005, // react_commit = 75
    inputReady: 3820, // startup_gate = 815, total = 2820
    ...overrides,
  };
  return {
    marks: {
      createdAt: base.createdAt,
      mainStart: base.mainStart,
      appReady: base.appReady,
      loadUrl: base.loadUrl,
    },
    rendererStart: base.rendererStart,
    reactCommit: base.reactCommit,
    inputReady: base.inputReady,
    sessionId: "sess-1",
  };
}

afterEach(() => {
  clearUiPerfArmsReporterForTest();
  vi.restoreAllMocks();
});

describe("uiPerfArmsTelemetry: universal", () => {
  it("No error will be thrown silently when reporter is not injected", () => {
    expect(() => reportUiLaunchToInput(makeTimings())).not.toThrow();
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
    expect(() => reportUiLaunchToInput(makeTimings())).not.toThrow();
  });
});

describe("reportUiLaunchToInput: 7 paragraphs", () => {
  it("Send 7 items, the value of each segment is correct, total = inputReady - createdAt", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    reportUiLaunchToInput(makeTimings());
    expect(reporter.calls).toHaveLength(7);
    const byName = new Map(reporter.calls.map((c) => [c.name, c]));
    expect(byName.get(UI_PERF_EVENT_LAUNCH_TO_INPUT)).toMatchObject({
      group: UI_PERF_ARMS_GROUP,
      value: 2820,
      properties: { session_id: "sess-1" },
    });
    expect(byName.get(UI_PERF_EVENT_LAUNCH_ELECTRON_INIT)?.value).toBe(600);
    expect(byName.get(UI_PERF_EVENT_LAUNCH_REACT_COMMIT)?.value).toBe(75);
    expect(byName.get(UI_PERF_EVENT_LAUNCH_STARTUP_GATE)?.value).toBe(815);
  });

  it("A certain segment is negative (clock retracement) → the clamp of this segment is 0, and the rest is normal", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    // appReady is earlier than mainStart: app_ready segment is negative
    reportUiLaunchToInput(makeTimings({ appReady: 1500, mainStart: 1600 }));
    const byName = new Map(reporter.calls.map((c) => [c.name, c]));
    expect(byName.get("perf_ui_launch_app_ready_ms")?.value).toBe(0);
  });

  it("The total duration exceeds the sentinel threshold → the entire batch will not be sent", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    reportUiLaunchToInput(makeTimings({ inputReady: 1000 + LAUNCH_TO_INPUT_SANITY_MAX_MS + 1 }));
    expect(reporter.calls).toHaveLength(0);
  });
});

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

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/ui/test/uiPerfArmsTelemetry.test.ts`
Expected: FAIL (`reportUiLaunchToInput` / new constant not exported)

- [ ] **Step 3: Edit `uiPerfArmsTelemetry.ts` — delete first_screen and add launch**

3a. Add the `LaunchMarks` type to the top import:

```ts
import type { ArmsCustomEventPayload, IPlatformService, LaunchMarks } from "@pixcode/shared";
```

3b. Delete line 6 `export const UI_PERF_EVENT_FIRST_SCREEN = "perf_ui_first_screen";` and replace it with the new event name + sentinel constant:

```ts
export const UI_PERF_EVENT_LAUNCH_TO_INPUT = "perf_ui_launch_to_input";
export const UI_PERF_EVENT_LAUNCH_ELECTRON_INIT = "perf_ui_launch_electron_init_ms";
export const UI_PERF_EVENT_LAUNCH_APP_READY = "perf_ui_launch_app_ready_ms";
export const UI_PERF_EVENT_LAUNCH_WINDOW = "perf_ui_launch_window_ms";
export const UI_PERF_EVENT_LAUNCH_RENDERER_LOAD = "perf_ui_launch_renderer_load_ms";
export const UI_PERF_EVENT_LAUNCH_REACT_COMMIT = "perf_ui_launch_react_commit_ms";
export const UI_PERF_EVENT_LAUNCH_STARTUP_GATE = "perf_ui_launch_startup_gate_ms";

// If the total duration exceeds this value, it will be regarded as a clock exception/hang, and the entire batch will be discarded to avoid contaminating the distribution.
export const LAUNCH_TO_INPUT_SANITY_MAX_MS = 300000;
```

3c. Remove the `pendingFirstScreenPayload` declaration (line 20-23 comments + `let pendingFirstScreenPayload ...`) and simplify `setUiPerfArmsReporter` to:

```ts
export function setUiPerfArmsReporter(reporter: ArmsReporter | null): void {
  armsReporter = reporter;
}
```

3d. `clearUiPerfArmsReporterForTest` removes the `pendingFirstScreenPayload = null;` line (retains `armsReporter = null;` and `lastChunkAtByTask.clear();`).

3e. Delete the entire `reportUiFirstScreen` function (lines 54-67) and replace it with:

```ts
interface LaunchToInputTimings {
  marks: LaunchMarks;
  /** renderer/src/main.tsx module top Date.now() (T4) */
  rendererStart: number;
  /** pixcode-react-startup-ready is triggered when Date.now() (T5) */
  reactCommit: number;
  /** Start access control clearing and input box is available Date.now() (T6) */
  inputReady: number;
  /** Associated keys for the same startup */
  sessionId: string;
}

function clampMs(ms: number): number {
  return Math.max(0, Math.round(ms));
}

export function reportUiLaunchToInput(timings: LaunchToInputTimings): void {
  const { marks, rendererStart, reactCommit, inputReady, sessionId } = timings;
  const total = inputReady - marks.createdAt;
  // Sentinel: The total duration of the exception (clock jump/process hang) is discarded in batches.
  if (total < 0 || total > LAUNCH_TO_INPUT_SANITY_MAX_MS) {
    logger.warn("[ui-perf] launch_to_input total duration is abnormal, discarded", { total });
    return;
  }
  const properties = { session_id: sessionId };
  const stages: { name: string; ms: number }[] = [
    { name: UI_PERF_EVENT_LAUNCH_TO_INPUT, ms: total },
    { name: UI_PERF_EVENT_LAUNCH_ELECTRON_INIT, ms: marks.mainStart - marks.createdAt },
    { name: UI_PERF_EVENT_LAUNCH_APP_READY, ms: marks.appReady - marks.mainStart },
    { name: UI_PERF_EVENT_LAUNCH_WINDOW, ms: marks.loadUrl - marks.appReady },
    { name: UI_PERF_EVENT_LAUNCH_RENDERER_LOAD, ms: rendererStart - marks.loadUrl },
    { name: UI_PERF_EVENT_LAUNCH_REACT_COMMIT, ms: reactCommit - rendererStart },
    { name: UI_PERF_EVENT_LAUNCH_STARTUP_GATE, ms: inputReady - reactCommit },
  ];
  for (const stage of stages) {
    emit({ name: stage.name, group: UI_PERF_ARMS_GROUP, value: clampMs(stage.ms), properties });
  }
}
```

- [ ] **Step 4: Update barrel export**

`packages/ui/src/index.ts:84`, put

```ts
export { reportUiFirstScreen } from "./lib/uiPerfArmsTelemetry.js";
```

Replace with:

```ts
export { reportUiLaunchToInput } from "./lib/uiPerfArmsTelemetry.js";
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run packages/ui/test/uiPerfArmsTelemetry.test.ts`
Expected: PASS (generic 4 + launch 3 + stall 4 = 11 use cases)

- [ ] **Step 6: Commit**

```bash
git add packages/ui/src/lib/uiPerfArmsTelemetry.ts packages/ui/src/index.ts packages/ui/test/uiPerfArmsTelemetry.test.ts
git commit -m "feat(ui): Start to be able to input 7 segments to report, discard perf_ui_first_screen"
```

---

### Task 3: The main process collects T0–T3 and injects it through loadURL query

**Files:**

- Modify: `packages/desktop/src/main/index.ts` (note T1 at the top; mark T2 for whenReady callback; export getter)
- Modify: `packages/desktop/src/main/desktopHostProcess.ts:86-112` (loadWindow contains T3, spell query)

**Interfaces:**

- Consumes: `serializeLaunchMarks`, `LAUNCH_MARKS_QUERY_KEY`, `LaunchMarks` from `@pixcode/shared` (Task 1)
- Produces: `getMainLaunchPartialMarks(): { createdAt: number; mainStart: number; appReady: number }` (for loadWindow call)

> Note: `additionalArguments` is fixed when `BrowserWindow` is constructed, and T3 is generated in the later `loadWindow`, so the four marks use loadURL query (single point reading of renderer). There is no independent single test for this task (the timing of the Electron main process is difficult to be purely functional), and it is covered by the serialized single test of Task 1 + local verification of Task 6.

- [ ] **Step 1: Mark T1 at the top of `index.ts` and declare T0/T2 status**

After the import area at the top of the `packages/desktop/src/main/index.ts` module and before other initialization, add:

```ts
import { serializeLaunchMarks, type LaunchMarks } from "@pixcode/shared";

// Startup timing (epoch ms): T0 process creation / T1 main JS / T2 whenReady. T3 is recorded in loadWindow.
const launchCreatedAt = process.getCreationTime() ?? Date.now();
const launchMainStart = Date.now();
let launchAppReady = 0;

export function getMainLaunchPartialMarks(): Omit<LaunchMarks, "loadUrl"> {
  return { createdAt: launchCreatedAt, mainStart: launchMainStart, appReady: launchAppReady };
}
```

(If the file has imported other symbols of `@pixcode/shared`, merge them into the same import; `serializeLaunchMarks` is actually used in desktopHostProcess, and only the `LaunchMarks` type is needed here - keep the type import as needed.)

- [ ] **Step 2: whenReady callback entry record T2**

`index.ts:981` `app.whenReady().then(async () => {` Add the first line after:

```ts
launchAppReady = Date.now();
```

- [ ] **Step 3: `loadWindow` records T3 and spells it into query**

`packages/desktop/src/main/desktopHostProcess.ts`, add import at the top:

```ts
import { LAUNCH_MARKS_QUERY_KEY, serializeLaunchMarks } from "@pixcode/shared";
import { getMainLaunchPartialMarks } from "./index.js";
```

Insert where the `query` object is constructed within `loadWindow` (after `Object.fromEntries(...)` and before `if (process.env["ELECTRON_RENDERER_URL"])` on lines 91-99), only the main window `index` is injected:

```ts
if (page === "index") {
  const partial = getMainLaunchPartialMarks();
  query[LAUNCH_MARKS_QUERY_KEY] = serializeLaunchMarks({
    ...partial,
    loadUrl: Date.now(), // T3
  });
}
```

> Note: `query` is currently narrowed to `Record<string,string>` by `.filter(...)`, `query[KEY] = string` is legal. The `loadFile` branch has transparently transmitted `query`, and the `loadURL` branch has traversed `query`. If searchParams is set, both loading paths will be included.

- [ ] **Step 4: Verify type and build**

Run: `pnpm typecheck`
Expected: PASS (no type error). If there is a `index.ts` ↔ `desktopHostProcess.ts` loop import warning: keep `getMainLaunchPartialMarks` as a function (lazy reading of module-level variables), the variable has been initialized when the function is called under ESM, and the loop is acceptable; if tsc still reports an error, extract the three launch variables and getter to a new file `packages/desktop/src/main/launchMarks.ts` and then import them separately.

- [ ] **Step 5: Commit**

```bash
git add packages/desktop/src/main/index.ts packages/desktop/src/main/desktopHostProcess.ts
git commit -m "feat(desktop): main collects T0-T3 and injects it through loadURL query"
```

---

### Task 4: renderer reads marks, remembers T4/T5, and removes the old first_screen call

**Files:**

- Modify: `packages/desktop/src/renderer/src/main.tsx`

**Interfaces:**

- Consumes: `parseLaunchMarks`, `LAUNCH_MARKS_QUERY_KEY`, `LaunchMarks` from `@pixcode/shared`
- Produces:
  - `window.__PIXCODE_LAUNCH_MARKS__: LaunchMarks | null` (parsed from location query, module level once)
  - `window.__PIXCODE_RENDERER_START__: number` (T4, module top Date.now())
  - `window.__PIXCODE_REACT_COMMIT_AT__: number` (T5, written when startup-ready)

- [ ] **Step 1: Mark T4 and analysis marks at the top of the module**

`packages/desktop/src/renderer/src/main.tsx`, the import section removes `reportUiFirstScreen` from `@pixcode/ui`; adds `parseLaunchMarks, LAUNCH_MARKS_QUERY_KEY, type LaunchMarks` from `@pixcode/shared`. Add before `startPerformanceTimelineCleanup();` (line 26):

```ts
// T4:renderer bundle starts executing. At the same time, the T0-T3 injected by main are parsed from the loadURL query.
const rendererStartedAt = Date.now();
const launchMarks: LaunchMarks | null = parseLaunchMarks(
  new URLSearchParams(window.location.search).get(LAUNCH_MARKS_QUERY_KEY),
);
(
  window as Window & {
    __PIXCODE_RENDERER_START__?: number;
    __PIXCODE_LAUNCH_MARKS__?: LaunchMarks | null;
  }
).__PIXCODE_RENDERER_START__ = rendererStartedAt;
(window as Window & { __PIXCODE_LAUNCH_MARKS__?: LaunchMarks | null }).__PIXCODE_LAUNCH_MARKS__ =
  launchMarks;
```

- [ ] **Step 2: Remove old first_screen timing block**

Remove the entire block of lines 28-40 (`uiFirstScreenStartedAt` statement + `window.addEventListener("pixcode-react-startup-ready", ... reportUiFirstScreen ...)`).

- [ ] **Step 3: `StartupReadyNotifier` internal note T5**

`useEffect` of `StartupReadyNotifier` (lines 235-243) is changed to remember T5 before dispatching the event:

```ts
function StartupReadyNotifier() {
  useEffect(() => {
    // T5:React first commit. Provides startup phased time-consuming calculations react_commit part.
    (window as Window & { __PIXCODE_REACT_COMMIT_AT__?: number }).__PIXCODE_REACT_COMMIT_AT__ =
      Date.now();
    // Bugfix: When the pop-up animation of the HTML startup shell ends, the React first screen may not be committed yet, and removing the shell directly will expose a blank space.
    window.dispatchEvent(new Event("pixcode-react-startup-ready"));
  }, []);

  return null;
}
```

- [ ] **Step 4: Verification type**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/desktop/src/renderer/src/main.tsx
git commit -m "feat(desktop): renderer parses launch marks and remembers T4/T5"
```

---

### Task 5: Root monitors the access control clearing record T6 and triggers the report

**Files:**

- Modify: `packages/ui/src/Root.tsx`
- Test: `packages/ui/test/rootLaunchReport.test.ts` (pure function `buildLaunchToInputTimings` single test)
- Create: `packages/ui/src/lib/launchToInputReport.ts` (pure function encapsulation for easy single testing)

**Interfaces:**

- Consumes: `reportUiLaunchToInput`, `LaunchMarks` (Task 2)
- Produces:
  - `shouldReportLaunchToInput(state: { isStartupRenderBlocked: boolean; welcomeScreenOpen: boolean; alreadyReported: boolean }): boolean`
  - `readRendererLaunchTimings(): { marks: LaunchMarks | null; rendererStart: number; reactCommit: number } | null` (read T4/T5/marks from window)

- [ ] **Step 1: Write the failing test**

```ts
// packages/ui/test/rootLaunchReport.test.ts
import { describe, expect, it } from "vitest";
import { shouldReportLaunchToInput } from "@/lib/launchToInputReport.js";

describe("shouldReportLaunchToInput", () => {
  it("Access control has been cleared, not welcome, has not been reported → reported", () => {
    expect(
      shouldReportLaunchToInput({
        isStartupRenderBlocked: false,
        welcomeScreenOpen: false,
        alreadyReported: false,
      }),
    ).toBe(true);
  });

  it("Access control is still blocked → not reported", () => {
    expect(
      shouldReportLaunchToInput({
        isStartupRenderBlocked: true,
        welcomeScreenOpen: false,
        alreadyReported: false,
      }),
    ).toBe(false);
  });

  it("WelcomeScreen is open (not logged in, no input box) → not reported", () => {
    expect(
      shouldReportLaunchToInput({
        isStartupRenderBlocked: false,
        welcomeScreenOpen: true,
        alreadyReported: false,
      }),
    ).toBe(false);
  });

  it("already reported → not repeated", () => {
    expect(
      shouldReportLaunchToInput({
        isStartupRenderBlocked: false,
        welcomeScreenOpen: false,
        alreadyReported: true,
      }),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/ui/test/rootLaunchReport.test.ts`
Expected: FAIL (`Cannot find module .../launchToInputReport.js`)

- [ ] **Step 3: Write `launchToInputReport.ts`**

```ts
// packages/ui/src/lib/launchToInputReport.ts
import type { LaunchMarks } from "@pixcode/shared";

export function shouldReportLaunchToInput(state: {
  isStartupRenderBlocked: boolean;
  welcomeScreenOpen: boolean;
  alreadyReported: boolean;
}): boolean {
  //Access control cleared = RootStartupLoading exits and the input box is mounted; during welcome, although the access control is cleared, the login page is displayed and there is no input box, which does not count as "can input".
  return !state.alreadyReported && !state.isStartupRenderBlocked && !state.welcomeScreenOpen;
}

export function readRendererLaunchTimings(): {
  marks: LaunchMarks | null;
  rendererStart: number;
  reactCommit: number;
} | null {
  const w = window as Window & {
    __PIXCODE_LAUNCH_MARKS__?: LaunchMarks | null;
    __PIXCODE_RENDERER_START__?: number;
    __PIXCODE_REACT_COMMIT_AT__?: number;
  };
  const rendererStart = w.__PIXCODE_RENDERER_START__;
  const reactCommit = w.__PIXCODE_REACT_COMMIT_AT__;
  if (typeof rendererStart !== "number" || typeof reactCommit !== "number") {
    return null;
  }
  return { marks: w.__PIXCODE_LAUNCH_MARKS__ ?? null, rendererStart, reactCommit };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run packages/ui/test/rootLaunchReport.test.ts`
Expected: PASS (4 use cases)

- [ ] **Step 5: Wire into `Root.tsx`**

5a. Add the import area:

```ts
import { reportUiLaunchToInput } from "@/lib/uiPerfArmsTelemetry.js";
import { readRendererLaunchTimings, shouldReportLaunchToInput } from "@/lib/launchToInputReport.js";
import { useRef } from "react"; // If react hooks have been imported, merge
```

5b. Add effect after `isStartupRenderBlocked` calculation (line 547). `sessionId` is derived using marks.createdAt (stable and unique in the same process):

```ts
const launchReportedRef = useRef(false);
useEffect(() => {
  if (
    !shouldReportLaunchToInput({
      isStartupRenderBlocked,
      welcomeScreenOpen: Boolean(welcomeScreenOpenReason),
      alreadyReported: launchReportedRef.current,
    })
  ) {
    return;
  }
  launchReportedRef.current = true;
  const timings = readRendererLaunchTimings();
  if (!timings || !timings.marks) {
    return; // The anchor point is missing (non-desktop/no marks injected), the entire batch is skipped
  }
  reportUiLaunchToInput({
    marks: timings.marks,
    rendererStart: timings.rendererStart,
    reactCommit: timings.reactCommit,
    inputReady: Date.now(), // T6
    sessionId: `launch-${timings.marks.createdAt}`,
  });
}, [isStartupRenderBlocked, welcomeScreenOpenReason]);
```

- [ ] **Step 6: Run full ui telemetry + report tests**

Run: `pnpm exec vitest run packages/ui/test/uiPerfArmsTelemetry.test.ts packages/ui/test/rootLaunchReport.test.ts`
Expected: PASS

- [ ] **Step 7: Typecheck + Commit**

Run: `pnpm typecheck`
Expected: PASS

```bash
git add packages/ui/src/Root.tsx packages/ui/src/lib/launchToInputReport.ts packages/ui/test/rootLaunchReport.test.ts
git commit -m "feat(ui): report launch_to_input when launching access control clearing"
```

---

### Task 6: Update monitoring documents and local verification

**Files:**

- Modify: `docs/monitoring/performance-monitoring.md:169-182`

- [ ] **Step 1: Replace the first_screen line in the event list**

Delete line 171 `| \`perf_ui_first_screen\` | ... |` and replace it with 7 lines:

```markdown
| `perf_ui_launch_to_input` | Total time ms from startup to input | Process creation (`getCreationTime`) → Start access control clearing, input box available | `session_id` |
| `perf_ui_launch_electron_init_ms` | Electron launch ms | Process creation → main JS | `session_id` |
| `perf_ui_launch_app_ready_ms` | main initialization ms | main JS → `app.whenReady` | `session_id` |
| `perf_ui_launch_window_ms` | Window arrangement ms | `whenReady` → `loadURL` | `session_id` |
| `perf_ui_launch_renderer_load_ms` | renderer loading ms | `loadURL` → bundle execution | `session_id` |
| `perf_ui_launch_react_commit_ms` | React rendering ms | bundle → React first commit | `session_id` |
| `perf_ui_launch_startup_gate_ms` | Start gate ms | React commit → Input box available (authentication/provider/workspace recovery) | `session_id` |
```

- [ ] **Step 2: Update the "Description and Boundaries" section**

Add a line near line 176:

```markdown
- **Startup in stages**: Each of the 7 segments is reported once for cold start of each process, and `value` is the ms of each segment (`Math.max(0,...)` clamp is non-negative). The anchor point `process.getCreationTime()`, T0-T3 of main is injected into the renderer through the main window loadURL query(`pixcodeLaunchMarks`), and is uniformly calculated and reported when the access control clearing is started (`isStartupRenderBlocked` is turned to false). Not logged in (WelcomeScreen) will not be reported; if the total duration is >300000ms, the sentinel will be discarded. `session_id` is associated with each session started at the same time. The old `perf_ui_first_screen` is deprecated and the semantics are merged into `perf_ui_launch_react_commit_ms`.
```

- [ ] **Step 3: Full single test regression**

Run: `pnpm exec vitest run packages/ui/test/uiPerfArmsTelemetry.test.ts packages/ui/test/rootLaunchReport.test.ts packages/shared/test/launchMarks.test.ts`
Expected: PASS

- [ ] **Step 4: Local verification (manual, development build `arms_env=local`)**

Refer to memory "Desktop version dev startup" to start desktop dev with domestic image:

- Cold start login state → main log `beforeReport` appears in sequence with 7 items `custom:perf_ui_launch_*`, `perf_ui_launch_to_input` ≈ the sum of the remaining 6 segments.
- `perf_ui_launch_react_commit_ms` should be close to the ~75ms of old first_screen (sanity).
- Cold start without login (WelcomeScreen) → `perf_ui_launch_to_input` does not appear.
- Regression: `perf_ui_first_token` / `perf_ui_message_complete` / `perf_ui_stream_stall` still works.

- [ ] **Step 5: Commit**

```bash
git add docs/monitoring/performance-monitoring.md
git commit -m "docs(monitoring): Start phased time-consuming events, remove perf_ui_first_screen"
```

---

## Implementation order and dependencies

Task 1 (shared) → Task 2 (ui reporting) can be parallel to Task 3 (main); Task 4 depends on Task 1; Task 5 depends on Task 2+4; Task 6 finally. Suggested order: 1 → 2 → 3 → 4 → 5 → 6.
