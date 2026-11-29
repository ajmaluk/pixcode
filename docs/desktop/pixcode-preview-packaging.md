# PixCode Preview Internal Test Packages

## Feature Summary

| Field                 | Value                                                                                                                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | All-platform desktop installers with `PIXCODE_ENV=test` use the `PixCode Preview` product identity and can manually trigger production-grade build, signing, and notarization paths from MR pipelines                   |
| User-visible surfaces | Installer names, application names, system installation records, taskbar/Dock, About, CUA permission guidance                                                                                                           |
| Existing docs         | `docs/cua-permission-broker/pixcode-cua-permission-broker.md`, `docs/cua-permission-broker/cua-helper-installation.md`, `docs/desktop/auto-update-superseded-ready-package.md`                                          |
| Existing code owners  | `packages/desktop/electron-builder.config.js`, `packages/desktop/src/main/desktopRuntimeEnv.ts`, `packages/desktop/src/main/autoUpdater.ts`, `packages/services/src/cua-permission-broker/*`, `.gitlab/ci/30-build.yml` |
| Out of scope          | Independent account/task/configuration directories, independent protocol schemes, Preview auto-updates, production and Preview executing CUA input simultaneously                                                       |

## Clarification Log

| Round | Question                                                    | User answer                                                                           | Boundary fixed                                                                                                                                                                       | Follow-up needed |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 1     | Test package name                                           | `PixCode Preview`                                                                     | `PIXCODE_ENV=test` maps to the Preview product name                                                                                                                                  | no               |
| 1     | Whether data and accounts are isolated                      | Not isolated, same as production                                                      | Continue sharing `${PIXCODE_HOME:-$HOME/.pixcode}` business data                                                                                                                     | no               |
| 1     | Whether independently updated/released                      | Not independent, no auto-updates, internal only                                       | Preview does not enter stable releases, does not initialize the updater, and does not execute force-updates                                                                          | no               |
| 1     | Platform and capability scope                               | All platforms, fully usable                                                           | macOS, Windows, and Linux all generate installable Preview packages; production's existing signing capabilities continue to apply                                                    | no               |
| 2     | Whether simultaneous running with production is required    | Yes                                                                                   | OS installation identity, executable names, and Electron runtime directories must separate                                                                                           | no               |
| 2     | Whether deep link conflicts are acceptable                  | Acceptable                                                                            | Continue sharing `pixcode://`, received by the system's current default handler                                                                                                      | no               |
| 3     | Whether both apps use CUA simultaneously                    | No, only one at any moment                                                            | No cross-app CUA operation lock is added; only each side's separate usability is guaranteed                                                                                          | no               |
| 4     | How Preview is triggered                                    | A manual command at the same level as MR merge/approve                                | MR pipelines display `build:preview`; clicking starts an independent Preview child pipeline at the same commit                                                                       | no               |
| 5     | Whether Preview changes the packaging flow                  | No change; same build DAG as MR production, changing only a few environment variables | The trigger passes only `PIXCODE_PREVIEW_PIPELINE`, `PIXCODE_ENV`, and `TARGET_OUTPUT_DIR` explicitly to the child; the child resolves runner/job variables itself                   | no               |
| 6     | How manually created test pipelines isolate artifacts       | With `PIXCODE_ENV=test`, uniformly write to top-level `@electron-preview/<branch>/`   | MR, GitLab Run pipeline, Pipeline Trigger API, ordinary API pipelines, and Preview children use the same Preview root; production, tag, and `ci/*` paths are unchanged               | no               |
| 7     | Whether the Pipeline Trigger API supports platform trimming | Supported                                                                             | `CI_PIPELINE_SOURCE=trigger` enters the same workflow as web/API and consumes `PIXCODE_BUILD_PLATFORMS`; without platform variables it still defaults to all platforms automatically | no               |

## Boundary Decisions

