# Electron 44 Upgrade Specification

## Goals and Boundaries

Upgrade desktop Electron from 41.0.3 to the exact version 44.7.0. The sole version source is
`packages/desktop/package.json`, read by development, installers, Windows Helpers, and CI.
The macOS minimum is 13.0; Windows/Linux retain existing x64/arm64 release matrices.
Agent protocols, task schemas, remote Node, compilation targets, browser hosting methods, and file-selection interactions are unchanged.
Builder, updater, Playwright, and WDIO without compatibility blockers are not upgraded simultaneously.

## 2026-10-14 Close-Out Acceptance Scope

The user asked to narrow scope. This scope supersedes the previous "close full formal-set failures item by item" approach; the original 177-file full round, CLI/root full runs, and later targeted results remain as historical evidence without requiring reruns, and fixing all failures is not an upgrade-completion condition.

| Required group              | This round's boundary                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime and dependencies    | Real 44.7.0, startup and builds, runtime preparation and version consistency                                                                                  |
| Clipboard and IPC           | Native PNG/text read/write, failure propagation, stale-instance rejection                                                                                     |
| Native modules and terminal | ABI, SQLite, bundled dependencies, and actual terminalService creation/read/write/cleanup                                                                     |
| Core session                | A single representative path covering sending, streaming output, refresh recovery, and stopping; reusing passed model/thinking isolation and Goal regressions |
| Packaging and updates       | Current production packages, 41→44 explicit installation updates, and configuration/project-file preservation                                                 |
| macOS boundaries            | 13+ target packages, 12 retaining old versions; manifest and updater floor checks                                                                             |

The post-close-out single core-session representative case passed: actual sending, streaming output, same-session and history recovery after renderer refresh, resending, and stopping all retain original assertions with retryIndex 0.

Only failures in selected paths receive evidence-based localization. Only clear Electron 44 compatibility changes or new regressions are fixed on the upgrade branch. Other shared product bugs, generic test maintenance, background telemetry, dual Hosts, unrelated pending items, and full-matrix completion become follow-up items. Completed changes and original failure evidence are retained without automatic deletion or mixing into upgrade commits.

Permission-origin and ordinary-exit-installation shared bugs keep independent fix deliveries. Ordinary-exit-installation faults in old-version senders cannot count as new 44 regressions; the upgrade branch's explicit installation and independent fix results are recorded separately. Formal certificates, notarization, real old systems, other platforms, real remotes, and old-version historical task/session recovery remain listed as unverified or release-acceptance items, without triggering local reruns for missing environments.

This round's completion conditions: selected local paths and code gates pass, discovered 44-specific blockers close, and remaining risks are explicitly listed. This conclusion represents acceptance only within the close-out scope, not verification of all platforms and product features.

## Runtime Preparation

Electron 44 no longer downloads binaries through npm postinstall but still provides `install.js` and
the `install-electron` command. Existing E2E bounded preflight is retained. Development startup and node-pty
preparation share one async runtime-preparation entry: first check the binary pointed to by official `path.txt`, run Electron's official installation script when missing,
and recheck the binary after installation exit; failures terminate directly without starting old runtimes.
No synchronous IO is added, installation states are not guessed by delays, and no second runtime version or cache identity is maintained.

Runtime installation subprocesses default to the existing `https://npmmirror.com/mirrors/electron/` mirror,
retaining caller-explicitly-set Electron mirrors; blank configurations count as unset. Mirrors inject only into installation subprocesses
without modifying parent-process environments, avoiding effects on later electron-builder helper-tool download sources.

```mermaid
sequenceDiagram
    participant Caller as dev / node-pty postinstall
    participant Prepare as runtime preparation entry
    participant Installer as Electron install.js
    Caller->>Prepare: request binary path
    alt path.txt and binary exist
        Prepare-->>Caller: return installed path
    else missing
        Prepare->>Installer: asynchronously execute the official installation script
        Installer-->>Prepare: process exits successfully
        Prepare->>Prepare: recheck path.txt and binary
        Prepare-->>Caller: return path or throw error
    end
    Caller->>Caller: start dev / execute rebuild
```

## Plugin Image Copying

Main continues owning guests and instance identities. Writes use `ClipboardItem`, PNG `Blob`, and
`await clipboard.write(...)`; owner, initId, registry, and
guest validation before and after screenshots are retained. IPC resolves only after writes complete, with write failures propagating to existing callers.
PNG uses nativeImage encoding interfaces without exposing unauthorized pixels or Electron APIs to pages.
Desktop and phone projections continue reusing original business owners, adding no remote-control states or new protocols this round.
Independent Gen UI native fixtures likewise read PNG asynchronously with `clipboard.read()`, then decode via nativeImage,
no longer calling Electron 44's removed `readImage()`. Button states, non-empty images, screenshot dimensions, and
stale-instance rejection assertions are retained; fixtures fail directly without PNGs or on decode failures.
Stale-capture fixtures first await `writeText()` completion before starting capture and release; after rejecting old requests they await
`readText()`, confirming sentinels were not overwritten. Both text APIs return Promises in Electron 44.

