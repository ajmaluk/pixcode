# R3 Source Server Remote Main-Chain Issue Ledger

> **2026-09-07 update**: after merging Provider refactoring M2 (route A), early R3 Provider "one-click sync", model-settings-page device selectors, `provider-sync` channels, `model-provider` registration in `source-settings` scopes, and old `modelProviderService` have all been deleted, changed to "settings page binds locally + Provider Provisioning automatic one-way delivery". Entries in this document involving those capabilities are voided accordingly and are not rewritten item by item: in R3-ISSUE-010's fix record, "model settings first register `source-settings` attachments … `model-provider.*` calls succeed" is historical evidence for deleted paths; `packages/services/src/model-provider/modelProviderService.ts` and `apiKeyCredentialKey` logic cited by R3-ISSUE-012 no longer exist, Personal Provider Config persists as plaintext Personal Config under Provider refactoring M2, and that issue's "specification and implementation conflict" is reassessed with [docs/remote/provider-provisioning.md](../remote/provider-provisioning.md) and [../archive/remote-r3/r3-provider-refactor-merge.md](../archive/remote-r3/r3-provider-refactor-merge.md) as the new baseline. Other non-Provider entries are unaffected.

## Document Status

- Status: Open
- Created: 2026-08-28
- Review baseline: `feat/multi-device-remote-3-real-ssh-feature@ed0fe80b1391`
- Original review scope: `staging...HEAD` as of 2026-08-28, not the current branch's latest diff
- Purpose: record issues found in comprehensive review of the current branch for later item-by-item fixing, verification, and closure by stable ID
- Current note: status is maintained per item; closed items retain fix and verification summaries, unclosed items retain complete to-dos. Document organization does not change verification conclusions.
- 2026-09-13 document organization: R3 process documents were archived to `docs/archive/remote-r3/`, and this document's references were synchronized; R3-ISSUE-012 changed to won't-fix because its premise failed, and R3-ISSUE-019 entered fix-in-progress; for the current reading entry see [docs/remote/README.md](../remote/README.md)
- 2026-09-13 addendum: R3-ISSUE-023 (successful manual connections in recovery states do not emit reconnect) came from same-day branch review RV-P1-2 and closed with its fix
- 2026-09-14 addendum: R3-ISSUE-024 (wsl.exe default shells expand command variables early, WSL installation falsely reports missing tar) came from same-day Windows real-machine reproduction and was registered as pending verification with its fix
- 2026-10-20 addendum: R3-ISSUE-031–033 came from design discussions on stopping / restarting remote services, all registered as out of scope

## Status Definitions

| Status                 | Meaning                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `pending-fix`          | Issues are registered and changes have not started                                             |
| `fix-in-progress`      | Corresponding implementation or test work is in progress                                       |
| `pending-verification` | Implementation is complete, but automation or runtime evidence is still missing                |
| `closed`               | Root-cause fixes, related tests, and necessary runtime verification are all complete           |
| `wont-fix`             | Current states are accepted by product or architecture decisions, with decision bases recorded |

Severity criteria:

- `P0`: release-blocking, data safety, or main-chain unavailability;
- `P1`: high-impact functionality, permission, identity isolation, or lifecycle errors;
- `P2`: medium/low-impact defects, architecture debt, verification, or documentation gaps.

Confidence criteria:

- `confirmed`: static call chains already prove issues hold;
- `high-risk-pending-reproduction`: code structures allow issues to occur, but failing tests or runtime reproduction must first confirm specific trigger conditions.

## Overview

| ID           | Severity | Domain                | Issue summary                                                                                                                                               | Confidence                      | Status               |
| ------------ | -------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------- |
| R3-ISSUE-001 | P0       | Release               | Formal release validators still validate old remote assets                                                                                                  | Confirmed                       | Pending verification |
| R3-ISSUE-002 | P1       | Desktop IPC           | Preload loses workspace scope                                                                                                                               | Confirmed                       | Closed               |
| R3-ISSUE-003 | P1       | Mobile permissions    | Phone attachments can access Terminal RPC                                                                                                                   | Confirmed                       | Closed               |
| R3-ISSUE-004 | P1       | Lifecycle             | Explicit disconnection during retrying cannot close                                                                                                         | Confirmed                       | Closed               |
| R3-ISSUE-005 | P1       | Lifecycle             | Different Profiles of the same Source may produce two logical owners                                                                                        | Confirmed                       | Closed               |
| R3-ISSUE-006 | P1       | Lifecycle             | After Profile deletion, Managers may still reconnect using old routes                                                                                       | Confirmed                       | Closed               |
| R3-ISSUE-007 | P1       | Recovery              | Automatic recovery continues retrying when encountering user-action states                                                                                  | Confirmed                       | Closed               |
| R3-ISSUE-008 | P1       | Settings              | Startup automatic-reconnection preferences are discarded by complete AppSettings schemas                                                                    | Confirmed                       | Closed               |
| R3-ISSUE-009 | P1       | Mobile recovery       | No explicit terminal state after bridge rebuild budgets are exhausted                                                                                       | Confirmed                       | Closed               |
| R3-ISSUE-010 | P2       | Source Settings       | Late closes of old ports may delete new-generation services                                                                                                 | Confirmed                       | Closed               |
| R3-ISSUE-011 | P1       | Recovery              | Multi-workspace logical replacement is not a complete atomic operation                                                                                      | Confirmed                       | Closed               |
| R3-ISSUE-012 | P2       | Provider security     | API Key plaintext persistence specifications conflict with implementation                                                                                   | Confirmed                       | Won't fix            |
| R3-ISSUE-013 | P2       | Migration             | First Directory migration failures may leave orphan credentials                                                                                             | Confirmed                       | Closed               |
| R3-ISSUE-014 | P2       | Release Resolver      | Downloads lack cancellation and cache single-flight                                                                                                         | High-risk, pending reproduction | Pending fix          |
| R3-ISSUE-015 | P2       | UI architecture       | RemoteWorkspaceController has not yet become the unified write entry                                                                                        | Confirmed                       | Closed               |
| R3-ISSUE-016 | P2       | UI projection         | RemoteWorkspaceProjection is not fully wired and may misproject local tabs                                                                                  | Confirmed                       | Closed               |
| R3-ISSUE-017 | P2       | Mobile UI             | Phone Source group-header states and names may degrade and distort                                                                                          | High-risk, pending reproduction | Pending fix          |
| R3-ISSUE-018 | P2       | Design system         | New remote UI has arbitrary sizes and ad-hoc alpha                                                                                                          | Confirmed                       | Pending verification |
| R3-ISSUE-019 | P2       | Documentation         | Architecture, plan, coverage, and real-machine record states drift                                                                                          | Confirmed                       | Fix in progress      |
| R3-ISSUE-020 | P1       | Release evidence      | Historical real-machine records cannot prove current HEAD                                                                                                   | Confirmed                       | Pending verification |
| R3-ISSUE-021 | P1       | Lifecycle             | Disconnections during handshake persistence are discarded, and dead connections are published as online                                                     | Confirmed                       | Closed               |
| R3-ISSUE-022 | P1       | Release               | Remote archives lack android/ios plugin MCP runtimes                                                                                                        | Confirmed                       | Closed               |
| R3-ISSUE-023 | P1       | Recovery              | Successful manual connections in recovery states do not emit reconnect, and Registries stop at recovering                                                   | Confirmed                       | Closed               |
| R3-ISSUE-024 | P0       | WSL Transport         | wsl.exe non---exec modes let default shells expand command variables early, and WSL installation falsely reports missing tar                                | Confirmed                       | Pending verification |
| R3-ISSUE-029 | P2       | Recovery              | Later reconnect is not retained while logical replacement is in flight, and current connection closure timing does not trigger                              | Confirmed (conditional)         | Pending fix          |
| R3-ISSUE-030 | P2       | Provider cancellation | Cannot cancel promptly while waiting for shared Registry refresh, and current production callers pass no signal                                             | Confirmed (conditional)         | Pending fix          |
| R3-ISSUE-031 | P2       | Recovery              | In crash-loop-stopped, `serve --daemon` fails from lock conflicts, and automatic recovery cannot launch remote services                                     | Confirmed (static)              | Pending fix          |
| R3-ISSUE-032 | P2       | Lifecycle             | When Supervisors themselves are unresponsive there is no force-kill fallback, and stopping and restarting can only error                                    | Confirmed                       | Pending fix          |
| R3-ISSUE-033 | P2       | Documentation         | Startup automatic-reconnection copy and §7.1 write "last 7 days", while code does not filter by 7 days                                                      | Confirmed                       | Pending fix          |
| R3-ISSUE-034 | P1       | Recovery              | When container PID 1 does not reap child processes, zombie Supervisors are judged lock holders, and Docker devices cannot connect before container restarts | Confirmed                       | Closed               |
| R3-ISSUE-035 | P2       | Diagnostics           | When `serve --daemon` fails, it does not surface causes before Supervisors write state, existing Supervisor states, or system service states                | Confirmed                       | Closed               |

## Issue Details

Complete locations, old paths, and round-by-round records for closed items are preserved in `git show a17a875588b8d66c2bee49236292e174df651363:docs/architecture/r3-source-server-remote-open-issues.md`; the summaries below do not raise original verification levels.

### R3-ISSUE-001: Formal Release Validators Still Validate Old Remote Assets

- Severity: P0
- Confidence: Confirmed
- Status: Pending verification
- Phenomenon: new build chains generate only `source-server-release.json` and four `pixcode-server-*.tar.gz`, while formal `release:validate` still requires `manifest-*.json` and `components/**`.
- Impact: clean release directories fail stably; dirty directories may pass validation with old artifacts without validating this round's truly released Source Server archives.
- Evidence:
  - `build:remote:assets` in [`.gitlab/ci/30-build.yml`](../../.gitlab/ci/30-build.yml) collects only descriptors and four archives;
  - Upload contracts in [`.gitlab/ci/50-release.yml`](../../.gitlab/ci/50-release.yml) contain only new artifacts;
  - `validateRemoteAssets()` in [`scripts/validate-release-artifacts.mjs`](../../scripts/validate-release-artifacts.mjs) still recognizes only legacy manifest/components;
  - `gitlabCiBuildGraph.test.ts` and `validateReleaseArtifacts.test.ts` separately validate two mutually exclusive contracts, lacking end-to-end integration tests.