| Boundary                | Decision                                                             | Includes                                                                                                    | Excludes / prunes                                                                      | Source                         |
| ----------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------ |
| Package type            | `PIXCODE_ENV=test` builds Preview                                    | Production optimizations, test-environment APIs, internal installers                                        | Adding a third environment value                                                       | user + current CI              |
| Display identity        | `PixCode Preview`                                                    | macOS bundle names, Windows product names, Linux desktop names, artifact names                              | Changing icons or UI brand systems                                                     | user                           |
| System identity         | Preview uses independent app ids / executables / Linux package names | Side-by-side installation and launch with production                                                        | Reusing `dev.pixcode.app`                                                              | simultaneous-run invariant     |
| Data                    | Business data continues using `~/.pixcode`                           | Tasks, configuration, credentials                                                                           | Strong-consistency guarantees for two processes modifying the same task simultaneously | user                           |
| Electron runtime data   | Per-application-name directories                                     | Chromium sessions, single-instance locks, caches                                                            | Sharing Electron `userData` with production                                            | simultaneous-run invariant     |
| Deep link               | Continue using `pixcode://`                                          | OAuth, payments, opening workspaces                                                                         | Deterministic delivery to the callback-initiating app                                  | accepted limitation            |
| Updates                 | Preview fully disabled                                               | Background polling, manual check entries, force-update gates                                                | Preview update feeds/channels                                                          | user                           |
| CUA permission subject  | Both main apps can launch Helpers with the same signing identity     | Helper launcher app-id allowlists, the same TCC authorization identity                                      | Simultaneously executing two mouse/keyboard input streams                              | user + CUA architecture        |
| CUA installation        | Preview uses the `computer-use/preview` subdirectory                 | Avoiding different App versions upgrading/downgrading each other's Helpers                                  | Isolating tasks, configuration, credentials                                            | version-safety invariant       |
| Signing                 | Preview uses production signing logic, fail-closed                   | macOS Developer ID + notarization, Windows vsigntool                                                        | Silently generating unsigned Preview without credentials                               | user                           |
| CI entry                | MR `approve-mr` stage adds an optional `build:preview` manual job    | Triggers a child pipeline at the same MR commit with fixed `PIXCODE_ENV=test`                               | Non-MR display entries, blocking normal MR production builds                           | user                           |
| CI artifacts            | Preview uses an independent shared directory                         | `@electron-preview/<branch>/`; MR/Preview children use source branches, web/API use ref names               | Overwriting `@electron/dev/...` production acceptance packages                         | artifact isolation invariant   |
| CI responsibilities     | Preview children reuse only build + notify                           | Desktop apps, all-platform installers, CUA Helpers, remote assets, Feishu artifact notifications            | test, upload/preload/publish/release                                                   | internal package boundary      |
| CI variable inheritance | `build:preview` does not inherit parent top-level default variables  | Forwards only three Preview control variables; signing credentials remap in the same-project child workflow | Forwarding `CI_PROJECT_DIR`-derived directories depending on parent runners            | GitLab variable phase boundary |

## Domain Scope

| Domain                       | Include? | Why it can change behavior                                                                                                         | Primary sources                                                                                                                        |
| ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop lifecycle/release    | yes      | Product names, app ids, single-instance, updaters, platform installation formats, and manual build entries all live in this domain | `packages/desktop/electron-builder.config.js`, `.gitlab/ci/00-workflow.yml`, `.gitlab/ci/preview-child.yml`, `.gitlab/ci/30-build.yml` |
| Permission/tool/CUA          | yes      | Preview's new app id must be accepted by the Helper under the same Team's signing requirement                                      | `docs/cua-permission-broker/pixcode-cua-permission-broker.md`                                                                          |
| Persistence                  | yes      | Business data is shared, but Electron `userData` must separate for parallel running                                                | `packages/desktop/src/main/desktopRuntimeEnv.ts`, `packages/services/src/paths.ts`                                                     |
| OAuth/deep link              | yes      | Both installers share the scheme, with the system retaining only one default handler                                               | `packages/desktop/src/main/desktopOAuthDeepLink.ts`                                                                                    |
| Conversation/mobile realtime | no       | Host/CLI protocols, workspace identity, and delivery kinds are unchanged                                                           | architecture invariant                                                                                                                 |

## High-Risk Cross-Products

| Cross-product                               | Candidate risk                                                                                                                                    | Initial handling                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Preview identity × OS installer             | Same app id/package/executable overwrites production or hits the same instance lock                                                               | Independent system identity, accepted                                                                 |
| Preview × shared business data              | Two processes modifying the same settings/tasks simultaneously may contend                                                                        | User confirmed sharing; no same-task concurrent-write promise, accepted limitation                    |
| Preview app id × CUA launcher verification  | The Helper currently accepts only `dev.pixcode.app`                                                                                               | Same-Team explicit dual app-id allowlist, accepted                                                    |
| Preview version × production Helper version | Sharing Helper paths creates upgrade/downgrade conflicts                                                                                          | Preview uses `computer-use/preview`, accepted                                                         |
| Preview × auto/force update                 | Misreading the stable feed overwrites Preview or blocks startup                                                                                   | Preview disables all updater/force-update entries, accepted                                           |
| Prod + Preview × `pixcode://`               | Callbacks may enter the other app with mismatched OAuth state                                                                                     | User accepted, ignored                                                                                |
| Preview trigger × MR production DAG         | A new manual job that blocks would prevent MRs without Preview builds from completing normally                                                    | The job stays optional; child pipelines start only after clicking, accepted                           |
| Preview child × release jobs                | Reusing the root configuration could mis-upload or overwrite the stable feed                                                                      | Children include only build/notify shards, accepted                                                   |
| Parent default variables × child runner     | `PIXCODE_CI_TMPDIR="$CI_PROJECT_DIR/.tmp"` may degenerate to `/.tmp` at the runnerless trigger stage and override child defaults at high priority | The trigger prohibits inheriting parent defaults; child jobs use their own `CI_PROJECT_DIR`, accepted |

## Concept Map

```text
PIXCODE_ENV=test
  |
  +-- MR pipeline: build:preview (optional manual)
  |     -> child pipeline: same MR ref/SHA
  |     -> @electron-preview/<source-branch>/
  |     `-- build + sign + notarize + notify only
  |
  `-- MR / Run pipeline / Trigger API / API pipeline explicitly passing test
        `-- workflow selects @electron-preview/<branch>/ at job-graph creation
  -> build identity: PixCode Preview / dev.pixcode.app.preview / pixcode-preview
  -> compiled runtime environment: test endpoints
  -> Electron runtime name: PixCode Preview
       -> appData/PixCode Preview (single-instance/session/cache isolation)
  -> business data: ${PIXCODE_HOME:-$HOME/.pixcode} (shared)
  -> updater: disabled
  -> CUA install: ~/.pixcode/computer-use/preview/PixCode Computer Use.app
       -> signed helper identity remains dev.pixcode.cua-helper
       -> trusted launcher is prod OR preview app id, same Team pin
