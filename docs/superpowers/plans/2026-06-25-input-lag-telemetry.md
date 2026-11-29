# Input box lag (perf_ui_input_lag) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Added `perf_ui_input_lag` to the Lexical chat input box to report lags that exceed the threshold in single input processing to ARMS.

**Architecture:** Use `performance.now()` in the update listener of `TextContentPlugin` to measure the synchronization time of "getEditorMarkdown + onChange"; exclude IME combination state (`editor.isComposing()`) and programmatic rewriting (custom update tag); adjust the `recordInputLag` of the telemetry layer when it exceeds 500ms and ≤5000ms. The telemetry layer is in the same file and group as the existing `perf_ui_stream_stall`, and the decision logic is extracted into a pure function for single testing.

**Tech Stack:** TypeScript, React, Lexical, vitest, Alibaba Cloud RUM (ARMS) custom events.

## Global Constraints

- Current branch `feat/input-lag-telemetry`, **Never commit directly to staging/trunk**.
- The buried point belongs to the observation link. **Only warn if failure is reported, and never block the input main process** (reuse the existing `emit()`).
- Reuse the existing group `UI_PERF_ARMS_GROUP = "ui_perf"`, do not create a new reporter, and do not change `Root.tsx`.
- Threshold `INPUT_LAG_REPORT_THRESHOLD_MS = 500`; Sentinel upper limit `INPUT_LAG_SANITY_MAX_MS = 5000`.
- Single test command: `pnpm --filter @pixcode/ui exec vitest run test/uiPerfArmsTelemetry.test.ts`.
- Type check: `pnpm typecheck` (root directory, including packages/ui).
- Do not write component layer heavy E2E:Lexical exist jsdom Down update erratic behavior;Decision logic is covered by pure functional tests.

---

### Task 1: telemetry layer - constants, pure function determination, reporting functions

**Files:**

- Modify: `packages/ui/src/lib/uiPerfArmsTelemetry.ts` (append at the end of the file, after the stream stall section)
- Test: `packages/ui/test/uiPerfArmsTelemetry.test.ts` (add a new `describe("input lag", ...)`)

**Interfaces:**

- Consumes: Existing `emit(payload: ArmsCustomEventPayload)`, `UI_PERF_ARMS_GROUP`, `armsReporter` (module level, injected by `setUiPerfArmsReporter`).
- Produces:
  - `INPUT_LAG_REPORT_THRESHOLD_MS: number`(= 500)
  - `INPUT_LAG_SANITY_MAX_MS: number`(= 5000)
  - `UI_PERF_EVENT_INPUT_LAG: string`(= `"perf_ui_input_lag"`)
  - `shouldReportInputLag(args: { lagMs: number; isProgrammatic: boolean; isComposing: boolean }): boolean`
  - `recordInputLag(params: { lagMs: number; textLength: number; isProgrammatic: boolean; isComposing: boolean; taskId?: string }): void`

- [ ] **Step 1: Write failing tests**

At the top of the import block in `packages/ui/test/uiPerfArmsTelemetry.test.ts` append (merge with existing same-origin imports):

```ts
import {
  INPUT_LAG_REPORT_THRESHOLD_MS,
  INPUT_LAG_SANITY_MAX_MS,
  UI_PERF_EVENT_INPUT_LAG,
  recordInputLag,
  shouldReportInputLag,
} from "@/lib/uiPerfArmsTelemetry.js";
```

Append after the last `describe(...)` at the end of the file:

```ts
describe("input lag - shouldReportInputLag", () => {
  it("No reporting below the threshold", () => {
    expect(
      shouldReportInputLag({
        lagMs: INPUT_LAG_REPORT_THRESHOLD_MS,
        isProgrammatic: false,
        isComposing: false,
      }),
    ).toBe(false);
  });

  it("Report when exceeded threshold", () => {
    expect(
      shouldReportInputLag({
        lagMs: INPUT_LAG_REPORT_THRESHOLD_MS + 1,
        isProgrammatic: false,
        isComposing: false,
      }),
    ).toBe(true);
  });

  it("Do not report when the sentinel limit is exceeded", () => {
    expect(
      shouldReportInputLag({
        lagMs: INPUT_LAG_SANITY_MAX_MS + 1,
        isProgrammatic: false,
        isComposing: false,
      }),
    ).toBe(false);
  });

  it("Programmed rewriting will not report even if it exceeds the threshold", () => {
    expect(
      shouldReportInputLag({
        lagMs: INPUT_LAG_REPORT_THRESHOLD_MS + 1000,
        isProgrammatic: true,
        isComposing: false,
      }),
    ).toBe(false);
  });

  it("IME combined state will not be reported even if it exceeds the threshold", () => {
    expect(
      shouldReportInputLag({
        lagMs: INPUT_LAG_REPORT_THRESHOLD_MS + 1000,
        isProgrammatic: false,
        isComposing: true,
      }),
    ).toBe(false);
  });
});

describe("input lag - recordInputLag", () => {
  it("Exceeding threshold reporting, payload field is correct", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordInputLag({
      lagMs: 642.7,
      textLength: 1280,
      isProgrammatic: false,
      isComposing: false,
      taskId: "t1",
    });
    expect(reporter.calls).toHaveLength(1);
    expect(reporter.calls[0]).toMatchObject({
      name: UI_PERF_EVENT_INPUT_LAG,
      group: UI_PERF_ARMS_GROUP,
      value: 643,
      properties: {
        lag_ms: 643,
        text_length: 1280,
        task_id: "t1",
      },
    });
  });

  it("Silence when reporting conditions are not met", () => {
    const reporter = makeReporter();
    setUiPerfArmsReporter(reporter);
    recordInputLag({
      lagMs: 100,
      textLength: 5,
      isProgrammatic: false,
      isComposing: false,
    });
    expect(reporter.calls).toHaveLength(0);
  });

  it("Do not throw when there is no reporter", () => {
    clearUiPerfArmsReporterForTest();
    expect(() =>
      recordInputLag({
        lagMs: 9999,
        textLength: 10,
        isProgrammatic: false,
        isComposing: false,
      }),
    ).not.toThrow();
  });
});
```

- [ ] **Step 2: Run the test and confirm the failure**

Run: `pnpm --filter @pixcode/ui exec vitest run test/uiPerfArmsTelemetry.test.ts`
Expected: FAIL - Reported that `shouldReportInputLag`/`recordInputLag`/`UI_PERF_EVENT_INPUT_LAG` etc. are not exported.

- [ ] **Step 3: Implement telemetry layer**

Append at the end of `packages/ui/src/lib/uiPerfArmsTelemetry.ts` (after `clearStreamStallTracking`):

