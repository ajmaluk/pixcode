# R3 Merged Remote Automation Practical Testing Program

Export border: `harness/remote/**` It is an internal remote test deployment facility that does not enter open source trees; It depends on it directly. `r3RemoteMobileSite`,`r3RemoteProcess`,`r3RemoteProfiles`,`r3RemoteScheduler`,`r3RemoteSource`,`r3RemoteVpn` Single-detected synchronous exclusion. Public remote realization and independence E2E Reservations, exclusions for contract purposes `opensource/README.md`.

Current scope and acceptance criteria. 2026-09-07 continues to retain the full acceptance objective identified; Early branch names, environmental preparation processes and implementation gaps are historical records and cannot be the result of current operations. Enforcement of orders, environmental access and segregation of resources [harness README](../../harness/remote/README.md) Maintenance; See for example.[Matrix](r3-remote-automation-case-matrix.md) I'll see you at the stage.[Desktop SSH Guide Return](desktop-ssh-guide-regression.md) and date reports.

Complete acceptance requires 50 re-cycles, 2 hours long and steady; Current Harness soak-reconnect 10 rounds, soak-dual For 10 minutes. There is no substitute for one another. The completion of the complete slotting and the evidence of its operation remain the gaps in coverage, and this time no requirements are reduced, no changes are made and no claims are made for completion.

## 1. Decision-making confirmed

2026-09-07 Three rounds of drawing and 2026-09-08 follow-up confirmed conclusions (for a question-and-answer period, see the previous version of the history 2026-09-13):