```

```text
MR parent pipeline (same source commit)
  |
  +-- approve:merge-request [manual, blocking]
  |     `-- production build DAG -> @electron/dev/<source-branch>/
  |
  `-- build:preview [manual, optional]
        |   forwarded: PIXCODE_PREVIEW_PIPELINE / PIXCODE_ENV / TARGET_OUTPUT_DIR only
        `-- Preview child pipeline [PIXCODE_ENV=test]
              +-- resolve CI_PROJECT_DIR/cache paths in each child runner job
              +-- build:desktop:app
              +-- macOS + Computer Use Helper (sign + notarize)
              +-- Windows + Linux + remote assets
              `-- artifact notifications

Preview child excludes: tests, upload, preload, publish, release
```

```text
workflow path selection
  |
  +-- MR + PIXCODE_ENV=test      -> @electron-preview/<source-branch>/
  +-- web/api/trigger + PIXCODE_ENV=test -> @electron-preview/<ref-name>/
  +-- MR/web/api/trigger production    -> @electron/dev/<branch>/
  `-- tag / ci/*               -> existing @electron/release or @electron/ci path
```

## State Owners

| State / fact              | Authority                                    | Mirrors / caches                                    | Evidence                                       |
| ------------------------- | -------------------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Build flavor              | CI/build `PIXCODE_ENV`                       | tsup/vite defines, electron-builder config          | dry-run/config tests, artifact metadata        |
| OS application identity   | electron-builder config                      | macOS Info.plist, NSIS GUID, Linux package metadata | unpacked artifact inspection                   |
| Electron runtime identity | desktop main                                 | `app.name`, `userData`, single-instance lock        | runtime unit test, manual simultaneous launch  |
| Business data root        | services path resolver                       | settings/task/credential repos                      | path assertions, manual shared-task visibility |
| Update eligibility        | compiled `PIXCODE_ENV` in desktop main       | application menu/tray/updater state                 | unit tests, network/log absence                |
| CUA launcher trust        | signed Helper process                        | code requirement string                             | peer-verifier unit test, signed macOS smoke    |
| CUA Helper version path   | Host process env + installer resolver        | helper candidate/reaper paths                       | installer/host unit tests, filesystem path     |
| Preview trigger variables | `build:preview` job                          | child pipeline trigger variables                    | CI config assertion                            |
| Child runtime paths       | child runner jobs' `CI_PROJECT_DIR` / `$PWD` | `PIXCODE_CI_TMPDIR`, npm/electron cache paths       | runner-log paths inside checkouts, not `/.*`   |

## Dimensions

| Dimension                 | Values / equivalence classes                                        | Source                   | Include?            | Reason                                                        |
| ------------------------- | ------------------------------------------------------------------- | ------------------------ | ------------------- | ------------------------------------------------------------- |
| Product environment       | production / test                                                   | CI + shared env          | yes                 | identity, endpoint, update policy differ                      |
| Platform                  | macOS / Windows / Linux                                             | packaging targets        | yes                 | installation identity mechanics differ                        |
| Concurrent installed apps | prod only / preview only / both                                     | user boundary            | yes                 | main purpose of separate identity                             |
| CUA launcher              | prod / preview / unrelated signed app                               | security requirement     | yes                 | first two accepted, unrelated must fail                       |
| CUA use                   | one active / two active                                             | user boundary            | representative only | two active pruned by product usage assumption                 |
| Deep-link receiver        | prod / preview                                                      | OS global scheme handler | yes                 | both valid but nondeterministic                               |
| Update trigger            | startup / poll / menu / force gate                                  | updater code             | yes                 | all must be disabled in Preview                               |
| Business data             | default shared root / explicit custom root                          | services paths           | representative      | identity change must not rewrite data root                    |
| CI pipeline               | MR parent / Preview child / tag release                             | GitLab workflow          | yes                 | Preview entry and release isolation depend on pipeline source |
| Preview command           | not clicked / running / succeeded / failed                          | manual trigger           | representative      | not clicked must not block production MR DAG                  |
| Trigger variable class    | explicit Preview controls / parent defaults / child job-only values | GitLab variable phases   | yes                 | only explicit controls may cross the parent-child boundary    |

## Candidate Combinations

