# Remote Provider Provisioning

## Status

(c) The current implementation of norms. This ability means only one Local Environtion initiated by Desktop Remote Environment ConfigureProvisioning, Do Not Change Remote Workspace It's... Provider/Model It's an authority border, and it doesn't restore history. `workspace/updateProviderRegistry` QuickSync. The Desktop model configuration page is always bound to Local Environment without providing remote configuration editing or manual synchronization access.

## Objective

Yes. Remote Upline Environment, and local model configuration, default model, account status, or certificate allowing synchronization successfully stored, automatically copying the latest complete snapshot of Local Environment to each online Remote Environment. This v0 capability does not provide remote configuration management UI; Local Environment is editorial authority and only discardable executive mirrors are stored at a remote end.

## No Variables

Independent Server release ready before authentication certificate secure storage. In Linux without Secret Service, the administrator must configure the target service environment `PIXCODE_CREDENTIAL_SECRET_FILE`(Target handler secret file, 32–4096 bytes, original bytes read) or existing `PIXCODE_CREDENTIAL_SECRET`, cannot be configured simultaneously. systemd/launchd The file should be permanently configured in the service environment instead of being set in temporary shell settings. The same key must be kept when restarting; The primary key of the Desktop copy system cannot be automatically downgraded to the portable key. Docker Web App. `scripts/docker-run-web-app.sh` (a) Read only the visible file to mount in the container; Yes, I can. `PIXCODE_CREDENTIAL_SECRET_FILE=/path/to/managed-secret scripts/docker-run-web-app.sh` Start. The file should be provided by the administrator at 0600 or by a controlled read-only number and ensure that the container is run by the user UID 10001 readable; Read-mounting alone does not automatically change the master authority of the host document. Programs do not generate and print keys; No security backend failed to start and could not accept the possibility of writing a failed document.

SSH/WSL . Server is started by Desktop on demand and cannot be assumed to read `.bashrc` in the export. - Desktop. - Yeah. SSH/WSL/Docker Activate Visible Inflow as required `--prepare-credentials` It's at the far end. PixCode Configure Directory Preparation Private `credential-secret`(Default `~/.pixcode/v2/credential-secret`,32–4096 bytes, 0400/0600). Server will read this file when there is no visible configuration, reconnect and restart it without relying on shell type. Creates a confidential key only when there is no visible configuration, a file and a v2 secret; Releases in a certificate and key lock without overwhelming existing files. V2 data is available without changing keys; The old v1 data is declassified using historical rules before moving to a random file key. Visible `PIXCODE_CREDENTIAL_SECRET` / `PIXCODE_CREDENTIAL_SECRET_FILE` Priority, the wrong visible configuration cannot be reversed to the agreed file. Different data root uses their own configuration directory and cannot copy the system key for Desktop. Document content read in original bytes, including line breaks; When moving from an environmental variable, make sure that the bytes are identical. The key cannot be changed by adding an automatic line break. If the key is lost or replaced and cannot be restored to the original secret, it should be managed independently. Share Disktop with the same user at a remote end `~/.pixcode/v2`, and Desktop has fixed the repository as the source of the system library, the preparation command is changed to create `<server-root>/credentials/`, Server uses its own documented documents `credential-secret`, Provising writes this file without changing the Desktop shared library. Remotely configured visible key and shared library already written it `enc:v2:env:` , keep the shared library (see [System voucher storage](../plans/2026-10-29-system-credential-storage.md# Same machine shared data root server-own credential library 2026-11-11)). In the absence of a security backend, existing connection error details will retain the above file name, target configuration directory and reconnective guidance.

- Long-range official `provider_config.json`,`model-selection.json`,`setting.json` And Credential Store is still a source of remote Environment.
- Provisioning write only the official document of Environment, which is rebuilt by Environment after completion Provider Config, Accountource and Registry.
- Negative Remote Worker complete injection Registry, Runtime Model, API Key Snapshot or Dynamic Header.
- Do not use cross Environment `provider/updateAccountConfig`; The agreement is still only synchronised within the process of the remote Host remote worker.
- Provisioning does not last in Desktop Main, Renderer or remote mission states.
- Local allowlist deletion will remove remote equivalents at the next sync; Not allowlist evidence is unaffected.
- Desktop `continuous`, Mobile `replayable` The task stream and the existing workspace route remain unchanged.

