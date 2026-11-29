# Conversation Rendering Performance (Current Facts)

V4 rendering boundaries are `snapshot.rows.window`, not legacy `messages[]`.

```text
rows.window
  -> buildConversationTurnRenderUnits
  -> ConversationTurnGroup
  -> virtualizer visible range
  -> ConversationRowView
```

- `ConversationProjectionStore` updates rows/windows by delta; unchanged rows should keep stable references.
- `ConversationTimeline` uses `@tanstack/react-virtual`, dynamic height measurement, and overscan, rendering only visible turns.
- Streaming row height changes flow back through measurement; follow-bottom is UI state, never written to projection.
- Performance optimization must not merge different seqs, drop row actions, break terminal snapshot consistency, or make the renderer maintain a second message array.

Main entries: `packages/ui/src/v4/ConversationTimeline.tsx`, `ConversationRowView.tsx`, `ConversationProjectionStore.ts`.

## Update isolation contract (2026-10-26)

Settle the message, draft, directory, and navigation propagation paths confirmed by local automation profiles, without changing protocols, message owners, sending, or persistence semantics.

### Propagation boundaries for drafts, sidebar, and navigation

- The editor still owns current input; ordinary autosave uses existing staged content and scope/incarnation writes to persistence without publishing whole-page config updates. Explicit replacement, send acceptance/failure recovery, and scope migration keep notifying consumers; mode switches must merge the latest input. Persistence reads the latest grouping intent for the same draftFocusVersion, and after grouped rows close, old save callbacks must not restore ownership; cross-lifecycle keeps the original scope's ownership frozen. Trading draft loss or old callbacks writing into new conversations for non-rerendering is prohibited.
- Directories still subscribe through the same ProjectDirectoryProvider. Panes that only call create/refresh commands do not subscribe to task trees; workspace selectors subscribe only to projects, devices, and availability. Project renames, order, and online state must still update immediately.
- Grouped lists' task activity updates only affected rows. Row operations keep stable references and read the latest committed display tree at execution; move, archive, unread, rename, and drag semantics stay unchanged. Sort Context project identity sets update only when membership or order changes. On first-send acceptance or current-task switches, rows receive only their own selected state, not the global activeTaskId; only old and new selected rows update.
- Navigation previews reuse by turn original input, with caches retaining only the current window; body, real query, run state, language, and position changes must invalidate corresponding results. Hover/focus updates only entries whose visual state actually changes, without executing all HoverCards.
- Long-history find's explicit navigation requests first position the virtual window, then center mounted Ranges; single-hit wrap-around must also remount off-window targets, never relying only on highlight effects. Virtual units are whole message turns, with pre-mounting limited to two turns on each side, avoiding long bodies amplifying eight-turn overscan into masses of invisible Markdown and measurement work. Validate measurement and mount costs with Scan-free CPU profiles. Keep match counts, current hits, first-hit centering, previous/next, and clear recovery; never claiming fixes by merely hiding long tasks or delaying results.

```mermaid
flowchart LR
  input[Editor input] --> staged[Existing scope draft buffer] --> persist[Persistence]
  config[Explicit config and send settlement] --> pane[SessionPane]
  directory[Sole directory owner] --> tasks[Task activity consumers]
  directory --> projects[Project and device consumers]
  directory --> commands[Stable command entries]
  units[Turn derivation] --> preview[Per-turn previews] --> item[Changed navigation entries]
```

Acceptance RRI05–08: navigation update and hover isolation, project/group activity isolation, draft saving and switching/sending, long-history search. Use real browser components and full Electron; record failure baselines first, then necessary and unrelated updates, collecting ordinary-build timings separately. Candidates remain pending.

```mermaid
flowchart LR
  frame[Message frames] --> projection[ConversationProjectionStore]
  projection --> workflow[Related Workflow original rows]
  workflow --> joins[Workflow join tables and row context]
  projection --> turns[Derive by turn original rows]
  clock[Run clock] --> active[Active turns]
  turns --> history[Unchanged historical turns reuse derived results]
  turns --> active
  pins[Plugin pin state] --> session[Current session pin snapshots]
  session --> turns
  highspeed[Highspeed store] --> scope[Current session or command and associated cards]
  scope --> consumer[Corresponding panes or turns]
  find[Find result reports] --> equal[Same query and index keep original state]
```