| Candidate ID | State                                            | Event                             | Target/surface           | Expected guard/effect                                                                            | Initial status | Notes                                                |
| ------------ | ------------------------------------------------ | --------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------ | -------------- | ---------------------------------------------------- |
| ZPREVIEW-001 | `PIXCODE_ENV=test`                               | package                           | all platforms            | Preview name and distinct install identity; optimized build                                      | accepted       | primary build case                                   |
| ZPREVIEW-002 | production                                       | package                           | all platforms            | existing PixCode identity unchanged                                                              | accepted       | regression case                                      |
| ZPREVIEW-003 | prod and Preview installed                       | launch both                       | desktop lifecycle        | both instances remain running with separate Electron data                                        | accepted       | manual smoke                                         |
| ZPREVIEW-004 | Preview running                                  | read tasks/settings/credentials   | business data            | same `~/.pixcode` repositories as production                                                     | accepted       | no data migration                                    |
| ZPREVIEW-005 | Preview packaged                                 | startup/menu/force config         | updater                  | no update check, no update UI, no force-update block                                             | accepted       | no auto update                                       |
| ZPREVIEW-006 | signed Preview                                   | start CUA                         | macOS Helper             | launcher passes Preview app-id + Team requirement                                                | accepted       | permission remains Helper-owned                      |
| ZPREVIEW-007 | signed production                                | start CUA                         | macOS Helper             | production launcher continues to pass                                                            | accepted       | regression case                                      |
| ZPREVIEW-008 | unrelated signed app                             | forge launcher pid                | macOS Helper             | fails launcher requirement                                                                       | accepted       | security negative case                               |
| ZPREVIEW-009 | different prod/Preview versions                  | use CUA sequentially              | Helper install           | separate version directories avoid replace/downgrade conflict                                    | accepted       | operational isolation only                           |
| ZPREVIEW-010 | both apps running                                | open `pixcode://`                 | OS scheme handler        | current default handler receives callback                                                        | ignored        | accepted limitation                                  |
| ZPREVIEW-011 | both apps running                                | run two CUA sessions concurrently | global mouse/keyboard    | behavior not supported                                                                           | pruned         | user states this does not occur                      |
| ZPREVIEW-014 | eligible MR pipeline                             | inspect `approve-mr` stage        | CI UI                    | optional `build:preview` manual job is present beside MR approval                                | accepted       | explicit internal entry                              |
| ZPREVIEW-015 | `build:preview` clicked                          | create child pipeline             | CI workflow              | same MR ref/SHA; force `PIXCODE_ENV=test`; distinct Preview output path                          | accepted       | no manual variables required                         |
| ZPREVIEW-016 | Preview child created                            | evaluate child jobs               | CI DAG                   | full desktop/CUA/remote build and notify; no test/Web deployment/release jobs                    | accepted       | package-only boundary                                |
| ZPREVIEW-017 | non-MR pipeline                                  | evaluate manual job rules         | CI UI                    | `build:preview` is absent                                                                        | pruned         | current request is MR-level command only             |
| ZPREVIEW-018 | MR parent has checkout-derived default paths     | click `build:preview`             | child pipeline variables | parent defaults are not inherited; child cache/temp paths resolve from the child runner checkout | accepted       | regression for `mkdir: /.tmp: Read-only file system` |
| ZPREVIEW-019 | Preview trigger stops inheriting parent defaults | build signed packages             | child workflow           | signing/notarization variables remain mapped from same-project protected variables               | accepted       | variable isolation must not weaken signing           |

## Pruning Decisions

| Decision ID  | Pruned combinations                                  | Guard/invariant                                                 | Product reason                                                    | Representative coverage                                |
| ------------ | ---------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| ZPREVIEW-P01 | Both apps executing CUA simultaneously               | Only one app uses CUA at any moment                             | No need to introduce global CUA leases and new UI state           | Verify prod/Preview can each launch the Helper         |
| ZPREVIEW-P02 | Preview independent accounts/tasks/configuration     | Business data explicitly shared                                 | Preview is only an internal test entry                            | Verify path resolution does not rewrite `PIXCODE_HOME` |
| ZPREVIEW-P03 | Preview independent scheme                           | User accepts deep-link preemption                               | Avoids changing OAuth callback configuration                      | Retain `pixcode` protocol configuration assertions     |
| ZPREVIEW-P04 | Preview update channel                               | Preview prohibits updates                                       | Internal packages are replaced by re-downloading and installing   | Assert updater, menus, and force-updates all disabled  |
| ZPREVIEW-P05 | branch/tag/web pipelines displaying Preview commands | Manual entries limited to MRs                                   | Same level as MR merge/approve is this change's explicit boundary | CI rules static assertions                             |
| ZPREVIEW-P06 | Forwarding parent cache/temp/default variables       | Triggers allow only explicit Preview controls across boundaries | Job-only runner paths must be computed by children themselves     | CI config static assertions + real child logs          |

## Questions For User

No undecided product questions currently. If both apps executing CUA simultaneously is required in the future, a new global input owner/lease design is needed, outside this change.

## Accepted Cases

