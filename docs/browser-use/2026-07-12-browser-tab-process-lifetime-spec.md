# Browser Tab In-Process Default Persistent Lifecycle Spec

> Status: product lifecycle semantics confirmed; the 32 logical-tab hard cap and cross-restart recovery in
> `2026-07-31-browser-tab-residency-budget-spec.md` supersede this document's original "always live / not cross-restart / explicit-close only" boundaries.
>
> Background trajectory: in `model-io-sess_3b29b7bb-c7b3-406f-8460-5462b4ce3d3a.jsonl`, the first round's Turing Community page was implicitly retained as handoff, while the second round's Baidu page was automatically closed at `turnEnded` because a handoff already existed. That difference was not the model or user actively closing it, but a data-loss lifecycle defect caused by the old "retain only one fallback tab" policy.

## Feature/change summary

| Field              | Decision                                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change             | IAB tabs change from "turn-temporary resources, explicitly retained" to "PixCode in-process persistent resources, explicitly closed"                      |
| User-visible entry | browser-use tabs created by agent `browser.tabs.new()`; tabs the user already opened and the agent claimed                                                |
| State owner        | Electron main's `BrowserGuestManager` manages control; the residency coordinator manages the logical cap; the renderer retains tab shells                 |
| Close authority    | Model explicitly calls `tab.close()`; user manually closes; LRU auto-close beyond 32 logical tabs per window; workspace cleared; recovery orphan fallback |
| Out of scope       | Adaptive renderer budgets; persistence for unimplemented extension/CDP backends                                                                           |

## Clarification log

| Round                              | Question                                                      | User confirmation                                        | Fixed boundary                                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                                  | Should tab retention depend on the model writing lifecycle JS | No, retain all by default                                | `turnEnded` must not automatically close tabs                                                                                                                         |
| 2                                  | May tabs not listed in `finalize({ keep })` be closed         | No; without active closing they must be retained         | `keep` omission has no deletion semantics                                                                                                                             |
| 3                                  | Does "default retention" cross PixCode restarts               | Only required during the current PixCode process runtime | `closeWindow`/process exit may reclaim; no new persistent recovery                                                                                                    |
| 4 (2026-07-31, revised 2026-08-05) | Introduce cross-process tab recovery and a logical tab cap    | Introduce, revised per runtime feedback                  | Tab shells recoverable across processes; max 32 logical tabs per window, fully close the oldest safe candidate beyond the cap; snapshots 100 pages/64 MiB/500 history |

Round 4 is a new product decision superseding round 3's "no new persistent recovery"; see the residency spec for the detailed state machine.

## Boundary decisions

| Boundary                  | Decision                                                                                          | Prohibited behavior                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `tabs.new()`              | After successful creation, persistently visible and controllable by default                       | Must not close due to turn completion, exceptions, or the model omitting finalize    |
| `turnEnded`               | Cancels only that turn's pending requests; retains all tabs                                       | Must not select a "final active page" and close other tabs                           |
| `tabs.finalize({ keep })` | Applies `handoff`/`deliverable` marks only to tabs in `keep`                                      | Must not interpret absence from `keep` as close                                      |
| `markHandoff()`           | Explicitly marks cross-turn continued control; does not affect other tabs                         | Must not turn other active tabs into temporary pages                                 |
| `markDeliverable()`       | At turn end, releases that tab to the original conversation while keeping it visible              | Must not close that tab or other tabs, or publish to other conversations             |
| `closeSession`            | Cancels pending requests, releases tabs to the original conversation, keeps webviews visible      | Must not close tabs or make them claimable across conversations                      |
| `tab.close()`             | Model explicitly closes one tab                                                                   | Must not spread to other tabs in the same scope                                      |
| User closes tab           | Treated as active user closing; deletes the corresponding snapshot                                | Must not automatically recreate the closed tab                                       |
| Window/process exit       | Reclaims only live guests; retains logical tabs meeting persistence conditions                    | Must not be interpreted as the user closing tabs one by one                          |
| 33rd logical tab          | Fully closes the oldest safe candidate by LRU, deleting recovery facts and the renderer tab shell | Must not merely destroy the guest while retaining a suspended tab shell              |
| forced restore orphan     | When shell/page-state/restoreUrl are all missing, targeted-close unrecoverable orphan shells      | Must not be used for ordinary snapshot eviction; must not form a recovery/close loop |
| PixCode exit              | Reclaims live guests; recovers logical tab shells per the page-state repository                   | Must not mount all historical guests at once                                         |

## Domain scope and high-risk cross-products

The main domain is browser tool lifecycle, desktop main guest ownership, and renderer side-pane visibility. High-risk combinations:

- Multiple tabs × multiple turns: when a handoff exists, new active tabs must still be retained.
- finalize keep subset × unlisted tabs: unlisted tabs keep their original state.
- session close × agent-created/claimed user tabs: both are released rather than closed, still bound to the original session ownership.
- desktop-continuous × web-remote-replayable: IAB state remains held by the shared desktop host; delivery mode must not change close semantics.
- window/process lifecycle × session lifecycle: window close/process exit may reclaim; that rule must not be applied early to turns/sessions.
- logical tab × live guest: without triggering the cap, stable tab identity is retained by default; cross-restart lazy recovery allows guest renderer and `webContentsId` changes; cap-triggered closing deletes the logical tab as well.

