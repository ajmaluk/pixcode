# Task List Refresh Semantics (workspace_task_list_changed reason taxonomy)

> Finalized 2026-07. Background: M5 migrating left lists' data sources to sessions-index produced symptom strings: "input-box operations (model switching) / task closure / opening historical tasks all fully refresh left task lists, tasks jumping to list tops". Root causes: two consumption semantics never defined as contracts: ① `workspace_task_list_changed` reason taxonomy; ② sessions-index `lastActivityAt`'s "activity" definitions. This document is both semantics' source of truth. Current project sidebars consume list changes via `packages/ui/src/project-sidebar/useProjectTree.ts`, automatic unread handled by same-directory `useProjectUnreadSignals.ts`, regressions see `packages/ui/test/projectTreeBackgroundUnread.test.ts`.

## 1. reason → UI Refresh-Level Matrix

Emission surfaces: `taskIndexSyncer.emitWorkspaceTaskListChanged(target, meta, reason)` — **reason required** (design correction: former defaults `task_meta_changed` silently dropped all unstated emission points into heaviest refresh semantics, the root of symptom strings).

| reason                                           | Semantics                                                                                   | Full-table refresh¹ | membership refetch² | meta incremental write-back³ | Typical emission points                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------- | ------------------- | ---------------------------- | ------------------------------------------------------------------------------ |
| `task_pinned` / `task_unpinned`                  | Pin ownership flips                                                                         | ✅                  | ✅                  | —                            | setTaskPinned                                                                  |
| `task_archived` / `task_unarchived`              | Archive ownership flips                                                                     | ✅                  | ✅                  | —                            | archiveTask/unarchiveTask                                                      |
| `task_meta_changed`                              | Ownership-related meta (unread) or finer-classification-less fallbacks                      | ❌ (with meta)      | ✅                  | preserve-membership          | setTaskUnread, group operations, batch archiving, first broadcasts             |
| `task_status_changed`                            | State/snapshot convergence (closure, source returns, opening/restoring tasks, compact/goal) | ❌                  | ❌                  | preserve-membership          | applyTerminalTransition, resync, resumeSession                                 |
| `task_model_changed`                             | Model switching (pure configuration)                                                        | ❌                  | ❌                  | preserve-membership          | pixcodeSessionService.setModel                                                 |
| `task_title_changed`                             | Titles (first messages/auto titles/manual renames)                                          | ❌                  | ❌                  | preserve-membership          | applyTitleChange, renameTask                                                   |
| `task_created`                                   | New tasks (tasks-index positive row sets increase)                                          | ✅ (without meta)   | ✅                  | insert-active                | adapter/create, first grouped-order submissions                                |
| `user_message_saved` / `assistant_message_saved` | Message persistence                                                                         | ❌ (with meta)      | ❌                  | preserve-membership          | Old protocol paths                                                             |
| `task_deleted`                                   | Deletion tombstones                                                                         | ✅                  | ✅                  | —                            | deleteTask; immediately remove caches replacing deleted membership generations |
| `stream_mirror_*`                                | Stream-recovery fallbacks                                                                   | ✅                  | ❌                  | —                            | Remote-control recovery paths                                                  |

¹ `shouldRefreshTaskListForWorkspaceEvent`; ² `shouldRefetchTaskListMembershipForWorkspaceEvent` → `bumpTaskListMembershipVersion` (global version numbers, one bump all list instances refetch pin/archive/unread join surfaces, deduplicating by event content against dual-subscription-chain duplicate delivery); ³ `getTaskMetaWorkspaceEventSyncMode`.

`task_status_changed` may also carry optional `unreadSignal="background_terminal"`. v4 sessions-index host syncers do not know which task each window views, so Hosts judge only "whether these terminal states merit reminders", renderer executing complete-task-address viewing judgments. Ordinary background terminal states, Goal `verified`, and real errors carry signals; Goal `active/paused/verifying/notSatisfied/failed` do not. Opening/restoring historical tasks, compact/goal snapshot convergence, and other ordinary status broadcasts also do not carry, forbidding guessing new completions from terminal status alone. Renderer receiving signals with tasks unviewed by desktop or valid Web foregrounds calls `setTaskUnread(true)`; those ownership changes re-emit `task_meta_changed`, triggering unread membership join refetches.