- Workflow joins depend only on creation, revision, hole-filling, save-tool, and startup-metadata rows. Ordinary text/reasoning/other-tool updates do not invalidate existing join tables; related rows' state, input, graph, order, or removal must update results, including non-empty joins.
- Turn derivation caches retain only the current window. Original rows (including hidden rows and headers), terminal control, plugins' actual pin decisions, or position changes must invalidate; clocks invalidate only running turns. Caches may discard at any time and must not become a second message state. Footers' same-card merging, expiry, and Bot preparation messages still compute from current input.
- Completed turns receive no per-second-changing `nowMs`; running-turn timing and Highspeed expiry catch-up keep working.
- Passive find reports with identical query/index keep state identity; explicit previous/next navigation still increments navigationRequestId even for single-hit wrap-around.
- Plugin pin state reads immutable snapshots by session. Highspeed consumers read current command/session plus associated cards' all records and TPS; same-card cross-session statistics, completion, hydration, deletion, eviction, and persistence notifications must not be lost.

Regression RRI01–04 uses real React components and browsers, recording commits, visible bodies, and necessary state changes; the full app is separately rechecked with isolated WDIO/CDP profiles. Render work and frame timings report separately, rechecked with Scan off, never substituting fixed machine-timing thresholds for business assertions. Candidates remain manual-review/pending; mobile layout validation does not represent remote transport validation.

### This validation

2026-10-26, macOS local fixed build: RRI01–04's desktop/mobile layouts × light/dark themes, 4 browser acceptance groups, passed. Full Electron's 32 controlled-update groups covered 4/30/120 turns, tail/full windows, body/reasoning/tools/usage, background pinning, clocks, duplicate frames, and no-change notifications; 336 injected protocol frames plus real paths, 497 frames total, passed schema validation. Count probes' necessary updates, extra updates, and memo-skip positive/negative cases passed.

| Same input                                                              | Before fix                          | After fix              |
| ----------------------------------------------------------------------- | ----------------------------------- | ---------------------- |
| 30-turn history, 20 body updates: row / turn / App executions           | 440 / 231 / 21                      | 20 / 21 / 0            |
| 4-turn history, full real streaming output: row / turn / App executions | 424 / 190–194 / 46–47 (2 baselines) | 59 / 46 / 8–9 (3 runs) |

Real paths simultaneously validated Read tools, foreground/background task switching, exact final-body equality, historical-row invariance, and draft clearing. After removing Scan, React hooks, and state probes, ordinary builds had no long tasks in three runs; RAF interval P95 went from baseline 17.4–17.6ms to 17.5–17.6ms with overlapping samples, so no perceptible latency improvement can be claimed from that. Render-work reduction and business correctness validate separately.

Repeatable repository regression: `node --test packages/ui/test/browser/manual-review/pending/message-render-isolation.test.mjs`. Screenshots and counts write to `packages/desktop/.e2e-artifacts/message-render-isolation/`. Affected engineering test selection was 0 items, not counted as engineering tests passing; typecheck, lint, architecture, and changed-file format checks record separately. Windows/Linux whole-machine and real mobile remote transport are uncovered; candidates remain pending.

Message-find deduplication lives only at the App's passive hit-report entry; shared selection/navigation conversions stay unchanged. Final ordinary builds passed single-hit first positioning, next, previous, Enter, and Shift+Enter. An additionally run message/file-change combined case failed at file-change first positioning (hits 1/1, but scrollTop=0); an isolated build reverting only deduplication still failed at the same spot. That combined case is not recorded as passing, and the independent file-change positioning issue is outside this message-flow fix; GitPane was not modified.

### 2026-10-27: draft, directory, navigation regression

RRI05–07 used real-component browser replay while keeping necessary-update positive cases: draft switching/mode changes/send transactions, project renames, task selection reading latest unreadAt, navigation history revisions and trimming. Related desktop/mobile layout and light/dark theme scenarios passed; RRI01–04 plus existing SPT03/SPT06 regressed together, 22 scenarios total. The first parallel replay's Vite cache conflicts were isolated with independent caches; one cold-start loading-timeout SPT03 passed on solo rerun. New selected-switch assertions failed before the fix and passed across four layout/theme combinations after.

- Full Electron, 6 real inputs at 450ms intervals with autosave: SessionPane executions 6→0, Timeline executions 17→0, draft empty-state executions 6→0. The editor still updates, with persisted bodies matching sent content.
- 44 projects, 6 task activities: only owning projects updated; grouped views' 8 unrelated task rows, directory command consumers, and workspace selectors all had 0 extra executions. Project renames still update selectors, and current-task switches still update selected rows.
- Thousand-turn navigation, 10 off-screen tail-turn updates: mounted historical HoverCard executions were 0; adjacent hover moves executed only 4 visually changed items. Enter/leave hover overall visual switching remains.
- After long-history single hits left the virtual window, the old implementation's Enter evidence was scrollTop=0, Range=null. Explicit requests now drive both virtual windows and highlight positioning; ordinary builds validate first positioning, Enter/Shift+Enter wrap-around, and hits 1/1.