## Concept map and state owners

| Concept                                            | Owner                                          | Evidence                                                                                      |
| -------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| tab guest, CDP attachment, lifecycle, scope        | `BrowserGuestManager`                          | `packages/desktop/src/main/browserView/browserGuestManager.ts`                                |
| logical tab cap, protection leases, recovery state | `BrowserTabResidencyCoordinator`               | `packages/desktop/src/main/browserView/browserTabResidencyCoordinator.ts`                     |
| tab visible webview and user close actions         | renderer side pane                             | `packages/ui/src/hooks/useAppPanels.ts`, `packages/ui/src/browser-use/UnifiedBrowserView.tsx` |
| turn/session lifecycle notifications               | PixCode agent runtime → browser control broker | `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`, `agent-runtime.ts`              |
| Model API and guidance                             | browser-use plugin API/docs/skill              | `apps/pixcode-cli/packages/browser-use-plugin`                                                |
| Process exit                                       | Electron main/window lifecycle                 | `packages/desktop/src/main/index.ts`                                                          |

## Dimensions and candidate decisions

| Case    | Initial state                 | Event                     | Expected effect                                                                | Classification                                             |
| ------- | ----------------------------- | ------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| BTL-001 | Two unmarked agent tabs       | `turnEnded`               | Both tabs remain controlled/visible                                            | accepted; old implementation is a bug-candidate            |
| BTL-002 | One handoff + one active      | `turnEnded`               | Both tabs retained, lifecycle not implicitly rewritten                         | accepted; trajectory regression main case                  |
| BTL-003 | Multiple tabs                 | `finalize({keep:[A]})`    | A applies its declared state, B keeps its original state                       | accepted; old implementation is a bug-candidate            |
| BTL-004 | agent tab + claimed user tab  | `closeSession`            | Both released as the original session's user tabs, no renderer close triggered | accepted; global unclaimed is a bug-candidate              |
| BTL-005 | Any open tab                  | Model `tab.close()`       | Only the target tab closes and leaves a tombstone                              | accepted                                                   |
| BTL-006 | Any open tab                  | User closes tab           | Webview destroyed, tab no longer controllable and not auto-rebuilt             | accepted                                                   |
| BTL-007 | Any open tabs                 | Window close/PixCode exit | Live guests reclaimed; recoverable logical tabs retained                       | accepted; 2026-07-31 new decision                          |
| BTL-008 | Previous process had tabs     | New process starts        | Tab shells recovered; current/accessed tabs lazily recover guests              | accepted; 2026-07-31 new decision supersedes old exclusion |
| BTL-009 | Creating the 33rd logical tab | residency cap evaluation  | Fully closes the oldest safe candidate per protection set and LRU              | accepted; see residency spec                               |

## Accepted assertions and evidence

| Case        | Setup / action                                | Assertions                                                                                                                                 | Evidence                                    |
| ----------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| BTL-001/002 | Send `turnEnded` after creating multiple tabs | close callback is 0; `tabs.list()` returns all tabs                                                                                        | manager unit test + response meta           |
| BTL-003     | finalize lists only some tabs                 | Unlisted tabs remain in `tabs.list()`; deliverable enters only the owner session's `user.openTabs()`                                       | manager unit test                           |
| BTL-004     | Send `closeSession` after two tab types       | close callback is 0; owner controlled list empty and user list contains all; other sessions' user lists empty                              | manager unit test                           |
| BTL-005     | Explicit `close`                              | Only the target tab's close callback received; late attach rejected                                                                        | existing manager unit test                  |
| BTL-007     | Close window/manager dispose                  | Live guests cleaned up; explicitly closed tabs do not recover                                                                              | lifecycle unit                              |
| BTL-008     | Restart                                       | stable tabId/shell retained; guest replaceable; snapshots/URLs recovered per new spec                                                      | repository + manager + Electron restart E2E |
| BTL-009     | Open the 33rd logical tab                     | The oldest safe candidate disappears simultaneously from DOM, main registry, guest, and recovery repository; restart does not resurrect it | manager + Electron 33-Tab E2E               |

## Coverage and E2E handoff

- Update BCP-044/046/047/049/052 in `docs/testing/browser-use-coverage-matrix.md`.
- turn/session lifecycle remains covered by `BrowserGuestManager` unit tests; residency additionally adds pure policy, repository, manager/UI unit tests and a real Electron 33+ tab E2E.
- The real UI E2E continues reproducing "Turing Community → turn complete → Baidu → turn complete"; without triggering the cap both original guests exist; the 33rd logical tab E2E asserts the oldest tab shell, guest, and recovery facts are all fully closed.
- Desktop continuous and phone replayable share the desktop IAB manager; this change adds no task/session state to relay/main.

## `finalize({ keep })` Semantics

`tabs.finalize({ keep })` has no semantics of cleaning up unlisted temporary tabs. This spec retains only the product semantics of "no automatic closing within the process"; released tabs must still be isolated by conversation, see `docs/browser-use/2026-07-14-browser-tab-conversation-isolation-spec.md`. The API shape stays unchanged: PixCode IAB omission has no deletion semantics. All model prompts, API semantics, implementations, and tests must declare this simultaneously, prohibiting "unlisted means cleanup" wording that induces the model to decide whether pages survive.