## Packaging, Updates, and Compatibility

- Builders explicitly configure the macOS 13.0.0 floor; Linux cache validation reads Electron versions from package.json.
- After bundling, macOS update manifests receive `minimumSystemVersion: 22.0.0` (Darwin kernel version) for existing updaters to reject macOS 12 downloads; covering `-mac.yml` / `-mac.yaml` channel manifests and `-mac-arm64` and `-mac-x64` architecture suffixes while retaining stricter system floors. CI collection into `latest.yml` must still retain that field; other platform manifests are unchanged even in the same output directory.
- `@electron/rebuild`'s transitive dependency `node-abi` pins to 4.37.0: original 4.28.0 does not recognize Electron 44, and the official new registry includes ABI 149. Existing prebuilt/rebuild decisions are retained without hardcoding force-abi.
- `electron-to-chromium` pins to 1.5.452: the original mapping table returns undefined for 44.7.0; the new table maps to real Chromium 152.0.7977.130, shared by WDIO and container prefetch.
- When exact ChromeDriver patches are unpublished for target platforms, query available patches by official `MAJOR.MINOR.BUILD`; switching to other builds is prohibited. Containers save real executable paths during networked prefetch stages, with offline runs reading those paths instead of guessing cache directories or downloading inside isolated networks. Driver caches must match Electron, Chromium, and platforms.
- Existing RunAsNode fuses are retained; desktop Agents and Windows Helper assets are rebuilt. Bytecode experiments must rebuild.
- Electron 42's macOS notifications require signing; verify development copies and formally signed packages without claiming product notifications work from unsigned failures.
- macOS development copies ad-hoc re-sign after identity writes, writing cache fingerprints only after success; format-version increments make old copies re-prepare. Only ignored development copies are handled, without re-signing source Electron or formal apps. Permission grants and notification display still need system-function acceptance.
- Electron 43's file dialogs, Linux windows, and image-color changes follow actual regressions; no directory memory or other product behaviors are added independently.
- Update manifests must express target system floors. Before formal release, verify macOS 12 is not force-updated to unrunnable versions; no new packages are released this round.
- macOS 12 old-version retention must also pass startup acceptance: startup force-updates read `/client/configs`'
  `minimalVersion`, an independent path from updaters' `minimumSystemVersion`. Release configuration must continue
  accepting retained old versions without blocking their startup by uniformly raising minimum app versions; production policy remains to be verified.
- Normal upgrades follow existing data paths without adding Chromium profile copying, isolation, or reverse format conversion.
  Directly installing old 41 packages may make IndexedDB records unreadable; the user accepted retaining this round's known
  downgrade limitation without continued specialized rework or added verification, and that decision is not stated as lossless downgrade passing.

## Container Driver Networked Preparation and Offline Operation

Use exact versions when exact drivers exist; when absent, query only official available patches with the same `MAJOR.MINOR.BUILD`.
After successful installation and file-existence confirmation, atomically save cache records distinguished by Electron version and platform. Offline runs first validate
Electron, Chromium, platforms, and files in caches, then hand real paths to WDIO. Missing or mismatched caches
fail explicitly without initiating downloads inside `--network none`.

```mermaid
sequenceDiagram
    participant Prefetch as networked prefetch
    participant Official as official driver release data
    participant Cache as version and platform cache
    participant Runner as offline WDIO
    Prefetch->>Official: verify exact Chromium driver
    alt exact patch unavailable
        Prefetch->>Official: query same MAJOR.MINOR.BUILD patches
    end
    Official-->>Prefetch: downloadable compatible driver
    Prefetch->>Prefetch: install and check the real binary
    Prefetch->>Cache: atomically publish version, platform, and actual path
    Runner->>Cache: read and verify identity and files
    Cache-->>Runner: actual path or explicit failure
    Runner->>Runner: start with path, no networked downloads
```

## Test Scenarios and Acceptance

The login-expiry occlusion special re-verification executes once at the user's explicit request. UI preparation enables only at that special entry: confirm
the "Login expired" title, click "Log in again", enter the API Key form and select the product-provided skip entry,
and execute the original case after confirming prompts and welcome pages depart. Original credential seeds, business assertions, and timeouts are retained without modifying product
login logic, deleting overlay DOM, or automatically retrying failed specs; other failures continue stopping.

```mermaid
sequenceDiagram
    participant Runner as special E2E
    participant UI as login recovery UI
    Runner->>UI: click the expiry prompt's log in again
    UI-->>Runner: welcome page
    Runner->>UI: API Key entry → skip
    UI-->>Runner: return to the original UI
    Runner->>Runner: execute original functional assertions once
```

Add regressions before implementing: cache hits without installation, installation after binary absence, installation failures, successful exits with files still missing;
builder and package version agreement, macOS floors, CI version reads; image copying awaiting async writes,
error propagation, instance invalidation during screenshots, PNG payload correctness.
Real Electron E2E follows MCP Apps host fixtures, covering guest screenshots, production IPC, native clipboard
readbacks, and old initId rejection, recorded as pending regressions without automatic CI promotion.

