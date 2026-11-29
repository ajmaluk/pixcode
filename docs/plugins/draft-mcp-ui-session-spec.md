# MCP UI Apps in Draft Sessions

Status: Implementation committed, automated verification passed; the 3 P2 findings from the implementation review have been fixed, and targeted regressions and an independent re-review passed. The plan completed static review on 2026-10-15; implementation was based on staging `a45957d5e10f5bc1fe008672ae3350e92cf331a6`, with a verification date of 2026-10-17.

2026-10-19 integration verification: merged staging `e43277b8de`, preserving the sidebar full view and the first-send result recovery path. Type checks, lint, architecture checks, and 328 targeted tests across 14 files passed; the full `PLM-UI-001` regression on Electron 44.7.0 passed. Because the merge included configuration changes, the affected-test selection picked the full suite; per repository rules the full run was skipped, and the skip was not recorded as a test pass.

Fix background: in a real PDF plugin, clicking "Full Access" on an approval card in a draft failed. The draft had no persisted session master record yet, but the authorization path submitted execution/receipt directly, triggering a `session_entry.session_id` foreign-key error; the runtime log matched an isolated reproduction with a real adapter. The related authorization code did not change across this merge. Existing E2E covered only allow-once/deny, and the adapter unit tests used simplified tables without foreign keys; this change completes the authorization path and the corresponding regressions; earlier automated passes are not treated as historical verification of Full Access.

## Draft Full-Access Fix (2026-10-19)

The approval card's "Full Access" reuses the CLI runtime's permission owner. An unpersisted draft applies only the in-memory permission and publishes the original authorization event; a formal session continues through the original execution/receipt transaction. The first send persists the same session with the current configuration; it does not register a task early, add a receipt backfill queue, or relax foreign keys.

After asynchronous preparation completes, authorization first waits for any session persistence that has already started, then decides the on-disk path; when no persistence is in flight, no asynchronous wait is inserted between the check and applying the draft's in-memory permission. A failed retry of the same interaction reuses the original event; it cannot re-grab the queue or overwrite a later permission choice.

The draft Composer observes only new authorizations belonging to its effective plugin session, updates the permission fields, and preserves the body text, Plan, and model. Switching the source establishes a new observation starting point; first-send promotion does not replay old authorizations. A later explicit user choice still takes precedence. The permission dropdown still configures the next Submission; it does not become an immediate change to the plugin runtime.

```mermaid
flowchart LR
    A[Approval card Full Access] --> B[Async prep & await existing persistence]
    B --> C{Persisted?}
    C -->|No| D[In-memory draft authorization]
    C -->|Yes| E[Original authorization transaction]
    D --> F[Publish the same authorization event]
    E --> F
    F --> G[Owning draft Composer syncs]
    G --> H[First send saves current permission]
```

Regressions cover real SQLite foreign keys, draft authorization/first send, persistence interleaving, event-publication failure retries, and UI identity isolation. PLM-UI-001 covers Full Access, subsequent calls, and first-send permission, with a screen recording. A real PDF retest confirmed that approvals already present before authorization keep their original lifecycle and that subsequent calls use the new permission; tool-usage write warnings are out of scope for this patch.

2026-10-28 integration constraint: sync staging `4e42f061f2`, continuing to use the unified session lifecycle owner, background retention of resource declarations, and the promoted `plugins/marketplace/plugin-management-ui-market.test.ts`. App business unit tests were retired by a repository decision, and historical counts do not represent current coverage; current acceptance uses Electron E2E, browser scenarios, and the retained CLI tests.

Verification in this round: root and CLI type checks/lint, architecture checks, and E2E fixture checks passed; 138 CLI tests, 8 shared-approval browser tests, and 6 test-evidence retirement checks passed. Electron 44.7.0 run `desktop-e2e-20261028080939958-p772-17d40b5d35bfdf55` passed in full (1/1), retaining the screen recording and key frames. The first run failed at the old flat project-selection step; after changing it, per the run screenshots, to enter the local project submenu, it passed; after the permission/SQLite fixture disabled unrelated MCP auto-connections, teardown had no unhandled errors. When the engineering affected selection picked the full suite, it was skipped per the rules and not counted as a test pass.

