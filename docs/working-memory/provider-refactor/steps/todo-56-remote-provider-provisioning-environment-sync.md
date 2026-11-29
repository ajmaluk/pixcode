# Todo 56: Remote Provider Provisioning is an environment-level automatic sync

> State: Finished
>
> The date of the event is 2026-09-01
>
> Pre-set: First merge the Remote Provider Provisioning baseline of `origin/provider-refactor-m2` and then fully implement Todo 55; this Todo only automatically syncs with the Provider Template, finally Personal Provider Config and the constricted Account Family contract after the settlement, and does not accept remote old baseline returns to these contents.

## 0. Target

Remote Provider Provisioning is a temporary sync mechanism for remote model configuration products that have not yet been fully launched. This round does not build a remote configuration management UI, nor does it allow remote to be the configurationedit authority; only calls the current model of local environment configuration reliably copied to each online remote environment. 0

```text
Local Environment(v0 Management authority
├─ Personal Provider Config
├─ Personal Model Config Rules
├─ Provider / Model order
├─ Configured Default
├─ Account Family Narrow settings
└─ Provisioning allowlist credentials
              |
              | Environment Automated Provisioning
              v
Remote EnvironmentDisposable execution mirrors
├─ Officially Store The atomic disc
├─ Account Source / Registry refresh
└─ The following new construction Model Using New Facts
```

Remote Provisioning does not sync Built-in Release, does not inject Registry Snapshot, does not copy Active Model already created, nor does it change Desktop `continuous`, Mobile `replayable`, taskqueue or restoresemantics.

## 1. Merge the baseline

### 1.1 Merge order

1. updateremotereference and confirmworkspace without unrecognized user changes;
2. merge `origin/provider-refactor-m2` without rebase to rewrite the current branch history;
3. The current settlement of conflicts is semantics;
4. Verify the merge base line of the Provisioning,Provider,Settings and E 2 E typecheck first;
5. The Todo, which is implemented after the baseline is established, cannot be positioned to mix merge failures with sync design changes.

### 1.2 Conflict Resolution

The remote branch contains valid Provisioning Source, Target, Transaction, RPC and Host access implementations, but it is based on older documents with E 2 E state. The merger must:

- The current `todo-55-provider-template-inheritance-cutover.md` is maintained;
- Keep current with the restored account providers Family and Structured Connection Selection E 2 E;
- Keep current Model Option Map, assist model minimum reasoning, and more recent rulings;
- Receive Source, Target, Envelope, Target transaction and remote capability access from Remote Provisioning;
- The Family Case has lost the product object's nickel or deletecurrent old formal Family Case conclusions;
- Conflict-by-conflict for the same file can be resolved by current design, and cannot be covered by our/their entire file.

## 2. V 0 syncsemantics

### 2.1 Is a full local snapshot of each sync.

Sync content:

- The following are the full Personal Provider Config: `providers`, `modelConfigRules`, `providerOrder`;
- Configured Default;
- The following shall be added to the list of the following: `providerFamilyDomain` `providerFamilyConnectionSelections`
- The complete credential set within the Provisioning allowlist.

syncrule:

- The remote does not check whether configuration is already available;
- Not compare remote content with local content;
- The local to the space must also be synchronized to clear the remote corresponding mirror;
- Personal Config,Configured Default and account narrow settings are covered by local values;
- Allowlist credentials use replace-allowlist semantics: local existing write, local deleted remote credentialdelete of the same type, non-allowlist remotecredential dynamics;
- Targetcontinue using existing atom writing, Target locks, transaction rolling, `syncId` idempotency and Registry refresh;
- Incomplete local configuration can be saved and sync, but the target Registry cannot be executed by Provider/Model under the formal integrity rule isolation.

The following is the list of the most commonly used names:

- `onlyIfMissing`;
- `personalConfigExists` pre-check and remote configuration have already skipped the remote;
- The following is a list of the most common types of remote content:
- Manually synclocal to remote sync buttons, confirmmdialog and corresponding Renderer state;
- The old semantics of remotetecredential logic are not repealed.

### The 2.2 trigger point

Only from the successpersistence or Environment lifecycle venttrigger, no field calculation provider changes are redefined in the UI.

```text
Personal Provider Config save success ─┐
Configured Default save/clear success ─┤
Account Narrow settings save success ───────────┤
allowlist credential save/delete success ┤
Remote Environment offline -> online ─┤
                                      v
                         Environment Sync Coordinator
```

The specific boundaries:

- Provider Config monitors Repository/Service success changes event, responding only to Personal Config, not to Built-in Release back-end refresh;
- Configured Default to listen to the official Model Selection Config Repository save/clear;
- Account settings monitor the success of the official Setting Service update, but Source still takes only the narrow fields allowed in the Envelope;
- Credential Service adds Host private success save/delete notifications, Source filters by existing allowlist; not new Renderer Credential API;
- Remote Workspace attach only triggers when the remote environment is from zero to at least one online connection; the same environment does not trigger the reopen Workspace repeatedly;
- Savefailure, canceledit, and unperpetuated drafts and unrelated settings in input are not triggered.