```ts
// Input box freeze: Test "single input processing time" (getEditorMarkdown+onChange synchronization segment) within Lexical update listener.
// Differentiate from stream_stall (output side): this is the input side. Only the over-threshold stuck points are reported, and the number of events is minimal.
export const UI_PERF_EVENT_INPUT_LAG = "perf_ui_input_lag";

// Conservative starting point: only catch the most serious lags. It can be tightened downward according to the online distribution.
export const INPUT_LAG_REPORT_THRESHOLD_MS = 500;
// Exceeding this value is likely to be caused by breakpoint debugging/tab hang/device sleep wake-up, discard it to avoid contaminating the distribution.
export const INPUT_LAG_SANITY_MAX_MS = 5000;

// Determine the pure function to facilitate single testing: programmatic rewriting (paste/setText/mention/history backfill) and IME combination state
// It is not considered as typing lag, even if the time consumption exceeds the threshold, it will be skipped.
export function shouldReportInputLag(args: {
  lagMs: number;
  isProgrammatic: boolean;
  isComposing: boolean;
}): boolean {
  if (args.isProgrammatic || args.isComposing) {
    return false;
  }
  return args.lagMs > INPUT_LAG_REPORT_THRESHOLD_MS && args.lagMs <= INPUT_LAG_SANITY_MAX_MS;
}

export function recordInputLag(params: {
  lagMs: number;
  textLength: number;
  isProgrammatic: boolean;
  isComposing: boolean;
  taskId?: string;
}): void {
  if (
    !shouldReportInputLag({
      lagMs: params.lagMs,
      isProgrammatic: params.isProgrammatic,
      isComposing: params.isComposing,
    })
  ) {
    return;
  }
  const lagMs = Math.round(params.lagMs);
  emit({
    name: UI_PERF_EVENT_INPUT_LAG,
    group: UI_PERF_ARMS_GROUP,
    value: lagMs,
    properties: {
      lag_ms: lagMs,
      text_length: params.textLength,
      // There is no taskId in draft state, leaving it blank is consistent with the caliber of other ui_perf events.
      task_id: params.taskId,
    },
  });
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `pnpm --filter @pixcode/ui exec vitest run test/uiPerfArmsTelemetry.test.ts`
Expected: PASS (the 8 new cases are all green, the original cases are not affected).

- [ ] **Step 5: Submit**

```bash
git add packages/ui/src/lib/uiPerfArmsTelemetry.ts packages/ui/test/uiPerfArmsTelemetry.test.ts
git commit -m "feat(ui): perf_ui_input_lag buried telemetry layer (determine pure function + report)"
```

---

### Task 2: Component wiring - tag the programmatic update and report it in the TextContentPlugin timing

**Files:**

- Modify: `packages/ui/src/LexicalChatInput.tsx`

**Interfaces:**

- Consumes: Task 1's `recordInputLag`; Lexical `editor.isComposing()`, update listener callback's `tags: Set<string>`, `editor.update(fn, { tag })`.
- Produces: module-level constant `PROGRAMMATIC_UPDATE_TAG = "pixcode-programmatic"` (only used within this file, no external consumers).

Note: The change in this task is Lexical runtime wiring, the update behavior under jsdom is unstable, **do not write component single test**; the judgment logic has been covered by the pure function test of Task 1. This task uses `pnpm typecheck` + `oxlint` as the verification threshold.

- [ ] **Step 1: Add programmatic update tag constant**

exist `LexicalChatInput.tsx` top constant area(`const CHINESE_SLASH_ALIAS = ",";` nearby)Append:

```ts
// Programmatic rewrites (setText/mention insertion/history backfilling and other non-user keystrokes editor.update) should be tagged uniformly.
// To avoid input lag, skip the tag when you see it in the update listener to avoid misjudgment of batch rewriting as typing lag.
const PROGRAMMATIC_UPDATE_TAG = "pixcode-programmatic";
```

- [ ] **Step 2: Tag all programmatic editor.update**

Change the `editor.update(() => { ... })` call in the following function to the tagged form `editor.update(() => { ... }, { tag: PROGRAMMATIC_UPDATE_TAG })`. Modify the `editor.update` calls of these functions one by one:

1. `replaceEditorText` (about 134 lines)
2. `replaceEditorWithSkillMention`(about 161 lines)
3. `replaceEditorWithSlashCommandMention` (about 189 lines)
4. `appendEditorFileMention` (about 216 lines)
5. `appendEditorPlainText` (about 247 lines)

Example (`replaceEditorText`, the rest are also added after the closing `})`, { tag: PROGRAMMATIC_UPDATE_TAG }`):

```ts
function replaceEditorText(editor: LexicalEditor, text: string) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();

      // Lexical getTextContent() uses \n\n to separate paragraphs, and symmetrical processing prevents line breaks from doubling
      for (const line of text.split("\n\n")) {
        const paragraph = $createParagraphNode();
        if (line) {
          paragraph.append($createTextNode(line));
        }
        root.append(paragraph);
      }

      root.getLastChild()?.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}
```

Note: `LeadingChineseSlashAliasPlugin` in Rio 696 line `editor.update` (unify the comma into `/`)** is also programmatically inserted**, and also adds tag:

```ts
editor.update(
  () => {
    if (!isCollapsedSelectionAtEditorStart()) {
      return;
    }

    const selection = $getSelection();
    if (!$isRangeSelection(selection)) {
      return;
    }

    selection.insertText(STANDARD_SLASH_TRIGGER);
  },
  { tag: PROGRAMMATIC_UPDATE_TAG },
);
```

- [ ] **Step 3: Timing and reporting in TextContentPlugin**

Replace `TextContentPlugin` (about lines 397–427) with the version below. Change points: Add `recordInputLag` to the top of `import`; use `performance.now()` to wrap `getEditorMarkdown + onChange` in the listener callback, read `tags` and `editor.isComposing()`, calculate `lagMs` and then hand it to `recordInputLag`. `taskId` is passed in through a new optional prop.

