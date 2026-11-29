# WSL Remote process certainty recovery design

> ** Historical boundary description**: at the time of this document ' s formation WSL Still. per-session dedicated Host; Current WSL Pressed `window + normalized(distro,user)` Ike, workspace release, 60 seconds idle TTL With app shutdown `docs/superpowers/specs/2026-07-20-window-scoped-wsl-host-pooling-design.md` Yes. This paper, which has exits, clean-up, etc., and orphan process protection, is still valid, but no longer is allowed. WSL The host base figure is interpreted as per-session.

## Background

WSL Remote workspace `IRemoteBackend` / `connectRemote` / Desktop Host links. WSL The main connection was started by Desktop Host `wsl.exe -- bash -lc "...pixcode-server..."` stdio subsystem; Regular release dependent on client closes stdin, WSL Internal `pixcode-server` Copy that. EOF And then he'll release his trustee. PixCode Agent.

It was there. per-session, per-window and Host release internal resources, but application exit only waits `windowHostProcessMap` The local host. At the time. WSL/Docker/Server Declined Host, window level sharing SSH Host and Bot remote runtime held alone by remote session manager, window `closed` Dispose will be received without applicationQuit / update waiting. Meanwhile, the remote stdio shutdown is stuck RPC Stop, will quit after the total deadline, probably skip Agent dispose;`disconnect` And there's no bounds of the final exit guarantee.

This has resulted in the "launching" of releases and "all" PixCode-owned There are empty windows between remote processes that have been withdrawn. When the main process exits early, Most cleanup is stuck or old versions are abnormally out, the main process is not the same. WSL Inside `pixcode-cli` Could be. PID 1 Take over and long-term residual.

## Objective

- Determine recovery of the owner held by the user when it really closes the window, exits the application or installs the update Remote Host, WSL `pixcode-server` and PixCode Agent.
- App quit / update install waits within bounds for Local Host and all Remote Host; Timeout leaves a clear log and executes a process-level loop.
- RPC Stop cannot be stopped by timeout Agent Cleanup was tried.
- The main goal of the project is to create a new technology that will be used to help people in the process.
- For New Start WSL PixCode The process leaves the homeer identity so that the subsequent launch can safely identify the orphans who are "owner dead"; Scan and kill by mistake, not by process name.
- Do not change `desktop-continuous`, Mobile `web-remote-replayable`, owner/lease, CommonInbox or Workspaceism.

## Non-target

- Do Not Call `wsl --terminate` or `wsl --shutdown`. WSL Distro is a user-sharing environment, not a single one PixCode session.
- Do not destroy when the cell phone is disconnected, Web Bridge is rebuilt, renderer reload, window is minimized or hidden to tray Host/Agent.
- You can't prove belonging without cleaning up. PixCode Any `node`,`pixcode-cli` or the user shell process.
- No change. SSH Host 's Window Level Sharing Policy, and does not use WSL/Docker Change to share Host.
- No, I don't. task/session/queue/snapshot STATE STEPED TO DEsktopmain, relay or clean-up

## Recycle Time Points

| Events                                   | Recycle      | Scope                                                            | Reason                                                                    |
| ---------------------------------------- | ------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Close a real BrownerWindow               | Yes.         | The Local Host, deleted sessions, shared SSH Hosts, Bot runtimes | Window owner is finished                                                  |
| Windows Close button hides to tray       | Yes          | None                                                             | Window and running tasks are still alive                                  |
| Minimize Window                          | Yes          | None                                                             | Visibility change only                                                    |
| renderer reload / crash recovery         | Yes          | Only old Attachment                                              | Host/CLI Life cycle belongs to the window, not to the renderer            |
| Cell phone. `/remote` Breakline or break | Yes          | Mobile attachment only                                           | shared-host Attachment does not own runtime                               |
| `before-quit` / Cmd+Q / Tray "Quit"      | Yes and wait | Apply All Local/Remote Hosts                                     | App owner over                                                            |
| Automatically update before installation | Yes and wait | Apply All Local/Remote Hosts                                     | Release process, document and runtime lock and then turn over for updates |
| Host remote connection abnormally closed | Yes.         | Current Host Services, Attachments, Agent And back               | Host, breakout field over.                                                |
| Main/Host IPC disconnect                 | Yes, it is.  | Current Host All Resources                                       | Father owner has disappeared.                                             |