## 3. Environment is the only sync unit

Workspace is not a sync object. Multiple workspaces in the same remote environment share a single sync channel.

```text
Workspace A ─┐
Workspace B ─┼─> Remote Environment Key ─> A sync Lane ─> Remote Target
Workspace C ─┘
```

Environment Key must be from an existing remote connection identity:

- SSH: existing standardized SSH host/connection key;
- WSL:distro + user existing connection key;
- Docker: container identity;
- Server: server identity or standardized endpoint identity.

It is prohibited to use `workspacePath`, `workspaceIdentity` or `remoteSessionId` as Provisioning keys; they express paths, workspace isolation and single session, respectively, and are not equivalent to Environment.

## 4. Coordinator at the application level

Each browser window has its own Local Host, and the coordinator is placed on the Window Host, which is not enough to guarantee that multiple window connections are synchronized once in the same environment. The game uses Main scheduling, Host execution: Main only management scheduling metadata, without contact with Config or Secret, in line with the boundaries of Main only scheduling.

```text
Window Host A ─ register(env, target) ─┐
Window Host B ─ register(env, target) ─┤
Provider/Account/Credential trigger ──┤
                                      v
Desktop Main: Environment Coordinator
├─ env -> online Host/Target registrations
├─ env -> single-flight state
├─ env -> dirty generation
└─ selection one online Host Implementation
                                      |
                                      v
Selected Window Host
├─ Read the latest Local Source
└─ Calling for Environment of Remote Target
```

The main internal protocols only carry:

- Environment Key;
- Host registration identity;
- trigger reason;
- execution/result correlation id.

You must not carry an API Key, OAuth token, full Config, Registry Snapshot or request period credential. Run the host and re-read the latest local facts after receiving the timeline and generate the Envelope.

### 4.1 Registration and lifecycle

- A request for sync from `0 -> 1` when a full-scale online registration of an Environment is made;
- Add only references to the Environment new Workspace or second window registration, without triggering a second connection sync;
- Sign up offline from `1 -> 0`; sync again from `0 -> 1` later;
- When executing Host in the middle of the task, the Main selects the executor from the Environment to the other online Host; when there is no Target online, it retains a pending intent, executed after the next registration;
- The Coordinator State Persistence is not a new configuration fact. After the application is restarted, state and sync are reconstructed by registering online.

### 4.2 Single-flight + trailing refresh

The same Environment at most one sync at a time. Any new trigger during sync is not sent, and cannot be silently discarded.

```text
generation = 1Start reading S1 and sync
        |
        +-- Sync Provider save,generation = 2
        +-- Changes in synclogingeneration = 3
        |
        v
S1 Sync is over
        |
        +-- observed(1) != current(3)
        v
Read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, read it again, and again, read it again, and again, read it again, read it again, again, and again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, again, S3 and sync
        |
        +-- No new triggers during the period
        v
Lane idle
```

The following requirements are met:

- Refresh is expressed in the single-tone generation/dirty tag, not stacked for each event;
- Re-read Source before each round of execution, and the old envelope cannot be replicated when the trigger is used;
- The current cycle is executed as long as the generation changes are the latest cycle after the current cycle is successful or failed;
- current wheel failure and stop automatic retry when no new trigger is triggered, waiting for the next save, account change or reconnection;
- The call party waits for the entire drain to be completed, not just for the first round;
- Do not use fixed sleep or additional debounce. The input save box itself already has debounce, the Coordinator is only responsible for the concurrencymerge and does not miss the state.

## 5. Connection and failuresemantics

The first Environment connection to keep remote branches has a principle: Provisioning after the target capability is ready, then releasing the executable Remote Workspace; Provisioning failure or old remote does not block the connection, but must record a clear warning. The sync of the back-end savetrigger does not prevent local savesuccess feedback.

```text
Remote transport ready
        |
        v
Environment register + Sync for the first time attempt
        |
        +-- success/unsupported/failure The results are clear.
        v
Remote Workspace ready
```

- `unsupported` indicates that the old remote does not have Target capability and does not send Secret;
- The network unknown resultcontinue uses `syncId` retryidempotency;
- Target continues to report rollback failure with `rollback_failed`;
- Log by Environment Key, trigger, syncId, time and resultrecord, without printing Secret;
- High frequency scheduling details with `debug`, connection period failure and irreversible transaction error with `warn/error`.

## 6. Implementing the cut

1. mergeremote baseline and resolve semantics conflicts according to 1.2;
2. When Todo 55 is completed, confirm that the Provisioning Envelope will carry the final Personal Provider Config, and Account Settings will no longer accept the Family `api-key` variant;
3. update Provisioning Envelope/Target for full coverage and replace-allowlist credential semantics;
4. delete `onlyIfMissing`, remotely pre-check and manually sync Renderer/UI;
5. Adding Environment Coordinator and Host-based scheduling protocols to the Desktop Main;
6. The connection registers of SSH, WSL, Docker, Server are projected into the Environment Key;
7. Access Personal Config, Configured Default, Account Setting, Credential and online lifecycletrigger;
8. delete facade level, repeat in-flight/syncstate of workspace level;
9. update `docs/remote/provider-provisioning.md`, remote architecture documents, feature graph and test matrix;
10. After automationverify, submit the Conventional Commit.