- Scope: the entire long-range main line; Creates individual changes, behaviours, examples and evidence mapping, not limited to Provider happy path.
- Realism: Desktop, SSH, installation, RPC Documentation Agent Implementation is real and only model responses are controlled; Controlled relay does not allow for unmatched spins; There are other real models for acceptance and acceptance.
- Segregation: special account number or independence SSH (a) Packagings bearing down; Workspace subdirectories are not enough to isolate the whole picture Provider, evidence and Server; Do not take over the current user application data.
- Platform: macOS → Linux SSH Full return, Docker representative, mobile browser real play; WSL Separate Windows execution package, missing environments BLOCKED; Mobile browsers and mobile phones are registered separately.
- Means of implementation: WDIO Fixed Package + Agent (b) Explore gaps; New examples of first reading of semantics and key videos, and stable use of examples to repeat automatic receipts; Reservations dev: desktop Development portal acceptance.
- Baseline: clean / premerge R3 / supported-old Three categories; Old App, old Server and old data are separately certified and do not replace the full old environment with a version number or empty runtime fixure.
- Real model represents: account number Plan With account program **Team Coding Plan** (The Team project under the same existing login has been requested at a minimum request of independent Linux x 64; (a) Personal package 429 reserved for historical results only; API Key, use your own name. `ZAPI` Anthropic messages configuration / glm-5.3(The result of the bean buns was previously historical). The true request consumption cap has been lifted to cover the number of requests to be executed and to record the number of requests, failures, retests and service returns.
- Coverage strategy: behaviour and state transformation is fully covered, high-risk cross-specific, and the rest of the pairwise; Each cut is justified and justified by the representative without the global Cartesian accumulation.
- Slotting: smoke / full / soak; 50 cycles + 2 hours long and steady; The first complete acceptance included soak, time-consuming measurements by a run-off, and the slotting did not reduce the full acceptance range.
- (a) Disablement management: a reparable and testable infrastructure; (a) The pre-emergence, positioning and recording of product defects; (a) Disrupting the dependency path and continuing the independent path; The product rehabilitation is in an independent phase and the design issues are decided upon by the user.
- Process record: The required operation, steps, failure, clean-up and repair pre- and post-recording contract is in § 8.

## 2. Feature Summary and Scope Discovery

| Fields                      | Contents                                                                                                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operating mode              | implementation-handoff Delivery of implementable programmes and accepted examples, historical planning phase; The current realization list is maintained by a matrix and overwrite |
| Change layers               | presentation, option-source, draft-default, validation, commit-effect, persistence, recovery                                                                                       |
| Main areas                  | Connection/deployment/identity; Provider (a) Configuration and implementation; Workspace/dialogue/set-up; Restore cross end                                                        |
| We have to check.           | First-link barrier, re-connection, re-transmit. RPC, Source writes route, old configuration and identity migration, and constructs actual identity                                 |
| Conditional check           | SSH Platform capacity, Docker/WSL, browser replay, model accounts and real requests, old versions running and back                                                                 |
| NonVariance Check           | Local processes, single Windows Host, CLI Line up, line up. continuous/replayable Different source quarantine, no log secret                                                       |
| Non-extension product range | Remote cron automation, Direct URL New Product Entry, R4 Full Key Cleaning, Autorun After Crash, Any Multiple Window Role Switch                                                   |

Execute the first date must generate `change-map.json` Scans the R3 main line, merge increments and subsequent fixes, records files/signs, named semantic relationships, authoritative specifications, and relevant usage IDs. (a) The non-remote changes to fill out the exclusion grounds; Share facade, protocol, build and state owner not included by path remote/ssh And that's out. Unexplained remote-related change labels `unmapped`, completely overwhelms unaccepted. Static accessibility only provides clues and does not include all stagging file machines in remote usage.

### UI Surface Matrix

| scene / UI entrance                                            | Share realization / display draft owner            | Default/Acquisition                                            | Submit Action / Authority Droppoint                         | Patterns and isolation                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Add SSH / Device Connection Wizard                             | SSHDialog, Host Connection Management              | Target, installation confirmation, version door, first company | Connection Manager → Transport → Source daemon → attachment | I'm sorry, I'm sorry. No installation until confirmation; Local downloads must be clearly selected and asserted |
| Device Settings Page / sidebar / device picker                 | Controller program, Source                         | Sourceline, operational status, operationality                 | RemoteWorkspaceController → management/profile Services     | (b) Three-entry sharing of intentions; Offline without returning to local location                              |
| Segregation of projects from historical uses                   | Root history, open membership, TabStore            | Source/realpath/purpose, already has an attachment             | Since backing workspace, logical session, open set          | Separate Local/Far End with Path, Two Source, Project/Talking                                                   |
| Model Settings Page                                            | SettingsPage → Local ServiceProvider               | Local Provider draft, Configured Default; Local connection cwd | Local ProductionSettings Save successfully                  | Activate remote tab still edit local; No remote editing/manual sync entry                                       |
| Dialogue model selection / no model banner                     | useModelSelectionView, pane draft                  | Host Registry / Self-defence                                   | ModelSelect, CLI Create Model                               | remote-waiting I don't need a local candidate. Old package discards                                             |
| Skills/MCP/Plugins/Hooks/Subagents/Memory/Output/Settings-sync | Source scope with workspace scope hooks/attachment | online, user/project Scope, projection.                        | Selected Source Formal Configuration / Workspace File       | Localization of model pages does not override these settings; Cellular is closed                                |
| File/ Terminal/Git/Media                                       | Send RemoteWorkspaceRpcContrac                     | I'm not sure I'm going to be able to do that.                  | Remote service / filessystem / PTY / repo                   | Real remote IO; Client Local Capability Walking                                                                 |
| Session / list /ping in                                        | V4 pane, Controller Index Projection               | task address, owner/lease, CLI admission                       | Far CLI / Session / task index                              | Local/distant task without string; Denied, rejected. ACK, the only way queue                                    |
| Cell phone/remote                                              | browser projection, trusted attachment             | Existing Host/session Trustable. clientMode                    | Existing CLI The same CommandInbox                          | Replayable independent subscription; Do Not Create SSH/Host/Agent; Without prejudice                            |

### Shared And Divergent Behavior / State Owners And Commit Sinks

```text
Desktop model settings -> Local formal configuration submission -> trigger
                                          |
Main coordinator [Environment key/generation/registration, metadata only]
                                          |
Window Host now reads Local Source -> Remote Target.apply
                                          |
Remote official Store -> Account/Registry refresh -> New Model

First connection: applied / already-applied -> Workspace ready
      failed / rollback_failed / unsupported -> reject ready, release attachment to be built
Reconnect: new remoteSessionId -> restore workspace; only warning if re-registration synchronization fails

Desktop continuous ------+ +-> standalone desktop subscription
                         +-> Existing Host/CLI +-> A CommandInbox
Mobile replayable -------+ +-> standalone mobile gap/snapshot
```

- `sourceServerId` (b) The stabilization of the environmental identity of the equipment; `remoteSessionId` is a interchangeable connecting route; `workspaceIdentity?.trim() || workspacePath` is the isolation key, file/cwd with path.
- Host Directory. Yes. Source/Profile Sources of the facts; I am not sure what I am saying, but I am not sure what I'm saying. I can't replace him. Session text or text CLI runtime.
- Provision's Environment Key ** from translation target**, not Source ID. Same key workspace/window sharing light; Different lines with Sours allow for independent synchronization. Different. `syncId` Two apply not called the same replay.
- Configure static facts frozen in created **Model Object**. Normal next turn create new Model, the target is updated and the same is done Session The next turn should read the new configuration; The dynamic account, header, is taking a new contract and cannot claim that all rights of assurance are permanently frozen.
- Provider Sync only replaces the personal Layer, Configured Default, the narrow field of accounts and the allowlist certificate. Registry; Builtin Releaase, agent, locale, catalogue, non-allowlist.
- Personal Provider Config is the current contract; Logs, Trace, snapshot, artifact cannot divulge secret. The official store cannot be misconstrued as a "post leak".

### Codegraph Evidence / Feature Relationships

No callable codegraph; Tracks 1-2 semantic jump points using glt diff, exact RG, source code and test. Can not claim to have performed a codegrap or run a test. The following is a follow-up index review:

| Rank           | Feed / Current Direct Path                                                                             | Relationships and certification                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | desktopRemoteSessions → ProviderProvisioningEnvironmentCoordinator → remoteProviderProvisioningService | First company, ready, reconnect, reconnect. single-flight Old Host write-offs                                                         |
| must-inspect   | ProviderSettings/credentials Save Zoom node.ts source trigger → providerProvisioningSource/Target      | Recent snapshots, services/rollbacks, tarts, etc., delete                                                                             |
| must-inspect   | SettingsPage → Local ProviderSettings; useModelSelectionView → remote facade → turn-model              | Separation of editorial and executive authority; Current/Next Model Configure                                                         |
| must-inspect   | sourceServerReleaseResolver → sourceServerConnectionManager → transportAdapter → CLI release runtime   | Same version SHA Change, real installation in line with activity process                                                              |
| must-inspect   | useRemoteWorkspaceHistory → Controller/Registry → renderer port bridge                                 | Keeps a history of failure, clearly disconnected, old bag, open membership                                                            |
| must-inspect   | sourceSettingsServiceCollection SubagentsSection                                                       | No item user scope stitches with model selection; No proxy is just a risk candidate. We need to run.                                  |
| should-inspect | remoteWorkspaceRpcContract → full-forward services → mediaPreview/file/Git/terminal                    | New Channel Gathering and Source Authority; The contract remains v1 and the compatibility door should be rejected before distribution |
| invariant-only | windowHostAttachmentRpcPolicy, Core http.ts, task realtime / CommandInbox                              | No cell phone. provisioning/terminal/management; continuous work                                                                      |
| evidence-only  | SSH P0 formal/pending specs, CLI verify-remote-ssh                                                     | Re-enactment with naturals and fixure; Existing spec or old artifact does not represent current pass                                  |

### Graph Drift Candidates / Graph Delta

Recognized expired relationships: old `provider-sync` service/journal Old, Source Settings model-provider hook; They are replaced by automatic documentation, updating the current edge of the semantic map and the document entry. `pixcode-domain-cross-products.md` Old Double Queue, Desktop Provider Registry Authority Synchronization Description is also changed to current CLI/Environment Contract.

Local Delete does not undo remote certificates in historical documents and current listlist replace/delete and clashed with each other by [Provisioning Current Specifications](../remote/provider-provisioning.md) and the Target official store to modify the drift of the document, which is based on writing. The old R3 general multiple window does not commit to cancel specific cross-windows Lane and RCONV-16 (a) Contracts; The remaining undefined window role behaviour remains in the undefined section of the matrix.

## 3. Environment, materials and isolation

| Environment | Current round                                                                                    | Reality / Receiving and Inspection Border                                                                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E-SSH       | Current macOS Desktop → linux-amd64-dev Linux x64 SSH                                            | Passwords, real sshd, archive, Server/Agent Development portals; It's been measured that arias pointed to the machine Docker. SSH I can't claim to cross. WAN Authentication                                                 |
| E-ISO-A/B   | New Independence SSH Packagings, two separate Source, same absolute project path                 | Configure delete/damage, version switching, bill Core/Agent Quotas/authorities/network failures; Rebuildable per round                                                                                                       |
| E-SVC       | Independent target with user service manager                                                     | Systemd success, absence of bus environment restoration, genuine registration failure; E-SSH Only decached capabilities. This is it. `run-local-docker.mjs --systemd` Provide this target, server queue is not yet available |
| E-DKR       | Desktop Docker transport independent Linux container                                             | Real Docker proxy-stdio Representative, no."SSH To Docker Container                                                                                                                                                          |
| E-MOB       | Move Viewport Browser + Local Web + Visible Match Environment External Relay + Already SSH scope | Real pairing/attachment/Recovery; Browner. Automation is not. iOS/Android Physical evidence                                                                                                                                  |
| E-WSL       | Windows Desktop + WSL2                                                                           | Platform implementation package preparation, when Windows is missing BLOCKED; Do Not Lower Transport Release Doors                                                                                                           |
| E-OLD       | Authenticated old Desktop / Server / Data fixure                                                 | Three separate versions, sources, SHA, schema and & & & & & & & & & & & & & & & & & & & & & & & & & runability                                                                                                               |

Quarantine requirements:

1. Current Desktop SSH Aadapter Fixed Remote User `~/.pixcode/server`. CLI Supported by `--server-root`, which does not pass through the desktop portal; No locals. `PIXCODE_DATA_BASE_DIR` Or two project catalogues are treated as remote environmental isolation.
2. Special Local E2E (a) Profile + dedicated remote user/container; The real model only separates the selected representative configuration from the product by writing the port, and is then sent by the official documentation. No blind copying of the user's integrity. `.pixcode`. App Data/Chromium/CLI/Helper The directories must be checked separately: old Helper needs to be independent. `PIXCODE_HOME`, setting only `PIXCODE_DATA_BASE_DIR` and `PIXCODE_DESKTOP_HOME_DIR` Not enough to isolate it.
3. The fixture project is located in the actual workspace `.pixcode-e2e/<run>/<case>`; TwoSourcesusesame POSIX path Identification segregation; And keep a local workspace as a reverse pollution sentry.
4. Exclusive environmental serial execution `PIXCODE_E2E_MAX_INSTANCES=1`; Independent environments can be run in parallel with future runners and cannot share default installation root, provider store, port or video output.
5. The systemmd packaging shall not be considered completely isolated because of the use of the Private Cgroup namespace. Must last until startup `systemd-binfmt.service`, check that Docker VM's binfmt registration is unchanged, and check that the X64 target is in place. (a) Not verify the prefixed fixure prohibition; Do not go around failure by manually rewrite shared binfmt.
6. The failure only works for registered containers/users, connections and PID. PID Review start time, run path, releaseId(a) belong to; Not anymore. `pixcode-server.cjs` Name or old PID I guessed ownership. Do not operate host sshd, system network or fill shared disks.
7. Network and file failure priority external TCP Agent, limited test file system, authority control and supported service dependence injection. If there is no control point at the exact transaction stage, start with the test Seam and be single, and do not guess to write to the window by sleep.

## 4. Testing implementation chains and gaps achieved

```text
change-map + materials preflight
  -> This round of construction and archive content verification
  -> Clean profile / exclusive target / replay ready
  -> First installation and first connection barrier
  -> Standalone full test package [dev/config/identity/dialog/recovery/settings]
  -> Upgrade migration / Docker / Mobile / live representative
  -> soak
  -> evidence audit + cleanup audit + environmental conclusion

A dependency fails -> the branch BLOCKED_DEPENDENCY, save the root failure reference
           -> Continue resource-independent branches without batching the same timeout
```

### There are orders and capabilities.

```bash
node scripts/check-workspace-freshness.mjs
pnpm bootstrap:with-remote
pnpm dev:desktop

# Single pending existing WDIO entry; SSH credentials are injected in the controlled runtime environment.
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/manual-review/pending/<case>.test.ts'
```

`bootstrap:with-remote` Finally reset the restore options, but do not build the Desktop pool. WDIO Self-construct E2E Desktop; Alternative for development portal acceptance `pnpm dev:desktop`. Both have to be prepared from the same source state and cannot be WDIO PASS Writes as a validated development start-up. Skips the build allowed only when the source/configuration/product summary of the built receipt matches.

** Unified `preflight/smoke/full/soak` Runner not achieved**; These are subcommands, which do not fake a run-off pnpm script. A minimum of five capabilities are required:

| Work Packs                                       | Reuse                                                 | Capacity to need to be completed / Certificate of completion                                                                                                                        |
| ------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1 Operational inventory and resource management | WDIO runId, SSH helper, CLI verifier                  | (a) arias standard resolution, monopolization of target, capability detection, bild receipt, account type and request record; Identification when materials are missing BLOCKED     |
| H2 Product Connection and Life Cycle             | SSH dialog, cold reconnect pending                    | Show local downloads, R3 Supervisor/Core PID Identity, breakwire agency, cross-window/project control; Do not directly inject "connected" status                                    |
| H3 Sync and Model oracle                         | case-local replay, SSH reverse tunnel                 | Remote Store Summary/Registry reality provider/model/body, syncId/generation; Barrier Control Flow & & & & & & & & & & & & & & & &, does not match fail-closed                      |
| H4 Mobile/live Organization                      | dev: web-remote-control Existing contracts            | Move Browner pairing, real play, independent breakline; The actual model request contains both assistive/retest records, no caps on human consumption and no weight values recorded |
| H5 Records and audit                             | reporter, Electron window recorder, failure artifacts | Successfully represent video/keyshots, remote log windows, every step JSONL First failure to retain, prior and subsequent data reconciliation, cleanup audit, HTML/Markdown Summary |

H3 By reality SSH Reverse tunnel requests remote models to be sent to controlled response services; Control SSH Connection separated from model playback tunnel. Disconnect UI SSH Model response services should not be unexpectedly stopped, otherwise it cannot be proved that the remote mission continues on its own. Formally Configure Sync and Far Agent The execution must pass through the product chain, and the direct writing of the target configuration is prohibited and claims to pass simultaneously.

2026-09-08 Run-run supplement: general Provider fixture must be empty Built-in The layers can go into Registry independently. They can't rely on the machine. E2E Built-in Completes the field. Needed Visibility Provider group, Model enabled, requiresMfjsToolSchema complete properties, and reasoningLevel/maxOutputTokens the option Map; The visible disabled seed is still disabled. Otherwise the local default model triggers a legitimate Registry rejection when it is sent to an independent remote. The folder cannot be miscalculated as having a synchronised failure.

## 5. Realization of products and history

Each round is recorded and verified:

```text
Git HEAD + working tree change summary + Node/pnpm/build configuration
  -> archive descriptor [version,target,SHA,size]
  -> Upload/install event [local-download-upload]
  -> Remote current.json [archiveSha256,releaseId]
  ->Active Supervisor/Core [PID,startTime,release path]
  -> New Agent [process/load entry identity] -> case marker actual request/execution
```

The same version of the old daemon is a mandatory category and cannot be compared only with the version number; The same SHA Unoperating reuse and Different SHA . The update is validated separately. By running-task Guard must keep operable errors and clear accesses during intercepts and should not continue with the old process. PASS.

The old materials are divided into:

- For the current round, the user specifies the old end: `/Applications/PixCode.app`, actual version `3.11.2` In the bag. `89817f5b`; Keeps the original installation, only starting with the isolation file. New End Current Source Declaration `3.11.1`, validates the baseline as `e31f76568f`. This is the old code/new code role, not sorted by version number; Version metadata should not be modified to meet the same version assumptions. The previous Downloads 3.10.0 probes are kept as history and no longer as the default old end. Different exact version. SHA The branch still needs to be shown separately, and the actual version cannot be counted as having been adopted.
- R3 before merge: Fixed `8009d8cd08` We can recreate it in isolation checkout. Desktop/Server; The same version does not represent the same submission.
- Supported old version: selected source, SHA Platform/package and actual start-up of validation App/Server Group. Existing old packages are first and foremost candidates and are not written as operational or official issuance certification.
- Old data: creation of projects, dialogue, selection of models, account narrowness by the corresponding old program in the exclusive environment, back-up and migration in the current version; An abnormal branch of the database can be used with a synthetic fixture with a clear schema source, reporting labeled synthetic.
- The old Desktop retreat, the old Server update and the old data migration are three different proofs. Source-code reconstruction can prove a fixed submission and cannot replace the official signature distribution package, automatic update distribution or system installation experience; Keep matching of old version accounts/teleservices when not available BLOCKED.

## 6. Use of case slotting, status count and cutters

Full setup/action/assertion I'll see you with the evidence. [Matrix](r3-remote-automation-case-matrix.md). Coverage relationships are not spec file counts: each accepted act must have an independent case ID, expectations and evidence, even if it is initiated in the same expensive environment.

| Slot  | Contents                                                                                                                                          | Purpose                                                                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| smoke | Material/product door, installation/first company, one remote file and terminal operation, sync/start, multiple workspace isolation, one recovery | Quick location of the main chain block; Time-consuming and realistic, published without advance commitment of minutes |
| full  | All accepted functionality/failure/transfer, affected unit/contract Representatives Docker/Mobile/live, develop a start path                      | (a) By package, to resume movement control; You can't treat a bag like a full                                         |
| soak  | 50 breakbacks restored + 2 hours Desktop/Mobile and distribution, process/connection/subscription/fd/Memory trends, production logs               | First complete acceptance and major life cycle changes; Models Using Playback                                         |

High-risk dimensions: first/reconnection, synchronized reuse, empty/invalid/old configuration, old/new Model, Same/ Different Environment Key, Different Path Source, Project/No Item Chat, Active/Unforeseen Disconnection, running/blocking/idle♪ Old generation returns, ♪desktop/mobile, old version/old data. Theme/language/view used in pairs; Service pure branch integrated with real store, key representation. GUI, do not copy all databases in Electron.

## 7. Receiving and inspection and failure processing

- State separate records `planned / running / PASS / FAIL / BLOCKED_ENVIRONMENT / BLOCKED_ACCOUNT / BLOCKED_DEPENDENCY / NOT_RUN / PRUNED / UNDEFINED`; Product coverage and implementation results are two fields. Not achieved, missing environment, skip all PASS.
- P0: Main chain not available, data lost/string Source, secret leak, mobile phone runtime. P1: Resume hang-up, fake line, update/write routing error, core user action failed. (b) Both block the corresponding complete acceptance; P2 Single manual decision, not silent immunity.
- Every one GUI Case at least UI+ runtime/protocol/network/persistence One of them; Permissions, synchronization, isolation and upgrades should be combined to check actual requests and data and not be viewed solely toast/records.length.
- It's an event-based, request-based, authority-based and guard. Deadline is the failed ceiling, and cannot use sleep as proof of reaching target status.
- Three consecutive times after the time-series problem has been repaired, the initial failure and the restoration was retained; Do not "try again and finally pass" to close flaky. Each migration starts with a new and old data fixure.
- Product defects are recorded as recurring, expected/actual, source code/construction/environment, minimum failure steps and evidence of attribution, entering the independent restoration phase. The test itself may be repaired, provided that the pre-repair results and the reasons for the change are retained.
- The resource count requires an equivalent static comparison after all the work has been completed; connection/session/listener/fd It should not accumulate on a round-by-round basis. Memory mining warm-up Post-sequence and analysis of retained torrent, GC fluctuations cannot be directly leaked; The threshold cannot be relaxed at will without evidence.
- First round of complete acceptance = currently available environment completes + time-sequencing + soak + evidence/cleanup audit. SSH Separated from publication across platforms; WSL Waiting for the necessary platform. BLOCKED There is no claim that the receipt and inspection is complete on the platform.

## 8. Test process recording contract

Default artifact: `packages/desktop/.e2e-artifacts/r3-<UTC>-<runId>/`- The product is not submitted to Git. Docs only saves a summary of dissensitization results and an index of artifact. Every actual test action is recorded before operation starts, after operation observation/(a) Claims/ends; The final unfinished steps can also be found when the crash breaks down.

```text
run/
  run.json code, build, environment, commands, configuration summary, material verification, request and usage records
  change-map.json change -> specification -> case ID -> artifact
  events.jsonl time, case/step, action, expectation, observation, status, time-consuming
  cases/<id>/
    result.json setup/action/assertions, each evidence path, failure classification
    screenshots/ key interaction states
    recording.webm first representative path/failed Electron window recording
    protocol.jsonl desensitized identity, generation, syncId, seq/ACK and reasonCode
    requests.jsonl requests marker/provider/model/static parameters; authentication only exists
    process-before.json ownership, PID/startTime/releaseId, number of connections
    process-after.json
    persistence.json fixture marker, configuration summary, key category and quantity, reconciliation results
    logs/ case Desktop/Host/remote Core/Agent logs within the time window
    cleanup.json creates resources, actual recycling, residuals and recovery results
  issues.json First failure, minimum recurrence, root cause classification, and subsequent repair correlation
  summary.md Statistics by environment/test package and reasons for non-execution
```

- Model request tags for each case `E2E_R3_<ID>_<run>`; Antefact quotes the original penalty instead of retaining only the last try.
- Log collection using offsets/time windows; The old remote log cannot be confused as an error of the current cycle. Sets/substances dump; Saves only permitted fields, non-sensitive configuration fingerprint, keep category/existence. Low entropy secret not naked SHA As external evidence.
- Canary audit prior to submission; The screenshot hides evidence and personal identity, complete replay request also has to be removed headers/token. The account authentic authentication results do not contain token, mail or user information.
- cleanup failed to make case PASS and prevent re-use of contaminated environment; Completed business assertions and clean-up failures are retained separately. The data damage is not covered by destruction of the environment, and evidence and reconciliation is completed before destruction.
- Agent The search also uses the same event record and artifact. The problems found must be replaced by stable case ID. "Looking normal" without a fixed assertion is recorded as exploratory observation and cannot be counted into automated coverage.

## 9. E2E Handoff and order of delivery

1. First, we'll get the material certified and the `change-map`; Packaged case by matrix `manual-review/pending`, check the current pattern/specify drift before achieving it.
2. Priority rehabilitation H1/H2/H3 , which allows installation, start-up, configuration of distribution, file/end and double workspace dialogue to obtain current construction evidence.
3. Reassembly/identity/restoration package, re-upgrading migration, Docker/Mobile/live; Other test kits continue when resources are independent.
4. case-local provider/file Fixture, confirm sexual current controlled-stream The protocol's not working. fault-stream; Real. SSH Case does not automatically obtain Docker transport or platform certification for running in a container.
5. First time GUI/After a behavioural review, press `e2e-case-lifecycle` promotion dry run → fixture check → apply → default replay. The example to be used for Docker preset is independent, and mass runs are stable.
6. Mechanical inspection: `pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm typecheck`,`pnpm lint` and related fixture/coverage audit. Do not add a non-material UT to the affected test when sufficient.
7. Execute submission of compliance committee and[Repository Submission Code](../git/ai-agent-commit-message-guidelines.md). Completion reports are presented separately for programme status, Harness status, test implementation status and avoid mixing to "completed".

### Planning Handoff/ Unsolved Items

| Products/issues                                                     | Droppoint / Handle                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Specifications and test policy                                      | (a) This paper; Semantic consensus confirmed.                                                                                    |
| accepted/undefined/pruned and the state of realization              | Specific matrices; Lord catalog/coverage Add Index to matrix                                                                     |
| Available account numbers, amounts, environment, old packages       | Preparation records; The existence of metadata is not equal to online availability                                               |
| Accurate original historical baseline                               | Authentication of existing old packages or reconstruction of designated submissions; Can't guess what the version corresponds to |
| Multi-window general automatic reconnecting role, full space id TTL | Hold UNDEFINED; Specific lane/RCONV-16 Contract normal acceptances                                                               |
| Test Achieved                                                       | H1-H5 implemented package-by-package with matrix, no new implementation/run at present                                           |