| Case ID      | Setup                                                 | Action                                   | Assertions                                                                                                            | Evidence layers               | E2E status                         |
| ------------ | ----------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------- |
| ZPREVIEW-001 | `PIXCODE_ENV=test`                                    | Resolve electron-builder identity        | Preview product/app/executable/package identity correct                                                               | config                        | verified                           |
| ZPREVIEW-002 | `PIXCODE_ENV=production`                              | Resolve electron-builder identity        | All production identities unchanged                                                                                   | config                        | verified                           |
| ZPREVIEW-003 | Simulated packaged test runtime                       | Resolve desktop runtime paths            | name=`PixCode Preview`, Electron userData separated                                                                   | runtime + filesystem path     | verified                           |
| ZPREVIEW-005 | packaged test runtime                                 | Initialize the updater and build menus   | No feed requests, no update entries displayed, no force-updates executed                                              | runtime + menu + network mock | verified                           |
| ZPREVIEW-006 | Preview app id + official Team                        | Helper validates launcher                | Requirement accepts                                                                                                   | native requirement unit       | verified                           |
| ZPREVIEW-007 | production app id + official Team                     | Helper validates launcher                | Requirement accepts                                                                                                   | native requirement unit       | verified                           |
| ZPREVIEW-008 | Other app ids                                         | Helper validates launcher                | Requirement rejects                                                                                                   | native requirement unit       | verified                           |
| ZPREVIEW-009 | Preview Host env                                      | Resolve Helper paths                     | Uses `computer-use/preview`, production paths unchanged                                                               | service + filesystem path     | verified                           |
| ZPREVIEW-012 | macOS Preview CI                                      | Missing signing/notarization credentials | Build fails closed                                                                                                    | CI script test                | verified                           |
| ZPREVIEW-013 | Three-platform Preview artifacts                      | Install and launch alongside production  | Both processes coexist with basic functionality usable                                                                | manual signed artifact smoke  | missing                            |
| ZPREVIEW-014 | MRs targeting `main`/`staging`                        | Create parent pipelines                  | The `approve-mr` stage has an optional `build:preview` manual job                                                     | CI config                     | verified                           |
| ZPREVIEW-015 | MR parent pipeline                                    | Click `build:preview`                    | Child uses the same MR SHA with fixed `PIXCODE_ENV=test` and an independent Preview directory                         | CI config                     | verified                           |
| ZPREVIEW-016 | Preview child                                         | Expand includes and job rules            | Reuses all-platform build/signing/notarization/notification; excludes tests, Web deployment, and release              | CI config                     | verified                           |
| ZPREVIEW-018 | Parent default variables referencing `CI_PROJECT_DIR` | Click `build:preview`                    | Trigger sets `inherit:variables:false`; the child receives no parent-derived `/.tmp`, `/.npm-cache`, or similar paths | CI config + runner log        | verified (config); runtime pending |
| ZPREVIEW-019 | Same-project Preview child                            | Resolve workflow signing variables       | Apple signing/notarization variables still map from protected variables in the child workflow                         | CI config                     | verified                           |

## Verification Results

- `pnpm typecheck`: passed.
- `pnpm lint`: passed with 0 errors; 59 existing repository warnings remain outside this change.
- `pnpm exec vitest run packages/desktop/test/ciNodeVersionConfig.test.ts`: 1 file passed, 20 tests passed; covering Preview manual jobs, parent default-variable inheritance isolation, child workflow variables, signing variables, include boundaries, and disabled Web remote-control jobs.
- YAML syntax parse: both `.gitlab/ci/00-workflow.yml` and `.gitlab/ci/preview-child.yml` passed.
- Preview packaging baseline `pnpm test:unit:affected`: expanded to the full unit suite by the repository pre-push rule; 841 files passed, 6478 tests passed, 1 skipped.
- This manual-trigger change's `pnpm test:unit:affected`: passed; lint-staged selected the CI configuration test, 1 file / 20 tests passed.
- electron-builder schema validation: both `PIXCODE_ENV=test` and `PIXCODE_ENV=production` configurations passed; resolved Preview identity is `dev.pixcode.app.preview` / `PixCode Preview` / `pixcode-preview` / `_TEST`.
- macOS scripts: `bash -n` passed; Preview missing-signing/notarization-credential paths are covered by fail-closed tests.
- Runtime failure evidence: in GitLab Runner 18.7.2, parent default `PIXCODE_CI_TMPDIR="$CI_PROJECT_DIR/.tmp"` forwarded through the trigger became `/.tmp`, and the child's first setup failed with `mkdir: /.tmp: Read-only file system`; the root-cause fix is `build:preview.inherit.variables=false` without modifying the shared build/sign/notarize DAG.
- Remaining manual gate: retry `build:preview` on a real MR, confirming child temp/cache paths sit inside runner checkouts and all-platform packaging completes; install signed macOS/Windows/Linux artifacts and verify ZPREVIEW-013 on target systems.

## Matrix Backfill

| File            | Change                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| case catalog    | This document serves as the release/lifecycle-specific case catalog, avoiding pollution of the conversation catalog |
| coverage matrix | This document's `Accepted Cases` records planned/missing states; updated to verified after implementation           |
| CUA specs       | Update launcher allowlists and Preview Helper installation subdirectories                                           |

## E2E Handoff Notes

- Provider fixture: not needed; test-environment endpoints are covered by existing `PIXCODE_ENV=test` unit tests.
- File-system fixture: temporary appData, `PIXCODE_HOME/computer-use[/preview]`.
- Timing strategy: configuration/paths use pure-function unit tests; dual-app parallel launches use signed-artifact manual smoke.
- Docker preset: not applicable.
- Review risks: macOS signing requirement syntax, Windows NSIS side-by-side installation, Linux deb package names, Preview force-update disabling.

## Addendum 2026-09-13: Production-Backend PixCode Preview (`PIXCODE_PREVIEW_IDENTITY`)

