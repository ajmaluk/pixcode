# Todo 127: Built-in configuration online release and update link repair

> state:** Code and review completed; Pro desktop refresh entire chain, macOS dual process and final filecheck passed; mobile/SSH restrictions retained\*\***. Goal Authorization has been implemented. Download, lifecycle, and account sync with restore are connected; verify and release restrictions see [Implementation of the review](./todo-127-implementation-review.md), CDN files cannot be downloaded as full-time.
>
> The documentary is about the events that took place in the city of [Reviewing the online release link](../research/builtin-online-release-review-2026-09-11.md). The download/cache mechanism of Todo 18 is assumed; not completing the history of Todo 18 is equivalent to the new URL protocol being available.

## 1. Background and Confirmed Judgment

The server returned the CDN URL to `data.configs.builtin_provider_config_json` when the investigation was conducted, while the App/CLI still read the old `configs.pixcodeBuiltin` objects. The original production file was schemaVersion 1, revision 19. The same version was outdated at the time: the local version was 21; the 19 version was still available online and contained the deleted `teamApiKeyManagementUrl`, the new version would be strictly validated and would reject and retain the local candidate, requiring the alternative release of a new file.

- User confirm:** Every time a new URL is released, it does not cover the same URL\*\***. Long-term CDN caches do not need to be bypassed by any random query.
- In-pack, CDN, Active continue use the same `{ schemaVersion: 1, revision, config }`; Provider and Model replace atoms, no new overlay, configuration file or data table.
- The revision package includes a more consistent syntax between online releases; the return content also includes a higher revision, new URL. The system cannot be deleted or revisions reduced by forcing a return.
- Continue to maintain Environment authority, Personal coverage and freeze execution boundaries; do not rewrite model selection, old field, message, statistics, history or running Model.
- This Todo is responsible for release transmission and reliable execution; the actual model directory, capability and default disabling content of the Todo 113/116 is not modified here.
- Do not reopen the previously abandoned access to client business integrity; reuse existing Parser, such as format/rule/CEL. Integrity and authenticity parameters can be verified by pre-release verification, and no promises can be made that any parseable content will be used.

## 2. Target link (one layer)

### 2.1 Release end

```text
Preparation Full configuration + Higher revision
           |
Verify the content to be uploaded
           |
Upload new ones CDN URL → confirm is readable and correct
           |
update client/configs.builtin_provider_config_json
```

The Todo Auto-release line does not contain data, nor does it add a free-to-air release platform. The implementation of the result gives repeatable check steps; the range of old client support is verified by the existing app_version/platform control panel flow, and it is not possible to assume that all old versions support new fields, listings or protocols because of the schemaVersion and 1. Current only tests a production version/platform combination.

### 2.2 Input

```ts
interface BuiltinClientConfigFields {
  builtin_provider_config_json?: string; // The real thing schema Limited legal downloads URL
}
```

Interfaces only show shapes, and implement schema-derived types. The value of the field is URL only, and is not compatible with JSON strings or mixed objects; the field is missing without current configuration being removed. The field exists but is illegal, HTTP failure, timeout, bad JSON/non-support schemaVersion all enter a cause-and-effect failure path, keeping the valid local candidate.

App Services uses the logic of shared resolution/download/release decoding with independent CLI, by relying on injecting network access. Avoid the possibility of a split in two implementations, and not to unify all clients/configs consumers. Delete the old `pixcodeBuiltin` decoding export, check-reference when implemented; do not default to introducing dual protocol priority or permanently compatible branches.

The download boundary has been confirmed and the following values are replaced:

| project                                             | The final decision                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| timeout                                             | The request client/configs and the download CDN two-phase** combine 20 seconds**, running through the response head and the actual consumption of the two requests; not every 20 second. Keeping existing 30 second lease, download budget less than lease |
| The official limit                                  | CDN official ** 10 MB**, decimal place in the `10,000,000` byte, replacing the previous 5 MiB recommendation; the side reading side accumulates the actual correct, not just check Content-Length                                                          |
| URL                                                 | The product uses HTTPS, a user name/password in a rejection address                                                                                                                                                                                        |
| credential                                          | CDN request does not carry account Token, API Key, and does not copy authentication head from control request                                                                                                                                              |
| field missing                                       | Keep current configuration, indicating no online release this time, not considered as a blank instruction                                                                                                                                                  |
| Unlawful field/HTTP failure/timeout/resolve failure | Keep valid local candidates, cause of record failure, go to existing download withdraw                                                                                                                                                                     |
| Retired                                             | cancelrequest and the formal read, stop follow-up application                                                                                                                                                                                              |

Verify the actual file size and complete the timeout, size boundary test when implemented; it has been determined that limit is not a standby variable that can be adjusted automatically when implemented. This does not change the timeout of all ApiClients, but first fixes the common Built-in download boundary.

### 2.3 Refreshlifecycle

Keep pre-loading with the package/valid cache, how to boot backcheck, and the settings page manually refreshentry point. Do not allow the network to wait for the start, and do not add a download threshold before each model request.

Confirmed responsibilities: share download, refresh and scheduling code in `provider-node`, App/CLI injected into network requestcapability. App/Server Host starts and releases in the existing Provider Runtime lifecycle; continuous refresh of independent CLI moves to long runtime, with the entry point function only having a preparationpath and local baseline, and no longer holding refresh objects that are destroyed after a single download. Managed Worker only reads/lists the Active file entered by the Host, without starting the download cycle; the target host uses the mobile phone's re-connection.

```text
App / Server Environment Host            Independence CLI Long-term running
        Download and schedule                            Download and schedule
            |                                    |
         Active file                          Active file
            |                                    |
    Managed Worker Read it/Watching                  This process configuration system read
```

| Trigger time     | Confirmed behavior                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Starting         | First serve local configuration, then try refresh, and follow shared TTL                                                             |
| During operation | ** Check once a minute if it expires**; network requests after normal success are an hour apart, not every minute                    |
| downloadfailure  | Follow the existing nextEligibleAt and withdraw: about 1, 2, 4 minute increment, limit an hour; check expiration before trying again |
| Hand-refresh     | Bypassing TTL and still complying with valid lease                                                                                   |
| Retired          | Stop cycle check, cancel download, release resources, not stop CLI from leaving                                                      |

Every minute check only readexisting nextEligibleAt, not maintaining the second downloadretry time. Multiple window hosts can check and share lease merge network requests without claiming to have only one host on the machine. configuration is normally executed by a change notification in sync with the version, without waiting for the sync to arrive in time.

In-flight, in-flight, in-process, and in-process, in-flight control file lease; force bypasses only TTL, not effective lease. Withdraw from the cancel download and release the scheduling resources without the timer preventing CLI from leaving; after awakening/network restore statecheck by expiration, do not pile up missed cycles. Controls endpoint switching along the isolation path, CDN URLs changing the source identity.

### 2.4 Submit and come into force

```text
CDN Full Release
      |
Parser validation → Comparison within file lock revision → Replacement of atoms Active
      |
Config Changes ──> Account Based on Built-in Rebuilt
      |                      |
      +────Full snapshot with version─────+
                  |
               Registry
         /                     \
settings and entry points             The following new construction Model

Managed WorkerWatching Active + Received Host Account
StandaloneWatching Built-in + Credential, self-derived Account
```

Confirmed: Standalone's Built-in and credential changes share a serial rebuild process, readcurrent Built-in and real credential derivative Account, no re-login, and no re-apply for API Key for configuration update. No login account will also generate a fail-closed snapshot based on the new Built-in, allowing normal API Providers to update normally.

