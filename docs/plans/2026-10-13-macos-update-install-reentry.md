# Automatically update installation exit recovery plan

**Goal:** From `v3.15.2` Rehabilitate the fatality of the card as a result of repeated installation at the original exit and retain the failure to retest.

**Architecture:**main updateer only holds the installed life-cycle marker. Continue with existing installation commands, error handling and Host/Agent Exit the barrier without adding a timer or a new state copy.

**Tech Stack:** TypeScript, Vitest, Electron, electron-updater, Playwright.

## Implementation steps

1. Update `docs/desktop/auto-update-superseded-ready-package.md`, identify the transpositions that have been successfully installed, failed to retest and multiple-end boundaries.
2. Yes. `packages/desktop/test/autoUpdaterReadyState.test.ts` Add first macOS/Linux (b) Examples of step-out, repeat commands and synchronous/symmetric installation failure retests; Run and recognize old failures.
3. Add `packages/desktop/scripts/auto-update-install-reentry-smoke.mjs`, click renderer with the electron process IPC Install the portal to perform the real MacUpdater step steping/ exiting back and recording the number of installation and exit status; It is recognized that the old reality cannot be passed.
4. Modify `packages/desktop/src/main/autoUpdater.ts`: Successfully call the retention mark, sync error and valid failure to remove the mark, and fail to continue to enter the error process; Add the Chinese root cause comment.
5. Run a single targeting, Electron smoke, `pnpm architecture:check --changed`,`pnpm typecheck`,`pnpm lint` and changes to document format/open source checks; Record the actual results and the signature release package authentication limit.
6. Review diff and submit it to the Committee; This task does not transfer or create MRs.

## Validation records

- Old Achieved: macOS/Linux The exit release order test failed; Electron smoke observed `before-quit` Stopped and called again for installation readiness.
- (a) After repair: 93 direct single-checking of updates, downloading of four installation packages for Linux, mandatory updating, application menus and renderer message portals; Electron smoke records the preparation, installation entrance, birth statusing, original installation, order of exit, installation called once, exit code 0.
- `pnpm typecheck`,`pnpm lint`, structural inspection, change of document format and examination of competitions. Lint has 68 already warned.
- First time `PIXCODE_PRE_PUSH_BASE=v3.15.2 pnpm verify:pre-push` The test was extended to 2077 documents: Article 19808, Article 3 failed, 13 jumped. Failed to create projecter build and runtime integration, missing CUA It's... `broker/helperConstants` / `broker/server` Modules; This is it. desktop/services Reliance links point to old workspace directories that do not provide these entry points. No changes were made to the file relative to the tag, and the same missing module error was repeated with the model independently runback of the programvider build.
- MR Reconcile installed while preparing CUA Packages are identical to fixed producer committees and only the wrong local dependencies are restored; The producer pin does not change with the warehouse dependency statement. The above-mentioned 3 failed by using the example of an independent run-back, with the complete door barred for normal run-back at the time of delivery.
- Electron smoke replaced the original installer, so the replacement and restart of the Shipit file signing the release package was still to be validated before the release; The whole product process of the end of the phone and Windows has not rerun. This change does not change its communications or exit readiness to materialize.

## MR 2906: CR-01 Rehabilitation of the border

- The original review was submitted to: `95ed60e166abd70b4d0318d55ff3bba07df8240a`. It's the Reviewer graph. sourceCommit / graphCommit Consistent with the submission; Impact file is the update source, ready-state Single with Electron smoke, impactedNodes / relatedTests Zero, three. testGaps For candidate gaps, the verification needs to be combined with real testing.
- Reason: The installation tag will be released unconditionally if the download of a higher version of the backstage failed, but the old installation call is still awaiting exit preparation for Promise; Repeat IPC , or you can create the installation call again.
- Restoration: a single stage state in main holds the installation life cycle. `preparing` The phase is not subject to generic error and is ready to be called upon to review the original package and current targets and to take over; `installing` The stage is not released from the back-office download failure. Effective installation failed to allow re-trying.
- Scope of modification: `autoUpdater.ts`,`autoUpdaterReadyState.test.ts`,`auto-update-install-reentry-smoke.mjs`, current updates and this plan. Old graph was not reused as a modified snapshot and only the corresponding evaluation/graph was submitted for the next round.
- Evidence of regression: 2/2 exits for pre-repair preparation/installation and 1/1 recovery. Monometric Overwrite macOS/Linux/Windows Failed to download during preparation, repeated IPC/(a) Exit events and change of target; Electron smoke increase `--preparing-download-failure` scene, use renderer IPC The same order is measured.
- Validation: updateer and call-in 97 singles; The normal path and the download failed both Electron smoke; typecheck, typecheck: e2e,, lint, achitecure, format and open-source word check. Lint still has 68 already warned.
- This round is the default mode, dealing only with the Cristical Issues; SG-01 / SG-02 The recommendation and the actual release of the package/cross-platform validation remain in place.