### Requirement

Internally, a `PixCode Preview` "connected to the production backend, able to log in with production account provider / PixCode accounts" is wanted, without adding a third product identity.
In the original design, `PIXCODE_ENV` decided both backend environment and installer identity, so `test` Preview could log in only to `account-provider.cn` / `pixcode.uthakkan.in`.

### Decisions

| Item                    | Decision                                                                                                                                            | Notes                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New variable            | `PIXCODE_PREVIEW_IDENTITY=1` (only `1` recognized; `0`/empty = off; other spellings fail directly at build time)                                    | Build-time switch; controls **identity** only, touching no backend environment. The single spelling shares semantics with CI rules' exact `== "1"` comparison (tightened 2026-09-14, see below) |
| `PIXCODE_ENV` semantics | Unchanged, still indicating backend environment only                                                                                                | The original Boundary exclusion of "adding a third environment value" remains effective                                                                                                         |
| Identity derivation     | `flavor = PIXCODE_PREVIEW_IDENTITY truthy \|\| PIXCODE_ENV=test ? preview : production`                                                             | Test backends are always Preview; the switch cannot turn test-backend packages into formal `PixCode`                                                                                            |
| Identity meaning        | The whole Preview identity set, not just display names                                                                                              | appId `dev.pixcode.app.preview`, `PixCode Preview` app name, independent Electron `userData`, Linux `pixcode-preview`, Helper installation subdirectory `computer-use/preview`, Windows AUMID   |
| Updates                 | Preview identity disables updater / force-updates / menu and title-bar update entries under both backends                                           | The stable feed holds only formal `PixCode` installers; installing them onto Preview bundles equals installing another formal build                                                             |
| Artifact suffix         | `_TEST` marks only `PIXCODE_ENV=test`; production-backend Preview has no suffix                                                                     | Production Preview is distinguished by productName: `PixCode Preview-<version>-mac-arm64.dmg` vs `PixCode-<version>-mac-arm64.dmg`                                                              |
| Release path            | `PIXCODE_PREVIEW_IDENTITY == "1"` is treated equally with `PIXCODE_ENV == "test"`: all release jobs `when: never`, `publish-release.sh` hard-blocks | Production-backend Preview remains an internal package                                                                                                                                          |
| CUA Helper              | Unchanged                                                                                                                                           | The app id remains `dev.pixcode.app.preview`, already accepted by the Helper's launcher allowlist                                                                                               |

### Compile-Time Constants

- `packages/shared/src/env.ts` adds `PixCodeProductFlavor = "production" | "preview"`, `PIXCODE_PRODUCT_FLAVOR`, and `normalizePixCodeProductFlavor(value, pixcodeEnv)`.
- `tsup.config.ts` / `vite.config.ts` inject `__PIXCODE_PRODUCT_FLAVOR__`; bundles without injected defines (web, CLI, tests) fall back to the old single-axis semantics of "following `PIXCODE_ENV`".
- Packaged apps **cannot** depend on machine environment variables: identity, like backend, is a compile-time constant, and main processes / renderers read only `PIXCODE_PRODUCT_FLAVOR`.

### Locations Changed to Identity-Based Judgments

| Location                                                                               | Original criterion             | Current criterion                                                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `packages/desktop/scripts/desktop-product-identity.mjs`                                | `PIXCODE_ENV`                  | `resolveDesktopProductFlavor(env)`; `artifactSuffix` moves out of identity records to `resolveDesktopArtifactSuffix(env)` |
| `desktopRuntimeEnv.ts` `isPreviewPackagedRuntime`                                      | `PIXCODE_ENV === "test"`       | `PIXCODE_PRODUCT_FLAVOR === "preview"`                                                                                    |
| `index.ts` AUMID / `initAutoUpdater.enabled` / force-update gate                       | `PIXCODE_ENV`                  | `PIXCODE_PRODUCT_FLAVOR` (`resolveWindowsAppUserModelIdForFlavor`)                                                        |
| `desktopApplicationMenu.ts` check-for-updates menu item                                | `PIXCODE_ENV === "production"` | `PIXCODE_PRODUCT_FLAVOR === "production"`; the endpoint-switch submenu still reads `PIXCODE_ENV`                          |
| `packages/ui/.../WindowsCaptionMenuButton.tsx` `shouldShowDesktopUpdateEntry`          | `PixCodeEnv`                   | `PixCodeProductFlavor`                                                                                                    |
| `scripts/notarize-macos.sh` `is_preview_package` / `is_strict_release`                 | `PIXCODE_ENV=test`             | Adds `PIXCODE_PREVIEW_IDENTITY`; Preview never enters strict release                                                      |
| `scripts/sign-macos-runtime-binaries.sh` fail-closed                                   | `PIXCODE_ENV=test`             | `is_preview_package`                                                                                                      |
| `scripts/doctor-macos-release-app.sh` default Helper variant                           | `PIXCODE_ENV=test`             | Adds `PIXCODE_PREVIEW_IDENTITY`                                                                                           |
| `scripts/upload-oss.sh` / `scripts/package-cua-helper-release.mjs` `is_strict_release` | `PIXCODE_ENV != test`          | Additionally excludes Preview identity                                                                                    |
| `scripts/publish-release.sh`                                                           | Rejects `PIXCODE_ENV=test`     | Also rejects truthy `PIXCODE_PREVIEW_IDENTITY`                                                                            |
| `scripts/notify-feishu.mjs`                                                            | Titles carry environment only  | With `production` + the identity switch, appends `· PixCode Preview`; other titles unchanged                              |