```text
Built-in 20, Account 19
          |
Continue to use full Registry 19Starting Account Rebuilt
          |
During the reconstruction Built-in It's here. 21?
  Yes, I did.20 The results of the unreleased, re-calculated by the latest facts 21
  No, not at all.Account 20 + Built-in 20 → Full release Registry 20
```

You can't delete the Registry versioncheck, or just modify the old Account revision and pretend to rebuild it. When Built-in or credential changes are made during reconstruction, expired results cannot be released; the same rule applies to start initialization and back-end download switching.

When reconstructing a failure, keep the old complete Registry and use § 2.3 to check every minute to determine **Built-in is still not aligned with the Account**; only when not aligned, restart the trigger Account and reconstruct it. The restorecheck cannot be downloaded TTL, download failure or CDN unchanged. The app also covers this restorepath, and does not equate successful downloads with successful applications.

App Normal Account Rebuild and Reuse with Worker protocolcontinue. Managed Worker receives unlimited order of files and accounts; releases a new Registry after the same release, and continues to serve the old full snapshot. File updated; Registry updated; Worker observed the respective acceptance, not creating a second configuration authority or a national barrier before sending. The Model that has been created is frozen and the configuration after the Model readupdate is subsequently rebuilt.

### 2.5 Implementation of order and modification of landing points

1. ** Shared download boundaries**: `packages/provider-node/src/` takes on new field analysis, two-phase download and existing Release validation; modifies the installation of Services `pixcodeBuiltinRemoteConfig.ts` and CLI `provider-runtime-env.ts`, first through BR 117 - 01 / 02 / 03.
2. **Account alignment with restore**: around `apps/pixcode-cli/packages/bootstrap/src/app/process-provider-registry-runtime.ts`, Standalone Account derivatives, Provider Node Runtime and App Account assembly to match change triggers, expired result processing; retain the `ProviderRegistryService` version protection pad, first through BR 117 - 06 / 07.
3. **lifecycle scheduling**: Access to every minute check and refresh coordination mechanism while the shared Provider Node is running, with the App/Standalone lifecycle installation responsible for boot; the same checkentry point also drives uncoordinated Account restore. Verify BR 117 - 04 / 05, without placing the responsibilities on the Renderer or Managed Worker.
4. ** Full chain acceptance**: complete BR 117 - 08 to 11, verify Personal, freeze execution, real consumers and final releasefile; then execute access blocks and record untested platforms. Each step is to complete the failures test and implement the interface without extending the reconfiguration to a global ClientConfigService or Account protocol reconfiguration.

## 3. This review is about issues to be addressed.

| project                                                                         | Conclusions and Action                                                                                           |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Old field causes no download                                                    | Tested; changed App/CLI URL download                                                                             |
| Standalone file update but Registry old version                                 | The bottom run replay + output subscription gap is confirmed; fix version derivatives and start bidding mode     |
| The official app, Timeout, has been deactivated.                                | Local HTTP testing; complete the download boundary in this feature, without default changing all ApiClient       |
| TTL only, no automatic timing                                                   | Confirm statically; supplement Environment lifecycle scheduling and real failuresrestore                         |
| Active guarantees only resolution                                               | There are design boundaries; verify final content before release, no newclient business access                   |
| The following is the list of the official languages of the Republic of Moldova. | existing targeted testsupport, retain design; add two-phase URL downloads and veriy link integration consumption |

Log least distinction between missing/not refreshed time/ being refreshed/version unchanged/version past the old/update/failure stage of other processes; using an existing logger, updaterecord contains revision and source identity to avoid recordconfiguration full text or full URLs with sensitive queries. The main reason for this is that the information is not always updated. Do not downloaded/updated when the full-end application is successful.

## 4. Impact Brief

### Feature Summary

The model is planning; capability is a built-in online configuration supply, and the change layer is option-source, validation, persistence and lifecycle. The main seeds are `fetchPixCodeBuiltinRemoteRelease`, `fetchCliPixCodeBuiltinRelease`, `PixCodeBuiltinRemoteSynchronizer`, `NodeProviderConfigRuntime`, `NodeProviderRegistryRuntime`, `ProviderRegistryService`, Standalone Account assembly.

