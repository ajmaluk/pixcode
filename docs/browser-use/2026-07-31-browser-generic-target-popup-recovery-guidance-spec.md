# Browser Use New URL Waiting, Generic Target Clicks, and New Tab Recovery Guidance Spec

> Status: implemented and contract validation completed
> Date: 2026-07-31
> Scope: PixCode CLI Browser Use agent guidance (Skill, bundled documentation, fallback documentation)

## 1. Background and Problems

In the same web snapshot, target book titles expose as `heading`, pages declaring no `link`:

- PixCode rewrites titles guessed `link` roles, `count()` `0` judging "title headings themselves are not links" without clicking.
- Correct practice retains snapshot-proven title/text locators clicking `h3`: page-card JavaScript click handlers receive bubbled events opening detail pages new tabs.
- But post-click source-tab URL checks only, unchanged source URLs click again, trajectories observed ultimately two identical detail tabs.

Problems therefore not underlying click capabilities but action planning/post-action observation protocols:

1. Agents must not replace snapshot real semantic roles guessed roles.
2. User intent authorizes navigation, target text unique, generic heading/text click targets.
3. Unchanged source-tab URLs prove no click failure; pages may popup/new tab navigate.
4. Each state-changing action observe first deciding retries avoiding duplicate side effects.
5. Post-action nonempty controlled lists success insufficient; judge this action expected effects source pages,
   controlled tabs, claimable user tabs.
6. Actions may open popup/new tabs source tabs no expected effects, two tab queries separate observation
   cells models may first results re-decide skipping second missing new windows.
7. New URL standard trajectories after `tab.goto(url)` explicitly
   `tab.playwright.waitForLoadState({ state: "domcontentloaded" })`, then titles, URLs, DOM; PixCode
   runtime `goto()` waits Electron navigation completion, guidance omits this step model trajectories missing explicit waits.

## 2. Goals

- PixCode JavaScript-driven cards, titles, visible text snapshot evidence, no required `<a>` / `link` role dependence.
- Unchanged source-tab URLs check agent-controlled tabs/claimable user tabs before relocating.
- Post-action expected URLs, titles, page states success bases; existing source tabs/unrelated controlled tabs
  existence no action effects.
- Actions may open new windows source tabs no expected effects, same observation cells unconditionally read
  `browser.tabs.list()`, `browser.user.openTabs()`, unified two-state returns one model decision.
- Constrain "one state-changing action one observation cycle" avoiding duplicate tab openings, submissions, purchases.
- New URL standard trajectories fixed `goto()` → explicit `waitForLoadState({ state: "domcontentloaded" })` → first page observations,
  model-visible call order stable consistent.
- Existing locator strictness, actionability, safety approval, tab claiming, multi-end delivery boundaries unchanged.

## 3. Non-Goals

- Modify no Playwright locator, Electron CDP trusted input, popup routing, tab claiming runtime implementations.
- Modify no `goto()` underlying completion conditions or existing URL/load-state wait 3000ms runtime caps; unify only
  provider-visible guidance explicit call sequences.
- Add no aggregate tab APIs; existing Node REPL cells compose two read-only queries.
- Add no protocol fields, change no `desktop-continuous` / `web-remote-replayable`.
- Add no site-specific selectors/scripts.
- Upgrade no generic clicks approval-bypass permissions.
- Add no Conversation E2E; model-provider differences/real-site changes deterministic gates unsuitable.

## 4. Impact Brief

### 4.1 Feature Summary

| Field            | Value                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent | Complete new URL explicit DOMContentLoaded waits, non-link title/card click capabilities, fix popup duplicate-click risks                                          |
| Capability       | `capability.browser-use-agent-guidance`                                                                                                                            |
| Change layer     | guidance sequencing + validation + recovery                                                                                                                        |
| Operating mode   | implementation-handoff                                                                                                                                             |
| Primary seeds    | `control-browser/SKILL.md`, Browser API manifest/included docs, `documentation.ts` fallback, Node REPL tool description, tab recovery runtime hint, contract tests |
| Out of scope     | Browser runtime, CDP, protocols, UI, remote-control sync, site specialization                                                                                      |