2026-10-19 follow-up integration: sync staging `52cd1bc1d3`'s MCP display mode handshake constraints and Full Access risk confirmation. Page creation retains both pre-handshake hiding and draft retain; Full Access requires checking the risk confirmation first, then follows the original draft authorization path. Verification passed: 106 root targeted unit tests, 77 CLI targeted unit tests, and 8 shared-approval browser regressions (390/1200px, light and dark themes); root and CLI type checks/lint, architecture checks, and fixture checks passed. After rebuilding, PLM-UI-001 passed on the first run with a screen recording, run `desktop-e2e-20261019141816996-p97481-20715c08f4641950`. The affected selection picked the full suite because of upstream configuration changes and was skipped per the rules, not counted as a pass. The promotion paths of other cases are retained.

## v3.17.2 Port (2026-10-30)

Using `hotfix/v3.17.2` at `c3bb5e783a` as the baseline, port the standalone commit `c87528891a` that was merged into staging. Only the draft entry, retention, first-send promotion, and Full Access fix defined by this spec are brought in; the hotfix's first-send settlement idempotency, navigation generation guards, and existing browser security fixes are retained, and staging's other features are not merged. Database, protocol, and plugin lifecycle constraints are unchanged. This branch's verification results are recorded separately; historical runs are not reused as pass evidence.

In this round, on macOS arm64 / Electron 44.7.0, `PLM-UI-001` passed on the first run (1/1, 0 skipped), run `desktop-e2e-20261030044614273-p5180-8d87823b0b07505c`; the screen recording and key frames are stored in `packages/desktop/.e2e-artifacts/desktop-e2e-20261030044614273-p5180-8d87823b0b07505c`. Coverage includes opening before the first turn, Full Access, zero formal tasks, the full view and workspace switching, first send with the same session/guest, and cancellation of two kinds of stale opens. 138 CLI tests and 8 shared-approval browser tests passed; root and CLI type checks/lint, architecture checks, E2E type checks, and fixture checks passed. The engineering affected selection picked no tests and was not treated as a run pass. The acceptance gaps for Windows/Linux real devices, a real phone, real model sampling, long-term background reclamation, and historical combination invalidation were not retested.

## Goals & Product Constraints

In a local desktop workspace, without sending the first chat message, the user can open a plugin MCP UI App, read resources, and call tools. A configured and ready model Provider is still required. Ordinary plugin operations do not create a chat turn, and do not register the draft early as a formal task.

| Entry or operation                                    | Target behavior                                                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft sidebar launch page, plus menu                  | Open the plugin in the owning pane's draft session                                                                                                                     |
| Plugin marketplace on the right side of a session     | Use the owning pane's effective session; drafts are allowed                                                                                                            |
| Main-navigation plugin marketplace                    | Provide "Open UI": first select a surface, then enter the target workspace's root draft and open it; even when a formal session is currently selected, enter the draft |
| Opening again from the main navigation                | Reuse the existing root draft, project selection, and unsent content; repeated clicks do not create another draft                                                      |
| Returning after switching conversations or workspaces | Within the existing retention period, reuse the original session/guest; a reclaimed page is rebuilt through the existing widgetState mechanism                         |
| The user explicitly sends the first message           | Follow the existing first-send flow and promote the same session to a formal session                                                                                   |
| The plugin explicitly requests sending a message      | Follow the existing gesture, edit-confirmation, and send rules; this can constitute the first send                                                                     |

The desktop keeps the single main pane and the sidebar full view, and right-side entries follow their owning pane. When an open request is issued, the workspace, pane, and draft generation are fixed, so asynchronous completion cannot drift to a new focus. The main-navigation entry always points to the workspace root draft. The full view changes only the layout; the same SessionPane, plugin guest, and unsent input remain unchanged.

Install, enable, configuration, and permissions keep their existing semantics. A successful install or enable in the recommendation area only refreshes state; the user still clicks "Open". Web, mobile, and remote workspaces continue to use the existing unsupported notice; this change adds no cross-app-restart recovery.

## State & Ownership

