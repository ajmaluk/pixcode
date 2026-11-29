# CUA Producer 0.5.7 Access and consumer constriction

- Date: 2026-08-19
- Status: Achieved, awaiting manual review
- Can not open message `pixcode-cua@52da434158df32f6d0825db6af1c3d263754c44c`
- Target branch:`feat/cua-merge-0817`

## Background

z-code Helper runtime has been moved to fixed `@pixcode/pixcode-cua` But old producer pin still forces consumer to maintain three types of duplication:

1. Renderer is no longer called controller status/take/stop permission-service facade;
2. Always true ghost cursor/PiP Async getter, and no running consumer. `--permission-mode product` / `--backend broker` Labels;
3. z-code Self-maintained Helper app/display/executable Name.

Producer 0.5.7 deleted facade/Hypothetical configuration, and irredeemable stabilization and dev Helper identity. Consumer must complete the migration in the same batch, not just guit pin, otherwise a "old app directory mixed with new list +" package will be generated.

Pin Evolution: `d55c5f3a` Provide producer surface; `305df53f` Combining the stable screenshot clicks, Zoom/ghost Cursor with HTTP (a) Life cycle; `d51e5365` Accessing failed Helper IDs/ exit evidence into mandatory CI; `611304cc` For the exit waiting period PID Re-use Fail closed and never upgrade to new identity SIGKILL; Eventually. `52da4341` Concentrate on this baseline Skill Guide. Consumer only records that unchangeable final visit.

## Structure and order of issuance

```text
pixcode-cua MR (producer)
  ├─ ports: getStatus / restartHelper
  ├─ product host: ghost=true, PiP=true, background=false
  ├─ raw broker controller protocol + lease reserved
  └─ canonical Helper identity
             │ Fixed and immutable commit SHA
             ▼
z-code MR (consumer)
  ├─ Local Host only implements getStatus / restartHelper
  ├─ plugin-host only verifies authority + exact socket + token
  ├─ build/package/desktop All consumption canonical Helper identity
  └─ wrapper / skill / lockfile synchronized with producer 0.5.7

Manual review order: combine producer MR first, then z-code MR; this task will not be automatically merged or tagged.
```

## Contracts

### Disktop Installer Package Running Closed

- `@pixcode/services` Accesses producer broker to Desktop Main, host and scheduler; Corresponding `@pixcode/pixcode-cua` JavaScript must be interconnected with tsup, and cannot leave a nudist package for import in the final book.
- electron-builder Continue to rule out `node_modules/@pixcode/**`. The source code, sourcecap, build directory or `ax_native.node` Replicate package `app.asar`; Original actions are still carried only by independent Helper.
- Unit tests must be checked with three configuration machines: Main, host, Scheduler. `noExternal`; The release certification must actually build and start the installation package, not just by DMG/ZIP Generates success as alternative evidence of success in initiation.

### Mission service and contact

- `ICuaPermissionService` Keep Only `getStatus`,`restartHelper`.
- Delete z-code only achieves self and test references `getHelperStatus`,`takeController`,`stopController` Routes and DTO re-export.
- Raw Broker. `controller_status` / `controller_takeover` / `controller_stop`, consulter case, admission, visual ownship and orphan reaper all.
- And then, you know, desktop continuous and web remote replayable continue to be the same. window-scoped Local Host; This time do not add runtime, session event, snapshot or remote state.

### Plugin authority

- Deletes those that do not make decisions about consumers while running permission-mode/backend Argv injection and validation; CLI Bootstrap unzip before calling producer `--` Old tab before terminator to avoid the mixing of configurations to continue with retired argv. service only reserved for testing re-export Not assuming this layer.
- This canonicalization and broker document injects the decoupling: no socket display local-dev Raw Path and Africa macOS Passage routes must also clean up old labels, but not inject them. socket/token/authority Or change. fail-closed Oit decision-making.
- Cleanup and canonical socket upset `--` "According token as a stand-alone value; Malformed configuration does not swallow the flag directly with another flag, nor leaves the old. socket/value As orphan.
- The following is a list of the most important examples of the current situation in the country, which is still required to demonstrate, before Import, that: official pugin id, evidence of authority captured by the Resolver, a non-empty braker socket, and a non-empty token.
- socket/token/authority Any missing or drifted; No servicer name or old label may be used instead.