Repeatable entry: `node --test --test-concurrency=1 packages/ui/test/browser/manual-review/pending/message-render-isolation.test.mjs packages/ui/test/browser/manual-review/pending/new-task-rendering.test.mjs packages/ui/test/browser/manual-review/pending/render-boundaries.test.mjs`. Screenshots and counts are saved in `.e2e-artifacts/message-render-isolation`, `new-task-rendering`, and `render-boundaries`; PERF04 still retains full Electron profiles; this round's raw CPU profiles, sampling summaries, and render records are saved in `.e2e-artifacts/render-boundaries/runtime-20261027/`. New candidates remain pending; this evidence does not represent Windows/Linux whole-machine or real mobile transport acceptance.

Ordinary builds' thousand-turn fixed-scenario single comparison: search's maximum long task dropped from 775ms to 460ms; layout-read CPU self-time dropped from 343.1ms to 281.8ms, with target windows retaining 6 actual turns. First searches still have long tasks, not recordable as fully eliminated. Count probes and Scan-off timings collect separately; single-machine single comparisons do not represent stable latency ratios on user devices.

Full Electron's PERF04, composer-draft-switching, v4-turn-navigator, and v4-scroll, 4 specs, passed, validating final bodies, draft/attachment recovery, navigation previews/jumps, historical position recovery, streaming not stealing scroll, and return-to-bottom. Type checks (including E2E), lint, architecture checks, and fixture contracts passed separately; affected engineering test selection was 0 items, not counted as engineering tests passing.

Task grouping's 6 full Electron scenarios passed separately: reload/cancel empty groups, in-group first sends, move/pin/archive recovery, cancelling while organization registration is pending, whole-group dragging, and thousand-row virtual lists. In-group draft-close regression once exposed old persistence closures restoring cleared ownership, fixed by same-lifecycle live reads of organization intent, with new browser positive/negative cases. That spec's thousand-row seeding requires explicitly setting an independent `PIXCODE_E2E_HOME_DIR` whose basename starts with `.e2e-home-`; the default `.e2e-home` fails its anti-miswrite check.

### Search jump and index contract (2026-10-27)

Search coarse positioning only brings target turns into virtual windows, without establishing persistent scroll tasks tracking turn starts; after measured sizes commit, real hit Ranges center immediately, without smooth animations that measurement compensation would cancel. Width changes may move coarse-positioned targets off-window again; only unfinished requests re-coarse-position with mounted windows and measurement commits, ending on arrival without pulling back when users later scroll away. Row heights still come from the existing ResizeObserver, with same-batch compensation comparing item and virtualizer coordinate snapshots from the same moment, never mixing compensation-accumulated native scrollTop with old item coordinates. Otherwise rows after targets would also judge as above-viewport, wrongly mounting unrelated turns. Original user scroll rights, historical position recovery, width changes, and streaming bottom-stick semantics remain.

CR-01: `Range=null` does not equal unmounted targets. Source indexes may hit Markdown markers or link addresses with no corresponding rendered text-node content. In-session find and historical search-result jumps must both distinguish whether target rows are mounted: unmounted allows continued coarse positioning; once mounted with layout confirmed, positioning ends whether or not Ranges can be created. Ranges center when present; without Ranges, no further scrolling occurs; historical search results without highlights directly report request completion. Later user scrolling or window changes must not restart ended requests; new explicit navigation requests may position again. Source match counts and search semantics stay unchanged.

```mermaid
flowchart LR
  find[Explicit find requests] --> offset[Virtual list estimated positions]
  offset --> once[Native coarse positioning]
  once --> mount[Mount target windows]
  mount --> size[ResizeObserver measured sizes]
  size --> adjust[Same-batch coordinate compensation judgment]
  adjust --> measured[Width correction ended and mounted row sizes match measurements]
  measured --> hit[Real hit Ranges center]
  hit --> done[This positioning ends]
  measured --> unrenderable[Targets mounted but no corresponding text Range]
  unrenderable --> done
  measured --> missing[Unfinished requests' targets leave windows again]
  missing --> offset
```

Regression reuses RRI08/PERF04: record off-window first-search failure timing baselines first, then check ordinary builds' long tasks, CPU, and Chromium Layout events. First searches, single-hit wrap-around, multi-hit switching, width changes, historical scroll recovery, and streaming scroll rights must all remain. Performance budgets are specified by independent replays' `PIXCODE_E2E_SEARCH_LONG_TASK_BUDGET_MS`, with Scan diagnostics excluded from timing judgment.