### UI Surface Matrix

| The scene/entry point                                             | Share source and submit                                                 | Exhibition/draft and authority                                                            | Modelling and isolation                                                                       |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The first is the model set, the model list, the smart parameters. | useModelProviders → ProviderSettingsService → refreshSources → Registry | Renderer draft is unchanged; Host Config/Registry authority, download only Active         | Host for desktop and mobile; cannot clear saveraft or replace Personal                        |
| This is a great way to get started.                               | Read the public Selection/Registry projections                          | Each entry point keeps its own submit and save attributes                                 | New candidate variables, history and binding execution are not written                        |
| CLI／TUI                                                          | Standalone download owner → file Source/Account → Registry              | CLI has a configuration lifecycle when running long term                                  | No UI web download owner, no timer left for short-lived initialization functions              |
| Telephone remote control, remote workspace                        | Shared-host attachment/target environment services                      | The mobile phone only consumes the target host; remote host self-management configuration | Do not separate Agent, do not copy local Registry, do not confuse workspacePath with identity |

### Shared And Divergent Behavior / State Owners And Commit Sinks

App and CLI share Release, download and refresh algorithms, and network capability is injected by the installation layer; the derivative of the account is different. The only cachewrite party is the Environment Source; Personal Repository and the enterprise saveentry points are not driven by online downloads. Managed Worker Consume Host Active and Account protocol; Standalone must self-coordinate Built-in/Account.

### Feature Relationships / Must-Preserve Invariants

- must-inspect: downloadentry point, scheduling owner, filesubmit, account version aligned with Registry release, directly determining whether online updates are available.
- should-inspect: settings page refresh, smart parameters, entry points and ModelFactory create; prove the same authority data projection.
- Conditional: Endpoint changes, cross-process file notifications, SSH/WSL/Docker/Server network and cache itself.
- Invariant-only: Personal manual coverage, selection/history unrepeated, Model created, freeze, desktop continuous/mobile replayable separation; this function cannot be used to reconstruct remote data streams.
- evidence-only: the 60 article in the review report exists and is running a replication; it is not considered as a completed URL function.

### Codegraph Evidence / Graph Drift Candidates / Graph Delta

Semantics charts and domain maps are used with feature-boundary-planner; currently there is no codegraph tool and no codegraph depth 2 scan is performed. The direct source call/subscription tracking and execution of replicas cannot be claimed to have been completed with mechanical impact scans.

The app `node.ts → fetchPixCodeBuiltinRemoteRelease → Source → Config → Registry`, `useModelProviders → refreshSources`, CLI `prepareCliProviderRuntimeEnv → bootstrap`, Host `pixcodeAgentService → Account sync` has been tracked. The old remote provider authority/defaultModelRef text in the semantics graph has history drift, the current Design V 2 has priority for the target environment authority; this Todo does not change the graph or restore the old behavior. The proposed map relationship is to be transferred to an online source→existing Model capability Source, implemented after stability and sorted, without expanding the scope of the review.

### Unresolved Questions / Planning Handoff

The book does not require a release background. Downloadlimit 10 MB, total timeout 20 seconds, existing lease 30 seconds, every minute expiration check and the normal one-hour download interval have been determined and are no longer a pending condition. The exact number of calls to the old field decoder export, the specific helper/lifecycle interface signature, is determined by the implementation of the checkreference; the duties and behaviour must be in compliance with § 2. Adding client business access restrictions, changing the account product state, introducing a new persistencefield or migration, and automatically launching configurations must be discussed alternately, and cannot be mixed into this task.

## 5. Verify program and communicate

### Clarification Log / Dimensions / Pruning