### 4.2 UI Surface Matrix

| User scenario                        | UI entry                          | Shared implementation                                  | Display/draft owner  | Default/inherit source                         | Validation/gating                                                                                                                                              | Commit action                                                                 | Authority/persistence                                        | Mode boundary                                                       | Must remain isolated from                                                |
| ------------------------------------ | --------------------------------- | ------------------------------------------------------ | -------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Users open unique-title detail pages | Conversation prompt → Browser Use | Browser Skill + dynamic documentation                  | Models current turns | `domSnapshot()` evidence                       | Snapshot target real types, `count() === 1`, existing safety approval                                                                                          | `locator.click()`, at most once per observation cycle                         | Browser backend/tab runtime; no persistence                  | Desktop/web remote shared agent guidance; existing delivery results | Task snapshots, relay, workspace identity                                |
| Users open new URLs                  | Conversation prompt → Browser Use | Browser Skill + API semantics + included/fallback docs | Models current turns | User/authoritative-fact URLs                   | Post-`goto()` explicit `domcontentloaded` waits then titles/URLs/DOM                                                                                           | `tab.goto(url)` → `tab.playwright.waitForLoadState(...)`                      | Browser backend/tab runtime; no persistence                  | Desktop/web remote shared agent guidance; existing delivery results | `goto()` runtime completion conditions, protocols, task snapshots, relay |
| Post-click source URLs unchanged     | Browser Use action result         | Tab list / claim APIs                                  | Models current turns | This action expected URLs, titles, page states | Actions may open new windows, same observation cells unconditionally concurrent `browser.tabs.list()`, `browser.user.openTabs()`, unified returns one judgment | Activate/claim expected-effect tabs; complete observations prohibit re-clicks | Browser backend tab ownership; no aggregate APIs/persistence | Desktop continuous/mobile replayable semantics unchanged            | Pre-operation tab selection, UI drafts, remote command queues            |

### 4.3 Shared And Divergent Behavior

| Concern               | Shared across surfaces                                                                                      | Deliberately different                                                                      | Why it matters for this change                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| UI/component          | No UI component changes                                                                                     | None                                                                                        | Problems model tool-planning layers                                      |
| Option source         | All backends real snapshots locator evidence                                                                | Backend capability sets differ                                                              | IAB observations assumed no HTML roles                                   |
| Default/inheritance   | Skill, API semantics, dynamic documentation, Node REPL tool descriptions jointly constrain defaults         | Fallback documentation minimal key rules only                                               | Injection paths fallback no split popup observations                     |
| Navigation sequencing | New URLs `goto` → `domcontentloaded` → observation                                                          | Already target-URL tabs no repeat `goto`; click navigation action expected-effect protocols | Fixed new-URL model trajectories avoiding rule expansion all actions     |
| Validation            | Snapshot real types + unique matches; post-action expected effects                                          | CSS/text/role locators URL/title/state effect evidence scenario-selected                    | heading/text legal targets; controlled-list nonempty no success evidence |
| Commit effect         | Each state change immediately observation cycles expected effects success                                   | Same-page/new-tab navigation effect evidence differs                                        | Unchanged source URLs/old controlled tabs alone judge no success/failure |
| Persistence/recovery  | Actions may open new windows source pages no expected effects, one cell controlled/claimable two tab states | Pre-operation target-tab selection list-first binding later; user tabs explicit claim       | Prevent model re-decisions between observations                          |

### 4.4 Feature Relationships