## 7. Automation proof

### 7.1 Coordinator is a single measurement

- The same SSH Environment opens multiple workspaces only by triggering sync for the first time;
- The same environment triggers registration of two Window Hosts only once;
- The first is that the user can sync the environment with the other environment.
- There are multiple save/login/default changes in sync, only running the current and the latest follow-up rounds.
- Follow the latest Source read, without sending a trigger snapshot;
- Execute the Host withdrawal and be taken over by another online Host;
- The last Target offline trigger is not sent, and the trigger is restarted once;
- The failure is unlimited retry, and the next official trigger can be restored.

### 7.2 Source/Target single measurement

- Personal Config, Configured Default, account narrow settings and allowlist credentials successwritetrigger;
- The default is not a setup, but a setup.
- Personal Layer can be remotely cleared from the Personal Layer;
- The local log out/delete can deleteremote allowlist corresponding credential;
- The non-allowlist remotecredential remains unchanged;
- The goal is to reverse the failure of the target.
- After the success of refresh Account Source/Registry, Active Model has been frozen.

### 7.3 Integration and Regression

- Release Workspace ready after the first remote connection at the end of the sync attempt;
- Provisioning does not support or failure does not block remoteconnection;
- Desktop continuous and Mobile replayable remain unchanged;
- SSH, WSL, Docker, Server at least each has an Environment Key/Registration test;
- The Provider Settings page no longer appears with active syncbutton and remotesyncstate;
- Renderer, RPC returned and logged without leaking Secret.

## 8: Closed the door

- Each online Remote Environment generates a single-flight lane for a maximum of one trigger at a time, which is not related to the number of Workspace;
- New changes during sync will not be lost, and the remote will eventually receive the latest local snapshot.
- The local space configuration and credentialdelete can be transmitted;
- All triggers are from the successpersistence/lifecycle boundary, not from the UI field enumeration.
- Main only scheduling, not holding or transmitting Secret;
- The old manual, `onlyIfMissing`, Workspace level replay sync and Renderer Provisioning entry point are zero;
- The first is the `pnpm typecheck`, `pnpm lint`, and the second is the.
- To enter the Todo 57 implementation of the previously submitted Todo, the E 2 E positioning baseline is provided.

## 9. Not a target

- The v 1 UI for remote management loginstate and model configuration;
- Two-way sync, conflict merge or remoteedit
- sync Built-in Release;
- Optimize the implementation of the Provisioning Source temporarily read physical files in the Credential Store directly;
- Re-modify the Todo 55 already stable Provider Template,Provider Family or Personal Config product semantics;
- Remotely reconstruct Remote Workspace, task flow, owner/lease or replayable restoresemantics.

## 10. Implementing the record

The round is completed:

- Provisioning is closed to the Remote Environment level Coordinator on Desktop Main; the same Environment only retains one lane across Workspace, across windows;
- The system is designed to enable single-flight generation, refresh, host, withdrawal, offline pending and reconnection.
- The host only reads the local Source after the Main is tuned, and the Main protocol does not communicate Config or Secret;
- Personal Config,Configured Default,account narrow settings and allowlist Credential trigger all online environments after successpersistence;
- Target is converted to full snapshot coverage, with free Personal Config, free default model and credentialdelete available;
- delete Renderer Manual syncentry point, Workspace-level syncstate, remote presence of pre-checks and `onlyIfMissing`;
- The updateremotedeploy, Provisioning and Environment current facts documents.

The evidence is verified:

- Provisioning, Remote Session, Service Trigger, protocol and UI residues of the 12 directed testfile are all tested by the 102 bar;
- Total quantity unit: 12782 is passed, and 25 is already skipped;
- The following is the list of the most commonly used methods of measuring the number of roots: `pnpm typecheck`
- The `pnpm lint` root is warning via the "Restore only warehouse" warning.
- `git diff --check` can be reduced to zero by the old Renderer/Workspace Provisioning abstract and preflight entry points.

Todo 57 adds the official SSH lifecycle assert: readremote `provider-provisioning-state.json` from `records[]` after the first Workspace connection, open a second Workspace in the same SSH Environment, and prove that the number of records is no longer increasing. The Case has been passed through E 2 E typecheck; the current MacBook Pro has no configuration true SSH E 2 E credential, so the actual WDIO result is strictly recorded as a single-flight, follow-refresh, and cross-workspace mergecontinue by the Todo's targeted unit/integrated test. `blocked-environment`

> Subsequent ruling: First connectionsemantics for the Todo Provisioning not supporting or failure not blocking remoteconnection have been replaced by Todo 59. The current fact is that for the first time only `applied` / `already-applied` has released Remote Workspace; after the connection, syncfailure still keeps Workspace online, and the transition period only records structured logs.
