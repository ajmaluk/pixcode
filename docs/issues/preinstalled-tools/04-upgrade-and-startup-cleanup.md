# 04 — Keep old versions and start cleanup when upgrading

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

Upon the Apple upgrade, only the tool for resource change will be re-downloaded. Before the new version is ready, Agent (b) Continue to use the old version; , and then the App start will delete the old version. dialogue box shows the version in use and the target version. The rules are set out in the specifications. [Upgrade](../../preinstalled-tools/README.md#upgrade) and [Start cleanup.](../../preinstalled-tools/README.md#start-cleanup).

- Status\*\*:
  - Increase in each tool `installed`.
  - `status` Rule: the installation of the target, or of a non-target, but of a version, as `ready`; Target not installed as `not-installed` This could be an old version.
- ** Upgrade**:
  - The installation of records is different from the target, automatic preloading starts and prepares the target in line and closes the user point "update".
  - The entry point for the preparation period remains the old version. Atom replacement installation records are first issued, and then the entry is rewritten.
  - The old version continues to be available when the new version fails.
- ** Started clean-up**:
  - When the real App starts, each tool keeps only the directory to which the installation record is directed. The rest of the directories are checked for process occupancy before being deleted, and any occupation is retained until later.
  - This step will not be implemented after the collapse of the pre-assembly process.
  - No tool available in the current catalog: Undo the portal and delete all of its directories according to the same rule.
- ** Card**: achieved by specification:
  - The "Renewable" label, and "A version of {current} is in use...".
  - Update and Delete buttons.
  - No target but installed.
  - Adds the version in use in preparation and when preparation fails.

## Acceptance criteria

- [x] Test the catalog for one tool only `resourceId` Restarted after. Results match PT-17:
  - Only this tool is downloaded, and others are not downloaded.
  - Preparation period Agent Call still in the old version.
  - Switches to a new version after posting.
  - Next time you start deleting the old version of the directory.
- [x] When new versions fail to be prepared, old versions continue to be available; The card shows both the cause of the failure and the version in use.
- [x] When the old version of the directory is occupied by the process, the clean-up retains it and is deleted at the next start.
- [x] The tool to remove from the catalog, the entry was revoked and the directory deleted.
- [x] Restart and switch the workspace when all is ready, no downloads PT-02).
- [x] Quit downloading and start again, stagging emptied (PT-06).
- [x] The official and preview versions are not covered. PT-20).
- [x] Preload the resource after clearing all data, with the storage page shown separately (PT-21).
- [x] clear-data, release-isolation The two candidates were rewrited and returned to the new contract and remain pending.

## Blocked by

- [03 — Multitool compacts, serial preparation and tool-based deletion](03-multi-tool-contract-and-queue.md)

## Authentication

- Root Directory `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`and affected engineering tests.
- Desktop E2E Candidatures on this plane macOS Arm64 play back, don't turn right.

## Comments