- Closure conditions: validators strictly validate descriptor versions, four targets, filenames, size, SHA-256, URLs, and real archives; build outputs can directly pass formal release validation; old residues do not affect results.

#### Fix Record 2026-09-13

- Status: Pending verification
- Fix commit: the commit on `feat/multi-device-remote-3-real-ssh-feature` containing this record (`fix(release): validate Source Server descriptor and archives`)
- Root cause: build/upload ends had switched to descriptor+archive contracts, `validateRemoteAssets()` had not synchronized, and `build:remote:assets` switching deleted shared-directory old-artifact cleanup. Reproduction: validating a "6 platforms + descriptor + 4 archives" directory with real scripts threw `missing remote manifest: manifest-darwin-arm64.json`; when directories retained old manifests, corrupting archives or even deleting descriptors could pass.
- Fix: changed `validateRemoteAssets()` to `validateSourceServerRelease()`, validating descriptor `schemaVersion`, versions, four targets, `fileName`, `version`, `urls` (must contain safe relative paths pointing to archives), `sizeBytes`, `sha256`, and real archives, and fail-closed rejecting residual `manifest-*.json` / `components/` and unreferenced `pixcode-server-*.tar.gz`; `build:remote:assets` cleans root-directory artifacts it owns before copying; `docs/desktop-ci-cd.md` validate descriptions synchronized.
- Automation verification: `packages/desktop/test/validateReleaseArtifacts.test.ts` was rewritten for the new layout (including target constants and integration assertions with `@pixcode/shared`'s `SOURCE_SERVER_RELEASE_TARGETS`); `gitlabCiBuildGraph.test.ts` added assertions that "CI-collected target sets == validator-expected sets, with cleanup before copying".
- Runtime verification: not run on real tags / `ci*` pipelines; closure requires confirmation at the next `CI_RELEASE_BRANCH=1` drill.
- Remaining risk: `scripts/upload-oss.sh` still retains `manifest-*.json` special-case branches (dead code, not cleaned); after validators reject legacy residues, manually placed old files in runner shared directories directly block validate, requiring directory cleanup before retry.

### R3-ISSUE-002: Preload Loses Workspace Scope

- Severity: P1
- Confidence: Confirmed
- Status: Closed
- Phenomenon: when Main delivers `ScopedServicePort`, it carries `workspacePath`, `workspaceIdentity`, and `workspacePurpose`; Preload forwarding retains only `attachmentId`, `sessionId`, `target`, and `sourceServerId`.
- Impact: remote sessions Renderers register lack workspace and purpose information; when entering Source conversations from projects, independent logical sessions may not be created, and original project sessions may rebind to conversation backing workspaces.
- Evidence:
  - Main payloads in [`packages/desktop/src/main/desktopRemoteSessions.ts`](../../packages/desktop/src/main/desktopRemoteSessions.ts) contain complete scopes;
  - [`packages/desktop/src/preload/index.ts`](../../packages/desktop/src/preload/index.ts) truncates the above three fields;
  - [`packages/desktop/src/renderer/src/remoteWorkspaceServicePortBridge.ts`](../../packages/desktop/src/renderer/src/remoteWorkspaceServicePortBridge.ts) is already prepared to parse those three fields;
  - [`packages/ui/src/root/useRemoteWorkspaceHistory.ts`](../../packages/ui/src/root/useRemoteWorkspaceHistory.ts) depends on session path/purpose to decide whether to create new conversation sessions.
- Closure conditions: Main, Preload, and Renderer share strict payload schemas; the three fields are retained end-to-end; integration tests prove projects and conversations use different logical sessions without sharing the same `remoteSessionId`.
- Current progress (2026-08-28):
  - Shared strict payload schemas were added and are jointly consumed by Main, Preload, and Renderer; Preload no longer manually rebuilds payloads by allowlist;
  - Focused tests cover Main payloads, real Preload listener → Renderer parser passthrough, missing-scope fail-closed, unbound sessions directly binding conversations, and project → conversation using independent logical sessions;
  - Real SSH Electron pending case `conversation-session-ssh-remote-project-conversation-scope.test.ts` passed on `linux-amd64-dev`, proving project/conversation use different `remoteSessionId` while reusing the same Window Host; artifact: `desktop-e2e-20260828023242575-p87386-071a9e0ea38732ee`.
  - Current HEAD `86f5701e10` passed real SSH runtime re-verification again: `dev@localhost:2222` handshook to Source `32a10b89-141c-469b-aa97-850f41ab7deb`; project `/home/dev` returned `remoteSessionId=58423030-60c1-4dda-b21e-3c5254b7d08a`, and conversation `/home/dev/.pixcode/workspace/default` returned `remoteSessionId=a1188548-5cfe-4162-ae74-b4cf1315dd6f`. Both retain their stable identities, conversation binds explicitly returned `workspacePurpose=conversation`, and connection requests all completed Renderer attachment ready ACKs.

### R3-ISSUE-003: Phone Attachments Can Access Terminal RPC

- Status: Closed
- Current contract (2026-10-22): paired phones should support terminals; Terminal prohibitions in the historical fix below have been
  [Phone Terminal Recovery Contract](../web-remote-control/web-remote-control-architecture.md#start-call-borders-with-office-xss-relations)
  replaced. Allowlists and other channel limits continue to be retained, restoring only Terminal, with desktop service surfaces unchanged.

#### Fix Record 2026-08-28

- Status: Closed
- Root cause: Window Hosts treated complete `ServiceCollection`s as attachment authorization, excluding Source Management only by denylist; `ITerminalService` was therefore registered to `web-remote-replayable` `ChannelServer`s.
- Fix: changed `ServiceCollection.exposeOnChannelServer()` to explicit allowlist policies; Window Hosts maintain independent reviewed channel contracts for mobile attachments, explicitly excluding Terminal and Source Management, with unreviewed new channels failing closed by default; Desktop attachments retain complete service surfaces.
- Verification: mobile in-memory RPC calls to Terminal returned Unknown, and underlying `terminal.create` did not execute; Desktop Terminal RPC still succeeded; 18 items across 5 related test files passed; `pnpm typecheck` and `pnpm lint` passed.
- This round's real SSH re-verification excluded phones per user requirements and added no phone real-machine evidence.

### R3-ISSUE-004: Explicit Disconnection During Retrying Cannot Close

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: `disconnect()` mistakenly treated online physical owners as criteria for whether Source lifecycles exist; unexpected disconnections had already removed those owners, so explicit disconnection only cleaned recovery timers and returned early. Already-started recovery flights also had no Source-level cancellation owners, and late successes could still republish online.
- Fix: explicit disconnection first captures all Source Profiles, then cleans recovery states and uniformly publishes offline; identified Sources' connect flights hold cancellable owners, disconnect invalidates old flights, asynchronous boundaries check cancellation signals before publishing states, and late connections only release without publishing online or reconnect events.
- Verification: 24 Manager focused tests passed, covering multi-Profile retrying-disconnect, cancelling all timers/probes, and in-flight late successes; three Registry, Main, and Renderer terminal-state focused tests passed; real-timer minimal reproductions remained offline with no recovery counts and no new connections; full unit suites passed 13,247 items across 1,496 files; `pnpm typecheck`, `pnpm lint`, and `pnpm verify:pre-push` passed.
- Current HEAD `86f5701e10` passed real SSH/process fault-injection re-verification: after stopping the dedicated `pixcode-ssh-linux-amd64` container, Sources moved from "connected" to "connecting"; calling `disconnectSource(sourceServerId)` on the real `ISourceServerManagementService` used by mounted `SourceServerManagementPanel`, Host logs recorded `source-server-management.disconnectSource OK (3.1ms)`, and states immediately became "not connected". After restoring containers and waiting 6 seconds, states remained "not connected" without late reconnect revival; after tests, containers, daemons, and Desktop all recovered online.
- Interaction boundary: settings pages and Sidebars currently display "Disconnect" only when aggregated status is online, with no clickable user entries during retrying/connecting. This round therefore proves production Renderer → MessagePort RPC → Host → Manager runtime contracts, not pure UI click paths; if products require users to actively cancel during recovery, interaction entries must be added or button visibility adjusted.

### R3-ISSUE-005: Different Profiles of the Same Source May Produce Two Logical Owners

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: Registries treated SSH/WSL/Docker route keys simultaneously as pre-handshake lookup keys and post-handshake final owner keys; after Managers reused physical connections by `sourceServerId`, different Profiles' entries still published online separately, and workspace joins checked only the same entry.
- Fix: after handshakes, Registries atomically claim canonical Source entries by `sourceServerId`; route entries losing contention hand pending logical sessions to canonical owners, reclaiming only wrappers/subscriptions and retaining route aliases. When recovering Sources obtain new handles through other Profiles, they change generation for handles, active targets, `remoteSessionId`, and generation on the same canonical entries without creating second owners.
- Verification: added same-workspace, different-workspace, reverse-order concurrent handshake, cross-Profile recovery takeover, and Main canonical target join tests; 103 items across 5 related test files passed; `pnpm typecheck` and `pnpm lint` passed; minimal runtime replays converged from `connectionCount=2/logicalSessionCount=2` to `1/1`, both requests returned the same `remoteSessionId`, and `findSessionForWorkspace()` hit uniquely.
- Current HEAD `86f5701e10` passed real dual-Profile SSH re-verification: Profile A `dev@localhost:2222` and Profile B `dev@127.0.0.1:2222` both belonged to Source `32a10b89-141c-469b-aa97-850f41ab7deb` after handshakes; both routes opening `/home/dev` returned `remoteSessionId=58423030-60c1-4dda-b21e-3c5254b7d08a`. After the second route completed, Host topology remained `connections=1, logicalSessions=2`, with the two logical sessions corresponding to project and conversation respectively, without generating second project owners.

#### Supplementary Fix Record 2026-09-13 (review finding RV-P1-3)

- Phenomenon: when Registry `connect()` hits already-online Source entries, it directly obtains `sourceServerId` without normalizing workspace identities to `remote:server:*`; when callers carry legacy route identities (Renderers manually reconnecting non-generation-changed entries, or Hosts supplementing route identities for contextless connects), owner deduplication comparing original values misses, the same workspace publishes second online logical sessions, and `connect()` returns legacy identities as authoritative values. After Main normalizes at bind time, the two sessions share keys, `findSessionForWorkspace()` throws "matched multiple logical sessions", and Controller `resolveSource` and Automation target resolution fail accordingly.
- Root cause: the same rule that "after Source identities are known, identities can only be stable" was written separately in three places—handshake online publication, Source owner handoff, and `bindWorkspaceContext`—and missed the fourth place, direct joins of online entries. Startup automatic reconnection accepts only stable entries, so end-to-end triggering is narrow, but Host invariants are definitely violated.
- Fix: Registries extracted `applyStableWorkspaceIdentity()`, uniformly called by handshake online publication, owner handoff, and online-entry join paths; `connect()` normalizes first when `sourceServerId` is known, then participates in owner matching and returns.
- Verification: `windowRemoteConnectionRegistry.test.ts` added "reuse the sole owner and return stable identities when joining online Sources with legacy identities" and "immediately normalize to stable identities when opening new workspaces on online Sources with legacy identities", failing before fixes and passing 44 items after; for adjacent Host remote-connection tests, `pnpm architecture:check --changed`, `pnpm typecheck`, and `pnpm lint` results see commit descriptions.

### R3-ISSUE-006: After Profile Deletion, Managers May Still Reconnect Using Old Routes

- Status: Closed

#### Fix Record 2026-08-28

- Product semantics: deleting current physical/recovery/connecting Profiles equals explicitly disconnecting whole Sources; remaining Profiles are retained only as manually connectable routes and do not participate in automatic takeover.
- Root cause: old `forgetProfile()` deleted only display states and some indexes, without deleting `OnlineConnection.profileIds`, Source-level `reconnectInputs`, timers/flights, and resolved targets/secrets within them; after deletion, old recovery owners could still enter transports.
- Fix: Managers uniformly handle Profile lifecycles with `removeProfile()`. When deleting current owners, first cancel timers/flights and remove online/recovery owners, then publish `profile-removed` terminal invalidation, release transports, and set only remaining known Profiles offline; deleting non-current Profiles cleans only themselves. Both unidentified and identified connection flights hold cancellable owners, and late asynchronous results do not republish deleted Profiles.
- Verification: 115 items across four Manager, Management Service, Directory, and Window Registry focused test files passed, covering online, retrying, unidentified/identified in-flight, non-current Profiles, and persistence failures; `pnpm verify:pre-push`, because upstream affected analysis encountered deleted files, automatically upgraded to full unit suites, passing 13,258 items across 1,496 files, with `pnpm typecheck` and `pnpm lint` passing. In real production-class runtime replays, after deleting current SSH Profiles, Sources were terminal offline and remaining Profiles offline; after waiting through the first 2-second recovery window, old hosts had no new probes and automatic reconnection counts were 0.
- Current commit `6a1de7485c` completed real Electron + SSH `linux-amd64-dev` re-verification: `pnpm bootstrap:with-remote` built and uploaded 3.9.1 linux-x64 archives, and Desktop connected through `dev@localhost:2222` to Source `32a10b89-141c-469b-aa97-850f41ab7deb`; another `dev@127.0.0.1:2222` Profile was created, explicitly disconnected, then used to establish current physical connections, while retaining two usable Profiles, `localhost` and `linux-amd64-dev`. After settings pages confirmed deletion of the current `127.0.0.1` Profile, Hosts recorded `source-server-management.removeProfile OK (20.3ms)`, Sources immediately displayed "not connected", deleted Profiles and credential references disappeared from Directory, and remaining routes stayed offline. In the 136-second observation window from deletion at 14:51:33 to Desktop stopping at 14:53:49, there were no new `connecting window-scoped remote source`, `remote-connected`, retry, or reconnect records, fully crossing 2/4/8-second recovery and 2-minute offline probe boundaries, proving no old-route retries or other-route automatic takeover. Test-added Profiles were cleaned, Desktop stopped, and Sources recovered to pre-test offline states.

### R3-ISSUE-007: Automatic Recovery Continues Retrying When Encountering User-Action States

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: retry and offline probe each maintained termination conditions and hardcode-recognized only `SourceServerUpgradeRequiredError`; install/identity/non-retryable terminal states already published by `connectOnce()` were later overwritten by schedulers. Hosts simultaneously forwarded only `retrying/offline`, so pending states could not close logical recovery.
- Fix: Managers uniformly terminate automatic paths at three entries—update disconnects, 2/4/8-second retry, and 2-minute probes—by public error codes, original `retryable`, and recovery owner states; owners retain actionable states, and sibling Profiles close as terminal offline. Hosts reuse pure recovery policies, converting pending and `failed + retryable:false` to existing `recoverable:false` closes without modifying Registry, relay, main, or realtime delivery contracts.
- Verification: 110 items across four Manager, recovery policy, Window Registry, and Directory focused test files passed, covering install/upgrade/identity, ordinary `retryable:false`, offline probes, update disconnects, same-Source multi-Profile, transient budgets, and manual recovery; fake-timer runtime replays crossing 4/8-second and 2-minute boundaries added no probes. `pnpm typecheck`, `pnpm lint`, and `oxfmt --check` for new policy/test and this issue document passed; lint reported only existing repository warnings.
- Real-machine verification: current fix commit `9b56031ac2` executed `pnpm bootstrap:with-remote` and real Electron `pnpm dev:desktop`, connecting SSH `linux-amd64-dev` (Ubuntu x64, user `dev`) through CDP 9229 to Source `32a10b89-141c-469b-aa97-850f41ab7deb`. At 15:49:40 UTC, `/home/dev/.pixcode/server/bin/pixcode` was temporarily moved away and daemons were normally stopped by backup launchers; about 2 seconds later UI closed directly from first recovery to "not connected / remote has uninstalled PixCode Server", retaining 3 project histories. The 176-second observation window fully crossed 2/4/8-second and 2-minute probe boundaries; UI entered neither 2/3, 3/3, nor offline probes; Hosts published only one more terminal close after first recoverable closes; logs had no new connect, remote-connected, upload, or recovery-budget records; remotes remained `stopped` throughout. After restoring launchers and waiting 8 seconds, there was still no automatic revival; after users explicitly clicked "Reinstall and connect", online recovered at 15:55:03; after Desktop exited, remotes remained 3.9.1 `ready`, and temporary backups were cleared. Screenshot evidence is in `packages/desktop/.e2e-artifacts/r3-issue-007-live-20260828-9b56031a/`.
- Real-machine coverage boundary: this confirms SSH install-required, Desktop continuous logical terminals, and explicit recovery; identity-change, ordinary `retryable:false`, and Mobile replayable remain covered by focused state matrices, without falsely reporting real tests by modifying shared installation identities or unestablished phone pairing environments.

### R3-ISSUE-008: Startup Automatic-Reconnection Preferences Are Discarded by Complete AppSettings Schemas

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: `remoteStartupAutoReconnectEnabled` entered only patch schemas; when SettingService merged patches and re-executed complete AppSettings schemas, explicit `false` was stripped before disk writes; Host gates themselves already existed, and the original ledger judgment that "Hosts do not read it" has been corrected.
- Fix: complete schemas added optional boolean fields, retaining old configurations' missing-field-means-enabled behavior without triggering migration; per product decisions, global `remoteDefaultAssetInstallMode` was deleted from AppSettings, patches, settings pages, i18n, and SSH form prefill chains. Route-level `assetInstallMode`, Profile persistence, and release resolvers are unchanged; new-connection dialogs fixedly reset to `local-download-upload` on each opening, avoiding hidden "last choice" preferences.
- Verification: 68 items across 6 focused test files passed, covering schema full/patch, SettingService cross-instance rebuilds, Host `false/true/undefined` three-state gates, settings pages retaining only startup switches, i18n deletion, and new-form reopen resets; full `pnpm test:unit` passed 1497 files / 13271 tests (plus 1 file / 11 tests skipped), `pnpm typecheck` passed, and `pnpm lint` had 0 errors (only existing repository warnings).
- Process-level verification: two independent Node/tsx processes sequentially executed "SettingService writes false" and "new processes re-read then call `runStartupReconnectBatch`", observing `readAfterProcessRestart=false`, candidate enumeration 0 times, reconnect 0 times, and result `[]`, proving persistence facts take effect before Host recovery.
- Real-machine verification: at commit `645958b80b`, executed `pnpm bootstrap:with-remote` and real Electron `pnpm dev:desktop`, operating SSH `linux-amd64-dev` (Ubuntu x64, `dev@localhost:2222`) through CDP 9229. First explicit connections completed 74.2 MB Source Server archive uploads and installed/handshook 3.9.1; Source `32a10b89-141c-469b-aa97-850f41ab7deb` displayed "connected"; settings pages displayed only "Reconnect automatically at startup", no longer showing global "default resource download method"; new SSH routes' advanced options still displayed "download locally then upload / remote server download" defaulting to the former, and saved Profiles' `remote-download` was retained. After turning switches off and restarting, at 16:47:02 Hosts recorded `Source Server startup reconnect finished, online=0, failed=0`, and pages remained "not connected"; at 16:47:54, after users explicitly clicked connect, states recovered to "connected", proving manual paths are not gated. After re-enabling and restarting again, at 16:48:57 Hosts recorded `online=1, failed=0`, recovering online without user action; corresponding screenshots are in `packages/desktop/.e2e-artifacts/r3-issue-008-live-20260828-645958b8/`. After tests ended, Dev Desktop was stopped and local `setting.json` and `credentials.json` were restored from pre-test SHA-256 backups; original unconfigured switches, 4 Profiles, and 6 histories all recovered.

### R3-ISSUE-009: No Explicit Terminal State After Phone Bridge Rebuild Budgets Are Exhausted

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: `scheduleBridgeRecoveryRetry()` treated `null` returned by bounded backoff as silent stopping without converting "recovery budget exhausted" into terminal states; by then Desktops had released old attachments, while phones still retained degraded protocols, service registrations, and old React Roots.
- Fix: after budget exhaustion, reuse existing `renderBootstrapFailure()` terminal boundaries, publish `connection-recovery-timeout`, sequentially destroy service registrations, protocols, requesters, and terminal transports, and render error pages with whole-page retry entries. Normal recovery, 1s/2s/5s budgets, same-flight `recoveryId`, and per-generation bridge generations remain unchanged.
- Verification: external relay entry integration tests truly drove initial bridges, hard degrade, four consecutive bridge-open failures, and 1s/2s/5s fake timers, confirming terminal error pages, remote session registration cleanup, protocol/transport release, no open sends after budget exhaustion, and manual reload; 12 items across 4 related test files passed, `pnpm typecheck` passed, and `pnpm lint` had 0 errors (only existing repository warnings).

### R3-ISSUE-010: Late Closes of Source Settings Old Ports May Delete New-Generation Services

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: Renderer stores saved bare `IServiceAccessor` only by `sourceServerId`, and port closes also deleted only by that ID; after Port B overwrote Port A, A's late close therefore deleted current B. Bridges simultaneously used `connectViaMessagePort()` returning only services, losing lifecycle handles needed to proactively release old connections.
- Fix: store registration items carry attachment identities, services, and disposers, using entry objects as owner tokens; when registering B, first set B as current owner, then proactively dispose A. Each registration returns releases bound to its own entry, and closes delete only when that entry remains current owner. Renderer bridges changed to `createMessagePortServiceConnection()` retaining idempotent disposers, reusing existing `attachmentId` registrations and calling owner-aware releases on port close.
- Verification: added store owner and real MessageChannel bridge regression tests covering B remaining usable after A→B→A-close, replacements proactively disposing A, deletion only on B close, and repeated-release idempotency; 14 items across 4 related focused files passed, `pnpm typecheck` passed, and `pnpm lint` had 0 errors (only existing repository warnings). `pnpm verify:pre-push`, because branches already had deleted files, automatically upgraded to full unit suites, passing 13,269 items across 1,496 files, with 5 items across 3 unrelated files timing out under high concurrency; separate reruns of the three files passed all 35 items.
- Real-machine verification: commit `d8a919b7ee` executed `pnpm bootstrap:with-remote` and `pnpm dev:desktop`, connecting SSH `linux-amd64-dev` (`dev@localhost:2222`) through CDP 9229 to Source `32a10b89-141c-469b-aa97-850f41ab7deb`, with remotes running 3.9.1. Model settings first registered attachment `source-settings-fa670e48-...`, then consecutively requested `source-settings-7c315610-...` and `source-settings-0e7c8ddd-...` through real Preload → Main → Window Host chains; after the second generation change, Hosts remained `connections=1, logicalSessions=1, attachments=4`, without growing to 5. Latest attachments' subsequent `model-provider.getDisplayOrder/getAllCached/getProviderRegistrySnapshot/getAll` all succeeded; after page refresh, remote Sources remained selected, provider and model lists were usable, and pages did not enter loading/error. Screenshots are in `packages/desktop/.e2e-artifacts/r3-issue-010-live-20260828-d8a919b7/after-two-replacements.png`. After tests ended, temporary Sources/Profiles/credentials were cleaned through management services' "Remove all connections", restoring `sourceServers=[]` and original 4 Profiles, and Desktop stopped; direct SSH checks showed remote daemons still 3.9.1 `ready`.

### R3-ISSUE-011: Multi-Workspace Logical Replacement Is Not a Complete Atomic Operation

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: Registries used whole Source entries as rollback units, but per-workspace `onSessionReconnected`
  as external commit units; after workspace A's Controller/Main generation had published, workspace B failures still rolled A's
  internal session maps back to old generations. Controller replacement simultaneously lacked Registry epoch commit CAS,
  and after failures could retain provisional sources/subscriptions that had already lost logical owners.
- Fix: logical replacement changed to per-workspace serial prepare/commit. Registries place only currently uncommitted pairs into
  rollback sets, promoting generations through `isCurrent + commit` when Controller snapshots succeed and epochs/owners remain valid;
  committed siblings never participate in later rollbacks again. Physical Sources remain online during single-workspace replacement failures, and retries and
  budget exhaustion handle only still-disconnected workspaces. Controllers execute Registry CAS before commits and, on CAS/read failures,
  silently discard provisional sources, subscriptions, and pending replacements, retaining previous-generation offline trusted projections.
- Verification: 136 items across four Registry, Controller, Desktop Main attachment, and Mobile replayable focused test files
  passed; added coverage for dual-workspace second-item failures, retrying only uncommitted workspaces, post-commit notification exceptions, physical disconnection again after commits, and
  Controller CAS cleanup.
  `pnpm typecheck` and `pnpm lint` passed (lint had only existing repository warnings). In minimal runtime replays, workspace A converged from
  `session-1/gen1` to `session-3/gen2/online`, workspace B remained `session-2/gen1/disconnected`, and only B
  received terminal closes; Registry and external projections fully agreed on both workspaces' sessionId/generation.
- Real-machine verification: commit `927f819ca4` executed `pnpm bootstrap:with-remote` and real Electron `pnpm dev:desktop`, through
  CDP 9229 connecting SSH `linux-amd64-dev` (Ubuntu x64, `dev@localhost:2222`) to Source
  `32a10b89-141c-469b-aa97-850f41ab7deb`, uploading and running 3.9.1 linux-x64 releases. Opening
  `/home/dev/r3-issue-011-a`, `/home/dev/r3-issue-011-b`, and Source conversations stabilized Hosts at
  `connections=1, logicalSessions=3, attachments=4`. After the first real `pixcode restart --json`, the three old sessions
  failed closed simultaneously and all changed generation and recovered within about 2.6 seconds. Then, using one-time fault injection present only in this real-test build and deleted after tests,
  B's first `onSessionReconnected` was rejected: A changed generation once from `7b9f032a-...` to
  `7f940331-...`, conversations changed generation once to `d37b04dd-...`; B retained old `eb878642-...` without producing external ghost
  generations, and changed generation in independent retries about 0.5 seconds later to `d61d448a-...`. Logical sessions remained 3 throughout,
  attachments converged as `1 → 3 → 4`, and final settings pages displayed devices online with 2 projects still present. Screenshots are in
  `packages/desktop/.e2e-artifacts/r3-issue-011-live-20260828-927f819c/after-fault-recovery-settings.png`.
  After tests ended, temporary fault injection, Sources/Profiles/credentials/history, and remote test directories were removed, restoring pre-test settings; remote
  daemons remained 3.9.1 `ready` with `runningTaskCount=0`.

### R3-ISSUE-012: Provider API Key Plaintext Persistence Specifications Conflict with Implementation

- Severity: P2
- Confidence: Confirmed
- Status: Won't fix (premise failed, 2026-09-13)
- Phenomenon: R3 main specifications and release security gates require Provider stores not to contain plaintext API Keys; current implementation and downgrade-compatibility documents require ordinary Providers to retain plaintext in `config.json#options.apiKey` while simultaneously writing encrypted mirrors.
- Impact: release security gates cannot be satisfied simultaneously with implementation, and later developers may perform destructive cleanup under wrong specifications or falsely report Secret scans.
- Evidence:
  - [`docs/architecture/r3-source-server-remote-architecture.md`](./r3-source-server-remote-architecture.md);
  - [`../archive/remote-r3/r3-source-server-release-test-plan.md`](../archive/remote-r3/r3-source-server-release-test-plan.md);
  - [`docs/model-provider-opencode-config.md`](../model-provider-opencode-config.md);
  - `packages/services/src/model-provider/modelProviderService.ts` (deleted with Provider refactoring M2).
- Closure conditions: clarify real compatibility-period strategies; unify architecture specifications, storage documents, and Secret scans; if dual writes continue, clarify different security boundaries for ordinary Providers and Start Plan.

#### Decision Record 2026-09-13

- Basis: Provider refactoring merges (route A, Q3) accept plaintext Personal Config; `modelProviderService`, `pixcode.apiKeyCredentialKey` encrypted mirrors, and provider-sync read-only validation paths have all been deleted, and code no longer contains `apiKeyCredentialKey` references. Main specification §8 has changed to "settings page binds locally + Provisioning one-way delivery" and no longer requires Provider stores to have no plaintext; release test plans originally requiring that gate have been archived.
- Conclusion: both ends of the "specification and implementation conflict" no longer exist, so it closes as `wont-fix`. Subsections describing that mirror in `docs/model-provider-opencode-config.md` were deleted the same day.

### R3-ISSUE-013: First Directory Migration Failures May Leave Orphan Credentials

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: `migrateProfileTarget()` copied legacy secrets to new Profile keys before Directory settings commits, while `migrateLegacyRemoteEntries()` held no before state for those writes. After settings failures, initialization allowed retries with new `profileId`, so first-generation keys permanently lost references; when passwords and private-key passphrases copied in parallel, first-failing Promises also let other late writes cross rollback.
- Fix: first migrations use whole Directory writes as credential transaction boundaries, recording each target key's old value and restoring all this round's changes before returning on any credential or settings write failure; passwords and private-key passphrases changed to sequential waiting, forbidding late saves. When existing `connectionProfiles` serve as commit authority, secrets are no longer copied for excluded temporary Profiles.
- Verification: added three regression groups for rollback after settings failures with retries under new Profile IDs, dual-credential partial-failure late writes, and temporary Profiles not entering commit sets; all 38 `sourceServerDirectory.test.ts` items passed, `pnpm typecheck` passed, and `pnpm lint` had 0 errors (only 38 existing repository warnings).
- Real-machine verification: commit `8d25737576` executed `pnpm bootstrap:with-remote` and `pnpm dev:desktop`, using SSH `linux-amd64-dev` (`dev@localhost:2222`, user `dev`) through CDP 9229 (falling back to Playwright CDP under Electron skills after `agent-browser` daemon startup failed) to connect to real Source `32a10b89-141c-469b-aa97-850f41ab7deb`; UI/Host logs confirmed `direct-tcpip channels established`, remote `PixCode v3.9.1`, successful handshakes, and link readiness.
- Isolated migration replay: in independent `/tmp` data directories, pre-seeded one legacy SSH entry and encrypted legacy credentials; first Desktop startups used one-time `ENOSPC` settings faults hitting `setting.json`; Host logs recorded `Source Server directory initialization failed`, at which point `migrationVersion=null`, Profile/history were both 0, and credentials retained only legacy keys. After removing faults and restarting the same Desktop, final `migrationVersion=1`, Profile/history referenced the same canonical Profile, and credentials had only legacy + canonical keys with consistent decrypted values; Profiles/Sources temporarily created by connection verification in real settings were cleaned and restored through Directory APIs, and isolated directories were moved into `/tmp/.Trash/`.

### R3-ISSUE-014: Release Resolver Downloads Lack Cancellation and Cache Single-Flight

- Severity: P2
- Confidence: High-risk, pending reproduction
- Status: Pending fix
- Phenomenon: descriptor/archive fetches do not fully pass AbortSignal, concurrent requests for the same version/target share no single-flight, and may operate on the same cache files simultaneously.
- Impact: downloads continue after user cancellation; multiple Sources downloading simultaneously may race delete/download/rename, with Windows behavior especially requiring verification.
- Evidence: [`packages/desktop/src/host/sourceServerReleaseResolver.ts`](../../packages/desktop/src/host/sourceServerReleaseResolver.ts).
- Closure conditions: add cancel, concurrency, and Windows cache race tests; identical cache keys share download flights; underlying fetches stop when all callers cancel; cache files publish atomically.

### R3-ISSUE-015: RemoteWorkspaceController Has Not Yet Become the Unified Write Entry

- Status: Closed

#### Fix Record 2026-08-28

- Root cause: controller handlers were all optional, and production assembled only `open-conversation`; Root continued exposing scattered connection, disconnection, project-opening, reconnection, and closing callbacks to Sidebar, Settings, Dialog, and tab lifecycles.
- Fix: six handler classes changed to strongly typed required, completely assembling single controllers within `useRemoteWorkspaceHistory` by Source/attachment/persistence owner and providing them to UI through Root providers; ordinary Profile connections uniformly carry `open-conversation` completion intent. Project selection, device disconnection, workspace reconnection, and user-close all dispatch first, then enter existing owner helpers.
- Verification: focused tests for controller full intent/error propagation, Root production wiring, Settings disconnect, and Sidebar forbidding direct `disconnectSource` passed; full unit suites (1500 passed, 1 skipped), `pnpm typecheck`, and `pnpm lint` passed. `pnpm bootstrap:with-remote` built successfully, and `VITE_PIXCODE_E2E_STORE_BRIDGE=1 pnpm dev:desktop` started successfully listening on CDP 9229.
- Real SSH/CDP (2026-08-28): using SSH alias `linux-amd64-dev` (`dev@localhost:2222`, passwords injected by test environments) to connect to real devices, remote `~/.pixcode/server/current.json` was `3.9.1`, device `4fedce9b49f0`, Source Server `32a10b89-141c-469b-aa97-850f41ab7deb`. After ordinary settings-page connections completed, `conversation` tabs for `/home/dev/.pixcode/workspace/default` opened automatically with `workspaceIdentity=remote:server:<sourceServerId>:/home/dev/.pixcode/workspace/default`; after disconnection, cards changed from "connected" to "not connected" and remote attachments/sessions were released; reconnecting generated new `remoteSessionId` and reopened conversations. Then selecting `/home/dev` from conversations opened projects, with projects and conversations using different `remoteSessionId`; after triggering user-close through real tab closes, projects were removed and conversations retained.
- Automated SSH E2E: 1 `E2E_SSH_REMOTE_PROJECT_CONVERSATION_SCOPE` item passed, report [`desktop-e2e-20260828-153721-524`](../../packages/desktop/.e2e-artifacts/desktop-e2e-20260828-153721-524/summary.md). Pending-cancel manual reviews executed in the same round failed because proxy sockets closed only about 1.5 seconds after 30-second assertion windows (`desktop-e2e-20260828-153846-870`); that failure path does not involve this issue's controller write-entry changes and was not counted toward R3-ISSUE-015 closure conditions.

### R3-ISSUE-016: RemoteWorkspaceProjection Is Not Fully Wired and May Misproject Local Tabs

- Status: Closed

#### Fix Record 2026-08-29

- Status: Closed
- Fix commit: `aecaf1f410`
- Root cause: `buildRemoteWorkspaceProjection()` used all `input.tabs` to build `openWorkspaces`; local tabs have no `remoteSessionId` and were then mislabeled `disconnected` by `stateForOpenWorkspace()`. Simultaneously, Sidebar, Root, and Source management panels did not fully consume projection join results.
- Fix: `openWorkspaces` first filters by unified remote-tab determination; `executionContexts` retains all local/remote tabs and associates open workspaces only for remote contexts. Sidebar merged into single projection computations, Root Source open-tab sets and Source management panels' device Profile/aggregate states changed to read from projections; local-tab regression and production-wiring tests were added, and boundary contracts were written into remote workspace specifications.
- Automation verification: 56 items across 6 affected UI test files passed; full unit tests passed 13,290 items across 1,500 files (1 file skipped, 11 items skipped); `pnpm typecheck` passed; `pnpm lint` had 0 errors (retaining 38 existing warnings). `pnpm verify:pre-push` first rounds failed from old static assertions; after correcting those assertions, equivalent full `pnpm test:unit` passed.
- Runtime verification: `VITE_PIXCODE_E2E_STORE_BRIDGE=1 pnpm dev:desktop` successfully completed Desktop/Host builds, Electron listened on CDP 9229, and Renderers loaded PixCode pages displaying local and remote historical workspaces. Real local + SSH remote mixed TabStore/Projection/Sidebar re-verification was added; for details see SSH/CDP records below.
- Remaining risk: real attachment facts are still not injected by that projection at all entries, and remote workspaces' ready/attaching details must continue to be verified by each attachment lifecycle; that risk does not put local tabs into `openWorkspaces`. Phone `/remote` relay real machines are outside this SSH environment and retain focused mobile tests, belonging to independent cross-end verification items.

#### Real SSH/CDP Re-verification 2026-08-29

- Environment: `pnpm bootstrap:with-remote` and `pnpm dev:desktop`; SSH alias `linux-amd64-dev`, `dev@localhost:2222`, real password authentication completed by connection wizards.
- Connection result: Source `32a10b89-141c-469b-aa97-850f41ab7deb` displayed "connected/just online"; connection wizards closed normally after SSH channels, Server startup, and handshakes.
- Projection result: real TabStore read 13 workspace tabs (6 local, 7 remote); dynamically loading current `buildRemoteWorkspaceProjection` yielded 7 `openWorkspaces`, `openWorkspaces` contained no local, 6 local `executionContexts` all carried no `attachmentState`, and two SSH Source IDs were correctly retained.
- Sidebar result: after switching to project views, real DOM showed "local machine", two connected Source groups, and two unconnected pending groups; local workspaces were not drawn as disconnected remote groups.
- Disconnect/reconnect: after really clicking "Disconnect" on `4fedce9b49f0 · dev`, cards became "not connected", corresponding remote tabs were retained and projection rows became `disconnected`; after clicking "Connect" again, cards recovered "connected" and three target workspaces' `remoteSessionId` recovered.
- Source management panel: real cards displayed `dev@localhost:2222`, `online`, `2 projects`, with device states and Profile facts rendering normally.
- Boundary: runtime used only `desktop-continuous` attachments; no extra Host/Agent was created. Real phone `/remote` relays and Source management mobile denylists are outside this SSH environment and continue verification through focused mobile tests.

### R3-ISSUE-017: Phone Source Group-Header States and Names May Degrade and Distort

- Severity: P2
- Confidence: High-risk, pending reproduction
- Status: Pending fix
- Phenomenon: phones cannot read Desktop-only management channels and can group only from workspace identities, lacking Source displayName and aggregate states.
- Impact: when attachments are actually usable, generic "remote device" or "not connected" may still display; tasks are operable, but state copy misleads.
- Evidence: phone workspace projections and Source grouping UI data sources lack display/status authoritative fields.
- Closure conditions: without opening Source management capabilities, project necessary read-only Source display facts through existing workspace attachments; add mobile online/offline/recovering display tests.

### R3-ISSUE-018: New Remote UI Has Arbitrary Sizes and Ad-Hoc Alpha

- Severity: P2
- Confidence: Confirmed
- Status: Pending fix
- Phenomenon: new wizards still contain forms such as `rounded-[14px]`, `rounded-[10px]`, `size-[22px]`, `border-warning/35`, and `border-success/35`.
- Impact: does not comply with root [`DESIGN.md`](../../DESIGN.md) fixed radius/size and semantic surface token rules, making themes and later visual maintenance prone to drift.
- Evidence: arbitrary Tailwind values in remote wizards, connection states, and continuity UI.
- Closure conditions: replace with existing repository tokens/component sizes; add multi-theme contrast/visual regression evidence for descriptor tokens and continuity panels.

#### Fix Record 2026-08-29

- Status: Pending verification
- Fix commit: `b53f1652c4`
- Root cause: prototype exact pixels and transparent strokes entered remote UI JSX classes directly, bypassing existing radius/size/semantic surface tokens; existing layout tests also treated some arbitrary classes as expected output.
- Fix: remote connection method cards changed to `min-h-32`, `rounded-lg`, `rounded-md`, and `size-5`; connection panels, LinkRail, settings-page offline dots, and Source boundary dialogs uniformly use existing semantic border/surface tokens, removing component-level alpha and 340/180px fixed values; added remote UI token conformance checks and descriptor/continuity token four-theme parsing and contrast tests.
- Automation verification: 37 items across 6 related UI test files passed; full `pnpm test:unit` passed (1501 files / 13293 tests, 1 skipped file / 11 skipped tests); `pnpm typecheck` passed; `pnpm lint` had 0 errors (38 existing warnings).
- Runtime verification: Electron test environments verified settings pages and connection dialog device/connection-method steps through CDP 9229; PixCode Light/PixCode Dark screenshots archived in `packages/desktop/.e2e-artifacts/r3-issue-018-live-20260829/`; SSH/WSL/Docker descriptors and state tokens displayed normally in screenshots.
- Remaining risk: connecting state panels and continuity dialogs have not yet been separately screenshotted in current Electron sessions; semantic token contrast already has automation coverage, but final visual artifacts for both scenario classes must still be added before closing the issue.

### R3-ISSUE-019: Architecture, Plans, Coverage, and Real-Machine Record States Drift

- Severity: P2
- Confidence: Confirmed
- Status: Fix in progress
- Phenomenon: main specifications, completion plans, conversation specs, UI specifications, release plans, coverage matrices, and real-machine records respectively use different calibers such as "in design, in implementation, code complete, real-tested, partial/planned"; some build documents still describe legacy manifests/components.
- Impact: current facts and release remaining items cannot be reliably judged, and old artifacts or old architectures are easily misused.
- Evidence:
  - [`r3-source-server-remote-architecture.md`](./r3-source-server-remote-architecture.md);
  - [`../archive/remote-r3/r3-source-server-remote-completion-plan.md`](../archive/remote-r3/r3-source-server-remote-completion-plan.md);
  - [`remote-domain-simplification-and-conversation-workspace-spec.md`](./remote-domain-simplification-and-conversation-workspace-spec.md);
  - [`../archive/remote-r3/r3-source-server-release-test-plan.md`](../archive/remote-r3/r3-source-server-release-test-plan.md);
  - [`../testing/conversation-session-e2e-coverage-matrix.md`](../testing/conversation-session-e2e-coverage-matrix.md);
  - [`../archive/remote-r3/r3-source-server-expanded-live-test-record-2026-08-21.md`](../archive/remote-r3/r3-source-server-expanded-live-test-record-2026-08-21.md).
- Closure conditions: establish unified current-candidate status entries recording specification states, candidate SHA, automation results, real-machine artifacts, blocked environments, and release conclusions; other documents reference that entry and no longer separately maintain drifting current states.

#### Fix Record 2026-09-13

- Done: added `docs/remote/README.md` as remote main-chain reading entry and registered it in AGENTS.md; main specification §1 status changed to "implemented (baseline `fad93b9e57`)", §7.1 startup reconnection gate field changed to `lastOnlineAt`, added §8.4 device management contracts, §9.1 incorporated control-end per-table inventories, §15 incorporated Provider merge leftovers; domain simplification specifications marked Phase 0–4 implemented; `desktop-remote-session-renderer-reattach.md` gate descriptions changed to "Host device-level 7 days + Renderer does not filter by connected history"; 18 process / review / real-machine record documents moved into `docs/archive/remote-r3/`, all inbound links (including `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml`) changed to archive paths; `r3-remote-ui-redesign.md` deleted §11–§19 historical logs and marked prototypes not in repository; `pixcode-agent-remote-deployment.md` and `server-remote-workspace-connection.md` added old main-chain status notes; coverage matrices corrected nonexistent spec references for SSH-P0-LIFE-03.
- Not done: unified "candidate SHA + automation results + real-machine artifacts" release status entries are still shared by this document and `docs/testing/r3-remote-full-rerun-2026-09-10.md`; after R3-ISSUE-001 / 020 close, adding release conclusions in this document can close this item.

### R3-ISSUE-020: Historical Real-Machine Records Cannot Prove Current HEAD

- Severity: P1
- Confidence: Confirmed
- Status: Pending verification
- Phenomenon: commits bound to SSH and expanded real-machine records are not ancestors of current HEAD; current branches later modified automatic upgrades, workspace recovery, conversation, OAuth, Team Plan, and mobile bridge.
- Impact: historical records can prove fault modes and early capabilities but cannot serve as current candidate release sign-off.
- Evidence:
  - SSH record baseline `d684ee1af7`;
  - expanded record baseline `069250a399`;
  - current baseline `ed0fe80b1391`;
  - release plans still have WSL, launchd, physical phones, long stability, and current commit artifact gaps.
- Closure conditions: on final candidate SHA execute and archive necessary SSH, Docker, Windows WSL, Mobile, update, uninstall/reinstall, permission/elicitation, and recovery tests; artifacts are self-contained and independently reviewable by other machines; coverage matrices synchronize with results.

### R3-ISSUE-021: Disconnections During Handshake Persistence Are Discarded, and Dead Connections Are Published as Online

- Status: Closed

#### Fix Record 2026-09-13

- Root cause: close events are routed by Source key rather than connection identity, and "connection closed but not yet published" has no state carrier.
- Fix: `connectOnce` hands closes to `handleUnexpectedClose` only after registering connections as online owners, passing connection objects; pre-publication closes only record reasons, publication points check that marker after sibling joins, and on hits dispose and throw handshake-period close errors with `retryable:true`, taking existing connect failure paths. `handleUnexpectedClose` checks `online.connection === connection` and directly ignores late closes or closes not belonging to owners. Main specification §7.1 added "pre-publication disconnection" items.
- Verification: `sourceServerConnectionManager.test.ts` added 3 items (handshake-period close → failed retryable, sibling handshake-period close joins owner, handshake-period close during retry ladders continues to next tier); before fixes all 3 failed, after fixes all 37 passed; `sourceServerHostReleaseWiring.test.ts` passed; `pnpm typecheck`, `pnpm lint` (0 errors), and `pnpm architecture:check --changed` passed. No real SSH/Docker runtime fault injection was performed.

### R3-ISSUE-022: Remote Archives Lack android-emulator / ios-simulator Plugin MCP Runtimes

- Status: Closed

#### Fix Record 2026-09-13

- Status: Closed
- Root cause: when deleting legacy asset chains, responsibility for "build and assert official plugin MCP runtimes" fell to no link in new staging chains.
- Fix: MCP runtime lists in `scripts/build-desktop-agent-cli.mjs` added `@pixcode/android-emulator-plugin` and `@pixcode/ios-simulator-plugin`; that script is the sole build entry shared by Desktop and Source Server staging; after copying each plugin, `stage.ts` added `assertOfficialPluginRuntime`, throwing errors when manifests are missing or `${PIXCODE_PLUGIN_ROOT}/...` files referenced by `mcpServers` do not exist. R2 specifications added "official plugin MCP runtime invariant" items.
- Automation verification: `packaging.test.ts` added 2 fail-closed cases (missing MCP entry, missing manifest), failing before fixes and passing after; existing plugin staging cases added assertions that `dist/mcp/server.js` is packaged; `runtime-asset-scripts.test.ts` list assertions synchronized.
- Runtime verification: after locally deleting `apps/pixcode-cli/packages/{android-emulator,ios-simulator}-plugin/dist`, executed `pnpm --filter @pixcode/server-cli stage --target linux-x64`; build chains actually rebuilt both plugins, and `runtime/packages/*/dist/mcp/server.js` for all four MCP plugins existed in `pixcode-server-linux-x64.tar.gz`, taking about 1 minute. Real CI `build:remote:assets` was not run.
- Remaining risk: `stageRelease` now validates all copied `*-plugin` directories; if future official plugins declare mcpServers but are not in build lists, staging will explicitly fail rather than silently be incomplete, which is expected behavior.

### R3-ISSUE-023: Successful Manual Connections in Recovery States Do Not Fire Reconnect, Leaving Registries in Recovering

- Status: Closed

#### Fix Record 2026-09-13

- Status: Closed
- Root cause: reconnect event publication responsibility was scattered across three callers rather than placed at Managers' sole publication points knowing "not online → online"; newly added manual `connect()` paths did not copy that responsibility.
- Fix: `connectOnce` publication points use `reconnectInputs.has(sourceServerId)` (written on first publication, deleted on explicit disconnection) to determine "republication", and on hits fire one `onDidReconnect` after `setState(online)`; deleted `.then(fire)` in `scheduleOnlineRetry` and `enterOfflineProbe` and explicit fires in `updateServer` to avoid double triggering. Registry takeover comments updated synchronously. Main specification §7.1 added "`onDidReconnect` sole source of truth" items.
- Verification: `sourceServerConnectionManager.test.ts` added 2 items (manual connections during retrying and during offline both fire once and later timers no longer trigger), both failing before fixes and all 39 passing after; `windowRemoteConnectionRegistry.test.ts` and `sourceServerHostReleaseWiring.test.ts` passed (3 files, 85 items); `pnpm typecheck` and `pnpm architecture:check --changed` passed; oxlint had 0 errors on changed files. Electron E2E and real SSH/Docker disconnection injection were not run; no integration tests were written for Host wrapper → Registry linkage.
- Behavior change: when different Profiles manually connect back to recovering Sources, old wrappers now first receive reconnect and set entries back to online, and provisional entries take join branches rather than takeover branches; both paths result in unique canonical entries. `updateServer` no longer fires reconnect for Sources that have never been online (previously had no consumers).

### R3-ISSUE-024: wsl.exe Non-`--exec` Mode Lets Default Shells Pre-Expand Command Variables, Causing WSL Installations to Falsely Report "Remote Missing tar"

- Severity: P0
- Confidence: Confirmed
- Status: Pending verification
- Phenomenon: Windows 3.12.0 (`0d926421`) connecting to WSL Ubuntu, five-step dialogs at "Deploy PixCode Server" stages reported "Remote server missing tar, cannot extract PixCode Source Server. Please install tar and retry."; the same machine connected normally with online 3.12.1 old main chains. Logs had no deployment logs before `[connect-remote] caught error`; failure points were `detectRemoteTarTool` prechecks in `transportAdapter.installOrUpdate` local upload branches; those prechecks require remote exit codes of 0, so it could only be "script succeeded but `tar=` was empty".
- Root cause: `WSLBackend.exec` / `execDirect` start with `spawn("wsl.exe", ["-d", distro, "-u", user, "--", "bash", "-lc", command])`. Node adds double quotes to arguments containing spaces/quotes and escapes internal double quotes; wsl.exe without `--exec` hands the entire original command line after `--` to users' default shells for `-c` execution (microsoft/WSL `WslClient.cpp` non-exec branches use entire commandLineString as argv[0], executed through users' default shells with -c). When outer bash parses that double-quoted string, it first expands `"$tar_tool"` to empty strings, inner `bash -lc` actually receives `printf 'tar=%s\n' ""`, remotes output `tar=` with exit code 0, and prechecks determine tar is missing. The same mechanism also silently disabled `installOrUpdate` expired staging cleanup loops (`$candidate`, `${name##*-}`) and `probeSourceServer` `$status_pid` liveness checks on WSL. Old main chains referenced only `$HOME`-class environment variables (outer expansion results identical), and deployment locks (`77433f1616`) and agent wrapper writes each performed disk detours, so it was never exposed.
- Evidence: isolated probes using real `detectRemoteTarTool` + libuv `quote_cmd_arg` rules + `$SHELL -c <original tail>` stably reproduced the same error (stdout `tar=\n`, exit 0); changing to `--exec` argv direct passing or SSH backends' `/bin/sh -c '…'` wrappers both yielded `tar=tar`. Existing `remoteAssetPreflight.test.ts` 6 items all passed because fake backends directly returned correct text and could not cover quote chains.

#### Fix Record 2026-09-14

- Status: Pending verification
- Fix commit: the commit on `feat/multi-device-remote-3-real-ssh-feature` containing this record (`fix(remote): run wsl.exe commands in --exec mode so the default shell cannot pre-expand them`)
- Root cause: see above; responsibility boundaries are how `WSLBackend` delivers commands to wsl.exe, not preflight or error copy.
- Fix: `buildWslArgs` separators changed from `--` to `--exec`. wsl.exe parses argv under `CommandLineToArgvW` then directly execs `bash -lc <command>`; that parsing is inverse to Node quoting rules, and command bytes arrive at bash unchanged; login environments are still provided by explicit `bash -lc`. `exec` (deployment, upload streams) and `execSimple` / `execDirect` (identity resolution, `uname`, proxy probing) take effect simultaneously; preflight, error copy, and deployment lock/agent wrapper existing disk paths are unchanged.
- Automation verification: `packages/server/test/wslBackend.test.ts` added "exec and execSimple both pass argv directly with --exec, commands are not secondarily parsed by default shells" and changed 3 `--` argument expectations to `--exec`; before fixes 3 items failed, after fixes 18 passed. `wslProxy`, `remoteAssetPreflight`, `sourceServerTransportAdapter`, `remoteDeployLock`, and `remoteAssetInstaller` totaled 6 files and 75 items passing; `tsc -b packages/server`, `pnpm architecture:check --changed`, oxlint, and oxfmt passed. Isolated probes: real `buildWslArgs` → libuv quoting → `CommandLineToArgvW` rule parsing back to argv then direct exec; for four real commands—tar preflight, complete asset preflight, Source Server probe, WSL gateway probing—all round-tripped byte-identically, real `detectRemoteTarTool` returned `tar`, and `probeSourceServer` parsed normally.
- Runtime verification: not run on real Windows/WSL. Closure conditions: Windows real machines using this fix build connect to WSL Ubuntu, five-step dialogs reach "link ready", expired `~/.pixcode/server/.bootstrap-*` directories are cleaned, and when `status.json` is alive `ensureDaemon` no longer repeatedly `serve --daemon`.
- Remaining risk: `--exec` requires distro PATH to resolve `bash`, consistent with existing `bash -lc` dependencies; scripts previously masked by outer shells (stale staging cleanup, `$status_pid` checks, gateway `route=` lines) truly execute for the first time on WSL, with semantics consistent with SSH paths. If users' default shells are not POSIX shells, old paths would have failed with nonzero exit codes; new paths no longer go through them.

### R3-ISSUE-029: Subsequent Reconnects Are Not Retained While Replacements Are in Flight

- Status: Pending fix, current production timing not triggered; registered 2026-10-11, review check baseline `f5c233df918e` (CR-02).
- Responsibility location: `handleConnectionReconnected` in `windowRemoteConnectionRegistry.ts`. With existing flights it returns directly; after flights end stale it neither retries nor rechecks whether new reconnects were received.
- Evidence: handoff probes separately ran real Registry, ChannelClient, and Manager + Registry linkage. Only when waits unrelated to old connections were injected during replacements was the second reconnect discarded and waiters remained pending. In production order, old connections are disposed first and RPC rejected, old flights close in the same tick, and reconnects 2 seconds later recover normally.
- Current handling: registration only, no runtime state added. In future, if replacements add waits that do not end with transport closure, this item must be rechecked.
- Later fix boundaries: entries record pending reconnects, terminal closes clear them; after old flights complete, rerun serially. Two replacements must not execute in parallel because rollback operates on entry-level state.
- Closure conditions: cover independent waits spanning two reconnects, terminal closes, late rollback, and real RPC disconnection closure; shared entries retain only one generation of recovery owner.

### R3-ISSUE-030: Provider Shared Refresh Waits Are Not Connected to Single-Caller Cancellation

- Status: Pending fix, currently no production callers pass signal; registered 2026-10-11, review check baseline `f5c233df918e` (CR-07).
- Responsibility location: `generateWorkspaceText` / `testProviderModelConnectivity` in `pixcodeAgentService.ts` do not consume signal while waiting for `ensureAccountProviderConfigSynced`.
- Evidence: in real Service probes, after cancellation they still waited for refreshes to end, then closed with AbortError; protocol clients check signal before issuing subsequent requests, so cancelled model requests are not executed. That evidence proves closure delay, not cancellation failure.
- Current handling: registration only. When the first production callers supporting cancellation connect, single waiters race signal; shared `accountConfigSyncByClient` refreshes continue to completion and cannot be cancelled by one caller for refreshes other callers depend on.
- Closure conditions: when one waiter cancels it rejects promptly, other waiters can still complete, and cancelled model requests are not sent; shared refresh failures still propagate to uncancelled callers.

### R3-ISSUE-031: Automatic Recovery Cannot Bring Up Remote Services in crash-loop-stopped

- Status: Pending fix; registered 2026-10-20 in [Stop and Restart the Remote Service](../issues/remote-daemon-lifecycle/01-stop-restart-remote-service.md) discussions, static check, not runtime-reproduced.
- Phenomenon: after Core crashes 5 times within 5 minutes, Supervisors enter `crash-loop-stopped`, still holding data-root locks and control. Status `pid` read by probes is empty, and Desktop automatic recovery executes `serve --daemon`; that command special-cases only ready / starting / `stop-failed`+`pid:null` and does not first stop existing Supervisors. In fallback mode new Supervisors fail to seize locks, in service mode waiting for ready times out, devices remain at connection failure and repeat failures every 2 minutes.
- Current handling: new whole-process-tree `pixcode restart` and device-card "Restart remote service" let users manually exit that state.
- Pending decision: `crash-loop-stopped` itself is protection against infinite crash restarts, and automatic recovery should not bypass crash budgets. Candidate directions are to identify that state then stop automatic recovery, display "Needs handling · remote service repeatedly crashes", with restart as main operation; that would change five-state mappings and device-card main operations and requires product confirmation.
- Closure conditions: after product plans are determined, cover crash-loop state probes, automatic recovery termination, and UI mappings, and reproduce crash budget exhaustion on real remotes.
- Runtime reproduction (2026-11-03): local Docker systemd containers (linux/arm64, root, no linger) installed official 3.17.2, keeping one
  SSH session; after ready, 5 `kill -9` Core entered `crash-loop-stopped` (units still active). Afterwards every Desktop connection was
  `Starting Source Server` → `[ssh] exec channel failed: code=1` → about 25.7 seconds `Timed out waiting for Server ready`
  (no status suffix, `remote-connection-timeout`), continuously reproducing; in the same state, updating to new versions in Desktop ways stops old Supervisors through online handoffs,
  and connections recover after updates. Failure information since R3-ISSUE-035 carries `running supervisor: state=crash-loop-stopped`;
  automatic recovery and UI mappings still await product decisions.

### R3-ISSUE-032: No Force-Kill Fallback When Supervisors Themselves Are Unresponsive

- Status: Pending fix; registered 2026-10-20 (same discussion Q11).
- Phenomenon: when Core hangs, Supervisors first IPC shutdown, SIGKILL after 5 seconds; but when Supervisors' own event loops hang and control requests time out, `pixcode stop` / `restart` only return `source-server-control-unresponsive`, neither cleaning nor killing.
- Current handling: accepted in first phase, device cards display "remote service unresponsive", users must log into servers to handle.
- Later fix boundaries: after confirming identities by `server.lock` pid and ownerToken, SIGTERM → SIGKILL Supervisors, Core exits itself due to IPC disconnection; must cover pid reuse, service manager hosting, and Windows named pipes.
- Closure conditions: hung Supervisors can be safely replaced by `restart` without mistakenly killing other roots' or other users' processes.

### R3-ISSUE-033: Startup Automatic Reconnection "Last 7 Days" Copy Is Inconsistent with Code

- Status: Pending fix; registered 2026-10-20.
- Phenomenon: settings-page "Reconnect automatically at startup" explanations and §7.1 state machines write "devices online within the last 7 days"; Host candidate enumeration sorts by `lastOnlineAt` but does not filter by 7 days, and saved connections do not lose startup reconnection eligibility from long disuse. Additionally, explicit disconnections refresh `lastOnlineAt`, so just-disconnected devices rank first at next startup.
- Handling direction: correct copy and §7.1 based on code behavior, or products decide to restore 7-day gates; after choosing one, synchronize case directories.
- Closure conditions: copy, specifications, and candidate enumeration are consistent, with unit tests covering candidate ranges.

### R3-ISSUE-034: Zombie Supervisors in Containers Are Judged Lock Holders

- Status: Closed; registered 2026-11-03 by ZCT-2117275161536565248 (Windows 3.17.2, Docker workspace).
- Phenomenon: connection logs were `Reusing running Source Server` → `Reused Source Server did not respond` →
  `PixCode Server daemon exited before ready (code=1 signal=none); check …`. The same container that day from 3.17.1 background-retried about 260 rounds
  with identical errors; after upgrading to 3.17.2, it re-entered that state after about 85 seconds; connections remained impossible before container restarts.
- Root cause: when container PID 1 is programs like `sleep infinity` that do not reap child processes, Supervisors and Core become zombies after abnormal deaths.
  Probes use `kill -0` to determine snapshot Core PIDs alive and reuse old ports; after handshake failures they execute `serve --daemon`; when new Supervisors
  seize locks, `/proc/<pid>/stat` still exists and starttime is unchanged, so identity determination treats zombies as live lock holders, reporting
  `Another PixCode Server instance is already running` and exit 1 (fallback mode output discarded by `stdio: ignore`).
- Reproduction: local Docker (linux/arm64) official 3.17.2, `docker run --entrypoint sleep … infinity` containers through Docker transport
  installation connections then `kill -9` Supervisor and Core, both becoming `Z` states; two Desktop reconnections reproduced the above logs verbatim and
  `remote-connection-unknown`. After the same operations in `--init` containers, old processes were reaped and reconnections succeeded. Why Supervisors and Core initially died
  cannot be confirmed from client logs.
- Fix direction: Linux liveness reads `/proc/<pid>/stat` state fields, `Z`/`X` treated as processes not existing, applicable to locks with and without identities
  ([R2 §9 lock-holder liveness](r2-server-cli-and-daemon.md#core-liveness)).
- Closure conditions: Docker transport pending E2E covers "lock holder is zombie", failing before fixes and entering directory selection after; p0 and affected remote
  case regressions pass.

#### Fix Record 2026-11-03

- Status: Closed
- Fix commit: the commit containing this record
- Fix: `runtime/lock.ts`, when reading Linux process identities, first looks at `/proc/<pid>/stat` state fields, treating `Z`/`X` as processes not existing;
  identity-less old-format locks likewise exclude zombies before `kill(pid, 0)`. Lock acquisition, `stop --wait` / `restart` stop waiting, and uninstall guards share that determination.
- Automation verification: pending E2E `conversation-session-remote-zombie-lock-docker` (local Docker linux/arm64, Docker transport)
  before fixes connections failed at `PixCode Server daemon exited before ready (code=1 signal=none); check …`, locks were not taken over
  (`local-docker-20261103051543-9d6a22`); after fixes directory selection was entered, new Supervisors held locks, zombies remained unchanged
  (`local-docker-20261103051901-114865`).
- Runtime regression: same batch `ssh-remote-p0`, `ssh-remote-connection-p0`, Docker / SSH residual lock takeover, stopping remote services, and uninstall passed;
  restarting remote services, server updates, Core startup failures, starting reuse, and detached daemons failed in shared containers affected by remote releases rewritten by preceding cases,
  each passing when rerun in independent containers. Under `--systemd`, shared home peer takeover, server root replacement, p0, and OS service registration passed.
- Remaining risk: not run on x64 remotes, Windows clients through Docker Desktop, or real cross-machine networks; why user-site Supervisors and Core initially
  died remains unknown. Probes still reuse zombie Core old ports by `kill -0`, recovering by fallback after one extra failed handshake.

### R3-ISSUE-035: Startup Failure Information Lacks Known Remote Causes

- Status: Closed; registered 2026-11-03 by ZCT-2117253090228297728, ZCT-2117256800886456320, ZCT-2117256940728745984
  (macOS 3.17.2, SSH root) and R3-ISSUE-034.
- Phenomenon: Group A from 3.17.1 every connection reported `Timed out waiting for Server ready` after about 27 seconds, with no status suffix; 9 updates all took offline
  switches (control unreachable) then reported the same error. This indicates no Supervisor wrote state within 25 seconds, causes exist only in remote journals or discarded
  stderr, and tickets cannot locate them. Local Docker has excluded crash-loop-stopped, Core crashing immediately on startup, extremely slow CPU, and update handoff interruption
  explanations; remaining explanations require remote evidence to distinguish.
- Fix direction: on CLI failures, per [R2 §7.1](r2-server-cli-and-daemon.md#71-release-package-staging), append existing Supervisors' real-time states, pre-state-write Supervisor failure summaries, and OS service
  states; first sentences and error codes unchanged.
- Closure conditions: SSH pending E2E covers lock-acquisition failures (fallback and systemd startup modes) and crash-loop-stopped failure information;
  p0 and affected remote case regressions pass.

#### Fix Record 2026-11-03

- Status: Closed
- Fix commit: the commit containing this record
- Fix: `serve --daemon` (including `restart` startup segments), when no state was written this time, appends `running supervisor`, `supervisor`, and `service`
  three facts; when Supervisors fail before writing state they write `run/supervisor-startup-failure.json`; after OS service wait failures, query unit states once
  (2-second limit). Error first sentences and public codes unchanged, Desktop unchanged.
- Automation verification: pending E2E `conversation-session-ssh-remote-supervisor-lock-failure` and
  `conversation-session-ssh-remote-crash-loop-detail` (local Docker linux/arm64). Before fixes default runners had only
  `PixCode Server daemon exited before ready (code=1 signal=none); check …` (`local-docker-20261103050918-39c99c`);
  under `--systemd`, when locks were held by live processes with consistent identities but not answering control, only suffix-less `Timed out waiting for Server ready`
  (`local-docker-20261103060008-685e72`), verbatim consistent with Group A sites. After fixes detached fallback reported
  `… (supervisor: Another PixCode Server instance is already running)`, crash-loop additionally carried
  `running supervisor: state=crash-loop-stopped, last exit: …` (`local-docker-20261103051901-114865`); OS service additionally carried
  `service: ActiveState=failed SubState=failed Result=exit-code ExecMainStatus=1 NRestarts=5`
  (`local-docker-20261103054344-f1362a`, `local-docker-20261103054553-f1e1e8`). Regression scope same as R3-ISSUE-034 fix records.
- Remaining risk: which specific process holds locks on Group A remotes still requires remote evidence; locally confirmed that "live lock holders with consistent identities not answering control" can simultaneously explain
  all Group A connection and 9-update site phenomena. launchd branches were not run on macOS remotes, x64 remotes were not run.

## Connection Experience Follow-Up Topics (Outside RDUX Scope)

Source: [Experience Optimization Out-of-Scope Items](../issues/remote-connection-ux/01-remote-connection-ux-optimization.md#out-of-scope). None of the following were included in RDUX-03 implementation, nor do they modify state machines or phone recovery protocols.

| ID           | Follow-up topic                                                                                              | Status               |
| ------------ | ------------------------------------------------------------------------------------------------------------ | -------------------- |
| R3-ISSUE-017 | Phone Web device names and state display distortion; reuse existing issue, evaluate phone display separately | Pending fix          |
| R3-ISSUE-025 | Search, filtering, and grouping for more than 20 devices/projects                                            | Pending fix          |
| R3-ISSUE-026 | Idle timeout disconnection when devices are online but no projects are open                                  | Pending fix          |
| R3-ISSUE-027 | Local/remote scope ownership of unified settings partitions                                                  | Pending fix          |
| R3-ISSUE-028 | Real behavior verification of hooks under remote scopes                                                      | Pending verification |

## Remaining Work

- Release verification: R3-ISSUE-001, 020; WSL real-machine verification: 024. Historical automation passes cannot substitute final candidate / corresponding platform verification.
- Pending fix or pending reproduction: 014, 017, and follow-up topics 025–027.
- Pending verification: 018, 028; documentation and coverage state checks: 019.
- Conditional follow-up items: 029, 030; implement only when respective triggering premises change or new callers are added.
- Remote service lifecycle: 031 pending product decisions, 032 and 033 pending fix; source see [Stop and Restart the Remote Service](../issues/remote-daemon-lifecycle/01-stop-restart-remote-service.md).
- Closed items are no longer included in fix order. 012's won't-fix decision continues to be retained; do not reintroduce exited Provider plans.
- 2026-10-10 documentation convergence removed duplicate processes and expired UI rules; 019 remains fix in progress, and documentation link checks cannot infer that code, coverage, and final release evidence are all consistent.

## Single-Item Update Template

When later fixing single issues, append in corresponding sections:

```md
#### Fix Record YYYY-MM-DD

- Status: Fix in progress / Pending verification / Closed
- Fix commit: `<commit>`
- Root cause:
- Fix:
- Automation verification:
- Runtime verification:
- Remaining risk:
```