## Trigger and Scope

### Auto Trigger

Only SSH, WSL, Docker, Server implement, triggered by successful permanence or Environment life cycle:

- Some. Remote Environment is moving from zero online to at least one online connection.
- Personal Provider Config saved successfully;
- Configured Default saved or cleared successfully;
- The narrow setup of accounts allowed by Provising Envelope was saved successfully;
- Saves or deletes successfully.

Each sync covers the remote mirror with the latest complete local snapshot, without checking if the remote is configured or comparing the two ends to the same. Local Config also writes empty values when they are empty; Allowlist is based on a replace syntax. Synchronize First Connection, only `applied` / `already-applied` Only to publish Remote Workspace ready; First return `failed`,`rollback_failed` or `unsupported` , and then closes the request along the official link failure channel. Issued Workspace The subsequent sync failed not to dismantle the connection, leaving only a structured warning without Secret and waiting for the next real trigger to reread the latest snapshot.

R3 Source Server automatic reconnection `remoteSessionId` Time (%2)`desktopRemoteSessions.ts handleReconnected` Disktop Main first binds the old session to registration and then new `remoteSessionId` Re-register the same Environment key, equal to the Environment re-entry: Trigger once `environment-online` Re-issuing the entire piece to complete the local configuration changes during the offline. Reconnection is not a release barrier. Failure is only a structured warning. Workspace.

### Environment Level Coordination

Workspace Not in Synchronization Unit. The same. Remote Multiple Environment Workspace, multiple windows share a sync line in Disktop Main:

```text
Workspace A ─┐
Workspace B ─┼─> Remote Environment key ─> single-flight lane ─> an online Host execution
Workspace C ─┘
```

Main Save only Environment Key, Host Registration sourceServerId), trigger, generation, most recent implementation (without Secret) and request-related information, without reading or forwarding configurations and Secret. Window Host is selected to reread the latest Local source while performing and to call the Environment Remote Target. New triggers that occur during synchronization only drive forward; Read the latest snapshot after the end of the current cycle and create a synchronous tail, not queued for each event and without a fixed delay.

### Physical connection shut-down and synchronizing requested lockout

Windows Host's `ServerRemoteConnection` I've got a lot of things to do. `SocketProtocol` and `ChannelClient` It's life cycle. Visible breakup, socket close/error Or when a handshake fails, you have to wait and release the connection. RPC Clients and protocols; Not completed and waiting for the Initialize request `ConnectionClosed` Refusal, late response cannot reopen the old request. Connection closes are still notified at the upper level of the established Source life cycle. `connectOnce` Hold ownership of the connection before writing to an online table; All failed exports, including handshake record failure, copy resolution error, unpublished connection once. The release was successfully taken over by the online form, and the late closing of the old connection did not affect the new connection.

```text
Provider apply has not returned yet -> Source disconnected -> old ChannelClient.dispose
                                      -> Host returns synchronization failure -> Old lane is closed
New Source connection -> The same Environment reads the latest configuration -> Synchronization is successful -> Renderer attachment ready
```

Remote profile updated does not equal the entire apply RPC Completed; Users still have to meet the above-mentioned contracts at this point in time of disconnection. The initial synchronous barrier shall not be bypassed, nor shall the suspension request be circumvented by UI delay, emptied synchronous queue or additional retry. WebSocket Server with SSH/WSL/Docker The common Duplex connection follows the same rule; Relay breaklines and replayable attachments do not represent the end of the physical source and do not trigger this cleanup. Do not modify workspace orientation, session route, desktop-continuous/web-remote-replayable Semantic or Enduring Formats, no data migration.

Return coverage: `serverRemoteConnectionLifecycle.test.ts` Overwrite unreturned when disconnected with a real network request RPC Newly connected Environment Sync, Late Response and Repeat Release; `r3-provisioning-gui` Disconnect immediately after retaining deletions, offline changes, grouping, up-to-date configuration synchronization and continuous dialogue GUI The assertion.

### Desktop Model Configuration Page