### Helper education and packing

- Stable package fixed use `PixCode Computer Use.app`, dev package fixed `PixCode Computer Use Dev.app` Both of them. `PixCode Computer Use`.
- directory name of the dev package, `CFBundleDisplayName` Use with broker display policy `PixCode Computer Use Dev`; It doesn't change. `CFBundleExecutable`. The latter must continue to use producer `HELPER_DISPLAY_NAME`(`PixCode Computer Use`), may not be extrapolated from dev app to executeable.
- build, electron-builder, release zip, notarize, doctor, runtime resource and CI use the same group of producers; Executable JavaScript Build/Develop direct import of documents, shell/CI Could not import the font of the module by single measurement `HELPER_APP_NAME` / `HELPER_DISPLAY_NAME` Mechanical matching, no longer dependent on manual synchronization. z-code Do not copy the default display name anymore.
- Helper CI must read dynamically from workspace data SHA; The extraction command itself must be executed by Node to measure the original script text in CI, and only string presence checks are prohibited. shell/YAML The rule in this case is not to double-hatted. `/`, otherwise Node 24 will terminate the double architecture by grammatical error after the active build.
- You're gonna have to put the whole thing down. build/release As Computer Use with build-release engineering's common service node, and put `PixCode Computer Use.app` / `PixCode Computer Use Dev.app` Recorded as current contract; Old `cua-helper-build` Seed may not continue to describe a retired app name.
- `assembleHelperApp` Do Not Receive `displayName`, bookle id decides, one-time, app directory, plist name and executable, to prohibit partial overwriting.
- 0.5.5 Legacy: Old `PixCode CUA Helper.app` Possible retention in the user directory; TCC Still press the old bookle. id/Sign ID. This batch does not do unproven directory deletion or process name kill.
- Current traffic, signatures, notaries, installations and barriers runbook must only `PixCode Computer Use.app` (a) Be targeted for acceptance and inspection; The old name is only allowed to appear on the tape `0.5.5 legacy` In the marking residue description, avoid `codesign` / `spctl` The old bag was silently checked.

### Pin and skill

- Workspace datalog only one canonical `@pixcode/pixcode-cua` git pin.
- wrapper package/plugin/bootstrap Quest, final raster spec producer company, bundled skill and `upstream.json` The candidacy must be synchronized to 0.5.7.
- Skill sync scripts accept only one canonical pin and write clearly upstream ref; You can't ask for deleted. helper-runtime A temporary local branch name may not be included in the publication of the metadata.

## Test and Door Ban

- Update/add contract test before modification.
- Service: official status inventory, authorized status/relaunch, TOCTOU Final attachment, Windows runtime and UI "no automatic contact" RPC"Practices used.
- AX read-only The bottom contract, which is a copy of the contract, is held by a single producer. z-code Deletes three drifted mirror tests and only preserves the test consumer border tests for condition spin, permission UI, Local Host and packaging.
- CLI/plugin: authority/socket/token Lost and drifted; Not again. permission-mode/backend.
- packaging: stable/dev app, plist, executable, zip allowlist, electron-builder The resource path, the CI moving path, is consistent with the programr program; Display name of dev app must be verified separately from the executable to prevent the `PixCode Computer Use Dev` Mistake as executable.
- Organisations docs and feature graph: all enforceable paths, signature acceptance commands and signature commands pointing to canonical apps; The old name is only reserved for the explicit. `0.5.5 legacy` Residual warning. 2026-10-15 single-scale clean-up removed document matching guard; Executable products are still on the actual Helper build/release Receiving and inspection does not consider a document match to be covered by the act.
- version/skill: version coherence, skill sync actual execution, single-pin The assertion, frozen install.
- Pass: `pnpm typecheck`,`pnpm lint`, unit tests, `pnpm build:cua-helper`, `pnpm package:cua-helper:release:dry`. Platform Liver/CI cannot be active macOS Completed projects must be listed as awaiting completion in MR, and the deleted duplicate status is restored without compatibility.

### Test the title transfer book.