After project sidebars connect Controllers, explicit background terminal signals must still reach windows' sole unread handlers. Hosts forward narrow live signals from original workspace events without inferring new completions from sessions-index snapshots, reconnect replays, or history reads; signals carry complete task addresses. Automatic unread signals provide only to desktop-continuous local/base attachments; remote scope attachments and mobile share the same persisted `unreadAt` without second automatic writers. Ordinary Controller-less Web paths consume original events via the same project-tree owners.

Windows identify tasks by complete workspaceKey + taskId, judging unread needs by desktop navigation and below valid Web viewing facts. Same terminal states dedup; concurrent writes atomically allocate different markers via persisted owners, each response representing only its own writes. After persisted writes succeed refresh existing project trees without new committed-unread states. If users viewed tasks during writes, use only those writes' responses' exact `unreadAt` for read CAS; Controllers must not substitute later-refresh-read other-version markers for those mutations' responses. After service generation changes or owner unmounts, old responses initiate no writes. Regressions cover local/remote identity isolation, active tasks, ordinary status, duplicate terminal states, write failures, late responses.

### Connected Web's Actual Viewing States (2026-10-13)

Automatic unread judgments recognize desktop's original complete navigation facts or connected Web foregrounds actually displaying the same complete task addresses. Mobile home pages, settings/other main views, inert-layer-covered chats, background pages, drafts, and disconnections do not count as viewing. Wide and narrow screens share viewing-report entries; draft promotions to tasks, task switches, visibility changes, and unmounts update immediately; mounted components or cached activeTaskId alone cannot infer. Browser foregrounds judge by Page Visibility visible states.

Last navigation positions `mobileViewState` retain original restoration uses; new `mobileTaskView` is transient viewing facts in Main's existing remote-control runtimes, unpersisted. Main accepts only declarations matching current pairing generations, increasing sequences, bridges, and workspace identities; disconnections or bridge invalidations clear immediately, reconnections redeclaring without reusing dialogs' mobileConnected grace. Main publishing viewing facts to desktop injects trusted remoteSessionId from current bridges; Web must not self-declare those routes. Old remote identities' exact reads and CAS route along those sessions; viewing and completion signals' explicit session mismatches cannot suppress unread. Each valid change pushes directly; desktop subscribes before reading initial states; late initial responses cannot overwrite newer events. No polling, clock comparisons, or new timeouts patching order.

Web lifecycles at hidden/pagehide/freeze must first revoke viewing via still-sendable current connections, then pause transport. Cannot depend on React Reporters' listener order: post-pause sending is forbidden while relays may still consider original sockets paired. Suspended and their entering-reconnecting original-socket probe windows retain Main-issued epochs and increasing seqs; true connections or authentication still revoke old eligibility, restored by new pairing requests or bootstrap current epochs. Returning to visible pages, redeclare along original recovery flows with current Reporters; background online/resume cannot re-report cached tasks as viewing, freeze/resume also rereading actual page visibility.

Bootstrap viewing epochs write synchronously only after existing version guards confirm current request generations and versions acceptable; request functions read responses only. Old responses even arriving after re-pairing must not occupy empty epochs. New pairings' re-declaration requests lost, current-generation bootstrap must still resend; earlier-arriving valid re-declarations cannot be overwritten by bootstrap. Same-socket re-pairing likewise applies without new socket generations as viewing-eligibility sources.

```text
Old: hidden → transport pause → Reporter(null) cannot send → Main still considers viewing T
New: hidden → send null → transport pause → Main revokes viewing → write unread on completion
    visible/resume → read current actual display → original-connection recovery/re-pairing → declare T → exact CAS
```