| Rank           | From                                    | Semantic edge            | To                                          | Condition                              | Why inspect it                              | Evidence                                         |
| -------------- | --------------------------------------- | ------------------------ | ------------------------------------------- | -------------------------------------- | ------------------------------------------- | ------------------------------------------------ |
| must-inspect   | `capability.browser-use-agent-guidance` | guides tool planning in  | `capability.agent-core-runtime`             | Browser Use loaded model contexts      | Skill, included docs, fallback consistency  | `documentation.ts`                               |
| evidence-only  | `capability.browser-use-agent-guidance` | covered by               | `evidence.browser-use-agent-guidance-tests` | Packaging/fallback documentation paths | Prevent guidance drift                      | `browser-manifest.test.ts`                       |
| invariant-only | `capability.browser-use-agent-guidance` | must not change delivery | `boundary.desktop-continuous`               | Desktop local realtime links           | Popup observations task recovery states no  | Existing remote-control architecture constraints |
| invariant-only | `capability.browser-use-agent-guidance` | must not change delivery | `boundary.web-remote-replayable`            | Mobile remote-control recovery links   | Shared-host/replayable boundaries no bypass | Existing remote-control architecture constraints |

### 4.5 State Owners And Commit Sinks

| State/fact                                        | Draft/display owner       | Authoritative owner                     | Commit command/service                                           | Persistence/cache      | Evidence                              |
| ------------------------------------------------- | ------------------------- | --------------------------------------- | ---------------------------------------------------------------- | ---------------------- | ------------------------------------- |
| Snapshot target roles/text                        | Models current turns      | Current page DOM snapshots              | None; locator planning only                                      | No persistence         | `domSnapshot()` contract              |
| New URL navigation DOMContentLoaded confirmations | Models current turns      | Browser backend current-tab load states | `tab.playwright.waitForLoadState({ state: "domcontentloaded" })` | No persistence         | Playwright facade + guidance contract |
| Clicks occurred                                   | Model action plans        | Browser backends                        | `locator.click()`                                                | Browser tab runtime    | Playwright facade / desktop executor  |
| Post-click new tabs                               | Model observation results | Controlled/user tab registries          | `tabs.list()` / `user.openTabs()` / `user.claimTab()`            | Existing tab ownership | Browser docs/tab claiming contract    |

### 4.6 Must-Preserve Invariants

| Invariant                                                                                          | Surfaces/modes                             | Proof needed                                                                                                                         | Evidence                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Snapshot-proven `heading` guessed `link` roles no rewrite                                          | All Browser Use backends                   | Skill, bundled documentation, fallback explicit constraints                                                                          | BCP-218 contract tests                |
| User-authorized navigation unique targets heading/text direct clicks                               | All Browser Use backends                   | Guidance explicit "real types first"                                                                                                 | BCP-218 contract tests                |
| One state-changing action observations, no pre-observation retries                                 | All side-effect actions                    | Skill/workflow/playwright documentation consistent                                                                                   | BCP-219 contract tests                |
| Post-action expected URLs, titles, page states success only, controlled-list nonempty no           | popup/new-tab                              | Guidance old source tabs/unrelated controlled tabs no effects, no expected effects claimable user tabs continue                      | BCP-219 contract tests                |
| Popup recovery two tab queries same observation cells unified returns, no inserted model decisions | popup/new-tab                              | Skill, API semantics, bundled/fallback docs, tool descriptions same atomic observation rules separate/dedicated list calls forbidden | BCP-219 contract tests                |
| Pre-operation tab selection/post-action popup observations distinct protocols                      | All tab operations                         | API/Skill former "observe then bind", latter "same-cell two states"                                                                  | BCP-219 + existing tab recovery tests |
| New URL `goto()` first page reads explicit `domcontentloaded` waits                                | All Browser Use backends                   | Skill, API semantics, included docs, Playwright docs, fallback same call order                                                       | BCP-223 contract tests                |
| Explicit waits guidance trajectories only runtime timeouts/navigation owners unchanged             | desktop-continuous / web-remote-replayable | runtime/protocol/UI no diff; documentation 3000ms caps unsupported `networkidle`                                                     | BCP-223 + diff checks                 |
| Safety approval/destructive action boundaries unchanged                                            | All modes                                  | Existing safety documentation/runtime tests pass                                                                                     | Existing Browser Use coverage         |
| Desktop/mobile delivery unchanged                                                                  | desktop-continuous / web-remote-replayable | No protocol/runtime/UI diff                                                                                                          | Diff checks + typecheck/lint          |