## Life cycle status machine

### Application level

```text
RUNNING
  |
  | app-before-quit / update-install
  v
PREPARING_SHUTDOWN
  |-- mark force quit, prohibit the tray hidden logic from taking over again
  |-- Stop cron / telemetry / new remote session admission
  |-- snapshot Local Host + Remote Host owners
  |-- cancel pending remote connects
  |-- parallel disposeAndWait(all unique hosts)
  v
HOSTS_SETTLED
  |-- all exited: normal
  |-- deadline: record exact remaining host labels/PIDs and force fallback
  v
EXIT_OR_UPDATE_HANDOFF
```

### Remote Host Internal

```text
ACTIVE
  |
  | Parent Dispose / SIGTERM / SIGINT / disconnect / remote close
  v
DISPOSING (single-flight)
  |-- stop accepting new attachments/RPC
  |-- close owned attachment scopes
  |-- dispose local services and Agent processes
  |-- close remoteConnection stdin
  |-- wait remote server stream close
  v
EXITED

deadline exceeded
  -> log current phase
  -> run remaining best-effort cleanup
  -> process.exit(non-zero for unexpected/timeout)
```

### WSL Remote server

```text
stdin EOF / error / termination signal
  |
  v
stopRpc (bounded independently)
  |
  +-- success --------------------+
  +-- timeout/error -> log -------+
                                  v
                         dispose services/Agent
                         (always attempted, bounded)
                                  |
                                  v
                              process.exit
```

RPC Stop with service access uses independent case deadline. Prohibits the use of another line of total deadline resulting `stopRpc` Sending completely skipped Agent dispose.

## Component Design

### 1. Remote The session manager becomes Remote Host Life Cycle Factual Sources

`createRemoteWorkspaceSessionManager` Add an application-level heteroentry:

```ts
disposeAllAndWaitForAppShutdown(reason: string): Promise<RemoteHostDisposeSummary>
```

Synchronize when calling:

1. Stops the creation of a new remote session / Bot runtime.
2. Cancel All Pending SSH Conect, and reject it Promise.
3. From `remoteWorkspaceSessionsById`,`sshHostsByPoolKey`, `windowBotRemoteRuntimeProcessMap` Post picture.
4. Clear or mark the corresponding registry to ensure the follow-up window first `closed`, Host `exit` Back-to-back tweaks etc.
5. Parallel call for injection. `disposeHostProcessAndWait` returns every host exited/timed-out Results.

The full number of Process Monitors Host Map continues to be used for display and diagnosis, not as a source of operational release. He doesn't know what he's talking about. SSH Pool ownership relationships with Bot runtime, cannot replace session manager.

### App quit share with update emergency

Post barrier, also covering:

- `prepareAppQuit`
- `prepareWindowsProcessesForUpdateInstall`

Barrier waits in parallel:

- `windowHostProcessMap` Medium Local Hosts
- Remote session return dedicated/shared/Bot Hosts

Host process heavy by object. Repeat Enter Returning Same in-flight Promise; Update precleaning trigger `before-quit` Do not create timer or overwrite the first result again.

Window `closed` Continue to implement existing per-window Dispose, as an entry to the normal window life cycle; App barrier is an application-level waiting and unusual compensation, not replacing per-window Semantics.

### Host shutdown used in bounds single-flight

`disposeHostResources(reason)` Continues as the only walk release function, but adds phase/deadline Records:

- Close the attachment in sync with the new RPC The entrance.
- The service involves both trial and remote compliance; Failure at the previous stage cannot be bypassed at the later stage.
- `disconnect` and SIGTERM/SIGINT Like, wait for the boarded cleanup to quit definitively.
- `exit` Handler, only sync best-effort, do not take normal walk cleanup.

Normal parent dissose uses exit code 0; Failed to use non-zero exit codes and keep reason/phase/elapsedMs Log.

### 4. RemoteConnect provides a pending contract closure

`RemoteConnection` Adding to the calcium etc. `disposeAndWait()`:

1. Sync Stop client/protocol/socket and close the main stream stdin.
2. Wait for the Lord. `StdioStream.onClose`.
3. More than remote-server Grace period called later fallback dispose.
4. Back exited/timed-out The results are used in the Host log and upper levels of decision-making.