Locations kept on backend-environment judgments without changes: all endpoint resolution in `pixcodeEndpoint.ts`, OAuth provider configuration, source headers, `resolvePixCodeEndpointSelection`, `30-build.yml`'s test remote assets branch, exit confirmations, and endpoint menus.

### CI Entries

| Entry                                                                       | Variables                                                                                                          | Artifact directory                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| MR `approve-mr` stage adds manual job `build:preview:production`            | Forwards `PIXCODE_PREVIEW_PIPELINE=1`, `PIXCODE_PREVIEW_IDENTITY=1`, `PIXCODE_ENV=production`, `TARGET_OUTPUT_DIR` | `@electron-preview/<source-branch>/`, reusing `preview-child.yml` |
| Manual pipelines (web / api / trigger) passing `PIXCODE_PREVIEW_IDENTITY=1` | `PIXCODE_ENV` empty or `production`                                                                                | `@electron-preview/<ref>/`                                        |
| MR pipelines carrying `PIXCODE_PREVIEW_IDENTITY=1` (API-created)            | Same as above                                                                                                      | `@electron-preview/<source-branch>/`                              |

- `.ci:resolve-pixcode-env` (bash + PowerShell) converges the switch to `1` / unset, failing directly on other spellings.
- Child workflow rules: identity rule conditions are written as `$PIXCODE_PREVIEW_IDENTITY == "1" && $PIXCODE_PREVIEW_PIPELINE == "1" && $CI_PIPELINE_SOURCE == "parent_pipeline"`, ordered before test child rules; original test rules are unchanged.
- tag / `ci/*` pipelines do not recognize this switch; even if API-injected, `50-release.yml`'s 7 release jobs still `when: never`.

### New Cases

| Case ID      | Setup                                                                                                                                           | Assertion                                                                                                                                                             | Evidence                                                                                             | Status   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------- |
| ZPREVIEW-020 | `PIXCODE_ENV=production PIXCODE_PREVIEW_IDENTITY=1`                                                                                             | electron-builder resolves Preview identity without the `_TEST` suffix                                                                                                 | `desktopProductIdentity.test.ts`, real `electron-builder.config.js` loading across four combinations | verified |
| ZPREVIEW-021 | `PIXCODE_ENV=test PIXCODE_PREVIEW_IDENTITY=0`                                                                                                   | Still Preview; the switch cannot generate formal test-backend `PixCode`                                                                                               | `desktopProductIdentity.test.ts`                                                                     | verified |
| ZPREVIEW-022 | renderer / shared injecting `__PIXCODE_PRODUCT_FLAVOR__=preview` + `__PIXCODE_ENV__=production`                                                 | `PIXCODE_ENV=production`, `PIXCODE_PRODUCT_FLAVOR=preview`; update entries hidden                                                                                     | `shared/test/env.test.ts`, `viteRendererConfig.test.ts`, `windowsCaptionMenuButton.test.ts`          | verified |
| ZPREVIEW-023 | Production-backend Preview missing Apple credentials                                                                                            | notarize fails closed, seeking `*mac-arm64.dmg` (no `_TEST`)                                                                                                          | `notarizeMacosScript.test.ts`                                                                        | verified |
| ZPREVIEW-024 | `publish-release.sh` receiving `PIXCODE_PREVIEW_IDENTITY=1`                                                                                     | Exits 1 without reading secrets                                                                                                                                       | `publishReleaseScript.test.ts`                                                                       | verified |
| ZPREVIEW-025 | CI configuration                                                                                                                                | `build:preview:production` exists and is optional; three identity rules write Preview directories with signing variables; 7 release gates contain identity conditions | `ciNodeVersionConfig.test.ts`                                                                        | verified |
| ZPREVIEW-026 | Production-backend Preview installed side-by-side with formal `PixCode`, logging in with production account provider accounts, no update checks | Both processes coexist, login succeeds, logs contain no `[auto-update]` requests                                                                                      | manual signed artifact smoke                                                                         | missing  |

### Verification

- `pnpm typecheck`: passed.
- `oxlint` on changed files: 0 errors. Six changed files were already not formatter-clean at HEAD; only new lines were formatted.
- `vitest`: full `packages/desktop/test`, `packages/shared/test`, and `packages/ui/test` across 1296 files, including `desktopProductIdentity`, `ciNodeVersionConfig`, `notarizeMacosScript`, `publishReleaseScript`, `notifyFeishuScript`, `viteRendererConfig`, `tsupChunkIsolation`, `desktopRuntimeEnv`, `desktopApplicationMenu`, `shared/env`, and `ui/windowsCaptionMenuButton`; the sole failure was `desktopApplicationMenu.test.ts`'s hand-written `@pixcode/shared` mock missing the new `PIXCODE_PRODUCT_FLAVOR` export, passing after adding a getter (`dev-cua-plugin-runtime.test.ts` in a new worktree needs the pixcode-cli package tree built first, unrelated to this change, passing after building).
- `scripts/ci/ci-lint-pipeline.mjs`: OK; changed YAML parses.
- Not executed: clicking `build:preview:production` on real CI, and ZPREVIEW-026's signed-artifact manual smoke.

