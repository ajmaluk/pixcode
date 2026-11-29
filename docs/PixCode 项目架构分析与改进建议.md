# PixCode Project Architecture Analysis and Improvement Recommendations

> **Status: 2026-06-10 historical audit.** After the V4 vertical slice and the window-scoped Local/Remote Host refactor, the scale, paths, multi-window and legacy-protocol judgments in this document no longer represent current facts. For the current architecture, read `docs/architecture/pixcode-code-architecture-overview.md`.

> Research scope: PixCode monorepo (v2.15.1, pnpm workspace), including the nested standalone monorepo `apps/pixcode-cli` (PixCode Agent, v0.14.1). Data comes from statistics on actual repository files and documentation checks, dated 2026-06-10.

## 1. Overall Architecture Overview

### 1.1 Layered Structure

```
shared ← rpc ← services ← client ← server
                   ↑          ↑
                   ui    desktop / web
```

| Package           | Responsibility                                                          | TS source lines |
| ----------------- | ----------------------------------------------------------------------- | --------------- |
| @pixcode/rpc      | VS Code-style 7-layer IPC framework, transport-agnostic and type-safe   | 4,934           |
| @pixcode/shared   | Shared types + zod schemas + PixCode Protocol contract                  | 20,531          |
| @pixcode/services | 35 business subdomain services (agent/session/git/bots/oauth…)          | 96,506          |
| @pixcode/client   | RPC bridge (MessagePort / WebSocket → service proxies)                  | 945             |
| @pixcode/server   | Backend entry points (Hono HTTP/WS, stdio, Remote SSH)                  | 11,923          |
| @pixcode/ui       | Platform-agnostic React 19 component library (shared by desktop/mobile) | 267,181         |
| @pixcode/web      | Vite SPA (web client + mobile remote control /remote, /remote/v3)       | 6,917           |
| @pixcode/desktop  | Electron 41 desktop client (main/host/preload/renderer)                 | 39,161          |
| apps/pixcode-cli  | Nested monorepo, PixCode Agent / app-server, 14 subpackages             | 181,683         |

The repository totals about **630,000 lines** of TS, of which ui accounts for about 57%.

### 1.2 Process Model and Communication

- **The Main process** only schedules: window lifecycle, native dialogs, process forking, broadcast relaying, and web remote-control relay management.

- **Host Process (historical framing)**: the 2026-06-10 audit once summarized the desktop process model as "one Host per App". That judgment is outdated: currently there is one Local Host per BrowserWindow, multiple local workspaces in the same window share that Host by workspaceKey; remote workspaces are instead hosted by window/target-scoped Remote Hosts.

- **App ↔ Agent**: via the `pixcode app-server --stdio` subprocess, with stdio NDJSON carrying the PixCode Protocol (JSON-RPC-style envelope, single version number, no capabilities handshake).

- Transports converge on the `IMessagePassingProtocol` abstraction in `@pixcode/rpc`: desktop MessagePort, Web WebSocket, remote SSH stdio-socket.

### 1.3 Key Design Decisions

- **Server as the single source of truth for state**: sessions/messages/model catalogs all belong to the agent server; the UI holds only purely visual state.

- **Event-sequence recovery**: a session maintains a monotonic `eventSeq`; the desktop continuous path connects directly to the real-time stream, while mobile remote-control replayable uses snapshot + afterSeq replay to fill gaps; the two paths have strictly isolated semantics.

- **Web remote-control shared-host attachment**: the mobile client does not start another host/Agent runtime; desktop main creates a new MessagePort attachment for the bridge onto the existing host; the external relay is pure pass-through and does not parse business data.

- **Provider Registry Hot Sync**: the host side is the sole configuration source; revision + full-package snapshots hot-update the agent, and secrets become non-echoable apiKeyRefs.

- **Formal verification**: formal-proof uses TLA+ + a bounded TS checker to verify provider runtime invariants, a rare high-quality investment.

### 1.4 Positive Signals

- `any` is used very rarely (only 6 occurrences in non-test code across business packages), showing good type discipline.

- All 8 key files referenced by `docs/architecture/message-flow.md` really exist, with accurate paths.

- i18n English and Chinese keys are fully aligned (2,741 keys each).

- Engineering is complete: tsc -b incremental project references, oxlint/oxfmt, vitest, wdio E2E (including containerized), knip, husky pre-push.

## 2. Problems and Improvement Recommendations (by Priority)

### P0: Needs Prompt Attention

