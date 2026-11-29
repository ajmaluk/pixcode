# open() same-site tab reuse (reuseTab) design record

- Date: 2026-08-24
- Branch: `feat/browser-open-reuse-tab`
- Related ticket: BUA user feedback "every operation on a web page reopens a new page, and after the task ends the right built-in browser is piled with tabs"; see also ZCT-2090747918255304704 (same-theme ticket; the true causes also include two orthogonal threads: screenshot instant-failure and the settings page cutting subscriptions).

## Background and diagnosis

Tab pileup is three stacked factors, all in the monorepo tool layer, unrelated to the desktop main process:

1. `browser.open(url)` unconditionally `tabs.new()` + `goto()` (the old facade.ts implementation, originating from the old bugfix "open must create an agent-owned tab");
2. No code reuses existing tabs by URL — `selection.ts`'s `urlMatchRank` is used only to select backends, and tab reuse relies entirely on the model consciously following the `tabs.list() → get(id)` documentation flow, with no code fallback;
3. By design, tabs are not closed at task end (see `browser-use-plugin/docs/tab-cleanup-iab.md`), so the right panel only accumulates.

Note: the `navigate` command itself does not open new tabs — main's `resolveTab` (browserGuestManager.ts) already has a complete currentTab reuse chain; the problem is only in `open()` and model calling habits.

## Design (user-confirmed)

```
open(url?, { reuseTab = true } = {}):
  browser = getDefault()
  if url && reuseTab:
    tabs.list()                     // only this scope's agent-owned tabs; never mistakenly takes over user tabs
    selectTabForUrl(url, tabs):     // urlMatchRank, threshold rank <= 2 (same hostname)
                                   // rank 3 parent/child domains not reused (may be different sites, misnavigation risk)
                                   // same rank prefers active, otherwise the newest
    hit → activateTab (activate for the user to see) → goto(url) navigates in place → return
    miss / list failure → degrade to tabs.new() + goto (the reuse path never blocks the task)
  otherwise (no url / reuseTab:false) → tabs.new() + goto
```

Key trade-offs:

- **Default `reuseTab: true`**: fixing the root cause requires default reuse; default false returns to the old soft-constraint road of "relying on model consciousness".
- **Keep an explicit escape hatch**: when the model is halfway through a form and wants a same-site comparison page, default reuse would navigate the form page away — passing `reuseTab: false` or `tabs.new()` forces a parallel tab.
- **`tabs.new()` semantics unchanged**, main untouched, and no task-end reclamation (user's choice, keeping tab-cleanup-iab.md's existing design).

## Change list

| File                                                                                               | Content                                                                                                                                       |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/pixcode-cli/packages/core/src/browser-client/selection.ts`                                   | Add pure function `selectTabForUrl()` (shares `urlMatchRank` with `selectBrowserForUrl`)                                                      |
| `apps/pixcode-cli/packages/core/src/browser-client/facade.ts`                                      | `BrowserTabs.reuse(url)` (single list + activateTab); `open()` wires in with whole-path degradation                                           |
| `apps/pixcode-cli/packages/core/src/browser-client/documentation.ts`                               | Fallback documentation: `open()` taught as the default navigation entry                                                                       |
| `apps/pixcode-cli/packages/browser-use-plugin/skills/control-browser/SKILL.md`, `docs/overview.md` | Model guidance synced                                                                                                                         |
| `apps/pixcode-cli/packages/core/tests/browser-client.test.ts`                                      | Add 9 cases (TDD): exact/same-domain/parent-child-domain/no-match/list-failure degradation/no url/reuseTab:false/active-first/newest fallback |

## Verification

- Core package browser-related 36/36 green; browser-use-plugin 35/35 green; both packages' typecheck passes.
- Command sequence assertions: reuse path `[list, activateTab{tabId}, navigate{url, tabId}]`; degradation path `[list, newTab, navigate]`.
- The desktop `bundled-agents` packaging copy is not git-tracked and regenerates automatically at build time; no sync needed.

## Incidental fix: tool-contracts guard red (staging baseline)

Same branch `ea09daa8e7`: `js_reset`/`js_add_node_module_dir` metadata and permission/timeout declarations were out of sync —
`sideEffectScope` metadata said `system` while the permission side had always taken effect as `none` (unified to `none`, consistent with sibling-tool precedent); both tools lacked
`metadata.timeoutMs` (filled with `5000`, consistent with `SHORT_TIMEOUT.defaultMs`). Runtime approval and timeout behavior have zero change.
After the fix, the staging baseline's remaining known reds: `bash-run-conformance` (hardcoded developer-local absolute paths), `io-boundary`, `runtime-module-boundary` (all unrelated to this branch, untouched).

## Release

Plugin version `0.3.1 → 0.4.0` (`88249773df`), with the five version sources of truth bumped in sync per
`docs/browser-use/2026-08-14-browser-use-plugin-version-0-3-0-spec.md`.
Risk of not bumping: desktop hits the `0.3.1` stale seed, and the old SKILL.md plus the old api.json without an `open` declaration cannot ship.

## Known boundaries

- The model calling `browser.tabs.new()` directly still opens new tabs (explicit semantics, not closed off) — if pileup is still seen online, first check the source of `newTab` commands in model traces.
- Reuse matching looks only at URLs and does not perceive page state; half-filled-form scenarios rely on the model passing `reuseTab: false` (documentation already teaches this).
- The policy of not reclaiming tabs at task end is unchanged; if cap reclamation/one-click cleanup is wanted later, see point 3 of this file's "Background" and tab-cleanup-iab.md's `keep` mechanism.

## Addendum (2026-08-24): manifest hideUnknown blind spot

Discovered during documentation sync: the REPL-injected `agent.browsers` is `asRuntimeObject()`'s hideUnknown proxy (facade.ts);
`open()` not declared in the `Browsers` manifest gets hidden as **undefined** — the call SKILL.md teaches would TypeError directly.
Bare facade unit tests never reach the proxy and cannot catch this defect. Fix (`d6fe5ae7be`):

- Declare in both manifests: core's `FALLBACK_MANIFEST` and the plugin's `docs/api.json` (both must be maintained in sync);
- The old test assertion "open must be undefined" (locking the old design where open as a compatibility entry was deliberately hidden) is inverted into a visibility guard;
- New cases go through the real `asRuntimeObject()` proxy path for verification.

Lesson: **when adding a model-visible API, declare it in both manifests and test through the proxy path**; direct bare-object testing is a blind spot.