```mermaid
flowchart TD
    A[Sidebar or right-side marketplace] --> B[Capture owning pane & workspace]
    C[Main-nav marketplace] --> D[Select surface & enter root draft]
    B --> E[Existing draft prewarm coordinator]
    D --> E
    E --> F[Real CLI session ready]
    F --> G[Await existing connection task for target MCP]
    G --> H[Page manager creates & retains plugin guest]
    H --> I[Switch conversation or workspace]
    I -->|Return| H
    H --> J[Explicit first message accepted]
    J --> K[Same session promoted to formal]
    K --> L[Release original draft slot binding]
    L --> M[Next draft uses a new session]
```

| State                                                       | Sole owner                                     | Constraint                                                                      |
| ----------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| Session, MCP, tool permissions, and message admission       | CLI runtime and the existing CommandInbox      | Opening an App sends no placeholder message and creates no second message queue |
| Draft creation, generation, promotion, and release          | Existing DraftSessionPrewarmCoordinator        | Page retention only adds a reference; it does not create sessions itself        |
| Guest, instances, resource subscriptions, and page capacity | Existing window page manager                   | Unmounting a React display anchor does not destroy the page                     |
| Plugin tab ownership and display                            | The pane's effective plugin session projection | Does not change the `activeTaskId` semantics of formal tasks                    |

In a draft, `activeTaskId` remains `null`. The effective plugin session is resolved as "formal session → session in first-send result recovery → current draft prewarm binding", following the existing first-send recovery flow; no new prewarm session is created during recovery. The projection must not form a second copy of session lifecycle state.

Pages follow the existing [MCP Page Retention & Background Execution](../plugin-ui-background-execution.md) and [Plugin UI Contract](../../packages/ui/src/plugin-ui/CONTRACT.md): only a resource declaration of `backgroundRetention: true` requests background retention; undeclared pages are reclaimed under the hidden-five-minutes and capacity rules. When a window has more than four declared pages, pages inactive for thirty minutes and not busy may be reclaimed. Draft retain only retains the session; it does not exempt the guest from the existing reclamation rules; after a page is reclaimed it is rebuilt through the existing widgetState mechanism, and arbitrary unsaved memory cannot be promised indefinite retention. Explicit reload, task deletion, window close, and source/runtime invalidation follow the existing release paths, and task and page admission remain 30/64.

## Implementation Changes

### 1. Unified Open Requests & Plugin Ownership

- Reuse the workspace request-delivery pattern and carry one open request at the app layer. After the main-navigation marketplace unmounts, the target pane takes over the request; the marketplace hook that is about to unmount does not hold the subsequent creation flow.
- For multiple surfaces, select before navigating. Entering the root draft preserves the original `draftProjectId` and input, avoiding an accidental invalidation-version increment from calling the new-draft flow.
- Add an independent `pluginUiSessionId` to the sidebar visibility scope, used only by plugin tabs, launch entries, and the right-side marketplace. Ordinary tabs such as the browser and terminal continue to use the original `ownerTaskId`.
- A request is consumed only once. During opening, the original target identity is kept; after the source is revoked, the binding changes generation, or the target is discarded, a late result must not open into a new target. When navigating to a formal session, promoting on first send, or re-entering a draft, the old request is cancelled in the same workspace store state update. When switching workspaces or entering another window tab, the app layer synchronously revokes pending requests leaving the workspace at tab-activation switch time; already-open pages continue to be retained.
- An empty draft keeps the original sidebar default state; explicitly opening a plugin shows the matching tab, and returning restores the retained plugin page. While a page is still retained, hidden anchors must be synchronously unbound under the existing rules so they do not cover other sessions.

### 2. Draft Retention & First-Send Promotion

- Reuse the existing `acquire`, `waitForSession`, subscription generation, and `invalidationVersion` checks, adding only a page-held retention reference. The retention reference does not fake a display subscription and does not participate in subscription version calculation.
- While a page holds a reference, unmounting the pane only releases the display subscription and does not delete the draft session; the reference is released when the page is truly destroyed or the binding becomes invalid; during explicit reload the reference is held continuously to avoid accidental deletion in the gap.
- After the first send is accepted, promotion must atomically mark the session as formalized and release the coordinator's current draft binding and root slot mapping. It must not wait until the display subscription unmounts or page references reach zero.
- Promotion preserves the original session ID, guest, instance, and plugin context. The next draft acquisition must create a new session and must not return the promoted session again.
- With no display subscription and no page reference, the original prewarm reclamation rules apply. A prewarm configuration change with no consumers may be deferred to reconcile on return; real source/runtime invalidation is still handled immediately through the existing events.