**1. dependency-graph.mmd is severely outdated**
It still references deleted legacy protocol files and does not include new modules such as pixcode-protocol / pixcode-agent / webRemoteControl.
Recommendation: regenerate it and add CI validation to prevent it from rotting again.

**2. The max-lines:400 rule is collectively bypassed by 162 production files**
Desktop main/host, most services, and ui hooks/lib/store generally `disable max-lines`, making the rule nominal only.
Recommendation: either raise thresholds by layer (e.g. 800/1000) and clean up disables, or gate new disables.

**3. botsService.ts is a single 7,015-line file**
It is the largest production file in the repository (`packages/services/src/bots/botsService.ts`), with telegram/weixin/feishu provider logic overly concentrated.
Recommendation: split by provider + a shared orchestration layer.

### P1: Architecture Debt, Schedule It

**4. packages/shared has degraded into a grab bag**
Documentation claims "zero dependencies, pure types", but it actually depends on zod, `index.ts` contains 63 `export *` statements, 58 files contain runtime logic, and it embeds a 2,530-line protocol schema.
Recommendation: split out `@pixcode/protocol` (protocol contract) and `@pixcode/shared-runtime` to restore shared's pure-type positioning; at minimum, first update the architecture documentation to align with reality.

**5. desktop/src/main is overweight (about 18,000 lines / 70+ files)**
Seven web remote-control files (manager, transport, relay auth, attachment, reconnect, feature gate, status events) are mixed into the main directory.
Recommendation: extract them into a standalone submodule or package, returning main to its "pure scheduling" positioning.

**6. Dual task vs session naming**
The protocol layer has unified on session, but the product layer still retains taskId extensively (`pixcodeTaskServiceAdapter.ts` 4,113 lines, `taskIndexRepo.ts` 2,364 lines, etc.); dual primary-key semantics during migration add cognitive burden.
Recommendation: set a clear deprecation roadmap and completion date.

**7. Multiple logger implementations coexist**
Client, desktop main, ui, services serviceLogger, and pixcode-cli contracts make at least 5 sets, plus per-service custom loggers; cross-layer log format/level/persistence policies are hard to unify.
Recommendation: extract a unified logging facade, with each client only adapting sinks.

**8. packages/ui is bloated and mixes in vendored third-party components**
267,000 lines / 1,102 files; `components/ui` (shadcn) and `components/ai-elements` are ignored by both oxlint and knip, receiving neither lint nor dead-code audit.
Recommendation: make third-party components a standalone `ui-primitives` package or switch to npm dependencies, restoring auditability to the business component library.

### P2: Cleanup

**9. Ghost directory of a deleted runtime**
Only dist/ and tsbuildinfo remain, with no package.json and no source; it should be deleted.

**10. Legacy protocol references remain in docs**
The legacy protocol runtime on the code side has been deleted; related documentation needs checking, cleanup, or deprecation marking.

**11. formal-proof is not in the CI chain**
It has no package.json and is not in the root typecheck/build list, so formal verification is easily skipped. Recommendation: add a package.json and a standalone CI job.

**12. i18n locale single files exceed 3,000 lines**
en-US.ts / zh-CN.ts keep growing; recommendation: split by namespace (locales/en/settings.ts, etc.).

## 3. Summary

PixCode's core architecture (layered dependencies, RPC abstraction, single source of truth for the protocol, continuous/replayable dual-path isolation, formal verification) is of high design quality, with good consistency between documentation and the main code path. The main risks concentrate in three categories: **uncontrolled scale** (shared/ui/desktop-main/oversized service files), **rotting governance tools** (outdated dependency graph, lint rules bypassed in bulk), and **migration residue** (legacy protocol vestiges, task/session duality). Recommendation: first restore the effectiveness of governance tools (P0), then repay architecture debt in phases (P1).

# Part 2 (Deep Dive): Why Bugs Are Frequent — Root Cause Analysis

> This part performs a root-cause-level analysis of "frequent bugs during development severely slowing progress". All data comes from git history statistics and actual code forensics (2026-06-10), with key conclusions manually verified a second time.

## 1. Hard Data: How Severe Is the Bug Problem

| Metric                                     | Value           | Meaning                                    |
| ------------------------------------------ | --------------- | ------------------------------------------ |
| Non-merge commits in the last 90 days      | 4,044           | —                                          |
| Of which fix commits                       | **2,236 (55%)** | More than half the workload is fixing bugs |
| feat commits                               | 609             | **fix : feat ≈ 3.7 : 1**                   |
| revert                                     | 28              | Fixes themselves are being overturned      |
| "fix / root cause / race" comments in code | 1,376           | Each one is a tombstone for a bug          |