User-requested root/CLI full runs, desktop formal sets, and runnable integration/packaging checks executed previously. Final acceptance follows
this document's six close-out groups, retaining original results without repeating full runs. Runtime evidence records real Electron,
Node, Chromium, OS/architecture, and logs. Release items lacking environments are explicitly listed as unverified without substituting mocks or
current macOS results; when this round's selected necessary verifications fail, changes are retained without automatic commits.

## Sources

- [Electron 44.7.0](https://releases.electronjs.org/release/v44.7.0)
- [44.7.0 npm contract](https://raw.githubusercontent.com/electron/electron/v44.7.0/npm/package.json)
- [Target-version compatibility changes](https://raw.githubusercontent.com/electron/electron/v44.7.0/docs/breaking-changes.md)
- [Clipboard API](https://www.electronjs.org/docs/latest/api/clipboard)
- [Official driver matching rules](https://developer.chrome.com/docs/chromedriver/downloads/version-selection)

## Upgrade Report

Implemented 2026-10-12 on the `chore/electron-44-upgrade` branch, starting from
`c19561c367e8b5dae2829e0fa2fea10e62eb61ac`. Upgrade adaptation landed; acceptance is not yet all green
and release conditions are unmet. Necessary verifications did not pass, so the workspace is retained without automatic commits, pushes, or releases.

The user then explicitly requested an MR to `staging`, so this adaptation was committed and pushed as a Draft MR,
retaining the failures and unverified items above without indicating acceptance passed. At MR creation, `origin/staging` was 75 commits ahead of the test starting point
without modifying files involved in this upgrade; re-verification on the latest baseline remains necessary before merging.

### Evidence Obtained

- Real macOS arm64 runtime: Electron 44.7.0 / Chromium 152.0.7977.130 / Node 24.21.0 / ABI 149 / N-API 10.
- Build tools: Node 24.14.0 / pnpm 10.33.2. Root Vitest actually 4.1.4 against lock expectations of 4.1.7; CLI actually 4.1.7. No unrelated dependencies were broadly updated for this upgrade.
- Root full unit tests: 2,563 files passed, 5 files skipped; 24,290 cases passed, 48 skipped. Manifest isolation and driver-prefetch adaptations are included, with some old skipped scenarios entering execution after native-asset completion.
- Typecheck passed; lint 0 errors with 208 warnings; architecture gates 0 violations with 37 architecture self-tests passing; project and CLI session schema baseline validations passed.
- Targeted format checks for this round's code and specifications passed; whole-repository multi-file formatting failed, reproducing in unmodified files and original vendor mirrors. Original vendor mirror formatting is retained without rewriting the whole repository.
- Real Electron Node mode: PTY output and exited normally; sharp, node:sqlite, and CUA native modules loaded successfully. Native rebuilds completed.
- Real MCP Apps fixtures: guest screenshots asynchronously written through production IPC, native PNG readbacks, Retina dimensions, and old-instance rejection passed; storage write/read/empty passed.
- macOS development-copy strict/deep signature validation passed; real notification display was not accepted.
- Local directory-package integrity checks passed, with Node mode confirming installer runtimes at 44.7.0 and Info.plist minimums at 13.0.
- Local bundle paths generated DMG, ZIP, and blockmaps; runtime dependency validation and ZIP 254.6 MiB size audits passed; actual `latest-mac.yml` floors are Darwin 22.0.0. Test build outputs and local ad-hoc Helpers were reused; this does not represent formal production builds, certificate signing, notarization, or auto-update acceptance.

- Independent current-source copies' production compilation passed with renderer test bridges off; after standard runtime staging, complete DMG/ZIP/blockmaps and runtime and native-resource validations passed, ZIP 251.0 MiB. Formal signing and notarization were not accepted.
- Production outputs' Electron Node 24.21.0 executed the bundled Agent 0.16.9's `--version` / `--help` successfully. This proves entry loading only, not session-function acceptance.
- Linux native supplementary fixtures output PNG readback and stale-instance rejection PASS in offline ordinary-user virtual displays; storage write stages then timed out. Complete fixture passes are not claimed.

### Failures in Complete Testing

- CLI full runs executed all 36 tasks with serial package tasks, continue=always, and force: 33 passed, 3 failed.
  bootstrap had 2 Skills cases affected by local user-skill frontmatter errors and 1 large-message gateway case timeout;
  cli's SEA resource assertions found Windows Android settings scripts disagreeing with expectations; dynamic-workflow-runtime's
  provider-stop cancellation-list assertions failed while single-file reruns passed, retaining full-round failure records. Those CLI files were unmodified this round;
  without same-environment original-version full baselines, not all are claimed as pre-existing problems.
- The first desktop default full selection chose 194 file tasks including some pending; shared-precondition failures stopped it for diagnosis. Original HEAD / Electron 41's 2 comparison items also failed on workspace preconditions without entering target assertions and cannot exclude all 44 regressions. Isolated shards then executed the complete formal set, 88 + 89 = 177 file tasks; finally all 177 files executed with 32 passing and 145 failing; of 367 cases, 147 passed, 219 failed, 1 skipped. 106 were Skip/skip-button unclickable; the rest involved workspace preconditions, model/thinking depth, and settings entries with attribution incomplete, not claimed as all historical problems.
- Linux default container tests first hit TLS connection interruptions downloading Electron 44 compilation headers; after cache schemes completed native rebuilds, exact-driver-patch-missing 404s were fixed. Final local derived images executed all 5 files with replay-isolated networking: 2 passed, 3 failed; of 7 cases, 4 passed, 3 failed. Failures were workspace preconditions and high thinking-depth switching, with standard networked images still needing CI acceptance.
- conversation/plugins special container entries both exited 2 for empty existing admission lists without executing cases or bypassing admission rules.

### 2026-10-14 Login-Precondition Re-verification

Real Electron 44 reran the AskUserQuestion keyboard-navigation case, with window recordings confirming login-expiry dialogs
covered career onboarding and cases failing before Skip. Deleting fake shared JWTs was insufficient to isolate account requests; fake OAuth
access tokens could still be used by request chains and trigger logout broadcasts. That case needs only Personal Provider replay,
so test startup should seed no account identities; authentication specials retain original fixtures and product expiry protection is unchanged.
This evidence confirms only that representative case's blocker, without judging all 106 old full-round items' causes from it.

After fixture-startup fixes, login dialogs no longer blocked, but default `high` mismatched current replay models' Option Specs declaring only `disabled`.
Re-verifying with `E2E_PROVIDER_THOUGHT_LEVEL=disabled` retained all
keyboard-interaction assertions, with formal cases passing completely (1/1); default-tier mismatch remains a follow-up test-configuration check item.
Regression unit tests failed first then passed; final affected Vitest 97 items and Node tests 14 items passed, with root and E2E
type checks, lint, architecture, and changed-format checks passing. Type checks rewrite `out/host`, so E2E should rebuild afterward
without reusing overwritten bundles. Old full-round results and other-platform unverified items remain retained.

### 2026-10-14 Latest-Baseline Re-verification Progress

The business baseline is `48a849153f865eddc7fb7da55e07151a855f26cc`, with production-package verification sourced from
`b1fdac4d1224181a8bdc97a8fc7dc3799d0fb3b3`. Remote upgrade commits and local upgrade
commits were later confirmed to share patch-ids, with standard merge `b11398e5e4` reconciling history only and commit trees identical to pre-merge.
Old backups are retained, and pushes need no forced history rewriting.

- Current root lockfile and actual Vitest are both 4.1.4; CLI is 4.1.7. The earlier report's root-version-mismatch claim does not apply to the current baseline.
- Static manifests contain 536 desktop specs: 181 formal, 355 pending; default entries select 177 formal files, with 3 additional SSH files and upstream smoke needing explicit environments. Static declarations total 1,131 with 4 explicit skips; parameterized run counts follow final execution results, and pending items do not auto-promote.
- After fixing replay seeds' tier declarations, keyboard-navigation cases passed completely under default high. Upstream smoke explicit replay passed completely, retaining request, thinking-tier, reply, and usage assertions; recorded responses were unmodified and do not represent real provider-network acceptance.
- First latest-baseline root full run: 2,612 files passed, 3 failed, 5 skipped; 25,158 cases passed, 3 failed, 48 skipped. Failures were WSL test temporary-path conventions, filename case-rename cache duplication, and UI-test one-time mock residue. Targeted fixes are rerunning full suites; single-item passes cannot substitute whole-round results.
- Native file-watching special re-verification: 27 passed, 1 skipped; the UI test whole file passed 42. Final root and E2E type checks passed. Root lint 0 errors with 209 warnings; CLI lint 0 errors with 69 warnings.
- Latest-baseline first CLI full run succeeded 33/36 tasks. Test isolation, HTTP security-validation trigger timing, and Browser old MCP artifact cleanup obtained targeted regression evidence; external plugin-marketplace imports and whole-round retry/timeout issues continue re-verifying without claiming all are historical problems.
- Subsequent CLI execution covered all 36 tasks with 35 succeeding and only bootstrap failing (46 cases, mainly 5-second timeouts plus counting and cleanup errors). After remaining full-round tests and builds, that package's 229 files were completely re-verified with a single worker: 3,014 passed, 1 failed, 12 skipped, retaining original time limits and assertions. The remaining failure was a real GitHub archive download `fetch failed`, retaining original failures and external-network unverified items; the whole round's 46 failures cannot simply be deleted or claimed as an original all-green execution. CLI type checks passed 30/30 tasks, lint 0 errors with 69 warnings.
- Host configuration caching and listening registered as the `host-subagent-runtime` managed module. Only existing caches and scopes moved, with management services consuming original entries without added RPC or owner changes; gates 0 violations, architecture self-tests 37 passing, without added budgets, baselines, or exemptions. Case renames deduplicate by real directory entries while retaining two real files on case-sensitive filesystems; empty-cache same-batch events and case-sensitivity regressions were added.
- Same-business-baseline Electron 41 comparisons completed two items: scheduled-task create/edit/pause/resume/delete and upstream Provider explicit-request replay each passed 1/1; Electron 44's corresponding items also passed completely. Electron 41 source verified file-by-file to the business baseline above with independent dependency installation, actually running 41.0.3 / Chromium 146 / ABI 145; both sides used identical test-precondition fixes and cannot extrapolate to all-function comparison passes.
- The final root unit-test four groups all completed, covering 2,622 unique files consistent with formal entry manifests without omissions or duplication: 25,172 passed, 0 failed, 48 skipped. The first group's server update-rollback tests once inferred operation completion with fixed waits, still holding lifecycle locks at cleanup; after observing original update Promises and asserting old-version restoration, the whole file and first group reran passing without product-implementation changes. Gen UI native notifications passed 3/3 in group four, but an earlier timeout's root cause is unconfirmed and this pass does not erase original evidence.
- Current business baselines' real MCP Apps storage fixtures re-verified passing write/read/empty stages, including production screenshot IPC, async clipboard, native PNG readbacks, Retina dimensions, and stale-init rejection. Each stage's 40 page switches and storage read/write/cleanup assertions are retained; results represent macOS arm64 only.
- Dual-Host pending cases were first blocked by fake OAuth expiry dialogs; after credential isolation, undeclared low tiers required by cases and new windows still assuming automatic old-directory binding were found. Special tiers and real request parameters were added, explicitly creating drafts through project UI with original assertions retained. Current failures occur at third-Host first sends, with UI still drafts while logs show creation and subscription; Electron 41 at the same business baseline reproduced the identical `E2E_SHP_B_SEED` failure point, with the second item also stopping at shared preconditions. That point does not appear only in Electron 44, but its root cause remains unconfirmed without changing pending states or CI admission.
- Dual-Host independent detail re-verification confirmed `SEND_FAILED` details as "draft session switched, please resend" with original input retained. This corresponds to existing prewarm bindings' stale-generation protection, without modifying product guards or adding send retries; trigger timing needs further localization. The current formal desktop default set is re-verifying with new builds through official dual-shard entries; when the user requested stopping, 100 files had completed with 14 passing and 86 failing, plus 77 incomplete. That round remains stopped, and old 177-file results cannot substitute this round's conclusions.

- Login-expiry occlusion specials re-verified only 57 affected formal files, each executed once: 19 passed, 38 failed; of 150 actual cases, 46 passed, 104 failed, 0 skipped. 56 files completed expiry-prompt confirmation and API Key skipping through real UI; 1 additional file never entered the UI for ChromeDriver connection failure. Remaining failures classify by file as workspace preparation 24, permission-mode preparation 4, other assertions 9, driver startup 1, with 5 files never entering business cases. Original spec files, assertions, and timeouts are unchanged without omissions, duplication, or failed-case reruns; login-prompt occlusion Skip errors did not recur, without claiming remaining failures are all Electron 44 regressions. Special preparation tests passed 13/13, with root and E2E types, lint, and architecture checks passing. Other stopped tasks were not resumed.

The user confirmed no additional Windows/Linux, real SSH/WSL, or provider test environments, retaining related items unverified.
The user further confirmed this round's scope as the upgrade acceptance matrix, all 177 formal desktop files, and this change's related pending items;
the remaining 355 pending items retain only manifest background without requiring full execution or promotion.
WSL update-wizard local synthetic replay executed 12 items on current Electron 44, with 11 passing and 1 failing.
Failure videos showed update buttons, but cases still sought old English `Update server` while current copy is
`Update remote device`. Button-locator synchronization retains auto-update once, explicit re-update, same Profile,
`force:false`, and actual user-reconnection assertions. Post-synchronization complete-file re-verification passed 12/12,
with Electron 41's original locator also failing at the same point and all 12 passing after new locators. Real WSL installation remains unverified.
V4 preview-card files in both versions pass the first item and fail second-item preparation: after first sends, current tasks use independent
managed working directories while generic shell preparation still waits for old `PixCodeProject`. V4 preparation confirms current
main panes per existing workflows before new-task UI and original Provider preparation; fixed directories are verified by concrete cases' strict path assertions
without relaxing `waitForWorkspaceApp`. Verification first occurs in independent comparison copies without modifying shared helpers during formal full runs.
Independent runs also found that after Providers seed correctly, generic preparation still waits first for the same old directory; fixing only
main-pane preparation is therefore insufficient for the second item. Valid Provider seeds should reuse original preferences and real model selections;
missing, disabled, API-Key-mismatched, or target-model-lacking cases still follow original preparation and configuration UI without direct skipping.
Browser empty states, file URLs, permissions, viewports, tab lifecycles, monthly/yearly scheduled forms, and default keyboard focus were checked as
depending only on local replay. Their unrelated fake OAuth pops login-expiry prompts in both versions; only those clearly
anonymous scenarios' credential seeds synchronize, with account, login, and authentication specials retaining original preconditions and assertions.

```mermaid
flowchart LR
  A[Previous task and managed directory] --> B[Confirm current main pane]
  B --> C[Real new-task UI]
  C --> D[Draft and Provider ready]
  D --> E[This item's feature and directory assertions]
```

Subsequent close-out follows "do not change existing product features": Subagent case-cache and module moves and Browser plugin old
build-artifact cleanup move out of the upgrade branch, saved as independent follow-up fixes. Post-restoration affected unit tests passed 77 with
1 skipped; latest test-preparation regressions passed 40/40, with type, Lint, and architecture checks passing.
Thinking-parameter specials' three real desktop files all passed: model-state isolation, thinking-depth isolation, and Goal pause/resume.
Original failure captures actually used configured provider protocols, but seeds' parameter maps were empty; only those specials seed real thinking parameters,
retaining strict final-request-body assertions while other cases keep original parameter seeds.

macOS acceptance boundaries are confirmed: 13 and above upgrade, 12 retains old versions. Update-manifest, platform package-selection, and builder
floor unit tests passed 34 items. Using the locked real updater with simulated kernel versions: Darwin 21.6
offers no updates with zero downloads; 22.0, 22.6, and 23.0 can update. Custom Providers retain manifest fields.
These results do not substitute real macOS 12, release-service field pass-through, or signed-update acceptance.

The latest full round keeps one code snapshot, with two isolated shards totaling 177 unique formal files without omissions or duplication
and no automatic retries. Real login recovery executes only for 57 evidenced files, with authentication and plan cases retaining original preconditions.
New failure recordings show Feishu bot runtime errors and workflow hubs also occluded by expiry dialogs, retained separately for handling.
Browser-permission native comparisons confirm this machine has no camera: 41/44 both return NotFoundError without entering request handlers;
with only simulated cameras provided, both versions enter real permission handlers and return NotAllowedError after rejection.
Simulated devices are not automatic authorization; that test-preparation fix and real UI re-verification remain incomplete.
Permission specials provide simulated cameras only to `browser-permission-prompt.test.ts` workers, adding no media parameters to other
workers or enabling simulated permission confirmation. Pages return immediately after starting getUserMedia,
with real confirmation bars' allow/reject operations completing requests; default rejection, re-asking, and persistent authorization remain strictly verified.

The formal set's same-snapshot full round completed: 177 unique files, 70 passed, 107 failed; cases 378 passed, 193 failed, 2 skipped. These are original full-round results, not 107 product regressions. Failures still need item-by-item distinction among test preconditions, business-baseline problems, and upgrade effects; later targeted results list separately without overwriting original records. The running-guide file's reporter carries retries notes without observed duplicate workers and is not counted as a successful rerun for now.

A previous verification snapshot's root full run covered 2,626 unique files without omissions, duplication, or unexpected files: 25,204 passed, 0 failed, 48 skipped. Later added clipboard, media-device, background-row, workflow-canary, and visible-node fixture regressions totaling 25 items passed and are recorded separately without joining the previous full-run statistics. Generic test changes are isolated, and those statistics do not represent the final upgrade branch re-executing full runs.
Gen UI real Electron 44 complete fixtures passed, including PNG copying, cropping, old-capture rejection, async text clipboard, themes, and history mounting.
Background-control misjudgments came from ancestor `display: contents` lacking boxes; Electron 41 runtimes also reproduced them. Test visibility judgments were fixed with business assertions and deadlines unchanged; previous failures and 14 incomplete targeted verifications completed with 5 passing and 9 failing, retaining Bash markers, completion notifications, and other remaining failures without claiming whole-file passes from them.

Post-permission-authorization query-denied root causes were request/check origin-key mismatches, reproduced in both versions. As confirmed, product fixes committed on independent branch `fix/browser-permission-origin-normalization` at `f166dfcbac`, unmerged into the upgrade branch. That branch completed module admission, 95 affected unit tests, type/Lint/architecture checks, and Electron 41 real confirmation-bar regressions; 41/44 real permission-policy probes both verified allows as granted and rejections as denied. 44 UI comparisons initially failed startup because test drivers still selected 41-corresponding ChromeDrivers; after fixing independent comparison runners' version selection, real Electron 44's same confirmation-bar regressions also passed, retaining original startup-failure records.

Source `b1fdac4d12`'s independent production compilation and macOS arm64 directory-package assembly passed with renderer test bridges off. The final upgrade branch's product source, dependencies, and build configuration are identical to that source, with later changes involving only tests, documentation, and history reconciliation. Installers confirm Electron 44.7.0 / Node 24.21.0 / ABI 149 with minimum macOS 13.0; sharp, koffi, and SQLite under actual product dependency paths, plus native PTY creation, read/write, and cleanup after existing terminalService initialization, passed. Probes directly calling node-pty bypassing product initialization once failed, retaining original results; successful evidence comes from actual terminalService. Staged Helpers and update tests use local ad-hoc signatures, not representing formal certificates or notarization passes.

Real Squirrel.Mac/ShipIt with isolated bundle identities and data directories completed 41→44 explicit installation updates, retaining languages, terminal preferences, and project-file contents. Ordinary-exit installation reproduced final exits preemptively terminating installations in old 41; as confirmed, independent branch `fix/update-install-quit-ownership` committed `ead2ec926e`, preserving the upgrade branch's product scope. 89 related unit tests and type/Lint/architecture checks passed; after the same entry's minimal fix covered 41 and 44 senders, 41→44 and 44→44 ordinary-exit installations and the data preservation above all passed. Actual installed-41 baselines and business-baseline Main reproductions are retained separately; Main overlays and complete app source identities record separately. The upgrade branch itself does not yet contain that fix and cannot directly count ordinary-exit installation as passing.

Workflow-hub final complete files passed 10/10 with retryIndex all 0. Chinese-language preconditions, currently visible pages, and numeric-input values were fixed; native menus reuse currently visible nodes excluding closed-side-panel retained DOM. After real mice move out and back in, runtime hover is true with Stop opacity 1; window focus is confirmed normal without substituting focus-within for hover. Previous 4/6, 8/2, and diagnostic failures are retained without overwriting formal full-round records.

Pending items outside the close-out scope, remaining Electron 41 comparisons, and other-platform acceptance remain follow-up items; real historical session/task recovery, formal update services, and isolated downgrades remain unverified.

### Final Branch and Code Gates

Generic test maintenance across 35 tracked files and 14 new files is preserved byte-for-byte by SHA-256 in independent branch
`test/electron44-validation-followups`' workspace. Generic login-credential fixes were also withdrawn from the upgrade branch,
retaining original commit history and supplementary results. The upgrade branch adds only Gen UI fixtures' Electron 44 async
clipboard adaptation, 5 regression tests, and existing specification/plan updates; it contains neither independent product fix above.

Final type checks, Lint (0 errors, 209 existing warnings), and architecture gates passed. Direct compatibility-scope
12 unit-test files totaling 149 items passed, including baseline-restored credential-fixture tests. Official affected selection
covers the whole root suite for dependency changes and skips full runs per contract; successful exits do not indicate full execution or passes.
Gen UI native complete-fixture and core-session 1/1 run results are reused; core sessions use isolated test-preparation
fixes without claiming the final branch's default 177-file entry is all green. This round's local compatibility adaptation is complete, with release still
constrained by the unverified items below.

### Release Acceptance Requirements

Merge and release conditions require closing upgrade-related failures and completing necessary acceptance. Before release, Windows x64/arm64, Linux
release targets, and macOS x64 installation and core-operation acceptance remain necessary; production packages' formal certificate signing, notarization, real notifications and Helper
identities, macOS 12 update-service blocking, real remotes/phones, light/dark themes, and internationalization.
IndexedDB downgrade limitations retain the scope confirmed below without becoming this round's new rework or special-verification items.
Current-platform results or mocks do not prove other platforms usable, and unmeasured performance gains are not claimed.

Background file-barrier paths' final supplementary verification: 9 targeted regressions with 8 passing and 1 failing. Mixed subtasks completed main flows, with telemetry assertions receiving 3 completions, 2 from old sessions and 1 from the current session; per close-out scope, continued fixes to that generic case stop without counting it as a confirmed Electron 44 product regression.

## 2026-10-15 Review Issues and Remaining Verification

The Gen UI old clipboard API historical CR targeted `c3ba3e7271`, with fixes committed and pushed in `0da54aa1e3`.
Latest review explicitly confirms that item fixed. This round created an isolated verification workspace from that commit,
with 8 clipboard unit tests passing; complete Gen UI native fixtures passed again on real Electron 44.7.0,
covering inline/preview image copying, repeated copying, PNG cropping, stale-instance rejection, async text,
themes, reload, and history mounting. Fixed product code was not modified repeatedly.

New workspaces first installed dependencies offline skipping installation scripts, with first renderer builds failing for ungenerated CUA `dist`.
After executing `pnpm build:cua` per existing preparation entries, renderer builds and complete native fixtures passed.
Preparation-failure records are retained without counting them as Electron regressions.

### Formal Signing and Update Services

- On isolated copies of verified production packages, Developer ID Application certificate signing, hardened runtime,
  and `codesign --verify --deep --strict` passed; post-signing `app.asar` hashes matched source packages, with
  Node entries reporting Electron 44.7.0 / Node 24.21.0 / ABI 149. This is local signing smoke,
  not substituting formal CI artifacts, notarization, Gatekeeper, real notifications, or Helper permission acceptance.
- Notarization-required `APPLE_ID`, `APPLE_PASSWORD`, and `APPLE_TEAM_ID` are unconfigured, and no notarization was submitted this round.
- Querying stable/preview channels with the real release platform value `darwin-aarch64` both received valid YAML at current
  version 3.15.3 without `minimumSystemVersion`. Anonymous startup-configuration requests succeeded without issuing
  minimum-version requirements. No current 44 release manifests exist yet, so future floor pass-through or macOS 12
  force-update protection cannot be proven passed from this; business-error records from initially using wrong platform values are retained separately.

### Existing Data and Isolated Fallback

Task indexes and CLI session databases actually generated by Electron 41 isolated product tests, after consistency backups,
were read-only checked with real Electron Node runtimes across 41→44→41. 18 tasks, 25 sessions,
124 messages, 228 parts, and other tables' row-content hashes agreed, with SQLite integrity_check passing.
This evidence covers database read compatibility, not complete product-UI historical-task recovery.

In real Chromium profile synthetic-data verification, localStorage, IndexedDB, and cookies written by 41
were all readable in 44. Directly reopening that profile with 41 made IndexedDB logs report unknown schema,
then delete and rebuild databases with original records unreadable; localStorage and cookies remained readable. That failure is retained without
claiming shared upgraded profiles downgrade safely. Another path backed up profiles before first 44 launches and restored
those backups at fallback, with 41 reading all three storage classes passing.

```mermaid
flowchart LR
    A[41 isolated profile] --> B[Back up before first 44 run]
    B --> C[44 reads original storage]
    C --> D[41 directly reuses the new profile]
    D --> E[IndexedDB unknown schema and rebuild]
    B --> F[Restore pre-upgrade backup at fallback]
    F --> G[41 reads all three storage classes passing]
```

### Confirmed IndexedDB Downgrade Limitations

On 2026-10-15, the user confirmed dedicated business fallback packages retaining 44 kernels cannot be made and considered profile-copying
storage costs unsuitable as default schemes. Previous business-fallback-package schemes are no longer implementation or acceptance requirements.

The user assessed data-loss scenarios as relatively rare and leaves that risk unhandled this round: no backups, profile copying or isolation,
reverse format conversion, automatic cleanup, or automatic fallback are added, and no further IndexedDB special verification is appended. Coding Plan
purchase pages and reward pages are outside this special scope. Directly installing old 41 may still lose IndexedDB records updated by 44;
normal 41→44 read-pass evidence and downgrade-failure records remain retained.

This decision does not represent lossless downgrade passing or expand into business-database compatibility conclusions. macOS 13+
upgrade and macOS 12 old-version-retention release boundaries are unchanged.

### Old-Version Historical Task Production-Package UI Recovery

In isolated Developer ID-signed production packages actually running Electron 44.7.0, business-directory copies generated by Electron 41
tests and verified consistency database snapshots were used. Only test-directory paths were remapped, removing
copies' fake authentication seeds and stale process files; external networking was blocked without reading real user directories or sending new messages.
Production source, dependencies, and build configuration match verified package sources.

Old tasks appeared in lists, recovering to original sessions on real clicks with user messages and replies displayed and screenshots confirming.
After refresh, original sessions and two historical texts' DOM assertions passed; refresh screenshots captured not-yet-repainted startup pages
and do not count as post-refresh visual passes. After verification, that session's message / part contents and order matched original snapshots, with
test apps closed. These results cover one old task's recovery and refresh, not all historical migration, real provider
continuation sends, other platforms, or IndexedDB downgrades passing.

## 2026-10-19 Synchronizing the staging Baseline

The upgrade branch rebased to `f5521273b7`, following the new baseline's app version 3.16.1 with Electron still
44.7.0. Original HEAD `e0d68e8636` retains local backups. Two historical upgrade commits share patch-ids, replaying only one;
history-reconciliation merges changing no file contents are not rebuilt. Generic login-credential changes were added then withdrawn in the
old upgrade branch, with conflict handling retaining current staging helpers and tests without introducing old implementations.
At history-replay completion, the upgrade branch net patch's patch-id matched pre-rebase across 32 files.

New-baseline verification found two test adaptations: Main newly added load-end listeners, with image-copy unit-test mocks lacking
WebContents.on and causing three cases to fail before copy assertions; event interfaces were completed. New image-preview
pending cases still called removed readImage, failing type checks; changed to async PNG reads then decoding,
retaining SVG/PNG original dimensions, non-empty images, and keyboard-menu assertions. Neither modifies product interactions or adds formal cases.

Previous installer and runtime evidence retains original commit identities without claiming coverage of new business baselines; this round verifies no previously
built installers and runs no root unit-test or desktop E2E full suites.

Root and desktop E2E type checks, Lint (0 errors, 188 existing warnings), and explicit staging-baseline architecture
checks passed. 12-file targeted unit tests first passed 164 with 3 failing for the mock-interface absence above; after completion that
file passed 3/3. Affected selection with task-start baselines chose the whole root suite and skipped per contract without counting as full passes.
Image-copy pending actually ran 1/1 passing, retaining original SVG/PNG dimensions and keyboard assertions; first runs never entered cases for missing exact-patch
drivers, passing after explicitly using this machine's same-build 152.0.7977.82 driver without overwriting failure records.
System clipboards were saved and restored around tests. These results are new-baseline source E2E, not built-installer acceptance.