Only desktop directory owners consume Web viewing events automatically converging unread; Web reports only, never second automatic writers via shared hooks. Completion signals and new valid viewing events process serially within the same writer by complete workspaceKey + taskId, other tasks concurrent. If viewing occurs mid-unread-write, clear only those writes' response markers; if writes completed, new viewing events via Controllers' exact getTaskMeta(address) read owning Sources' current markers then CAS. Reads and CAS occupy the same position in those tasks' serial chains, forbidding slow reads overtaking later completions clearing new markers. Chains manage in-flight operations only, not new business accepted queues or persisted states.

Controllers' exact reads route along existing source/attachment validation to owning TaskServices, validating owners ungenerated before and after async IO; no marker reads via list caches or error-swallowing projections. Unmounts, identity changes, read or write failures manufacture no local fake reads; errors retain along existing log and refresh paths. Repeated identical valid viewing states execute no read commands, avoiding render, polling, or resends erasing manual unread. Valid viewing emptying then redeclaring the same tasks is new viewing, clearing unread produced during disconnections/departures.

Wide/narrow breakpoint changes switch layouts only, not task departures. Viewing reports and mobile Home/chat navigation are held by the same owners outside layout branches; continuously displaying the same tasks must not produce `T → null → T` from child unmounts, retaining manual unread. Truly switching to Home, covering chats, backgrounding, or unmounting still revokes viewing immediately; no delayed event merging.

```text
Web foregrounds actually display T → Main validates current connections/bridges/sequences → desktop sole writer
U1 completes → mark-unread(11) → view T → owner reads + CAS(11) → leave
                                                     → U2 completes → mark-unread(12)
```

Regression MRO03 covers wide/narrow screens, foreground/Home/background, draft promotion, disconnect-reconnect, same-path different Sources; timing regressions cover in-flight writes, post-completed-write viewing, slow-read departures then completions, old markers not clearing new markers, old-owner responses, repeated viewing not clearing manual unread. Retaining original desktop-continuous and mobile replayable, Host explicit completion signals, single-database CAS, ordering-time semantics.

Desktop viewing branches must simultaneously match active tabs, workspaces' `activeTaskId`, and current navigation entries' complete `workspaceKey + taskId`. In-flight writes' "viewed" records consume only navigation owners' complete-address commit events: published after `setActiveTaskId` completes atomic updates; settings pages returning to existing tasks publish via return actions. Events save no second navigation states. Cross-workspace clicking B/T2, first activating B briefly exposes B-cached T1; drafts may retain B/T1 history, so no raw tab/session store notifications alone prove T1 viewed. Empty navigation, automation, or plugin marketplaces also cannot evidence task viewing. Retaining truly-opened-then-switched-away records and exact marker CAS without delayed store-notification merging.

```text
A → click B/T2 → activate B (cached T1, history possibly still B/T1) → publish no viewing events
             → atomically commit B/T2 → complete-address events → confirm T2 only
T1 unread responses → no T1 viewing facts → retain those markers
```

Hosts receiving explicit completion signals forward immediately without awaiting list IO, ensuring windows' viewing records cover list-read periods. Unread mutations await in-flight reads closing; if exact task addresses still lack projection rows, refresh once validating sources ungenerated, then execute original writes. Known tasks' old-read failures must not swallow completion signals; missing rows with refresh failures reject writes. Foreground completions then switching away, and background completions then viewing during reads then switching away, both cannot remanufacture unread.

First opening remote projects, read requests first validate current attachments' complete sessionId, workspaceIdentity, and cwd, then locate sidebars' long-existing task rows by stable Source identities; projections with sourceServerId do not require reverse-supplementing later-created logical sessionIds. Old paths without stable Source IDs still match exactly by sessionId. Post-identity-validation async reads recheck attachments at end, rejecting already-generated old requests.

```text
Background terminal states → Host explicit live signals → window base owners' active-task guards
                                  → existing mark-unread awaits task rows ready → persisted unreadAt → project trees
                                  → viewed meanwhile: mark-read CAS on those markers
```