Deleting consumer mirror tests is not the same as deleting backdoor prohibitions. The following table shows the producer behaviour test and stay as a fact source: z-code Smoke; Producer MR. must pass the whole thing first. `pnpm test`, consumer MR again via smoke, Helper build/release With the whole unit. Path relative to each repository root directory.

| Deleted z-code Mirror                         | Producer 0.5.7 Behaviour own / Executable Test                                                                                                                                                                                                     | z-code Consumer Boundary Reserved                                                                                                                                                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cuaPermissionBroker.axReadOnly.test.ts`      | `test/native/windows-app-ref-resolution.test.ts`,`test/broker/ax-action-dispatch-status.test.ts`,`test/broker/capture-app-incremental-contract.test.ts`,`test/request-access-read-only.test.ts`                                                    | `packages/services/test/cuaPermissionBrokerNodeHelper.test.ts` Authentication pinned Helper/Node seam; Windows product/runtime stay consumer                                                                                                               |
| `cuaPermissionBroker.electronBackend.test.ts` | `test/request-access-read-only.test.ts`,`test/electron-screenshot-display-provenance.test.ts`,`test/windows-capability-truthfulness.test.ts`,`test/open-application-identity-conjunction.test.ts`,`test/macos-background-application-open.test.ts` | `packages/services/test/cuaPermissionBrokerHelperHost.test.ts` and `cuaPermissionBrokerNodeHelper.test.ts` Validate Local Hostproducer assembly and fail-closed Start                                                                                      |
| `cuaPermissionBrokerHelperInstaller.test.ts`  | `test/broker/helper-install-variants.test.ts`,`test/broker/helperInstaller.production-source.test.ts`,`test/broker/helperInstaller.build-id-promotion.test.ts`,`test/standalone/helper-launch/{installer,downloader,signature-verifier}.test.ts`   | `packages/services/test/cuaPermissionBrokerHelperAppBundle.test.ts`,`cuaPermissionBrokerHelperReaper.test.ts`,`packages/desktop/test/{cuaHelperRuntimeProvenance,runtime-asset-scripts}.test.ts` Validate app assembly, cleaning, packing and pin protocol |
| `cuaControllerServiceRouting.test.ts`         | `test/broker/{controller-admission,controllerCoordinator,controllerLease}.test.ts` Retain the Helper internal arbitration; not restore retired RPC facade                                                                                          | (a) UI retain binding to remove settings; 2026-10-15 Cleaning removed Consumer Source Protector and no longer considered RPC Behavior Overwrite                                                                                                            |
| `cuaGhostCursorSettingsWiring.test.ts`        | `test/broker/product-host-launch-policy.test.ts` Lock ghost/PiP Resuscitation and background off                                                                                                                                                   | `cuaPermissionBrokerHelperHost.test.ts` Only verify current host connection, do not copy producer policy                                                                                                                                                   |

This account book only allows for the removal of mirrors when the owner test is still in existence and the producer full file is passed. If producer path changes or behavior changes, this table and corresponding producer tests must be updated before adjusting consumer smoke.

## Execute Validation

- Tests of ownership books have been run by fixed producer books: producer 18 files / 122 testes, consumer base 9 files / 261 tests, all passed.
- Node 24.14.0 root typecheck with CLI 22-package typecheck through.
- CUA/desktop Targeted returns: 19 files / 423 testes passed; CLI Authority, skill and configuration: 188 testes pass.
- unit: 1307 files passed, 1 skinped; 11396 tests passed, 11 skinped.
- Officially, Node 24.14.0. `build:cua-helper` Yes, it is. `PixCode Computer Use.app`; release dry-run By which the current environment only lacks a genuine signature.
- Officially, Node 24.19.0. `build:cua-helper:dev` Passed (keychain of stationable dev education access to a visible display supported by scripts); Actual bookle is `PixCode Computer Use Dev.app`,`CFBundleName` / `CFBundleDisplayName` Yes. `PixCode Computer Use Dev`,`CFBundleExecutable` And the only arm64 Mach-O All documents `PixCode Computer Use`. This authentication only covers dev bookle activity, without replacing rebase signature date.
- Root lint 0 errors (repository 37 warnings). root `fmt:check` Electron fiddle HTML and `gb2312.js` Blockage; The current change document format is adopted, upstream Skill For... byte-for-byte Provence keeps producer as it is.