### 4.7 Codegraph Evidence

Current workspaces callable Codegraph tools absent; skill fallback symbol/path direct scans equivalent depth-2 static evidence.

| Seed                                                   | Query                | Direct callers / key path                                                                                                              | Depth | Interpretation                                                                   |
| ------------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------- |
| `loadBrowserDocumentation`                             | `rg` callers/callees | Browser MCP manifest → bundled docs / `FALLBACK_DOCUMENTATION`                                                                         | 2     | Dynamic/fallback documentation updates                                           |
| `locator.click`                                        | `rg` callers/callees | Core Playwright facade → desktop locator executor → CDP input                                                                          | 2     | Underlying non-link element clicks runtime changes unnecessary                   |
| `browser.tabs.list` / `browser.user.openTabs`          | docs/API/source scan | Node REPL same-cell `Promise.all` two read-only calls; ambient contexts parallel two registries; evidence `tabs.get` / `user.claimTab` | 2     | Popup recovery existing APIs runtime helpers unnecessary                         |
| `buildJsToolDescription` / `TAB_CONTEXT_RECOVERY_HINT` | `rg` callers/callees | Provider-visible Node REPL metadata/desktop stale-binding errors model recovery planning                                               | 2     | Post-action atomic observations/pre-operation stale-binding recovery distinction |
| `Tab.goto` / `PlaywrightAPI.waitForLoadState`          | `rg` callers/callees | Browser facades navigate/Playwright actions; Skill, included docs, API semantics, fallback model call order                            | 2     | Runtime capabilities provider-visible guidance order locking                     |

### 4.8 Graph Drift Candidates

| Candidate                                   | Live-code evidence                                                                                     | Missing/stale graph relation                                                                                   | Proposed follow-up                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Provider-visible Browser Use guidance seeds | `buildJsToolDescription`, API manifests, desktop stale-binding errors model tab-recovery understanding | Capability exists code seeds Skill/fallback only tool descriptions, API semantics, runtime error hints omitted | Complete same-capability code seeds no product nodes |

### 4.9 Graph Delta

| Status    | Node/edge                                                       | Semantic reason                                                                                              | Evidence                                                           | Action                                                                        |
| --------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| confirmed | `capability.browser-use-agent-guidance.codeSeeds`               | Post-action recovery semantics Skill, API manifests, fallback/tool descriptions, model-visible runtime hints | User full unification + `rg` audits                                | Add API manifest, `buildJsToolDescription`, `TAB_CONTEXT_RECOVERY_HINT` seeds |
| confirmed | `capability.browser-use-agent-guidance` label/aliases/codeSeeds | Capability new URL explicit load-state waits; Playwright documentation authoritative guidance seeds          | User new URL trajectory confirmation + provider-visible path scans | Add navigation wait aliases registering `docs/playwright.md` seeds            |
| none      | Existing agent core / evidence / delivery edges                 | No capability, owner, delivery relations                                                                     | Feature graph + full `rg` audits                                   | Retain existing edges                                                         |

### 4.10 Unresolved Questions

| Question | Candidate answers                                                                        | Scope difference                    | Owner |
| -------- | ---------------------------------------------------------------------------------------- | ----------------------------------- | ----- |
| none     | Target semantics user-confirmed; real model/site smoke subsequent nonblocking validation | Contract implementations unaffected | —     |

### 4.11 Planning Handoff

| Item             | Destination                                                    | Status     |
| ---------------- | -------------------------------------------------------------- | ---------- |
| Spec update      | This document                                                  | complete   |
| Case catalog     | Conversation E2E case catalogs unnecessary                     | not-needed |
| Coverage matrix  | `docs/testing/browser-use-coverage-matrix.md` BCP-218/219/223  | complete   |
| Decision backlog | No undecided product semantics                                 | not-needed |
| E2E handoff      | Guidance contract tests sufficient; real-model smoke non-gates | not-needed |