**The "repeated fix" pattern is extremely pronounced** (number of times the same file was fixed ≥2 times within 7 days):

| Count | File                                                |
| ----- | --------------------------------------------------- |
| 90    | ui/WorkspaceGroupedTasksSection.tsx                 |
| 82    | ui/ChatInputToolbar.tsx                             |
| 79    | ui/ChatView.tsx                                     |
| 70    | services/pixcode-agent/pixcodeTaskServiceAdapter.ts |
| 58    | ui/settings/model-provider-section/StatusCards.tsx  |
| 57    | ui/chat-input-toolbar/modelSelection.ts             |
| 52    | ui/hooks/useTaskRestore.ts                          |
| 50    | ui/hooks/taskStreamEventHandlers.ts                 |

Fixes to hotspot files are almost 100% fixed again within 7 days — **fixes are patch-style, never reaching the root cause, and the same class of bug keeps regressing**. Fixes by package: ui (5,732 file touches) ≫ services (2,360) ≫ desktop (728) ≫ pixcode-cli (717); bugs concentrate in the "chat/task/model selection" state-synchronization band.

## 2. Root Cause 1: Multiple State Copies; "Single Source of Truth" Exists Only in Documentation (the Source of Bugs)

Protocol documentation claims the server is the single source of truth for session state, but in implementation the same state has many physical copies:

- **Model selection state has at least 6 sources**: when restoring a task, `useTaskRestore.ts:670-696` must reconcile in sequence runtime bucket → task meta → workspace bucket → task-level config → workspace-level config → localStorage preference, plus `getModelProviderSnapshot()`. Across the repository, **69 files** hold `selectedProvider/selectedModel`.

- **The task list has 4 parallel structures**: `taskListCache`, `optimisticTaskListByTaskId`, `taskMetaByEntityKey`, `remoteTimeline/pinnedTaskStore`, manually joined at restore time; there are 29 store files under ui/store.

- **Copy drift is maintained by "reverse-overwrite patches"**: patch functions such as `preserveModelCurrentValueFromPreviousConfig` are called from 5 places; `modelStateUpdateGuard.ts:36-52` judges "whether it is its own echo" by model id string normalization, and inconsistent normalization rules cause misjudgment.

**Consequence**: each new field/source requires hand-written synchronization across N copies; missing one place is one bug — exactly why modelSelection, StatusCards, and useTaskRestore are fixed repeatedly.

## 3. Root Cause 2: The Event-Stream State Machine Is Implicit (a Breeding Ground for Race Bugs)

- **Two-layer event bus + hand-written translation**: `pixcodeSessionProjection.ts:608-739` translates underlying protocol events into 27 UI event kinds, and `taskStreamEventHandlers.ts` handles them with one giant switch; **the whole file has no state enum, no transition table, and no reducer**, with state transitions relying on 36 string `status ===` comparisons scattered across cases.

- **Closure variables as state machine** (verified): `taskStreamEventHandlers.ts:511-595` uses the closure variable `degradedMirrorRunId` to maintain degraded state across cases; around line 541, inside a case, `void (async () => {...})()` fire-and-forget fetches a snapshot with no lock and no cancellation, and can trigger concurrently multiple times during a gap. The 3 Bugfix comments around that spot are all the same illness: "mirror cursor not cleared, treating a new run's seq=1 as an old message and dropping it", "non-owner batch misjudged as stream gap".

- **Out-of-order/duplicate/loss handling is not centralized**: chunk deduplication relies on an O(n²) string-prefix heuristic (`trimChunkOverlap`), "small gaps skip the snapshot" is an implicit timing assumption, and watermark alignment logic is written twice at two call sites.

**Consequence**: each new event kind forces developers to hand-add anti-duplication/anti-stale/anti-echo logic in multiple cases, with probabilistic omissions.

## 4. Root Cause 3: Race Protection Is Manual, Scattered, and Without Cleanup

| Pattern                                                 | Count (ui package)   | Risk                              |
| ------------------------------------------------------- | -------------------- | --------------------------------- |
| Manual `let cancelled` / `isMounted` cancellation flags | 64 places / 21 files | Missing one means stale writes    |
| Fire-and-forget async IIFEs in effects/handlers         | 33 places            | No cancellation, no serialization |
| setTimeout vs clearTimeout                              | 70 vs 21             | Many timers without cleanup       |
| useRef mirror-state hacks                               | 125 places           | Bypasses React data flow          |
| Anti-loop/anti-reentrancy boolean flags                 | 109 places           | Reentrancy breaks invariants      |