Current Sync `dispose()` Reservations compatible, internal triggers the same single-flight, but Host must have normal release path await `disposeAndWait()`.

Connections must also fail; We can't just go back. `RemoteConnection` I don't have a cleanup until then.

### 5. WSLBackend follows only the subprocesses that he started.

WSL Backend to maintain its passage `spawn` / `execFile` Windows child hands:

- child `exit/close/error` delete immediately from registry.
- Back fallback dispose only closes these handles, does not count system processes and does not terminate distro.
- Master stread first priority by stdin EOF (a) Normal exit; Use Child kill only after Grace period.
- upload/detect/deploy The short command can also be suspended when the connection is cancelled or the backdipose is cancelled, avoiding any residual link failure.

Docker backend maintains the same syntax of interfaces; SSH Backssh2 connection; continued server remote uses its WebSocket to close the contract, not enter WSL child registry.

### 6. Owner Marking and Safe Orphan Recovery

Every remote server start to create unreusable `ownerId` and records:

- owner kind:`desktop-attached-remote`
- remote kind / distro
- Desktop Host owner token
- server PID With Linux process start time
- Started by the server Agent PID With process start time

Put it on. WSL User's own `~/.pixcode/server/owners/`, write with atoms; Not indisktopmain, relay or task repository. Quit deletion normally.

Next startup with user WSL Remote servicer only recovers records that meet the following conditions:

1. Registry schema, own kind and distro.
2. Recorder PID deceased, or PID Start time does not match the record.
3. Agent Current PID Start time consistent with record and process environment still the same `ownerId`.
4. Objective executable/command belong to PixCode Deployment path.

Either verification failed only to record warn and skip. Orphans without owner registry cannot be automatically cleaned up by name; After the first release, you can suggest in the diagnosis that the user is manually processed to avoid by mistake killing a process that cannot be attributed.

## Time budget

Time budget is constant and injected into the test without dissipation:

| Phase                                 | Suggested Default | Annotations                                               |
| ------------------------------------- | ----------------: | --------------------------------------------------------- |
| Agent stdin graceful exit             |            300 ms | Reuse current publishing state fast path                  |
| Agent process-tree TERM/KILL fallback |          2,250 ms | Current 2s + 250ms Round                                  |
| remote server RPC stop                |          1,000 ms | After the time has elapsed continue                       |
| remote server service/Agent dispose   |          3,500 ms | Overwrite Agent process-tree fallback                     |
| Host remote stream close              |          5,000 ms | Override server two stages and leave the schedule balance |
| Main per-host force fallback          |          6,000 ms | Must be later than Host/remote Regular budget             |
| App/update aggregate barrier          |          8,000 ms | Hosts wait in parallel, not cumulatively                  |

E2E Coverage Available coverage-specific Extends the configuration. All timeout logs must contain case, host label, PID, remote kind and elapsedMs; The HF protocol frame cannot be elevated to the information.

## Web Remote Control and Multi-Etern Border

- app/window before closing the host mobile attachments to send `closed` And released subscriptions.
- Do not copy replayable snapshot, queue or task status to Main to support the shutdown.
- Desktop WSL ♪ Attachment always ♪ `desktop-continuous`; Cell phone, attachment. `web-remote-replayable`.
- BRIDGE DISTOSE ONLY Release attachment, Do not trigger Host shutdown.
- shared SSH Host's here. app/window (a) Total recovery during teardown; Closes the individual session still only detach.
- `workspaceIdentity`,`remoteSessionId`, owner/lease Routes do not change as a result of the process recovery interface.

## Error Handling and Log

- Main: app/update Barrier start, host count, each timed-out Most, barrier complete `info/warn`.
- Host: Dispose/disconnect/remote Close service logger; The normal stage is `info` Timeout `warn`, Cleanup failed as `error`.
- WSL Back: One time. spawn/exit/forced fallback uses low frequency life cycle logs; No secret in the command environment shall be recorded.
- own reaper: Successfully recycled `info` Verification failed/ Skipped `warn`, don't record the whole environ.
- All dispossess API (a) Arguments, etc.; Second Call Recall in-flight/result, do not repeat signature.

## Test Design

### Desktop Main Unit Test