## Addendum 2026-09-14: Review Corrections — Missed Update Entries and Switch Truth Sets

After MR !2636 merged, the bug scanner reported two items, both valid, corrected in this round:

### CR-01 Tray and Command Entries Still Gate Update Checks on `PIXCODE_ENV`

- Missed locations: `desktopTray.ts`'s tray "Check for updates" menu item and `desktopCommandHandlers.ts`'s `DesktopCommandIds.CheckForUpdates` branch. Under production-backend Preview both call `checkForUpdateMenuClick`, while `initAutoUpdater({ enabled: false })` only clears polling and returns, leaving the electron-updater instance unconfigured (placeholder feed `http://localhost:8081`, `autoDownload` unset to false), so manual checks would issue real requests against the placeholder feed.
- Fix: both criteria become `PIXCODE_PRODUCT_FLAVOR === "production"`; and `autoUpdater.ts` gains module-level `autoUpdaterDisabledForProductFlavor`, set by `initAutoUpdater({ enabled: false })`, with `checkForUpdateMenuClick` checking that bit after the packaged-state gate and returning `dev-skipped` with a `[auto-update] skip manual check: updater disabled for this product flavor` log on hits, without touching the updater instance. Disable semantics converge from "each entry judges separately" to "module-internal fail-closed".
- Unchanged `PIXCODE_ENV` criteria (all backend semantics, retained): `setPixCodeEndpointOverride`, endpoint submenus, `resolvePixCodeEndpointSelection`, exit confirmations, remote assets, logger/telemetry e2e branches.

### CR-02 Switch Truth Sets Differ Between YAML and Script Layers

- Problem: the workflow's three identity routing rules and `50-release.yml`'s seven release gates compare `$PIXCODE_PREVIEW_IDENTITY == "1"` exactly, while `resolve_pixcode_env`, the identity resolver, and all scripts accept `1/true/yes/on`. `PIXCODE_PREVIEW_IDENTITY=true` misses at the routing layer (falling into `@electron/dev/…` with release gates untriggered) yet counts as enabled at the script layer, building Preview-identity packages into production acceptance directories.
- Decision: **tighten to the single spelling `1`** (`0`/empty = off), without YAML regex widening. Reason: one value needs only one comparison across YAML, bash, PowerShell, and Node; exact comparison at the GitLab rule layer is least error-prone.
- Fix locations: `resolve_pixcode_env` (bash + PowerShell) accepts only `1` / `0` / empty, failing on other values; `desktop-product-identity.mjs`'s `isPreviewIdentityRequested` directly `throw`s on other values (tsup / vite / electron-builder fail closed at build time, so local `PIXCODE_PREVIEW_IDENTITY=true pnpm bundle:desktop` cannot silently build formal packages); five shell scripts, `publish-release.sh`, `package-cua-helper-release.mjs`, and `notify-feishu.mjs` synchronously recognize only `1`; the decision table's truth column above is updated.
- YAML rules and release gates are unchanged (`== "1"` is already the target semantics).

### New Cases

| Case ID      | Setup                                                                         | Assertion                                                                                                    | Evidence                                                                                 | Status   |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | -------- |
| ZPREVIEW-027 | Calling `checkForUpdateMenuClick` after `initAutoUpdater({ enabled: false })` | Calls neither `checkForUpdates` / `setFeedURL`, sends `dev-skipped` to the renderer, records the disable log | `autoUpdaterReadyState.test.ts`                                                          | verified |
| ZPREVIEW-028 | `PIXCODE_PREVIEW_IDENTITY` taking `true/yes/on/false/no/off/2`                | The identity resolver throws `expected 1 or 0`                                                               | `desktopProductIdentity.test.ts`                                                         | verified |
| ZPREVIEW-029 | CI configuration                                                              | Neither `resolve_pixcode_env` implementation contains `true/yes/on` truth lists                              | `ciNodeVersionConfig.test.ts`                                                            | verified |
| ZPREVIEW-030 | Clicking tray "Check for updates" in packaged production-backend Preview      | The entry does not exist                                                                                     | The tray module has no unit tests; to be covered together with ZPREVIEW-026 manual smoke | missing  |

### Verification

- `pnpm typecheck`: passed. `oxlint` on changed files: 0 errors; only new lines formatted (including the previous round's leftover `notify-feishu.mjs` long call line).
- `vitest`: `autoUpdaterReadyState`, `desktopProductIdentity`, `ciNodeVersionConfig`, `desktopCommandHandlers`, `desktopApplicationMenu`, `desktopMainIpcPlatform`, `notifyFeishuScript`, `publishReleaseScript`, `notarizeMacosScript`, `runtime-asset-scripts`, `uploadOssScript`, `macosReleaseAppDoctor`, `viteRendererConfig`, `tsupChunkIsolation`, and `electronBuilderLinuxPackageTargets` — 15 files, 263 cases passed.