- \_Other Organiser`04670fc1acbba2b9e53129c0c30a8588c24f994f`(`feat(preinstalled-tools): retain installed versions`). Let's go. HEAD Yes. `b7df7810732`; Integration before completion `b0c377605b6`, with optional path rewriting and confirmed generic diagnostic specifications for 06 `2443444cf09`.
- The installation of the records remains the only fact; `installed` A valid record-making product of the owner. Keep the old entrance before/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for/for Only the tool that really App starts checking and retrieving non-record versions and moving datalogs is retained when the process is occupied or unconfirmable. & Worker Reboot staging/Rebuild the entrance. The card distinguishes between installed and target, supports updating, displays the current version when it fails, has no target, but can be deleted from the installed version.
- Operation inspection failed to maintain as per confirmed diagnostic requirements `runtime`, the existing failure log is added `binaryArch` and `hostArch`, no tool branch, no minimum system version fields were added. The candidate maintains the written statement of the landing log and changes the log to its implementation. The actual evidence is small. `binaryArch=x64` This is the machine. `hostArch=arm64`,`errorKind=runtime`; This does not mean true simulations run acceptances.
- Required check passed: root `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`;`pnpm --filter @pixcode/desktop typecheck:e2e`. Root 172 stocks Warnings / 0 officers, armed 0 operations. Re-execut all of the above-mentioned inspections after joining 06; The owner merges the order of release/cancellation,04 the resource does not declare rewrite, does not mechanically repeat the whole set of no new act risks.
- Project:`pnpm test:engineering packages/desktop/test/preinstalledToolsFaultServer.test.ts scripts/preinstalled-tools/catalog.test.ts scripts/libreoffice packages/desktop/test/tsupChunkIsolation.test.ts`, 66 passes after merge. The real execution path of the new folder failed first (version only) to increase public disclosure `--fixture-location` (a) Passed after the act; It's... POSIX The trap execution test clearly skips in Windows.
- CLI_Other Organiser `preinstalled-tools.test.ts` 3 passed, validated production/preview/development (a) The validity of the three identity determinations and the separate catalogues of the regular entry points; `pnpm --dir apps/pixcode-cli typecheck` 33 missions passed (Turbo Cache hit), `lint` For the number of marches on 0 errors / 71 stocks warnings, 9 items. No change CLI Product logic.
- Desktop macOS Arm64, App. 3.16.3): candidate for promotion `desktop-e2e-20261029082447271-p72955-db636b4e97319490` 1/1 Adopted.(a) Disable automatic preloading, modify individual tool targets and update them manually; Real. Agent R1, r1, r2 before/in/after the publication of the same session. There are also failures to secure old, old version of the original process occupancy, workker restart not to recycle, App start recovery, downloading cleaning, moving datalog exits and directories, untargeted but installed displays and deletions.
- `clear-data`,`release-isolation`,`tracer` Co-approve Run `desktop-e2e-20261029082815313-p79868-50be83ec2f9506ad` 3/3 Adopted; Resource clearance, new installed projectors, release of identity cataloguing and restarting/working areas without duplicate downloading are all asserted. The actual double App for development and real packageed view; In conjunction with the three-identity test authentication quarantine contract, the unrun project package was initiated and the result was not written as three App instances. Keeps the current test build mandatory preview identity rule, without adding a bypass for acceptance.
- upgrade, clear-data, release-isolation By all the candidates holding the pending, don't change. A screenshot of deep and small windows with old versions/targets, buttons and status is viewed; Real resources and effects are accepted and accepted by 12 and other platforms by 13.
- First round of upgrades `desktop-e2e-20261029081724695-p59731-0084089fb8355bb2` @save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_save_sa_save_save_save_sa_save_sa_save_sa E2E Restart Helper's HOME Scanning to include early creation of native holder in the old process recovery. The independent running probe proves that the holder is still selected without the App ancestral relationship; Change to create occupancy after exiting the barrier and assert that the new App is alive and running again. No changes to product occupancy rules; The original record of the failure is kept together with the underlying evidence.
- Environmental records: twice offline frozen install pnpm temporary esbuild directory name ENOENT, without modification of the relying/locking file, the existing tool is available for implementation. First root type check generated due to new worktree CUA Dist Failed, Execute `pnpm build:cua` After that. All failed logs are maintained.
- Five common text conflicts that merge 06 have preserved tripartite evidence and verified: case/matrix (a) To retain both parties; CONTRACT Delete outdated statements of unrealized statements; Re-entry and clustering of works; wdio while retaining the exclusive route between upgrade/tracer Double-tool route. Your own temporary autostash has been pressed by the main agent for accuracy SHA And stabilize time to quote security clean-up.
- Diff, competitive words, new document references and candidate path checks passed; Open-source alarms contain only existing coverage matrix private-signing with the root package internal process entry. All original successful/failed works and validation logs have been saved to the 04 directory of independent missions, and subsequent clean-up of worktree does not affect evidence.
- Not validated: predation package start; Native Windows/Linux Desktops, Windows portals and authentic simulations (13); Five tools to convert real resources and documents to full links (12).