- I'm sorry, I'm sorry, but I'm sorry, but I'm sorry. WSL dedicated, Docker/Server dedicated, SSH We're gonna have to go back to the house, Shared and Bot Runtime.
- All Host waits in parallel and presses the subject to heavy.
- `closed` Already. per-window After dissose, app barrier calls to keep the tarts and so on.
- Update precleaning and enter `before-quit` Reuse the same shutdown result.
- Tray hides, minimizes, and renderer reloads do not call an application level remote dispose.
- pending SSH Contact was rejected while shutdown and Host was recycled.

### Host / Server Unit Test

- parent Dispose, SIGTERM, SIGINT, disconnect, remote close into the same single-flight.
- RPC Deadline calls after stop permanently pending service/Agent dispose.
- service closes when the service fails.
- REMOTE CONNECT Normal closes, timeout fallback and repeats dissose.
- Postdown timeout process uses expected exit code, log belt case.

### WSL Backend Unit Test

- `exec`/`execFile` Child is registered and deleted after the exit.
- stdin EOF Regular exits do not result kill.
- Grace timeout only kill the current backend starts the child.
- No call. `wsl --terminate` / `--shutdown`.
- Could not close temporary folder:%s

### Owner registry/reaper Unit Test

- # Server is dead #Agent PID/start-time/env/ownerId Recycle when fully matched.
- PID It's reused. ownerId Skipped when not matching, paths not matching, registry damaged.
- Quit deletion normally.
- Do not scan or recycle an old process without owner registry.

### Real. WSL Authentication

1. Open WSL Workspace and start a real one Agent session.
2. Minimize, hide to tray, renderer reload, confirm original Host/server/Agent PID Hold on.
3. Close the real window and confirm the window WSL Host, server, Agent Quits in the deadline, distrosto still Running.
4. Connect again and exit the whole App, confirm all PixCode-owned WSL Process exit.
5. Connect again and triggers an exit before handing over.
6. Host disconnect, RPC Stop pending with service identification of no new orphan.
7. (a) The manufacture of an orphan with legal owner registry, confirmed after reconnection only to recover the owner; Normal WSL The user process is not affected.
8. Cell phone, attach. WSL Breakline after workspace, confirm only release, desktop Host/Agent Continue; Close App and exit the whole.

Warehouse mechanical authentication:

```sh
pnpm typecheck
pnpm lint
```

## Risk and mitigation

| Risk                                                                          | Mitigation                                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| update/app Quit Slow                                                          | Hosts wait in parallel; Normal exit event drive, only unusual entry                   |
| Timeout, the inverted layer leads to the upper layer killing the lower layer. | Harmonize budget constants and test strict sequencing: Agent < server < Host < app    |
| Repeat window/app/update dispose                                              | single-flight +product object heavy + remove first                                    |
| By mistake WSL Process                                                        | Prohibition of distro termite; ownerId + PID Start time + env + multiple verification |
| Phone disconnector killed Host.                                               | Mobile Attachment with Host owner Layer, Bridge disposose test                        |
| SSH/Docker Return                                                             | Harmonized interfaces with old `dispose()`, show backend behavior separately          |
| Main Holding Business State                                                   | Manager only Host/session Life cycle, uncontroversial task/queue/snapshot             |

## Order of implementation

1. First off, Desktop Main. app/update The failure test for the shutdown barrier.
2. Remote session realization `disposeAllAndWaitForAppShutdown` With Host to go heavy/single etc.
3. Patch Host/server Case timeout failed to test, fix the shutdown order and disconnect exit.
4. Increase `RemoteConnection.disposeAndWait`, patching up failed cleanup.
5. Jean. WSL Backend tracks and has a field to recycle the child that you started.
6. Add owner registry with strict verification review.
7. Back to disktop continuous, mobile replayable, SSH pool, Docker/server remote.
8. Finish Real WSL Run-state validation, `pnpm typecheck`,`pnpm lint`.

## Acceptance and inspection standards

- Normal closing of windows, exit of App, and upgrade of three homeer settings paths can be proven PixCode Host/server/Agent Exits within the deadline.
- Tray hides, minimizes, renderer reloads and cell phone breakups will not stop runningtime, which is still valid downer.
- shutdown any stage pending/throw Neither will it prevent any follow-up cleanup case from being tried.
- WSL distro maintains available, non PixCode The user process is not affected.
- No new. PPID 1 PixCode Agent; The legal homer registry historical orphan can be safely recovered at the next connection.
- typecheck, lint and related unit/integrator tests are all passed.