### 3. Draft Interaction Wiring

- Approval/question modals, PluginUiSessionProvider, attachment uploads, and the Composer plugin context use the effective plugin session. Plugin availability separately checks that session's lease, snapshot identity, and runtime readiness; the rule that the chat timeline hides historical messages in draft state is unchanged.
- Plugin context is isolated by effective session, preserved when returning to the draft, and enters the first send; a new draft cannot inherit old context or attachments. A single page or MCP connection becoming invalid does not clear pending context; sending, task deletion, or draft binding invalidation clears the corresponding session.
- Continue to query the existing action scope dynamically. When a pane is inactive, Composer-dependent actions use the original unavailable feedback and must not send background plugin messages to a different current session.
- Ordinary resource reads and tool calls produce no chat turn. `ui/message`, sampling, and follow-up follow the existing capability, permission, gesture, and confirmation rules, without expanding plugin permissions.

### 4. Reusing Existing MCP Wait & Page Mechanisms

The latest baseline already provides `waitForAppConnection`, pool forwarding, and the session/connection generation checks after `uiOpenInstance` waits. This change reuses those capabilities directly, keeps the related regression tests, and adds no new MCP port or manager of the same kind.

Waiting targets only the target server's existing connection task; it does not trigger a reconnect and does not wait for other servers. Synchronous validation of an existing instance still rejects an invalid identity immediately. `mcpUiOpenInstance` is already on the concurrent request channel, so the transport queue needs no change. Resource and surface validation follow the existing bridge and protocol boundaries.

Duplicate-open merging, page admission, prepare single-flight, closing late tokens after destruction, and same-page reload all reuse the existing implementation. New sleeps, polling, or automatic retry counts must not be used to mask identity synchronization problems.

### 5. Completing Deletion & Invalidation Cleanup

V4 `deleteSession` uniformly calls `closeSessionRuntime`. The lifecycle owner first publishes the deletion and detaches the runtime instance, preventing new commands from entering a half-closed runtime; it then cancels MCP UI calls, cleans up instances and App tools, and waits for session-prefix unsubscriptions before closing the App. Release errors are aggregated and isolated by the same owner; no second cleanup path is rebuilt in the bridge.

It must not rely only on indirect invalidation when the last MCP connection lease closes: when the same connection is still held by other sessions, the deleted draft's tokens, calls, and resource subscriptions must also be revoked. A late return cannot restore an old instance, and cannot automatically replay a tool call whose result is unknown.

## Acceptance & Delivery Order

| Scenario                                                                                    | Must prove                                                                                                                       |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Cold draft opened from the sidebar, right-side marketplace, and main-navigation marketplace | A real plugin successfully reads resources and calls tools; zero chat turns, zero formal tasks                                   |
| A draft tool needs approval                                                                 | Both allow and deny return correctly; the approval is bound to the original draft                                                |
| Edit, then switch conversations/workspaces, close the visible tab, and return               | Session ID, guest identity, and unsaved content are unchanged                                                                    |
| Main-navigation marketplace unmount, repeated clicks, and multiple surfaces                 | The request is consumed once by the target pane; original input and project selection are preserved                              |
| Multiple panes, focus or workspace changes during opening                                   | The result applies only to the original target; no cross-page leakage, no focus stealing                                         |
| First send with context and attachments                                                     | The same session is accepted once and the page does not reload; the next draft then gets a new session                           |
| Slow MCP, an unrelated MCP stuck, connection failure                                        | Only the target connection is awaited; success needs no manual refresh; failure preserves the original error and reload entry    |
| Draft deletion, runtime/source generation change, reload, and late responses                | Old instances and calls are invalidated; other sessions on the shared connection remain usable                                   |
| Insufficient capacity                                                                       | Existing page reclamation and admission budgets apply; the draft side does not force-evict active or busy pages                  |
| Compatibility                                                                               | English and Chinese, light and dark themes, and desktop platforms behave consistently; Web/mobile/remote create no local sandbox |

First sync the spec and failing tests, then implement the code. Keep the existing tests for draft prewarm, marketplace unmount/switching, and recommendation entries; add unit tests for coordinator retention/promotion and shared-connection deletion cleanup, plus desktop E2E covering the entries and a real guest. Run the necessary root checks, affected unit tests, and corresponding CLI checks; maintain E2E through the repository case/spec workflow. After the necessary verification passes, commit locally; do not push or create an MR automatically.