- The user has confirmed the URL field, the full data of the CDN, the versioned URL is not covered, and the refresh responsibilities of § 2, the cycles, the account rebuild with failurerestore, the total timeout of 20 seconds. The official limit was modified by the user to 10 MB, replacing 5 MiB. Current authorization is a drop-down, not an immediate implementation or release.
- Dimension: App/Standalone/Managed Worker; First start/run update/exit; missing/failure/low as high revision; normal/slow as normal/super lease; single/multi-process; Account with version/delay/failure; valid cache/damaged cache.
- Pruning: Not including all models and all account plans. A standard API model and an Account Provider prove configuration/Account alignment; the actual model specifications are Todo 113/116 respectively. No UI layout changes, no theme color/outline design expansion.

### Accepted Cases / Coverage Rows

The following is the implementation of the acceptance target; first use the test replication gap and then change the code.

| ID       | Settings and actions                                                                                                                                               | Assert/evidence layer must be provided                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| BR117-01 | Client/configs returns the URL to the real shape, CDN returns the legitimate new release                                                                           | App/CLI two-phase request, version platform parameters correct, does not align URLs when JSON; download→file→Registry                                                                      |
| BR117-02 | The following are the names of the different types of files: 404 500                                                                                               | Missing and failing; valid cache not covered, error diagnosed; no change to other client/configs consumers                                                                                 |
| BR117-03 | Two-phase accumulated slow response, slow post-reaction/non-ending, missing or pseudo-small content-length, 10,000,000 with multiple 1 bytes.                      | Two requests combined 20 seconds, the correct number limit 10 MB, the override/timeout cancel body, in-flight, finally released and retrievable; App/CLI and semantics                     |
| BR117-04 | concurrencyrefresh, valid lease, over-lease, takeover, delay to old version, different content from the same version                                               | There is a boundary overriding, no downgrade or rip-write, old owner does not cover new control records; exit/endpoint switching non-stringed source                                       |
| BR117-05 | Download newversion/unchanged; the fake clock is pushed every minute, covering an hour of success interval and 1 / 2 / 4 minutes to an hour of failure withdrawal; | Check without unrequested; refresh without a second download retry time, repeat scheduling or background leakage; model request download without delay                                     |
| BR117-06 | Update in Standalone Running Built-in, credential unchanged or no account; initialized switching; re-updated to 20 during the 21/credential change                 | Account automatically rebuilds to the latest facts; expired results do not release, normal API does not stick; do not re-login, do not re-apply Key, do not just change revision           |
| BR117-07 | App/Standalone Account Rebuild once the download is still in TTL or returned unchanged; Workers two arrivals                                                       | Check the same minute for only the unmatched stateretry account, no download; save the old Registry, restore and copy; receiveRevision, no pretending to be an app, no removing the shield |
| BR117-08 | Personal coverage/unsavesettingsdraft/updates created when executing                                                                                               | Personal file, historyselection and draft are not replaced; the new Model adopts the inherited new values, and the old Model is not replaced                                               |
| BR117-09 | Two processes monitored file sharing; Windows/macOS/Linux Atomic replacement                                                                                       | Consumers actually read the new revision; disconnected restarts are still available, damaging Active Feedback Packages                                                                     |
| BR117-10 | Desktop settings manual refresh, mobile connection to host, remote environment                                                                                     | display/follow-up from the respective target Registry; authentic UI+Host/protocol proof, without cell phone runtime                                                                        |
| BR117-11 | The final release file is tested for completeness, and the new URL downloads are compared to the previous one.                                                     | Verify objects are the same as upload objects, and the business default parameters cannot be released by decoder; return with higher revision                                              |

### E2E Handoff Notes / Matrix Backfill

The e-case-lifecycle e-2 is entered in the Provider settings/configurationtest directory when implemented, and is not written as E 2 E. Using a local controlled HTTP service, simulate client/configs with a CDN, temporary Environment directory, controlled clock and two real consumption processes; without changing the production field, no model request is required. The UI accepts at least a sequence of settings page refresh→target Registry→ then creates an execution configuration using a shared-host attachment. The system and remote mode that cannot be reached clearly leave a certificate, not a written approval.

