# 02 — Installation contract and Agent Environmental injection

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

2026-10-28 Revision: Host only injects installation log paths when the current platform releases its target; Untargeted and non-injected. Internal unviable positioning cannot be published. Variables are located only in the program and do not decide to return or install permissions.

## What to build

Pre-package tool process, unified compacts for the use of scripts and conversion tools, and then home ownership Agent The location of the installation record can be found in any session. When completed, the next three lines (03 preloading tool process,07 unified call script,09 conversion tool) can start in parallel without having to guess the format.

- The list of resources, installation records, installation catalogue layout, filing formats and running checks are of a strict type and are verified at running time.
  - List fields can be found in spec "Resource Production, Dissemination and Host Installations": Tool Version, System and Architecture, Download Address Candidates, Archive Format, Bytes Size, SHA-256, access, required documents, running checks.
  - The installation record only points to the current target version, and writing the installation record is the only posting point.
- The installation base catalogue is divided by the release version (official, preview, development version), with only one decomposition rule being achieved, with host, pre-assembled tool processes and testing shared.
- New Agent Environment variable first CLI Design document to define the use, priority, error behaviour and test coverage, which is then achieved.
- Host will only be present when the target of the current built-in platform is installed Agent (a) Injecting the variable, the value of which is the fixed path for the current build target of this release to install the log file, independently of the installation status; Installation records are not yet available and are injected as usual.
- Remote working area (%2)SSH, WSL, Docker, Web service provider and independence CLI Don't inject that variable.

## Acceptance criteria

- [x] Lists and contract covers all fields listed in spec; Fields are missing, type errors or input for which the platform is unknown are rejected while running.
- [x] An official, preview, development version of the same machine resolves the different installation root directories, and only one resolution is made.
- [x] CLI The design document defines the environment variable and its content is consistent with that.
- [x] In this opportunity speech with a target, Agent , the Bash command can read the variable; The new orders issued after the creation of the Bashir snapshot can still be read. LOP-16 Get ready.
- [x] Targeted but non-existent installation records are injected as usual; No target and remote workspace do not inject (for remote running validation limits see Comments).
- [x] No changes to App Pixels Agent protocol, do not change the system hint.

## Blocked by

None (can start immediately)

## Authentication

All on board. macOS Arm64 is done.

- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`; CLI Siderun `pnpm --dir apps/pixcode-cli typecheck`,`lint` And the impact tests.
- CLI Test: Create a Bash snapshot and execute a new command, affirming the variable as the expected path.
- Desktop E2E(provider replay): Agent Execute the command to read the variables and assert the output path. New use by [E2E Example life cycle](../../../.agents/skills/e2e-case-lifecycle/SKILL.md) This is pending review, evidence is returned and manual review is conducted before correction.
- Remotely uninjected: using existing remotes E2E Environmental validation; When the environment is not available, the item is not validated and is not written as adopted.

## Comments

### 2026-10-28 — Mandated target address segregation amendment

Users approve the current target identity to access the fixed log address and remove chat starter dependence on tool catalogue health. Contract updated to 01 CLI spec; Keeps single environment variables, single owner, session continuation and release level deletion protection.

- Current Record As `records/<resourceId>/<version>-<platform>-<arch>/installation.json`; No target is not available `unavailable/installation.json`. Main Same-source static configuration is handed over to Host and worker, Host does not wait for the tool to be initialized.
- Uniform scripts strictly check address identity and version directories, and call marks and remove doors still at rebase root; All four scripts were modified upstream and synchronized without changing the old, unsupervised version back, POSIX Subtree clean-up and Python 3.9 exit semantics.
- Roots typecheck, lint, achitecure; CLI Typecheck (33/33), Lint, installation contract and four plugin call tests (4/4); Work affected (35/35) passed. Upstream Python 3.12 runtime 25/25, migration 6/6; Python 3.9 skips 24 for one because of a lack of openpyxl; Packaging and 36 Plugin Validation.
- Playback of desktops by this machine: startup/env/tracer/delete 4/4, run `desktop-e2e-20261027235532815-p93185-269610ead2701322`; controls/faults/clear-data/release-isolation/empty For 5/5. Run `desktop-e2e-20261027235927536-p98069-7adb086fc7595c67`.(a) Not being corrected; Real far, Windows/Linux Runs unchecked.
- This round of increments has been combined with complete evidence; Reliance on the existing unsubmitted plugin function does not mix inherited 112 documents into separate submissions. The final integration of the group is recorded by the consolidated vote.

### 2026-10-28 – completed

- \_Other Organiser`18d4df69d47`,`5f378dd2932`. Quick-impact recovery completed `d2a08f9e74e`, this pre-submission moves only as it is. CLI Model type, unold max-lines Int block.
- Shared contracts: `packages/shared/src/preinstalled-tools/contract.ts`,`node.ts`; CLI spec: `apps/pixcode-cli/docs/design/v2/preinstalled-document-tools.md`. Desktop Local Host injects a fixed record path, and remote and Web assembly is not injected; Agent Spawn border clears inherited same name values.
- Update spec 01 before achieving: harmonization tar.gz(b) The publication of a catalogue and a strict record format; \_Other Organiser macOS Official `.app` Sign, add the option that points to the installation of the private resource view `resourceBasePath`. To avoid confusion of identity after deletion, install a record to add each newly generated release `installationId` UUID and define `usage` and `deletion-gate` Path. Also specify the start-up barrier for 03 and the call and remove sequence for 06/07 without adding a timer or task restoration mechanism.
- Validation Passed: Root `pnpm typecheck`,`pnpm lint`(172 items already warning, 0 error) `pnpm architecture:check --changed`(0 violation); Desktop `typecheck:e2e`, fixture check; CLI typecheck 33/33, CLI lint (71 already warning, 0 error); CLI Installation contract/Bash snapshot test 16/16; `desktopProductIdentity.test.ts` Engineering test 10/10; Change file format, diff and competitive word checks.
- This is it. macOS arm64, App 3.16.3, case-local Provider replay: Candidate `conversation-session/manual-review/pending/conversation-session-preinstalled-tools-env.test.ts` 1/1 PASS, run `desktop-e2e-20261027170812440-p41550-303967f8a4a678bc`. Remove the contrast run-off of Host injection `desktop-e2e-20261027170042925-p34497-0a17d0562a7195d3` We're not gonna make it on the empty log path. The evidence is the corresponding. `.e2e-artifacts/<runId>/` returns, logs, and `lop-env-continued.png`; Saved separately in the local coordination directory, clean-up worktree will not be lost. Candidates are still subject to manual review and are not corrected or included in the official coverage.
- Environmental restoration: new worktree cache esbuild missing files and restored with the same version of npm package; We'll go back together. `tsc -b` Overwriteing the desktop buildout output and resulting in the Host startup failed, replacing it with a successful serial check without adding to the product circumvention logic.
- Unverified: Real Far SSH/WSL/Docker, no injection, Windows/Linux Run. The promissory note only validates the location contract, does not represent installation services, delete competition, real LibreOffice conversion, font or CDN (a) Receiving and inspection; These are the responsibility of the follow-up ticket.

### 2026-10-28 — Final submission record

- Final integration`8d5b8529d7d9b42db91fedb561f6a330ca54810d`.(a) The target record address is presented in pairs with the 07/08 consumer contract; Continues with the current round of 9/9 desktop evidence and real package session. Finally, typecheck, lint, architecure, CLI Inspection and inspection of work at nodal point 87/87 passed.