During implementation, update the old rules in the [Plugin Market Interactions Scope](./plugin-market-interactions-scope.md) — "main navigation provides no Open UI" and "drafts have no entry" — and sync the plugin UI/CLI contracts and E2E. This document is the unified spec for this extension; after implementation, update this document's status and verification evidence rather than creating a duplicate summary.

## Review & Verification Boundaries

- The 2026-10-15 static plan review converged over two rounds and ended Ready. It mainly completed releasing the draft binding after promotion, cleaning up instances on deletion, and independent plugin ownership.
- The 2026-10-16 document check confirmed that target MCP waiting is already provided by the baseline, so the implementation scope changed to reuse; draft subscriptions already have generation protection and should also be retained.
- The existing 39 related unit tests passing is old-behavior evidence from the previous baseline, not this plan's acceptance result. At the plan stage the feature was not yet implemented and no new-behavior E2E had run; later implementation evidence is below. The unverified boundaries of the full desktop main sandbox and real model sampling remain.

## Implementation & Verification Record

- The draft coordinator gained a page retention reference; promotion immediately releases the draft slot while the page continues to hold the original session. Pane registration only projects the effective binding, and plugin entries do not change the product meaning of `activeTaskId`.
- Main-navigation requests are stored in the existing workspace store and consumed after the root pane is ready. Composer plugin context is stored per effective session within the window and cleared after the first send; permissions and attachments reuse the original command entries.
- V4 deletion first cancels UI tool calls and revokes instances and App tools, then closes the App; other sessions on a shared MCP connection remain usable.
- Root typecheck, lint, and architecture checks passed. Affected unit tests covered 324 files and 4118 tests; 62 CLI cold-recovery and MCP readiness regressions passed, and CLI typecheck and lint passed. E2E type checks and fixture static checks passed.
- macOS Electron `PLM-UI-001` passed, run `desktop-e2e-20261016160029489-p71731-393c1051e3804bad`: opening from the main navigation and sidebar marketplace before the first turn, real MCP tool allow/deny, zero chat rows, context and input preservation, closing and reopening the tab, returning across workspaces, first send reusing the same guest, and the original project enable/disable/inheritance/uninstall regressions. The case remains pending and has not been manually promoted.
- Windows/Linux real devices, cross-restart state recovery, and real model sampling were not tested in this round; cross-restart recovery is out of scope for this change.

## Implementation Review (2026-10-17)

Fable completed an independent read-only review of `254113a332`; the core path conforms to the plan; there were no P1 findings and 3 P2 findings. The following 3 items were confirmed and fixed; targeted regressions passed, and an independent re-review confirmed all of them closed.

| Priority | Finding                                                                                                                                                                                            | Fix scope                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2       | V4 deletion did not wait for session-level resource unsubscriptions; per-instance asynchronous unsubscription could race with shared pool lease release.                                           | Reuse the old close path and wait for resource unsubscriptions before closing the App; add multi-server ordering and shared-connection isolation regressions. |
| P2       | When a single MCP server became invalid, the page callback cleared all pending plugin context for the session.                                                                                     | Preserve still-valid pending context, clearing it only at the corresponding boundaries: sending, session deletion, or draft binding invalidation.             |
| P2       | Main-navigation requests checked only the configuration invalidation version; after leaving the draft or first-send promotion, an old request could remain for the next draft of the same project. | Bind request cancellation to the original draft's navigation and promotion boundaries, covering slow prewarm, leaving, and first-send races.                  |

The targeted regressions first failed on the old code and then passed after the fixes: the V4 integration test uses a two-phase unsubscription Promise to confirm that App closing waits; the page test confirms that a single source/runtime invalidation preserves two plugins' pending content; store tests cover navigation, promotion, draft re-entry, and configuration invalidation. Real Electron used a controlled RPC to pause prewarm and verified that switching to a formal session or another workspace after a main-navigation open cancels the request, and that returning to a draft of the same project does not open the old plugin again. There were also 4 P3 suggestions: catch construction exceptions from invalid retain, feedback for opening a read-only workspace, the product choice for main-navigation split-screen reset, and context reclamation for formal sessions with no page. Split-screen behavior is kept as a product decision item for now; the interaction is not changed on the basis of the review alone.