## 6. Waiting to execute list

### 2026-09-11 Goal Implementation of the design

The current source code has been verified and remains the old internal field. The shared download module places the provider-node; the network is injected through `request`, keeping the network installation of the ApiClient, without changing its general timeout implementation. The download module has a total budget of 20 seconds, the actual byte limit and exit signals, error only report phase, and no URL query or configuration correct.

Lifecycle replicates Node Config Runtime, download owner performs a sharing check every minute; Account restore resumes and downloads independently, free of TTL/missing/failure blocks. Standalone prefers to replicate the serial/change mechanism of an existing AccountProviderService instead of rebuilding the queue and supplementing the pre-release expiration check; Managed Worker remains the Host Account Source, without establishing a download owner. CLI short entry points are only physical baselines, and network refresh is moved to long-term operations.

- [x] updateworkspace baseline, re-verify the online field and CDN, and replenish the Todo failure scenario test.
- [x] Access shared URL downloads, modify texttimeout, cancel and resource limit, and maintain the existing Release schema.
- [x] Fix Standalone Account/Builtin alignment and start the competition mode; cover the App/Worker restore boundaries.
- [x] Complement lifecycle scheduling with observable results, reuse current lease/deferral/file lock/revision, without increasing second set state authority.
- [x] Complete core integration, Pro desktop refresh E 2 E, final revision 22 filecheck and the affected test, typecheck, lint, architecture blocks.
- [ ] Added mobile phones shared-host/SSH jointverify and untested platform; cannot be passed by the desktop through inference.
- [x] Record real online restrictions; online release is performed by an alternative with permission process. This round of Goal only authorization pushes the work branch, not automatic release configuration.

Core integration and access blocking have been executed; the real UI/multi-end and the releasefile after the final Todo 113 directoryupdate are received in full batch. For example, the previous Todo 18's internal field is only history reference. 2

## 2026-10-12: Remote refresh failure and business refresh isolation

Flaw: Setings' refreshSources put remote Built-in and Account refresh in the same allSettled, and then throw out any failures. When the address validation failure is removed, even if the Bundled/Active is valid and the Account has been refreshed, the entire Settings RPC remains failure, so the connection switching is rolled back, and the login privilege refresh is also interrupted.

The only coordinated entry point remains for Services ProviderRuntime.refreshSources. The remotedownloaderror is downgraded after the entry point record warns; the account refresherrorcontinue is spread, and the final Registry refresh is still responsible for veriyexisting Config and Account snapshot consistency and availability. The user interface must not be misused, copyrighted, or otherwise available.

```text
Settings refresh
  ├─ Built-in remoteupdate → Failure to record only alert, retain valid local candidates
  └─ Account The right to refresh → The failure is still coming back to the caller.
                 ↓
       Registry readexisting Config + Account
                 ↓
       Effective consistency → Back to the drawing board Viewread/Resolving Failure → Keeping Failuresemantics
```

This time, no changes were made to the remote download protocol, HTTPS validation, revision, sequencing, withdrawal and cacheselection, and no configuration/databasemigration was added. concurrencyrefresh and event sequence along existing owner; still waiting for the two source checks to be completed, no new back-task or timeout. Desktop, Web Sharing Services boundaries; no changes to Host attachment, taskqueue, desktop-continuous or web-remote-replayable message delivery semantics CLI independent download calls continue to retain the original failuresemantics.

Regression: HTTP address rejection, HTTP 503, bad JSON, cancellation/timeout type failure, Bundled/Active can be used to continueerefresh Team/Start privileges and model directories; accountquery failure cannot be covered by remoteerror; and failure to disguise success when both valid configurations are missing. The UI uses isolation control to reproduce invalid remote addresses, assert team selection does not roll back, the Start model is still available; the testfile is pending, and no manual replication is being converted.