## 5. Behavior Specifications

### 5.1 New URL Navigation Wait Specifications

```text
verified new URL
      |
      v
tab.goto(url)
      |
      v
tab.playwright.waitForLoadState({ state: "domcontentloaded" })
      |
      v
first title / URL / domSnapshot observation
```

1. Tasks genuinely unopened new URLs execute `goto()`; already target URLs no repeat navigation.
2. Each successful `tab.goto(url)` first title, URL, DOM reads explicitly
   `await tab.playwright.waitForLoadState({ state: "domcontentloaded" })`.
3. Calls model-trajectory contracts: backend `goto()` navigation completion guidance examples omit none.
4. States unsupported `networkidle` substitutes forbidden, fixed `waitForTimeout()` observable load-state substitutes forbidden.
5. Existing routine URL/load-state wait 3000ms caps unchanged; runtime timeout semantics unmodified.

### 5.2 Locator Specifications

1. First `domSnapshot()`, locators current snapshots.
2. Snapshot-exposed real target types retained. Targets `heading`, clickability guessed `link` forbidden.
3. Users explicitly open/enter unique targets snapshot-proven headings, visible text, generic elements clicks.
4. Generic-element clicks `count() === 1`, actionability, safety approval; rules authorize no fuzzy hits/confirmation bypass.
5. DOM clicks bubble ancestor JavaScript card handlers; HTML roles click-capability prerequisites no.

### 5.3 Post-Action Observation Specifications

```text
fresh snapshot
      |
      v
snapshot-proven locator -- count === 1 --> click once
                                              |
                                              v
                                observe expected URL/title/state
                                      /                 \
                             effect present          effect absent
                                  |                       |
                            inspect/use result       can action open new tab?
                                                    /                  \
                                                  yes                  no
                                                   |                    |
                                      one observation cell:       targeted source
                                      Promise.all([               observation /
                                        browser.tabs.list(),      fresh snapshot
                                        browser.user.openTabs()
                                      ])
                                                   |
                                      return { controlledTabs,
                                               userTabs }
                                                   |
                                          one model decision
                                            /             \
                              expected effect found?       no effect
                                      |                       |
                              activate/claim/use          fresh snapshot,
                                                        choose new plan
```

- One observation cycle one state-changing action.
- Unchanged source-tab URLs "source-tab URL navigation incomplete" click failures no.
- Post-action this-action expected URLs, titles, page states; `browser.tabs.list()` nonempty, old source tabs,
  unrelated controlled tabs no action effects.
- Actions may open popup/new tabs source tabs no expected effects, same observation cells unconditionally
  `browser.tabs.list()`, `browser.user.openTabs()`; `Promise.all` recommended
  `{ controlledTabs, userTabs }` cell final results unified returns.
- Two tab states complete returns models re-decide no; controlled tabs separate returns content-based
  user-tab queries forbidden.
- Unified results models one effect judgment: expected id/url/title/state controlled/claimable tabs,
  next cells `tabs.get`/`user.claimTab` necessary.
- "Pre-operation target-tab selection" another protocol: models candidate lists next-cell target binding; rules
  post-action popup effect observations misuse forbidden.
- Observations complete repeat clicks forbidden.
- Source pages, controlled, claimable tabs no expected effects fresh snapshots new locators;
  old-evidence blind retries forbidden.

## 6. Acceptance Cases

