# Browser Tab Selection, Activation, and Operation Preflight Spec

> Status: product semantics confirmed. This document supplements `2026-07-12-browser-tab-process-lifetime-spec.md`, defining consistency between "which tab models select" and "which tab users see" in multi-tab
> scenarios. Suspended tab selection and transparent recovery are additionally constrained by
> `2026-07-31-browser-tab-residency-budget-spec.md`.

## Feature/change summary

| Field                | Decision                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change               | `browser.tabs.get(id)` changes from pure object binding to "binding + activation"; foreground scopes display target tabs, background scopes record only activation states |
| Model preflight      | Each logical browser operation batch first separately returns `tabs.list()` for model observation, next JS calls then confirm targets by id/url/title and `tabs.get(id)`  |
| User-visible results | After successful get, target browser-use tabs become current side-pane active tabs and right sidebars expand                                                              |
| State owner          | main `BrowserGuestManager` holds selected tabs; renderer side panes hold foreground visible tabs                                                                          |
| Out of scope         | Repeating list for every locator/snapshot action after targets are confirmed in the same JS cell; adaptive renderer budgets                                               |

## Clarification log and fixed boundaries

| Requirement                                   | Fixed boundary                                                                                                           | Reason                                                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `tabs.get` should activate corresponding tabs | Every get sends explicit `activateTab` backend commands                                                                  | Cannot return only a Tab object inside agents while UI still displays another page                                                        |
| Multi-tab easy to mis-select                  | Models must redo list→observe results→match→get for each logical operation batch                                         | Cannot depend on previous turn/cell `globalThis.tab` or array positions; SDK-internal silent lists do not count as models having observed |
| "Each operation" granularity                  | Preflight before one logical batch starts; continuous actions after targets are confirmed in the same cell do not repeat | Retains auditable tab-selection evidence while avoiding meaningless round trips for each locator action                                   |

No remaining undefined product branches.

## Boundary decisions