First append in the file import area (near `import { logger } ...`):

```ts
import { recordInputLag } from "./lib/uiPerfArmsTelemetry.js";
```

Then replace `TextContentPlugin`:

```tsx
function TextContentPlugin({
  onChange,
  taskId,
}: {
  onChange?: (text: string) => void;
  taskId?: string | null;
}) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!onChange) {
      return;
    }

    return editor.registerUpdateListener(
      ({ dirtyElements, dirtyLeaves, editorState, prevEditorState, tags }) => {
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) {
          return;
        }

        //Input lag timing: cover the processing hotspot of "full serialization + onChange synchronous re-rendering".
        const startedAt = performance.now();

        const nextText = getEditorMarkdown(editorState);
        const previousText = getEditorMarkdown(prevEditorState);
        if (nextText === previousText) {
          return;
        }

        onChange(nextText);

        const lagMs = performance.now() - startedAt;
        // The combination of programmatic rewriting and IME does not count as typing lag (it is determined that there is a unified short circuit in recordInputLag).
        recordInputLag({
          lagMs,
          textLength: nextText.length,
          isProgrammatic: tags.has(PROGRAMMATIC_UPDATE_TAG),
          isComposing: editor.isComposing(),
          taskId: taskId ?? undefined,
        });
      },
    );
  }, [editor, onChange, taskId]);

  return null;
}
```

- [ ] **Step 4: Pass in taskId to TextContentPlugin**

The `LexicalChatInput` component already has the `taskId` prop (about line 804 `taskId: string | null`). Pass it to the plugin in JSX (around line 945):

```tsx
<TextContentPlugin onChange={onChange} taskId={taskId} />
```

- [ ] **Step 5: Type checking**

Run: `pnpm typecheck`
Expected: PASS, no new type errors.

- [ ] **Step 6: lint**

Run: `pnpm --filter @pixcode/ui lint`
Expected: PASS (no new warning; the writing method of the second parameter object of `editor.update` complies with oxlint rules).

- [ ] **Step 7: Regression single test**

Run: `pnpm --filter @pixcode/ui exec vitest run test/uiPerfArmsTelemetry.test.ts test/lexicalChatInputEnter.test.ts`
Expected: PASS (telemetry tests + existing Lexical Enter behavior tests are not affected).

- [ ] **Step 8: Submit**

```bash
git add packages/ui/src/LexicalChatInput.tsx
git commit -m "feat(ui): input box lag in wiring perf_ui_input_lag (programmed tag + timing reporting)"
```

---

## Self-Review

**Spec coverage:**

- Event `perf_ui_input_lag` + `ui_perf` group → Task 1 Step 3.
- The measurement point is wrapped in `TextContentPlugin` getEditorMarkdown+onChange → Task 2 Step 3.
- Threshold 500 / Sentinel 5000 → Task 1 constant.
- Only test the synchronization time and do not chase paint → Task 2 Step 3 (`performance.now` first and last, no rAF).
- Exclude IME(`editor.isComposing()`)→ Task 2 Step 3 + Task 1 determination.
- Exclude programmatic rewrite (update tag) → Task 2 Step 1/2 + Task 1 judgment.
- Only warn on failure → Reuse `emit()` (existing implementation, Task 1 calls it directly).
- Field value/lag_ms/text_length/task_id → Task 1 Step 3 + Test assertion.
- Leave model/text content/mention number → None in payload.
- Determine the pure function single test → Task 1.
- Do not write component heavy E2E → Task 2 description.
- Do not change Root → `Root.tsx` is not touched by both tasks.

**Placeholder scan:** No TBD/TODO; complete code given for each code step.

**Type consistency:** The parameter names of `shouldReportInputLag` / `recordInputLag` (`lagMs`/`textLength`/`isProgrammatic`/`isComposing`/`taskId`) are consistent in Task 1 definition, Task 2 call and test assertion; the event name constant `UI_PERF_EVENT_INPUT_LAG` is unified throughout; tag constant `PROGRAMMATIC_UPDATE_TAG` is defined and used within Task 2.