| Case ID | Setup                                                                                      | Action                  | Assertions                                                                                                                                                                                        | Evidence layers                                                                     | E2E status |
| ------- | ------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------- |
| BCP-218 | Snapshots unique `heading`/visible text no `link` roles                                    | Plan locators           | Guidance real types retained user-authorized unique generic-target clicks guessed `link` forbidden                                                                                                | Skill + bundled docs + fallback contract                                            | not-needed |
| BCP-219 | Clicks may popup source-tab URL/state no expected effects controlled lists old source tabs | Post-action recovery    | Same observation cells unconditional unified controlled/user tabs; queries model decisions none; unified returns expected URL/title/state one judgment; observations complete re-clicks forbidden | Skill + API semantics + bundled/fallback docs + Node REPL tool description contract | not-needed |
| BCP-223 | Tasks unopened new URLs                                                                    | Create tabs `goto(url)` | Skill, API semantics, overview/workflow/playwright, fallback first page observations explicit `waitForLoadState({ state: "domcontentloaded" })`; `networkidle`/fixed sleep no                     | Core Browser guidance contract                                                      | not-needed |

## 7. Pruning Decisions

| Decision ID | Pruned combinations                      | Guard/invariant                             | Product reason                                                 | Representative coverage                    |
| ----------- | ---------------------------------------- | ------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------ |
| PRUNE-001   | Specific book-site DOM/selectors         | Rules generic snapshot evidence             | Site specialization/fragile fixtures avoid                     | BCP-218                                    |
| PRUNE-002   | Each model provider × reasoning effort   | Documentation contracts deterministic gates | Model outputs sampling differences submission gates unsuitable | BCP-218/219/223                            |
| PRUNE-003   | Desktop/mobile popup/navigation E2E each | Runtime/delivery unchanged                  | Existing tab/runtime coverage underlying capabilities          | BCP-219/223 + existing tab lifecycle tests |

## 8. Implementation Order

1. Backfill feature graphs/Browser Use coverage matrices.
2. First `browser-manifest.test.ts` failing contracts.
3. Update Skill, Playwright/workflow/overview documentation, fallback documentation.
4. Targeted tests, `pnpm typecheck`, `pnpm lint`.
5. Update document verification records submit.

## 9. Verification Records

| Verification item                                                                                                             | Result                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BCP-219 red phase                                                                                                             | API semantics/Node REPL model-visible tool descriptions same-cell dual-query assertions expected failures old guidance half tab evidence model re-decisions                                              |
| BCP-223 red phase                                                                                                             | `navigationWait` explicit `domcontentloaded` calls missing contracts expected failures old guidance new URL explicit wait call order missing                                                             |
| `pnpm exec vitest run tests/browser-manifest.test.ts tests/node-repl-tools.test.ts tests/node-repl-browser-injection.test.ts` | 3 files / 37 tests passed; Skill, API manifest, overview/workflow/playwright, effective/fallback docs, tool descriptions, existing tab registry injection compatibility                                  |
| `pnpm exec vitest run packages/desktop/test/browserGuestManager.test.ts`                                                      | 1 file / 57 tests passed; stale-binding hints pre-action recovery post-action popup observations no mixing                                                                                               |
| `pnpm --filter @pixcode/browser-use-plugin test`                                                                              | 6 files / 29 tests passed                                                                                                                                                                                |
| `@pixcode/core typecheck`                                                                                                     | Passed                                                                                                                                                                                                   |
| `@pixcode/browser-use-plugin build`                                                                                           | Passed                                                                                                                                                                                                   |
| PixCode CLI workspace typecheck                                                                                               | 23/23 tasks passed; affected core/browser-use-plugin actual execution                                                                                                                                    |
| Root repository `pnpm typecheck`                                                                                              | Passed                                                                                                                                                                                                   |
| Root repository `pnpm lint`                                                                                                   | Passed, 36 warnings, 0 errors; warnings changed files absent                                                                                                                                             |
| Feature graph YAML/edge/seed validation                                                                                       | 150 nodes, 259 edges, 217 code seeds; duplicate node/edge, dangling edges, missing code seeds none                                                                                                       |
| Browser Use contradictory-copy rescan                                                                                         | New URL provider-visible paths `goto` → `domcontentloaded` → first observations unified 3000ms caps; old "controlled list first returns", "separate observations" copy negative contract assertions only |