Whether the current active is local or remote Workspace, the model configuration pages are available via Local Environment `IProviderSettingsService` Read and write locally Provider/Model Configure. Do not read remote pages Provider Settings, do not show Local boom Remote Manual Sync button. Changes to remote configuration can only be made by remote Environment ' s own management portal; The first connection to autovising still follows the above conditions and failed syntax.

The model connectivity test on the page also belongs to the Local Environment. Activate Remote Workspace , the test must select a local directory as Agent cwd, in order of: Local source path for remote tab remembering open local workspace Local Host dialog directory `fileService.ensureConversationWorkspace()`, parsed and created by Host. Provider The configuration is the in-house configuration and the testing is not dependent on the project; Only the remote items are open and tested on this machine without local tabs. Only Local Host can not provide a dialogue directory returns the unusable result. You can't take a remote under any circumstances. `workspacePath`/`workspaceIdentity` Send it to Local Host.

```text
SettingsPage
  └─ Model Provider section
       └─ ServiceProvider(localHostServices)
            └─ Local IProviderSettingsService

Active workspace (local / remote) ─ only determines the workspace context and does not change the model configuration data source
```

### Verify Borders

Synchronization must reject damage JSON, unknown Envelope structure, misformatting of the allowlist certificate, failure to decrypt the file and configuration of the factual changes during the readout; These errors cannot be covered by skipping fields or writing parts. Personal Provider run-time fields (e.g., `api.baseURL` Allows the temporary saving of strings (including uncompleted values) into personal Layer, but not valid Provider Must be verified for Registry completeness fail-closed, no other legal document may be blocked Provider .......................................................................................................... Credential records, which are not allowlist records, are not synchronized facts, even if their value is damaged, and should not block the reading of allowlist documents; An allowlist entry must still be a string by itself and be capable of decrypting with a source Cipher.

Synchronization remains a complete atom replacement for Personal Layer, unsuspecting or partially overwhelmed Provider; Invalid Provider Keep in target Config and adopt target Environment Provider The issue of the integrity of Settings appears. Configured Default is the initial preference of a new session, not the successful condition for configuration of a copy. Synchronization must be kept as it is; Provider/Model Host Existing Target When Not Existing, Missing or Invalid `resolveInitialModelSelection` Select the available Registry recommendation. Models that are not available are not recommended and cannot be forged. Do not roll back fully written configurations for this purpose, nor clear, rewrite, sustain defaults or options for existing sessions.

```text
Old behavior: Full write → Failure to verify default preferences → Full rollback → Deny workspace connection
Current behavior: Full write → Refresh successful → Open workspace → Host resolution default preference or Registry recommendation
Actual IO/refresh failure → original transaction rolled back → first connection refused
```

This adjustment changes only the processing of the default preferences; Target still owns services and Registry, Main still only dispatches. No additional retry, time release or second state. Desktop `desktop-continuous` And the phone. `web-remote-replayable` Continue to use the same host-ready trusted access service, sstream, snapshot, queue, owner/lease and `workspaceIdentity` The borders remain unchanged.

## Sync Data

### Configure

Synchronize Personal Layer:

- `providers`;
- `modelConfigRules`;
- `providerOrder`;
- `model-selection.json` It's called "Configured Default."

Do Not Copy PixCode Built-in Provider/Model Release. Keep using your own at the far end. Built-in Release; Both ends of the list of candidates may render the default preferences unusable, following the Host recommended rule above, rather than treating it as a configuration copy failure.

### Account Connection Status

Synchronize only the narrow fields required for account resolution:

- `providerFamilyDomain`;
- `providerFamilyConnectionSelections`.

Do not copy the whole `setting.json`, avoid covering remote agents, data directories, locale, windows and task settings.

### Evidence

Synchronization ranges defined by version allowlist:

- `oauth:active_provider`,`oauth:session_revision`;
- `oauth:zai:*`,`oauth:zai_cn:*`,`oauth:account-provider:*` access token, refresh token, userinfo;
- It's tied to the main session. `oauth:linked_account-provider`;
- `pixcodejwttoken`.

New Source Fixed Output `schemaVersion=3`. v3 indicates the above-mentioned complete OAuth session group; The old Target refused at the resolution stage, and any Store expired before writing, and could not be downgraded. New Target Accept v1/v2/v3 This post is part of our special coverage Syria Protests 2011. v1/v2 Only old Oouth fields are allowed; Clears new fields when applying old envelopes, which cannot be associated with the target. Each practical application and successful rollback generates a new target session review, which does not return to source or before rollback; The same syncId Restarting to write zero.

Source reads it from an atom snapshot based on a document. Target via Host Private `loadMany` Capture whole group of old values, `updateMany(expected)` Compares and replaces the whole group within the file lock, with a single notification. Rolling back is just the whole group. CAS: The current value is equal to the old value and does not need to be written; This is equal to the current snapshot to restore content while generating a new view, rejecting the old request to start before rolling back. Keeps new login and reports when another login/checkout of the entire group is made `rollback_failed`, cannot scroll back to a mixed session by key. Other Personal Config/Quick Setup between Businesses and CAS Rules.

```text
Source atomic session snapshot → v3 envelope → old Target: parse rejected, zero writes
                              → New Target: Entire set of CAS → Registry refresh → Complete
                                                      └Failed: The entire CAS set is rolled back
                                                               └Session updated: keep new session, report failure
```

This post is part of our special coverage Syria Protests 2011. `account-provider:*:api-key` Not synchronised. Sourse does not decrypt or send old account numbers, Key; Target does not read, overwrite or delete old/manual Key. Host trades token with a synchronized login and its own Key ID cache; Short-term Token and ID caches do not run from Environment transfer. Visible Manual Provider Key is still synchronized with PersonalConfig. Disk Queue Status Version, SyncLane and Disktop continuous/mobile Replayable boundary remains unchanged.

Do Not Export SSH Password/private key, Bot certificate, MCP OAuth token, plug-in Secret or other generic Credential key.

Local Credential Cipher may not be the same, and direct copying is forbidden. `credentials.json` Secret. The sourceend decrypts allowlist values through the Crystal Service, and the targetend re-encrypts the disk through its own Crystal Store. Result and the log record only the number, state and non-Secret identifier, and do not return or print a document.

## Business and Rollback

Profiling Envelope contains:

- `schemaVersion`;
- `syncId`;
- source config/model/settings (a) Revision (use only for source reading consistency verification);
- Target does not make conflicting submissions;
- Personal Layer, Configured Default, narrow setup of accounts and allowlist evidence.

Targetend first verify the entire Envelope and write it in the following order:

1. (a) A narrow set-up of accounts;
2. Evidence (target end reencrypted);
3. `provider_config.json`;
4. `model-selection.json`.

Each official document uses the existing atoms and locks. Saves the old/new value of each domain in the target end of the service, and restores all written domain in reverse by recording when any step fails; Recovery failure must return `rollback_failed`, prohibition of reporting success. Account will refresh the target memory when rolling back Source/Registry And that gives immediate effect to the facts after recovery, but does not produce successful results. After success target has been proactively refreshed Account Source/Registry, synchronized by the existing remote network Host Worker account overlay Agent Worker.

Active Model (b) Continue to comply with the semantic "freezing at creation"; Provisioning Impact Follow-up New Model/Session, the request under implementation is not rewritten silently.

## Process boundary

```text
Desktop Main: Environment Coordinator (scheduling metadata only)
  └─ Select an online Window Host for this Environment
       ↓
Window Host
  ├─ Reread Local Provider Provisioning Source
  └─ Remote Target RPC (SSH/WSL/Docker/Server)
       ↓
Remote pixcode-server
  ├─ Target Store writing and rollback
  ├─ Remote ProviderRuntime refresh
  └─ Remote Host → Worker Account Config sync
```

Remote Target RPC Renderer's not used again `IProviderSettingsService` Write interface to avoid mixing " Copying across Environ " and " Remote Local Editor " into a path with no backscrolling, etc.

### Worker Registry Refresh Barrier

Database after writing to target Environment's Personal Config Agent Worker may still hold the Registry in the pre-writing process. Host must go inside before Session Creation, Model Switching and Input Execution `provider/refreshRegistry` Worker requested to read and refresh Registry from his own official Config Store; The request does not contain a Desktop Registry, a certificate or a model to configure a snapshot. Refresh and Pending Selection Validation has to be entered ACK Prior to completion; Refuse this input and keep the user 's draft when refreshing failed or security is not available, not first ACK And let the backstage turn silently fail. V4 `switchModelConfig` Shares the refreshing barrier with the input command: the model switch command is sent after the refreshing is successful.

```text
Host execution admission
  -> Worker provider/refreshRegistry
  -> Worker reads local Personal/Account Config and rebuilds Registry
  -> Selection validation
  -> ACK + turn execution
```

The barrier does not restart Worker, does not change active Model Freeze semantics while creating, and do not change `continuous` With Mobile `replayable` The transmission boundary.

## Compatibility and failure semantics

- Resault and Host export result add options `errorCode`, only fixed listings are accepted: `source-read-failed`(local snapshot)`target-call-failed`(distant call error, including verification/preread/RPC), `target-write-failed`(Target Store written)`target-refresh-failed`(Account/Registry Refresh) `target-commit-failed`(in Russian)`target-apply-failed`(The old target only returned to a failed state) `capability-unavailable`,`session-unavailable`,`host-execution-failed`. `rollback_failed` Still express the failure of rollback in isolation from the original failure phase. The error code does not contain a path, a certificate or a remote free text.
- New Host Use old Target's missing or unknown error code `target-apply-failed`; The old results are still readable. There is no change in the version of the Envelope, the successful state, or the version of the file, nor any inference of an unconfirmable bottom failure. The default fixer requires the release of a remote service book; The old Target still applies the original strict verification only when it is updated for Host.
- The first sync failed before the project recorded Environment, Trigger, Status, errorCode time-consuming; Connect panel and feedback to also receive the failed line with the security code. Follow-up failure with already connected is still only recorded as warning. Original `errorMessage` / `error` Do not copy directly to Main Log or Renderer.

- Back when the first connected old remote does not support documentation capacity `unsupported`, do not send Secret, do not publish Remote Workspace ready.
- HTTP `pixcode-server` Only Configure `PIXCODE_SERVER_AUTH_TOKEN` It's not open until Desktop Host opens the Opening Target. Keeps 'no support' when authentication is not configured, and avoids exposing cross-Environment documents to anonymous connections.
- R3 Source Server Core(`packages/pixcode-server-cli`,`serviceAuthorityMode: "standalone-server"`** Always** Registering: R3 ingress token (`<serverRoot>/run/ingress-token`,0600) is often present, and there is no previous branch that does not support without the power of authentication. Isolated in `clientMode` Layer complete: `/ws/host` It's... `desktop-continuous` Connect (capability picket + ingress token) `IProviderProvisioningTargetService`; `/ws` It's... `web-remote-replayable` Connect in `exposeWebSocket` Middle by override as error stub(")Provider Provising only supports the letter-receiving Desktop Host, Windows Host's mobile phone does not contain the channel. Old version daemon (no target) will not receive on the R3 main chain `PIXCODE_MIN_COMPATIBLE_VERSION` Default equals product version, R3 Compatible Gate is determined at handshake stage to be "upgraded" and first perform remote updates, and then Core enters the first company Provisioning. Core used PixCode Built-in Provider Config from build period define to Environment configuration root at Core startup `~/.pixcode/v2/runtime/provider/bundled/pixcode-builtin.json`(Do not write in unchangeable directory). When running this file is deleted at the same time as Endpoint Active, Source uses the deciphered Bundled baseline of this process to continue service and recreate Active, synchronizing does not continue to fail until Core restarts (see rules). [Built-in Releaase and Active Cache](../working-memory/provider-refactor/design/registry/configuration.md)). R3. I'll see you on the side line. [r3-source-server-remote-architecture.md §8.3](../architecture/r3-source-server-remote-architecture.md).

  ```text
  pixcode-server-cli Core (standalone-server, target resident)
    ├─ /ws/host desktop-continuous ──► IProviderProvisioningTargetService (real implementation)
    └─ /ws web-remote-replayable ─► { apply: () => throw } (stub; mobile phone allowlist does not include this channel)
  ```

- Remote Workspace Automatically synchronized failure logs after connectivity is structured and does not remove existing connections or change local storage success feedback; No new Banner or new entry on the model settings page. Main Concorder maintains the latest performance results (time, success/ failure, fixed stage code) in the lane memory for the data sync page `Model Provider ' to read, Composer connection switch is also used after saving `waitForIdle`Read it as a lower-off barrier (see [Composer model and reflection slot](../composer-model-thinking.md)"Waiting for the release of the results at a remote end after saving"This class provides "retest" when the device is ill and last failed, retrying to advance the same strip`user-retry`) do not add a synchronous link. See [R3 §8.3.6](../architecture/r3-source-server-remote-architecture.md) and [Data Sync](data-sync.md).
- When the network is disconnected and the result is unknown, `syncId` (a) Retrying; Target end duplicate received randomly completed `syncId` returns the results before then, and the old Envelope will not be reused for subsequent synchronisation of records such as the hyena.
- (a) Maintain a synchronous intent once the Environment is offline to read the latest local status execution after re-linking; Normal failure does not circulate retrying, waiting for the next real trigger or for the user to try again on the DataSync page.

## Desktop Initialization and Reverse Resource Channel with Source

SSH / WSL / Docker Every Generation of Physics Created by SourceServerConneactionManager RPC Connection, release current Desktop before publishing online and allowing logical workspace attachment `dynamicWorkflowMode`. Automatically reconnect to read up-to-date models; The mode of synchronisation does not support or fails to record only alarms, and uses the old version of compatibility behavior. Independence `kind: "server"` Keep your own set-up authority and don't send this pattern.

The reverse of group topic resources with channel reply RPC channel is owned by a physical connection and shared with Source's multiple logical workspaces. Each request is validated by registry `remoteSessionId + workspaceIdentity + workspacePath` Still active online attachment, check it again Agent Service is an proxy example of the physical connection; The same physical identity cannot be used as the same object, nor can it be allowed to follow only the path of the work area. Socket closes, links fail or physically connects dispose release reverse channnel and read in transit; The logical tab closes the physical connection of the other tab shared. New physical connections create their own channel, and old generation requests cannot be borrowed from the new generation.

```text
Physical RPC establishment → Register reverse channel → Release Desktop workflow mode → Manager release online
                         │ └→ multiple logical attachments
Physical shutdown/release ─────────────┴→ Cancel old generation resource request; reconnect from RPC establishment and re-execute
```

The seams only manage the acquired physical connection and reverse route, without adding runtime, acceded input queue or business state. Desktop continuous and cell phone passages shared-host I'm not sure I'm gonna be able to trust you. clientMode.

Source Server's internal pager route is used for spatial workspace information; Reverse RPC Return to Desktop before turning back through the same workspace employment apper to stationability, responding to remap back to canonical. Disktop verification permission to continue using stationability, not leaking internal identity to another identity, nor reducing it to comparison for bypassing verification workspacePath.

## Default preferences return to the first failure diagnosis

- `R3A-PRV-05` True Store Return must be verified for deletion Provider after complete replacement, reservation invalid default, empty Registry returns unrecommended; `R3A-PRV-11` It must be verified as invalid Provider Stays in Personal Layer but is unenforceable, invalidated, defaulted and Host recommends a valid model. Neither of them may continue to assert that "the default is not available or rolls back"; Could not close temporary folder:%s `R3A-PRV-08` Verify roll-back.
- Focus test overwrites missing/failed Provider/Model, empty Registry, legal default, failure to submit or roll back, write/up, etc., and secure processing of old results and unknown error codes.
- `SSH-P0-CONN-08` Through Real Electron SSH Remote Target Validation: Errors while corrupting local sync certificates and connection logs `source-read-failed`; When the evidence is restored, the default for the invalidation of the reservation also enters the remote directory and the working area. Use an example of using an existing accountless fixture to avoid unrelated false OAuth triggers the log-in window.
- 2026-10-09: macOS Desktop, isolation 22.04 aarch64 SSH E2E Pass, artifact `desktop-e2e-20261009032604472-p1453-8bb89553244ba5cc`. The example was used to maintain the pending without artificial promotion. Windows/WSL It is not clear what happens to other remote systems and mobile phones. No on-site input from the original user was obtained, which did not lead to a claim that the historical accident of each user was repeated. Rollback returns the original submission without a durable format migration.