- The hooks directory has 77 files totaling **25,000 lines**; the largest single hooks are `usePixCodeChatSendPrompt.ts` at 1,892 lines and `useTaskRestore.ts` at 1,753 lines.

- **42-item dependency array**: the event-subscription effect in `useTaskStreamEvents.ts:624-666` has 42 dependencies; any setter reference change tears down and rebuilds the whole stream subscription, losing events in between — then seq protection patches it, **forming a vicious cycle of "resubscription loses events → add stale protection → complexity rises → more bugs"**.

## 5. Root Cause 4: Quality Gates Are Hollowed Out (the Direct Reason Bugs Escape Freely, Verified Item by Item)

This is the most critical and most immediately fixable finding:

1. **All CI test jobs are disabled**: in `.gitlab/ci/20-test.yml`, both `test:quality:windows` (lint+typecheck) and `test:fe:windows` (unit test) have rules of **`when: never`**. That is, **MR pipelines automatically run no lint / typecheck / unit tests at all**.

2. **e2e is entirely absent from CI**: grep for "e2e" in `.gitlab/ci/` has zero hits; e2e itself has only 4 cases (smoke, container-boot, provider, e2ecase-regression), with zero coverage of core chat/task/model-settings scenarios.

3. **The only line of defense is local pre-push**, bypassable with `--no-verify`, and it runs only lint + unit, without typecheck.

4. **Bug hotspots are exactly the test blind spots**: ui has 316 test files but the strategy is "extract pure functions to test" — `ChatView.tsx` (1,492 lines) has no rendering tests at all, `taskStreamEventHandlers.ts` (1,373 lines) has no direct unit tests, and **`services/src/pixcode-agent/` has zero main-path coverage across 11 source files** (only 1 test on the legacy compatibility path).

5. **No protocol contract tests**: the app side and agent side test separately, with no "same NDJSON sample cross-verified both ways"; nor is there a continuous/replayable "same input, same final state" comparison test — yet the dual paths are architecturally the most complex part.

**Conclusion: unit test count (691 across the repository) is not low, but the interception chain is broken — pure functions are tested well, the integration layer and protocol boundaries run naked, and CI does not enforce anything.**

## 6. Root Cause 5: Error Swallowing + Fallback Culture Turns Bugs into "State Tearing" (Why Bugs Are Hard to Locate)

- Production code has about **720 catch blocks**, with the mainstream pattern being "warn + return a default value". The most dangerous swallowing points (located):
  - `pixcodeTaskServiceAdapter.ts:958-998`: when `task_complete`/`task_error` task-index synchronization fails, it only warns and returns → **memory updated, sqlite index not updated → the task list shows "running" long-term**;

  - `pixcodeTaskServiceAdapter.ts:752`: `getTaskMeta().catch(() => null)` disguises a real DB error as "no old data", triggering a chain of legacy fallbacks;

  - `usePixCodeConfig.ts:1227/1293`: config read failure silently falls back to default, so users do not see the real config.

- **80+ "fallback" comments**, most of which themselves say "Bugfix: … fallback" — each fallback is a patch for the previous bug, masking the root cause and manufacturing new inconsistencies downstream.

- **Protocol return values are largely unvalidated** (verified): `resultSchema` in `pixcodeProtocolClient.ts` is an optional parameter, and **36 `request()` calls in `pixcodeAgentService.ts` do not pass it**, so JSON returned by the agent is used directly as strongly typed; `taskIndexRepo.ts` also has 9 `as unknown as` casts hard-converting sqlite rows into domain objects.

**Consequence**: when a bug occurs it does not error or propagate upward, but becomes hard-to-reproduce state tearing such as "list state is wrong / model display is wrong / config seems lost", with extremely high localization cost — exactly the direct source of the feeling that "bugs greatly slow development progress".

## 7. Root Cause Chain and Action Plan

**Root cause chain**: hollowed-out CI gates (bugs freely enter main) → multiple state copies + implicit state machine (bugs are extremely easy to produce) → swallowing + fallbacks (bugs do not expose root causes, becoming state tearing) → only patch-style fixes are possible (the same file fixed repeatedly within 7 days) → **55% of the workload is consumed by bugs**.

### Action Plan: One-Week Sprint (AI-Assisted, Aggressive Version)