| Boundary                     | Required behavior                                                                                                                                                          | Forbidden behavior                                                                                                                                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tabs.list()`                | Returns current scopes' full logical tabs (including suspended) id/url/title, with at most one `active`; `active` semantics are "which tab commands without tabId land on" | Restoring all guests for list; multiple tabs simultaneously declaring active; treating `active` as proxies for "whether UI is currently visible" (visibility takes independent `browserVisibilitySet/Get`)                                     |
| Target matching (model side) | Models first receive complete list results; prefer stable ids, otherwise match by user-given/latest-list explicit url/title                                                | With multiple tabs blindly selecting `[0]`, `at(-1)`, silently selecting within the same unobserved cell, or reusing global tabs with unknown targets (this row constrains only model disambiguation, not system fallback in the next section) |
| `tabs.get(id)`               | Validates logical ids still exist; if suspended first single-flight recovers, then notifies backends to activate, returning Tab only after success                         | Only constructing local objects without updating UI; silently creating empty pages for recovery-failed tabs                                                                                                                                    |
| Activation side effects      | Update main selected tabs, mark other same-scope tabs inactive; display/expand target views only when that scope is foreground                                             | Background conversations preempting current workspace/session UI; executing page actions after activation failures                                                                                                                             |
| Subsequent actions           | Execute with exact tabIds returned by this get                                                                                                                             | Degrading to "current default tabs" or cross-scope tabs                                                                                                                                                                                        |
| `tabs.selected()`            | Reads only current effective active without substituting for explicit user selection                                                                                       | Treating return values as model multi-tab disambiguation basis or skipping list→match→get preflight based on them                                                                                                                              |
| System effective active      | Without explicit selected, main falls back to unique active in fixed order (see next section), making `tabs.list()` `active` agree with no-tabId command landing points    | Treating that fallback as model target-selection basis; overriding existing explicit selected with fallback                                                                                                                                    |

### System Effective Active Fallback (Not Model Target Selection)

Position guessing forbidden in the above table's "Target matching (model side)" constrains only **model-side disambiguation**. It does not apply to these two places—neither has
"explicit user/model selection" available, and systems must give deterministic answers:

- `tabs.list()` `active` field calculation;
- `resolveTab()`: landing points when commands **carry no tabId at all**.

`BrowserGuestManager.effectiveActiveTabId()` order, stopping on hits:

1. `activeTabByScope` (results of explicit `tabs.get` / activation) with that tab not closed;
2. Tabs self-reporting `active` (human tabs before claim set only `tab.active` without writing `activeTabByScope`);
3. Most recent unclosed logical tabs in that scope (`logicalOwnedTabs(context).at(-1)`).

Stopping on hits means same scopes still have at most one `active=true`, and the above table's `tabs.list()` invariant is unchanged.

**Step 3 applicability premise**: scopes have neither explicit active nor tab-self-reported active. Typical states are **sessions running in background**
—renderer `isVisible = pane expanded && tab selected`, background always false, thus only reporting
`attachGuest({ active: false })`, with `activeTabByScope` and `defaultTabByScope` both empty. Consequences of not falling back then:
`tabs.list()` reports zero active, downstream addressing by `active` never obtains turn-final screenshots (see
`2026-07-15-browser-turn-final-screenshot-spec.md`); `resolveTab()` creates empty tabs from nothing, instead making
list-reported `active` disagree with actual landing points.

**Not allowed**: models must not use `active` or `tabs.selected()` to replace `list → match → get` preflight; BTA-005 /
BTA-007 multi-tab disambiguation rules do not relax because of that fallback. Fallback is "systems must give a landing point" backstops, not promises that "last tabs
are what users want".

Same-shape fallback existed in implementation before this section: `browserGuestManager.ts` visibility paths and CLI facade
`tabs.selected()` (`find(active) ?? at(-1)`) are this shape. This section solidifies it as cross-layer consistent system semantics
rather than independent temporary backstops in each place.

## Domain scope and high-risk cross-products

Main domains are browser client facades, browser command protocols, Desktop main tab registries, and renderer side panes.

- list results × user manually switching tabs: next logical operations must re-list without trusting old active.
- Multiple agent-created tabs × same URL: must disambiguate by stable ids or more known facts; position guessing forbidden.
- active tabs × collapsed side panes: explicit get should still send show/activate so users see pages about to be operated.
- background sessions/workspaces × activate events: renderers can only update owning tabs in background without preempting current active scopes.
- desktop-continuous × web-remote-replayable: commands still go through shared hosts; tab states do not sink into new layers outside relay/main.

## Concept map and state owners

| Concept                                          | owner                                                               | Evidence                                 |
| ------------------------------------------------ | ------------------------------------------------------------------- | ---------------------------------------- |
| list/get facades and Tab binding                 | `apps/pixcode-cli/packages/core/src/browser-client/facade.ts`       | command trace + core unit test           |
| command schema                                   | `packages/shared` and `apps/pixcode-cli/packages/contracts` mirrors | runtime schema parse test                |
| selected logical tab, scope, visibility callback | `BrowserGuestManager`                                               | manager unit test + response meta        |
| suspended/restoring and guest residency          | `BrowserTabResidencyCoordinator` (to be implemented)                | residency policy/repository/Electron E2E |
| side-pane active/reveal                          | `applyBrowserUseSidePaneEvent` / `useAppPanels`                     | UI state unit test                       |
| Model operation rules                            | browser-use plugin skill/docs/API semantics                         | documentation assembly test              |

## Candidate combinations

| Case    | State                                                      | Event                                                 | Expected effect                                                                                                                                                  | Classification                                    |
| ------- | ---------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| BTA-001 | In current conversations A active, B background            | `tabs.get(B)`                                         | list→activate B; B active/visible, A inactive                                                                                                                    | accepted; old implementation bug-candidate        |
| BTA-002 | Foreground scope side panes collapsed, B already selected  | `tabs.get(B)`                                         | Still sends activate/show, re-expanding B                                                                                                                        | accepted                                          |
| BTA-003 | Conversation X in background, users viewing conversation Y | X executes `tabs.get(B)`, then users switch back to X | Backends set B as X active and remember preferences; Y tasks, side panes, and active tabs unchanged; after switching back to X, display B and proactively expand | accepted                                          |
| BTA-004 | Targets closed after list                                  | `tabs.get(id)`                                        | Activation explicitly fails without returning operable Tab                                                                                                       | accepted                                          |
| BTA-005 | Multiple tabs                                              | New logical operation batches                         | First JS returns list; after model observation, second JS matches by id/url/title→get→action                                                                     | accepted                                          |
| BTA-006 | Same cell already got targets                              | Continuous snapshot/click                             | Continue using exact tabIds without forcing repeated list                                                                                                        | pruned; targets unchanged across async boundaries |
| BTA-007 | Multiple tabs cannot uniquely match                        | Preparing actions                                     | First obtain more visible facts or confirm with users without guessing positions                                                                                 | accepted                                          |
| BTA-008 | Target logical tabs suspended                              | `tabs.get(id)`                                        | Activate after recovering the same stable id; guest ids may change; failures return typed errors                                                                 | accepted; follows tab residency policies          |

## Accepted assertions and evidence

| Case        | Assertions                                                                                                                                                                                         | Evidence                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| BTA-001/002 | core command order is list→activateTab; manager selected/meta points to B; visibility callbacks receive B                                                                                          | core + desktop unit tests       |
| BTA-003     | callback/active maps act only on complete browser scopes; renderers record X preferred tabs while keeping Y foreground; after switching back to X, even if Y collapsed panes, restore and expand B | desktop manager + UI scope test |
| BTA-004     | unknown/stale ids return structured errors without producing activate callbacks                                                                                                                    | core + manager unit tests       |
| BTA-005/007 | effective documentation explicitly includes preflight and forbids position guessing                                                                                                                | browser manifest test           |

## Coverage and E2E handoff

- Update `docs/testing/browser-use-coverage-matrix.md`, adding BCP-053/054/055 activation, background scope, and preflight assertions.
- This time first mechanically prove with shared schema, core facade, Desktop manager, and UI state unit tests without adding conversation E2E.
- Later real UI E2E can open A/B pages, first display A, then execute `tabs.get(B)`, asserting B triggers and B webviews activate simultaneously.
- Add no mobile replay snapshot fields and change no workspace identity, remoteSessionId, or owner/lease routing.