## MR 2906: Second round CR-01 / CR-02 Rehabilitation of the border

- Submitted before fixation: `316628224442d5de50799b7a1cdffb7c43e94950`. The new document / graph is submitted: affectedFiles It's still three. impactedNodes / relatedTests It's 0. testGaps Increase from 3 to 4, only as a candidate gap.
- CR-01 Root cause: exit preparation will irreversibly shut down the service before the target is reviewed and the installation cancelled will leave the invalid window. CR-02 Root: Install to share updater context with back-office downloads, and cannot extrapolate the origin of the error of the hiccup to the current download status.
- Rehabilitation: new `admitting` (a) The access phase, which prevents new inspections and waits for accepted inspections, stifling results and downloading Promise; Targets are identified prior to service clean-up and updates and download portals are locked upon entry. Installation error no longer overlaps with download at this time and can be removed from installation; Initiation failure during preparation was controlled for resumption of services after liquidation.
- Test first: Old returns to add 8 failed; The restored single-direction measurements 105 were adopted, covering pre-cleaning denial/post-cleaning targeting, download access, synchronized caches, original error sequences and repeat events for the three platforms. Existing tests have been changed to waiting for the life cycle to be completed, avoiding assuming fixed microtask numbers.
- Both of the quarantines are passed; New target event in preparation locked, renderer repeat IPC No re-entry, actual MacUpdater installation is called and service readiness is prepared once, and the process is out. `--preparing-download-failure` Arguments are kept as historical calls compatible and are currently validated and downloaded with examples that cannot be started after the target is locked.
- The range of modifications is still updater/ single / smoke/ two existing documents. Real signature package replacement, Linux/Windows The complete return of live and mobile phones is still to be manually verified, and the default mode is not processed.
- Authentication:`pnpm typecheck`, desktop `typecheck:e2e`, Lint (68 with warnings, 0 errors), achitecure (0 violations), format and open-source check passed. Extra independence `tsconfig.main.json` 77 errors in inspection reports; The current number of errors is exactly the same as the content, and no new type error has been added this time.

## MR 2906: Third round CR-01 / CR-02 Rehabilitation of the border

- Submitted before fixation: `cf09013d43a6ebd476a47ecb45e12158239aeb94`; Reviewer / graph is both due. In the second round, two Cristial has confirmed that resolved has been blocked, but that the original error restored and the hang-up of the network after installation. affectedFiles Still 3, impactedNodes / relatedTests 0, candidate. testGaps It's eight.
- Lock dependent authentication: BaseUpdater installation read downloadedUpdateHelper, MacUpdater installs to read the created native statusing/proxy; Check update only updateInfoAndProvider, does not directly replace the downloaded installation package. checkForUpdates the error event with the source statement, native error without the description.
- Delete `admitting` Waiting with the network Promise to confirm installation is locked; The package could not be rewritten by all late check events, by walk-through settings and failure to send the check. The real download of the ready event is linked to the existing CancellationToken, which will be released after successful entry; Could not close temporary folder:%s The installation does not depend on network work and does not introduce overtime synchronization.
- Unanimously enters after service cleanup starts `recovering`, controlled relaunch / exit restore Host/Agent (a) Remote control services; Final filter repeats error and does not retry the old window where the service has been destroyed. The new process can be downloaded and installed again.
- Red: Old 11 achieved failed, containing three platforms to hang up and download non-end-of-life ready and non-valid windows. 79 upgradeers individually measured after repair; The relevant entrances and Linux downloads totalled 109.
- Four Electron smokes: normal exit, change of target during preparation, never-finished backstage check, original staging error recovery, all passed; Installation/preparation only once, primary error only once and exit code 0. The replacement of a genuine signature package and multi-end machine validation remain to be completed.
- Validation: project typecheck, E2E Typecheck, Lint (68 warnings already exist), atchitecure, format and open-source word check passed. The independent main type check still has the same 77 historical errors before relative repair, adding 0. The default mode does not extend the processing of unblocked Sugups.