**Overall principle**: with AI agents deeply involved, traditional "quarter-scale debt repayment" can be compressed into a one-week sprint. AI handles bulk code generation, test writing, full scans and classification, and mechanical refactoring; humans do only two things — **architecture judgment and review/merge**. Multiple tracks advance in parallel on independent branches, with only one key ordering constraint: **build the test safety net first, then wield the architecture knife**.

**Day 1 morning: restore gates (1 line of config + half a day of verification)**

- Change `when: never` on the two jobs in `20-test.yml` to MR-triggered `on_success`, making merge hard gates effective immediately; add typecheck to pre-push.

- Freeze non-essential feature merges this week; everyone enters the sprint window.

**Day 1 afternoon–Day 2: protocol boundaries and swallowing points (AI bulk work, human spot checks)**

- Make `resultSchema` in `pixcodeProtocolClient` required; AI bulk-generates and binds schemas for the 36 `request()` calls; replace all 9 `as unknown as` casts in `taskIndexRepo.ts` with zod parse.

- AI full-scans the 720 catch blocks + 80 "fallback" comments, automatically classifying them into three tiers — "should report / should delete / reasonably keep" — and produces a list; the 5 dangerous swallowing points are changed the same day to "retry + observable error state (task index stale marker + UI notice)".

**Day 2–Day 4: test safety-net sprint (multiple AI agents generate in parallel, humans review assertions)**

- Four test suites land in parallel: ① `services/src/pixcode-agent/` adapter tests (currently 0 coverage); ② ChatView / taskStreamEventHandlers / ModelProviderSection main-path + error-path behavior tests; ③ pixcode-protocol bidirectional contract tests (the same NDJSON sample fed to both app side and agent side, asserting consistent parsing); ④ continuous vs replayable "same input, same final state" comparison tests.

- Key discipline for AI-generated tests: **humans review whether assertions would really fail** (mutation spot checks), eliminating "green but ineffective" tests.

- This layer is the safety net for architecture work starting Day 3, and has the highest priority.

**Day 3–Day 5: race convergence (AI drafts, senior engineers gatekeep — the only part needing architecture judgment)**

- Split `useTaskStreamEvents` (42 dependencies) / `useTaskRestore` (35): store actions switch to `getState()` stable references, stream-subscription effect dependencies converge to within 3, eliminating "resubscription loses events".

- Introduce a centralized ordered event queue in `taskStreamEventHandlers`: all stream events are sorted by (runId, opSeq) and delivered by a single consumer; deduplication / gap / watermark alignment move into the queue layer, and the 27 cases delete their individual defensive patches.

- Define an explicit task lifecycle state machine (enum + transition table), replacing closure boolean flags such as `degradedMirrorRunId` and the 36 string status comparisons.

**Day 5–Day 7: state convergence and decomposition (AI executes mechanical refactoring under safety-net protection)**

- Split `pixcodeTaskServiceAdapter` (4,113 lines / 50 functions / 15 Maps): decompose by responsibility into standalone modules, each owning the complete lifecycle of its cache (dispose omission is eliminated along with it).

- First campaign of state-copy convergence: model selection's 6 sources converge into a single projection (`pixcodeSessionProjection` as the sole entry point), deleting the `preserveModelCurrentValueFromPreviousConfig` reverse-overwrite patch; the task list's 4 parallel structures merge into 1 set + an optimistic flag bit.

**Day 7: acceptance and regression**

- Run the full unit + contract + dual-path comparison + e2e smoke suites; manually regress desktop continuous and mobile replayable once each.

- All unfinished items are explicitly recorded in the backlog; "silent postponement" is not allowed.

**Risk control**

- Each track uses an independent branch, with the CI gates restored on Day 1 protecting all merges; architecture changes (Day 3–7) may merge only after the corresponding test suites (Day 2–4) have merged.

- Each AI-produced MR stays small-grained (single responsibility); human review time is the real bottleneck — proceed at a rhythm of "merge N small MRs per day" rather than one giant weekend MR.

- If the Day 4 safety net misses its target, Day 5–7 state convergence degrades to only splitting the adapter (mechanical refactoring, low risk), with the single projection postponed to the next sprint — rather cut scope than wield the knife naked.

### Measurement Recommendations

Track governance effectiveness weekly with three metrics: **fix commit share** (currently 55%), **same-file repeat fixes within 7 days** (currently 50–90 per hotspot per 90 days), and **new "fallback" comments** (current stock 80+). Review again in weeks 2 and 4 after the sprint to verify whether the fix share has entered a declining channel.

> (Note: This content was generated by AI; please use it with caution.)