`task_deleted` full-table refreshes remain hidden items `total/hasMore` fallbacks; tasks hitting visible caches may incrementally remove first. Hit or not, they must bump membership versions, because sessions-index may still return the same CLI sessions in later live frames or cold-start seeds, only tasks-index's deleted id negative sets preventing reentry into ordinary lists.

`task_created` must also bump membership versions. tasks-index is now Project/Timeline/Pinned/Archived/Grouped persisted rows' left tables; even with events carrying `taskMeta` and sessions-index publishing activity, old "incremental meta write-back only" strategies no longer apply. Events occur after task rows and initial grouped-order submissions; generation-changed reads complete `optimistic -> persisted row` convergence, letting other windows'/mobile-created tasks enter current lists.

**New emission points' judgment rules**: do changes affect pin/archive/unread ownership? No → never use `task_meta_changed`; choose precise reasons or add reasons updating this matrix and guard tests. High-frequency paths (every message/closure/opening) misclassified cost = all list instances × membership RPC × full-list rerenders.

## 2. lastActivityAt: "What Counts as Task Activity"

Sessions-index's `lastActivityAt` = CLI `record.updatedAt` (v4-bridge `getSessionIndexMeta`), UI sidebars sorting descending by it. **Only user-perceptible session activity may bump**:

- ✅ Counts as activity: message send/receive, turn lifecycles, tool execution, background tasks, newly produced permission/userInput blocking requests, and other user-perceptible SessionEvents.
- ❌ Not counted (`isNonActivitySessionEvent`, server-operations.ts):
  - `ModelSelected` / `SessionModeChanged`: pure configuration changes (model/mode switching);
  - `FollowupModeChanged`: appended messages' queue/guide configuration synchronization; post-historical-session-opening automatic synchronization, repeated synchronization, and manual switching none refresh activity times;
  - `SessionResumed`: opening/restoring sessions is reading not activity (cold-restoration paths just backfilled stores' real times, must not wash away).
- ❌ Refresh/snapshot/resume/replay of the same pending interactions produces no new activity; only new blocking-request events bump once.
- ❌ Configuration mutations (`CONFIG_ONLY_MUTATION_REASONS`: model/thought_level/mode changed) and `updateRuntimeModelConfig` do not bump `record.updatedAt`.
- ❌ Tasks-index membership/meta mutations (unread, pin/archive, group, rename) must not merge their SQLite `updatedAt` back into sessions-index `lastActivityAt`. Updated sorting recognizes the latter only; grouped views recognize explicit `sort_order` only.

Violation consequences: configuration operations/opening tasks push tasks to list fronts triggering whole-column reordering.

## 3. Sessions-Index Cold-Restoration Degradation Defense (seed↔live Switching Windows)

Cold starts' list seeds come from stores (`getStoredSessionSummaries`); opening tasks live projections overwrite seeds. Before hydration completes live projections are semifinished; below fields must not overwrite nonempty baselines with degraded values (`SessionsIndexProjection.upsertFromConversation`):

- `title` empty → keep baselines; `createdAt` newer → keep earlier values; `lastAssistantPreview` empty → keep baselines;
- `phase === "draft"` with baselines non-draft → keep baseline phase/sessionEnded/goalStatus (sessions with content cannot revert to draft).

With complete defense, "opening unchanged historical tasks" produces zero delta (guard tests: sessions-index-projection.test.ts "cold-restoration draft-window snapshots equivalent to baselines produce no delta").

## 4. Renderer Delta Pipeline (Preventing "One Frame Change Amplifying into Full-List Refreshes")

Current forms are "in-memory full recomputation + reference-equivalence short-circuiting + IO version caching" (thousand-session recomputation ~ms; true materialized delta stores are later refactoring directions, see §6):

- `useWorkspaceSessionsIndexItems`: aggregation layers per-item field-compare, equivalent reusing old objects; whole-table equivalent reusing old arrays — downstream array-identity-dependent effects (grouped refresh, workspace cache invalidation, republish) naturally short-circuit.
- `useWorkspaceTaskLists`: sessions-index changes mark dirty only diffed changed workspace scopes, no longer fully invalidating.
- **Refresh display semantics**: workspaces with existing query caches use stale-while-revalidate — marking hit scopes `stale` only retaining current task rows, background recomputation replacing in place after completion; only query-cache-wholly-missing first hydration enters blocking loading. Expressing ordinary sessions-index / membership refreshes via "clear existing lists → loading → backfill" is forbidden, else one task selection or restoration still perceives as whole sidebars reloading.
- `useGroupedTaskView`: `stabilizeGroupedView` node-level reuse; whole-tree equivalent setState same-reference direct bail.
- `taskQueryCacheStore.setQueryResult(s)`: results equivalent to current caches skip setState; `mergeIncomingTaskListItem` content-equivalent retains old references.
- **IO deltas**: membership (pin/archive/unread) and grouped structure do not change with sessions-index content frames, caching by `membershipVersion + signatures` (`fetchTaskListMembershipSetsForEndpointsCached`, grouped `remoteDataCacheRef`), content frames (title/status/lastActivity) in-memory joining only, zero RPC; grouping mutation paths explicitly invalidate caches.

### 4.1 Workspace Scope Subscription Isolation

`useWorkspaceSessionsIndexItems` consumes multiple workspaces' sets, but subscription ownership must land on single `endpoint + workspaceKey`. Scope-set changes reconcile incrementally by key only, forbidding interpreting array-signature changes directly as "release all old subscriptions, then resubscribe all new scopes". Else deleting one workspace clears other workspaces' held snapshots, watermarks, and task rows, amplifying local navigation operations into cross-workspace state rebuilds.

```text
before = [A, B, C]             after = [B, C]
             │                         │
             └── reconcile by key ─────┤
                                       ├─ release A
                                       ├─ retain B store/subscription/watermark
                                       └─ retain C store/subscription/watermark
```

| Scope changes                           | Allowed side effects               | Forbidden side effects                        | Category                       |
| --------------------------------------- | ---------------------------------- | --------------------------------------------- | ------------------------------ |
| Delete A                                | unsubscribe/release A              | Rebuild or clear B/C                          | accepted                       |
| Add D                                   | acquire D; D independent hydration | Clear existing A/B/C rows awaiting D          | accepted                       |
| Reorder scopes only                     | None                               | Any subscribe/unsubscribe                     | pruned: set identity unchanged |
| B's endpoint/service generation changes | Replace B only                     | Rebuild other workspaces on the same endpoint | accepted                       |
| hook truly unmounts                     | release all current entries        | Retain leaked references                      | accepted                       |

Key invariants: from `[A, B, C]` to `[B, C]`, B/C's `SessionsIndexStore` instances, subscriptions, watermarks, and session sets must retain original values; renderer must not publish B/C empty intermediate states. Desktop still uses `desktop-continuous`; mobile remote-control scopes still use owning endpoints' `web-remote-replayable`; this change isolates subscription lifecycles only without changing either delivery semantics. Identity keys continue `workspaceIdentity?.trim() || workspacePath`, `workspacePath` only for transport parameters and display/execution.

### 4.2 Grouped Views' Blank-Frame Ban (2026-08)

`Grouped` is the sole sidebar view keeping "authoritative lists" in component-instance `useState` with first-screen gates; timeline/pinned/archived all render from module-level `taskQueryCacheStore`. So under the same content frames, only grouped expresses "refreshing" as whole blanks — perceived as "left grouped lists flashing wholly". Four invariants:

- **Gates block first screens only**: `isGroupedTaskViewInitialized` must be one-time latches. Reading current Controller lists' `loading` directly is forbidden — running tasks' each streaming node (prompt sent, first tool, output completion) re-queries once, gates reclosing unmounting whole grouped subtrees.
- **Once painted never return to blank**: `shouldHideGroupedTaskContent` must accept `hasPaintedOnce`. After rendering nonempty lists, any loading / uninitialized / transient-empty frames continue rendering previous lists.
- **Authoritative views survive remounts**: last authoritative views cache module-level by scope signature (`useGroupedTaskView`'s `groupedViewCacheBySignature`), ancestors remounting / HMR immediately continuing painting, RPC only converging; initialization latches seed from caches too, else remount first frames still close gates.
- **Scope memos must use value signatures**: `scopes` / `sessionsIndexScopes` must not memo on tabs array identities. Parents rebuilding same-value arrays replace `refresh` identities, while "`refresh` changes refresh" effects setState triggering next renders — forming self-exciting refresh loops issuing RPC each frame manufacturing gate/empty-state flicker windows. Caliber consistent with `useGlobalTaskList`'s `workspaceSignature`.

```txt
Controller activity frames (phase/lastActivityAt changes)
   │
   ├─ timeline/pinned/archived ─> module-level query caches ─> stale-while-revalidate, no blanks
   └─ grouped ─> instance state + first-screen gates ─> latches/hasPaintedOnce/module caches missing any wholly blanks
```

Verification notes: such fixes depend on "seed initial states at mount + in-component latches"; vite HMR retains mounted components' old states, requiring **complete app restarts** to retest; hot-replacement observations are not conclusions.

## 5. Historical Root-Cause Chains (2026-07 Fix Reconciliation)

The same symptoms (left lists flashing/full refreshes/tasks jumping to tops) stack four independent defect layers, fixes at:

1. reason defaults borrowed → reason required + high-frequency paths precisely classified (this document §1);
2. configuration/restoration counted as activity → §2 non-activity event sets;
3. cold-restoration draft degradation → §3 phase defense;
4. aggregation/query-cache reference instability → §4 stabilization.

### 5.1 Grouped Whole Flashing (2026-08 Fix Reconciliation)

Symptoms share origins above but appear only in `Group` views: switching to Group running multi-tool tasks, **prompt sent, first tool displayed, final output completed** three moments each flash once; switching to Project/Timeline does not flash.

Three independent defects test-reproduced and confirmed (`packages/ui/test/groupedTaskViewStreamingStability.test.ts`):

1. **Gates follow transient loading**: `initialized` derives directly from Controller lists' `loading`, each streaming node re-querying closing gates → whole grouped subtrees unmount-remount.
2. **Self-exciting refresh loops**: `scopes` memo on array identities, parents rebuilding arrays triggering render→refresh→setState→render (guard cases pre-fix ran to 200+ renders).
3. **Remounts revert to empty states**: authoritative views exist only in component-instance state, remounts returning to "empty views + gates closed", awaiting two RPCs to recover; also "only grouped flashes"' structural cause.

Concurrently excluded two once-suspected paths: top-level/in-group virtualization (measured `nodeCount 67 < 80` thresholds, unenabled), sidebar widths squeezed by right content (sidebar panels `flex-none` + CSS-variable widths).

Negative examples (do not reintroduce): once used "live Controllers still report those tasks" as "rows should not disappear" evidence offsetting transient row loss. That criterion's caliber is `kind:"active"` = `!archived`, **including pinned tasks**, while grouped's caliber is "non-pinned non-archived", resulting pinned tasks revived by guards lingering in groups. Constraints see `docs/ui/task-grouped-view.md`'s "Visibility Sources of Truth and Deletion Convergence".

## 6. Sidebar Performance: Local Optimizations

> 2026-10-15: fix existing consumers' refresh dependencies and duplicate computation; retain Controllers, service interfaces, persistence, list data structures. Complete read models, subscription leases, per-row subscription refactoring excluded this round. Hosts only; plugin code and valid UI guests' no-automatic-freeze/reclamation policies unchanged.

### 6.1 Existing Evidence and Goals

One development-state forensics: plugins from open notifications to editor readiness took 57.482 seconds; same windows saw 431 `window-controller.listTaskList`, Host processing totaling ~473 milliseconds. RPC service time cannot explain all waiting. Original long frames and later call stacks point to Renderer synchronous rendering pressure including group sorting and serialization; complete tracing itself costly, cannot backfill original runs with its time proportions nor pre-commit post-optimization startup seconds.

Current sidebars use `limit: 0` queries building Source activity observations; those queries provide no project-tree rows. Pre-fix, the same Controller revisions simultaneously triggered observation queries, directory rereads, activity synthesis; Providers handed synthesized trees to grouping logic, causing task activity to recompute group signatures too. Now pure activity triggers display paths only.

### 6.2 Three Changes

| Changes                                           | Implementation boundaries                                                                                                                                                                                                                                                                     | Expected benefits                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Narrow refresh conditions                         | In existing registries distinguish pure activity from fact changes; directories reread only for facts, recovery, existing explicit refresh entries. Observation queries establish or restore by valid scope sets, connection generations, owner lifecycles, not resent with ordinary activity | Reduce invalid listTaskList, readTree, subsequent whole-tree computation                     |
| Grouping and project computation use stable facts | Reuse useProjectTree's existing raw fact trees without new stores; group signatures compute only on fact-input changes, sorting keys serialize once; project sorting depends on project sets and original sorting preferences                                                                 | Remove per-activity group full sorting, duplicate JSON allocation, unrelated project sorting |
| RPC control messages check markers first          | In existing protocol judgments check control markers first, enumerating fields only for candidate control messages retaining strict validation                                                                                                                                                | Large binary messages no longer enumerate per byte for type judgments                        |

Mainly involving `windowControllerTaskListRegistry`, `useProjectTree`, `ProjectDirectoryProvider`, `useTaskGroups`, RPC message judgments, corresponding tests. No Controller protocol extensions, directory owner migrations, search/pagination cache rebuilds, or Host full-projection changes; those paths still run existing contracts.

```mermaid
flowchart TD
  C[Existing Controller pushes] --> K{Change contents}
  K -->|Pure activity| A[Existing activity display and sorting]
  K -->|Additions, deletions, fact or source changes| R[Existing directory refresh]
  R --> F[Existing raw fact trees]
  F --> G[Grouping and project computation: reuse when inputs unchanged]
  S[scope, connection generation or owner changes] --> Q[Existing limit 0 observation queries]
```

### 6.3 Preventing Missed Updates When Narrowing Scope

- Cannot merely delete effects' revision dependencies. With Controllers, current hooks no longer directly listen workspace fact events; retain explicit fact-refresh notifications first, then let pure activity use display paths.
- Use registries' saved before/after rows for local judgments. Hosts merge activity's updatedAt, status, pendingInteraction into meta; cannot reread directories merely for meta references or those fields changing. Frames simultaneously carrying title, unread, membership fact changes still refresh; additions, deletions, snapshots, Source generation changes, and changes unprovable as pure activity retain refreshes. Existing activity-time sorting continues updating.
- Scopes compare by stable identities and canonical order; observation registration cannot depend on task activity to maintain. First registration failures, reconnections, owner rebuilds, explicit refreshes can reestablish observations; following generation protection, late responses cannot overwrite new sources. No polling, delayed merging, new automatic-retry timers.
- Grouping changes input sources and computation timing only, still registered by existing taskGroupService; retaining system-task markers, explicit deletions, first-send promotions, unread CAS, remote identity rules. Merely useMemo-wrapping activity-synthesized trees cannot solve.
- Finite query windows may still requery when activity changes sorting. This round's zero-requery goals target sidebar observations and directory reads, not claiming all search, menu, pagination paths changed to incremental consumption.

### 6.4 Verification and Scope

- Activity-hook counterexamples pre-fix showed 1,000 activities triggering 1,000 directory reads; post-fix directory reads, observation queries, group-signature computations all increase 0, final activity correct. Covering titles, unread, pin/archive, system markers, additions/deletions, registration-failure retries, offline reconnections, recovery snapshots, owner remounts.
- RPC regressions use real 3 MiB Uint8Array confirming ordinary binaries enumerate no fields, legal/illegal control messages still correctly handled.
- TSL40 complete desktop controlled streams: during ACTIVITY_02 to ACTIVITY_29, listTaskList counts stay 2, readTree stays 6; after Stop running markers disappear, right-click renames sync. Cases in manual-review/pending; automatic runs passing ≠ manual promotion.
- Mobile shared-host existing VP13 E2E passes covering shared project directories, grouping operations, draft handovers.
- Complete development windows use unmodified PhotoCraft 0.2.2: two undisplayed test sessions via real open_editor results create guests, both reaching automationReady; background document creation, layer addition, document isolation, automatic-reclamation rejection, deleting one instance not affecting the other all pass. Checking hidden containers inert and opacity, cleaning test sessions.
- Independent Electron host regressions additionally cover minimized-start WASM, background editing, page-switch hiding returning same guests, retaining unsaved states, deletion release; supplementing lifecycle evidence without replacing complete-window verification.
- These results prove specified invalid work eliminated. Original 57.482-second scenarios lack same-data, same-load pre/post cold/hot startup comparisons; not claiming total startup shortened to some seconds nor whole-app memory reduced.

This round retains whole-tree activity synthesis and existing Context notifications without promising only one task row rerenders. If measured startup and interaction meet requirements, end; if obvious long tasks remain, design next steps separately by remaining hotspots. Do not pre-add materialized stores, lease protocols, bridge migrations because local optimizations eliminated not all O(N) work. Plugin retention boundaries continue per [MCP Page Retention and Background Execution](./plugin-ui-background-execution.md).

## 7. Passive Observation and Runtime Lifecycles

`workspace_task_list_changed` listening and sessions-index scope acquire are observation behaviors, not workspace use intents. They must satisfy:

- `onDynamicWorkspaceEvent` returns workspace emitters only without upstream subscriptions;
- task-list sessions-index and Host task-index syncers subscribe/resync `existing-only` only;
- Missing runtimes enter dormant without production-level errors, backoff timers, Agent triggering;
- After runtimes available establish one-generation subscriptions only for matching-workspaceKey observers; Host task-index dormant states first activating must idempotently install workspace frame listeners before sending subscribe, ensuring initial frames arriving within the same stdio reads after ACK promises resolve before await continuation/subscription ownership takes effect are not lost; runtime generation changes resubscribe only without reinstalling listeners;
- After unavailable clean ownership, pending frames, retries, hiding running activity losing live proof;
- Renderer reloads may reuse Hosts' existing runtimes without supplement-starting other restored workspaces.

App cold-start prewarming is Main's explicit startup intents, outside passive observation. Single windows restoring multiple local workspaces, Main selects last-activated workspaces as sole targets (cap 1), handing to Hosts in first `InitLocal` via existing complete `initializeWorkspace` prewarm paths; other `recentProjects` workspaces no longer prewarm, staying dormant until users explicitly open/send/background-task entries start them. No recoverable sessions, explicit open-workspace/deep-link cold starts, and other single-workspace entries likewise prewarm only their targets; prewarm failures scan no other workspaces supplementing. Lists compute only at Host first creation; renderer reloads reuse original Hosts without re-expanding lists.

> 2026-09-30 converged from max 3 to 1: session CLIs have no idle reclamation; starting 3 Agent processes leaves each window resident with 3 CLI memory copies, while switching-to-recent-projects' cold-start benefits cannot offset resident costs.

```text
startup restore ─> explicit warmup target (active only, max 1) ─> Agent runtime available
                                                        │
sidebar mount/reconcile ─> passive observers ─> tasks-index rows
                                      │                 │
runtime available(workspaceKey) ──────┴─────────────────┴─> install listener -> attach sessions-index
runtime unavailable(workspaceKey) ─────────────────────────> dormant; no retry spawn
```

Production logs retain runtime available/unavailable and real subscription lifecycles only; observer reconcile, dormant hits, per-frame details use `debug`, avoiding workspace counts times list consumers forming new log storms.