RRI08's CR-01 browser regression uses production find hooks, production indexes, real Streamdown, and virtual lists, covering Markdown marker and link-target source hits. It asserts post-manual-scroll `scrollTop` retention and non-growing coarse-positioning counts, with off-screen visible text still positioning/highlighting and new requests still jumping again as positive cases; both search entries cover desktop/mobile layouts and light/dark themes.

CR-01 validation: before the fix, all 16 no-Range negative cases failed (manual scroll 900→0, coarse-positioning calls 2→4), with 8 unmounted positive cases passing; after the fix, 24 new scenarios and the original 10 browser scenarios all passed. Full Electron's PERF04 and v4-scroll passed; after searching Markdown markers/link addresses in thousand-turn histories, scrolling stayed 850760→850760 without pull-back. Type checks (including E2E), lint, architecture, and fixture checks passed; lint retains 172 existing warnings, with 0 affected engineering tests selected or executed. Before/after screenshots, positions, and call counts are recorded in `.e2e-artifacts/render-boundaries/cr01/`. This evidence covers local macOS and browser layouts, not Windows/Linux or real mobile transport acceptance.

Search code-comment projection must first judge whether complete candidates exist before scanning Markdown code-protected regions; without candidates, results equal the original text, code examples' literals remain searchable, and truly hidden comment bodies are unsearchable. Historical hit caches validate by immutable turn projection identity, not only turn keys; body revisions and trimming update match counts immediately. RRI08 browser scenarios cover ordinary text, real comments, code-protected regions, and same-key historical revisions.

Unknown turns use one-screen height as conservative mount budgets, while known turns keep their own measurement caches; fixed initial values apply only when scroll containers do not yet exist. No new size state is introduced; only virtual-window budgets change, not real row heights.

During continuous search-term input, body projection and lowercasing reuse by immutable row objects and comment-projection toggles; only the current query's matching re-executes. Caches are held by find hook instances as weak references without extending historical-window lifetimes; empty queries count rows only without scanning bodies. Body revisions, streaming new rows, and projection-toggle changes must invalidate.

When highlighting hit batches, only mounted rows resolve; the same row's DOM text traverses once, then Ranges come from rowMatchIndex. Mass same-term hits must not re-traverse whole rows per match or repeatedly query the DOM for off-screen matches.

Precise positioning must await the existing width-correction lifecycle's end. Measurement compensation pauses meanwhile, and marking positioning complete too early lets newly mounted upper buffer rows push hits out of the viewport. Width owners publish measurement commits in original convergence callbacks; find consumes those commits without separate delays or width state.

This round's fixed thousand-turn scenario, Scan-off first-search maximum long task dropped from the 383ms failure baseline to a final 78ms, passing the explicit 80ms budget; still exceeding Long Tasks' 50ms definition, without claiming long tasks are fully eliminated. Independent diagnostic traces' Layout events dropped from 43 events totaling 232.289ms to 22 events totaling 57.386ms; sampling and ordinary-build timings save separately, never treating single-machine ratios as user-device latency promises. The 301 same-term-hit browser negative case went from 304 text traversals to 2 across desktop/mobile layouts × light/dark themes after the fix.

Full Electron finally passed PERF04, v4-scroll, and v4-turn-navigator; plus PERF04 loading wide then shrinking to 480px, covering width remeasurement, multi-hit switching, single-hit off-window wrap-around, and no scroll-stealing after positioning completes. That width scenario before the fix showed counts 1/11 with Range=null, plus post-centering displacement by buffer-row measurement. 430px browser layouts passed, with Electron's minimum window at 480px; no real mobile transport or Windows/Linux whole-machine validation is claimed. Browser RRI01–05 and RRI07–08, 14 scenarios total, passed; typecheck (including E2E), lint, architecture, and fixture contracts passed, with lint retaining 172 existing warnings. Affected engineering test selection was 0 items, with no engineering tests executed. New candidates remain pending.

This round's raw traces, CPU profiles, failure baselines, final acceptance records, and manifests are saved in `packages/desktop/.e2e-artifacts/render-boundaries/search-runtime-20261027/`, outside source commits. Reuse the browser entries and PERF04 above; set `PIXCODE_E2E_SEARCH_VIEWPORT_WIDTH=480` to recheck width changes, and `PIXCODE_E2E_SEARCH_LONG_TASK_BUDGET_MS=80` to independently recheck local first-search budgets.
