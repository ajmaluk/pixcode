# Enter box carton site design (perf_ui_input_lag)

Date: 2026-06-25 state: designed to be achieved

## Background and objectives

Chat input box is the Lexical Rich Text Editor (Lexical)`packages/ui/src/LexicalChatInput.tsx` It's not just a texturea. User feedback has a kartton feeling of typing while long text/continuous input is in place.

Existing `uiPerfArmsTelemetry.ts` Overrided ** output side** performance (first token, message completed, angent step, stream stop) `perf_ui_stream_stall`) but no ** input side** of the Cardon observation. Add a new type of burial site to this design and report the delay in processing input to the site. ARMS, verify root causes, quantify hand feelings with online data.

Non-target: Delay without end-to-end Key to Point (do not include keydown)rAF pairing; not making session-level aggregate distribution (first page only to grab the upper threshold card point).

## The link that happened in Carton.

Every time a key click triggers:

```
editor content changes
  → Lexical update
  → TextContentPlugin’s registerUpdateListener callback
      → getEditorMarkdown(editorState) // $getRoot().getTextContent() full serialization, O(n)
      → getEditorMarkdown(prevEditorState) // Full serialization again
      → nextText !== previousText comparison
      → onChange(nextText) // Synchronously trigger the parent component setState → React re-rendering
```

Hotspots are sequenced twice in full + `onChange` The synchronized re-rendering that is triggered. The longer the text, `getTextContent()` Slower -- that's the primary cause of the assumption. Use it. `text_length` . Validation of dimensions.

## Design

### Events and calibrations

- New Event `perf_ui_input_lag`, follow the existing grouping `UI_PERF_ARMS_GROUP = "ui_perf"`.
- Add Existing `packages/ui/src/lib/uiPerfArmsTelemetry.ts`,** do not create new files**, with `perf_ui_stream_stall` Same source group.
- Measure points: `LexicalChatInput.tsx` It's... `TextContentPlugin` update listener. Use it. `performance.now()` Wrap it up. `getEditorMarkdown + onChange` This sync process, get** single input process time lagMs**.
- caliber: only synchronous in-lister time-consuming, ** do not track to browser paper**. and `perf_ui_stream_stall` The "real spacing" is the same simple caliber that is not introduced. rAF Matching complexity.

### 2. Trigger conditions, thresholds and anomalies

- ** Reported only at the above threshold.**
- `INPUT_LAG_REPORT_THRESHOLD_MS = 500`: Conservative starting point, with only the most serious cartons, with a very small number of events; export to constant, followed by a line distribution that tightens down (with `STREAM_STALL_REPORT_THRESHOLD_MS` It's the same writing.
- `INPUT_LAG_SANITY_MAX_MS = 5000`: Exceeding the approximate rate is breakpoint debugging, tab hanging up, device hibernation awakening, discarding to avoid contamination distribution (and `LAUNCH_TO_INPUT_SANITY_MAX_MS` The same line of thinking.
- ** Failures do not block**: reuse existing `emit()`♪ I've lost my report ♪ `logger.warn`, in no way affects the input main process.

** Excludes (not counting typing Qatton):**

1. **IME In group**: Update during the Chinese/Japanese input combination is frequent and time-consuming and naturally high, and can be miscalculated and excluded.
   - Realization details: update partner does not itself bring directly isComposing, the command status (or root element) of the editor root `isComposing`) to determine whether Lexical was exposed,** confirmed when writing the plan.**
2. **Procedure reworded**: `replaceEditorText` / `setText` /mention Insert / History Navigator Backfill This non-user clicker `editor.update` It is a one-time, large number of nodes, time-consuming, but not a typed karton, excluding them.
   - Achieved: for these `editor.update` Call on Lexical update **tag**; listner `tags: Set<string>` Hit it and skip it. **tag Naming and Mounting Point Writing Scheme**

### 3. Event field (payload)

Reuse Existing `ArmsCustomEventPayload`(`name` / `group` / `value` / `properties`):

| Fields                   | Value                          | Purpose                                                                    |
| ------------------------ | ------------------------------ | -------------------------------------------------------------------------- |
| `name`                   | `"perf_ui_input_lag"`          | Event Name                                                                 |
| `group`                  | `"ui_perf"`                    | Follow existing grouping                                                   |
| `value`                  | `Math.round(lagMs)`            | Main indicator, panel distribution/p95                                     |
| `properties.lag_ms`      | Same value                     | With stream_stall `stall_ms` Mirror calibration, easy to screen dimensions |
| `properties.text_length` | Current editor text length     | Key attribution: Validation of "text lengthier"                            |
| `properties.task_id`     | Current taskId(draft is empty) | Association session, corresponding to other ui_perf events                 |

Do Not Release YAGNI): text content (physics + volume), model (input side is not related to model), number of events (text_length, first edition, needs to be added).

### 4. Wiring and testing

** Connected (symmetry with stream_stall):**

- `uiPerfArmsTelemetry.ts` Add Export `recordInputLag(params: { lagMs; textLength; taskId? })`, go inside the existing ones `emit()`. No new reporter, reuse already `armsReporter` (`Root.tsx` Already `setUiPerfArmsReporter`** No change is required for Root**).
- `LexicalChatInput.tsx` It's... `TextContentPlugin`:`performance.now()` Wrap it up. `getEditorMarkdown + onChange` It's fine. `lagMs`; reading `tags` Skip programmable rewrite, Skip IME (a) Combination; `lagMs > 500 && lagMs <= 5000` Tunnel `recordInputLag`, `text_length` Remove `nextText.length`.

** Test (pure function is primary, with `chatErrorArmsTelemetry.test.ts` Same style:**

1. Deciding to be pure functions `shouldReportInputLag({ lagMs, isProgrammatic, isComposing })`, single-scale coverage: below threshold, over threshold, oversentry, programming skipping, IME Skip.
2. `recordInputLag`: silent when reporting, correct payload field when reporting, correct when reportinger drops correctly.
3. Do Not Write Component Layer Heavy E2E: Lexical Update behavior is unstable under jsdom and the decision logic is covered by a pure function.

** Changed document:**

- `packages/ui/src/lib/uiPerfArmsTelemetry.ts`: Content + `recordInputLag` + `shouldReportInputLag`.
- `packages/ui/src/LexicalChatInput.tsx`:`TextContentPlugin` Connect + update to tag.
- `packages/ui/test/uiPerfArmsTelemetry*.test.ts`: Add/add test case.

## Key decisions records

- Coverage: Undefined for a single phenomenon, measured coverage of burial sites, delay in first-page focus on keystreame processing.
- Reporting strategy: Only over-threshold Cardon (minimal event volume, multiple code notes are concerned about the volume of article-by-article reporting) is reported.
- Measurement mechanism: inside update framener `performance.now` Timing (most close to real processing costs, minimal change).
- Threshold: 500 ms (user-designated, conservative starting point).
- Procedural rewriting: exclusions (only pure typist senses, most clean calibres).