### P2 Fix Verification

- Root typecheck, lint, and architecture checks passed; affected unit tests based on `85b4830c84` covered 179 files and 2307 tests. CLI typecheck, lint, and 62 cold-recovery/MCP readiness tests passed; 3 dual-page context targeted regressions passed.
- macOS Electron `PLM-UI-001` run `desktop-e2e-20261017020217277-p10138-e212efe6fd1c84c2` passed, including the two old-request cancellation branches — switching to a historical session and switching to another workspace — plus the full original-feature regression. E2E type and fixture checks passed; the case remains pending.
- The first run stopped at the test's incorrect wait on the old `draftRuntime` field; after changing it to use the launch-page recommendation area driven by the effective plugin session, the rerun passed, and the product code was not changed for this.
- Remote freshness checks were blocked by a local Git credential read failure; the fixes were limited to the reviewed baseline, with no branch update or merge. Windows/Linux real devices and real model sampling were not retested.

- The cross-workspace cancellation case was first reproduced in run `desktop-e2e-20261017020044103-p3035-611908664f249406`: the old request was still non-empty. After the app layer subscribed to the existing tab store's navigation commit, both navigation branches passed in the final run; subscription cleanup only unsubscribes and does not cancel requests through unmount timing or timeouts.

### P2 Re-review Conclusion

On 2026-10-17, Fable completed an independent read-only re-review of `85b4830c84..b63354119e`, confirming that all 3 P2 findings are closed and finding no new P2 or deterministic bug. The deletion wait, context preservation, and navigation/promotion/cross-workspace cancellation all conform to this spec; no timeout, generation, or execution queue was added.

The following non-blocking boundaries are retained and do not expand this round's fixes:

- For a single-page draft, after the page becomes invalid and releases its retention reference and is then reclaimed, pending context for that dead session ID may remain. That content resides only in memory and is invisible; it belongs to the existing P3 context-reclamation item.
- V4 deletion releases the App event subscription only after waiting for resource unsubscriptions; during the wait, events can still be delivered to the gateway; the old close path released the event subscription earlier. No functional impact has been found; this is recorded as a static timing risk.
- CLI regressions prove the wait ordering through a real gateway and a facade spy, without executing multi-server unsubscription on a real pool/adapter; page regressions do not cover the single-page orphan path above. The Electron case is still pending and is not a CI gate. The unverified boundaries for Windows/Linux real devices and real model sampling are unchanged.

### Full Access Fix Verification

- Failing tests first reproduced the real SQLite foreign-key error and premature submission while persistence was in flight; after the fix, 35 CLI targeted tests passed (including desktop continuous and mobile replayable authorization projection recovery), and root affected tests passed across 29 files and 376 tests.
- Root and CLI type checks, lint, and architecture gates passed, retaining the original warnings. The authorization entry is registered in the existing cli-session-execution module, and Core runtime still owns permissions.
- Electron 44.7.0 PLM-UI-001 run `desktop-e2e-20261019103901369-p31239-d00a1707b0be388d` passed with a screen recording: after Full Access the tool returned, the Composer synced, and session/entry row counts were zero; a second call needed no approval, returning across workspaces and the first send preserved the permission, and the same session/guest was promoted. The case remains pending.
- The first E2E startup exited because of a fixture path error; the second completed the interaction assertions, but a missing local encoder dynamic library made the screen recording fail. Rerunning with the existing standalone encoder passed. Real PDF retest: after selecting a sample document, choosing Full Access on the check_document approval succeeded; subsequent continuous polling was allowed under yolo with no authorization gateway errors, and session, session_entry, and message row counts remained zero. Approvals accumulated before authorization are still handled one by one or cancelled on the existing timeout, not allowed in bulk.

- The independent re-review completed with no blocking items; the reviewer additionally ran 15 CLI tests and 1 UI draft-authorization test, all passing. Non-blocking boundaries: the draft projection rebuild-failure path and the persistence Promise rejection path have not been directly injection-tested; E2E approval double-clicking has a statically inferred stale risk; cross-package module registration retains the original Core implementation ownership. Windows/Linux real devices and a real phone were not tested; mobile was verified only through the replayable projection.
