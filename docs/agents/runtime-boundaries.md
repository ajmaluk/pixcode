# Process, Workspace, and Realtime Link Boundaries

Read this before changing process responsibilities, workspace isolation, session/task, input queues, streams, snapshots, or remote-control links in main/host/services. This document keeps only cross-module constraints; for concrete implementation, follow the corresponding current fact documents and contracts.

## Process Ownership

- The App communicates with the Agent over child-process stdio, using the `@pixcode/protocol` protocol.
- Main is responsible only for windows/native dialogs, process forking, broadcast relaying, log receiving, and remote-control authentication/pairing/heartbeat, payload pass-through, and host attachment scheduling; session/task, stream, queue, and snapshot business state stays with the business owner.
- Each BrowserWindow has exactly one window-scoped Local Host, connected directly to the renderer over a MessagePort. Multiple local workspace tabs in the same window share that Host, with services isolated by workspaceKey; do not turn workspace service scope into a separate Host process.
- The Local Host hosts file/system/terminal/setting/credential/broadcast through `createLocalServices({ parentPort })`. Agent selection is managed uniformly by ProcessManager: local workspaces without a project share the chat CLI, while project and remote workspaces remain independent; workspaceKey is still used for business isolation. Active ownership is fixed until process exit; see [Shared CLI](../shared-task-cli.md).
- SSH/WSL/Docker/Server workspaces are created or reused by the same Local Host's `RemoteConnectionRegistry` and opened as logical tabs/sessions; no separate Desktop Remote Host is created, and broadcast remains desktop-local behavior.
- Phone `/remote` connects to the desktop's existing local host or remote workspace session host through a shared-host attachment. Building a separate runtime, local host, or SSH/WSL/Docker session for the phone is an architecture change and requires prior discussion, architecture documentation updates, and desktop/phone regression testing.
- The external relay only handles authentication, pairing, heartbeat, and `rpc-frame`/app payload pass-through; it holds no business state.

## Concurrent Startup and Release

Model-execution startup for the same `workspaceKey` is handled by one in-flight Promise in the Service, covering Provider readiness reads, read-only runtime reuse/startup, and model-execution capability elevation. Concurrent warmup, draft preheating, and first send share that result; do not mistake another call removing its wait record after success for the workspace having been released.
A real `disposeWorkspace` still cancels the old waiting identity, and old continuations must not revive the runtime; reopening the same path uses a new identity. When the Provider is not ready, nothing starts, and a later ready event can still retry.
If a ready event interleaves with an old readiness read, first wait for the old attempt to settle, then confirm the waiting identity and read the new state; do not let the new event reuse the old not-ready result and then disappear.

```text
warmup / createSession / sendText → workspace startup Promise → ready → respective commands
                                            │
                            disposeWorkspace → cancelled → old calls fail
```

This state controls only runtime startup and does not take over the CLI CommandInbox; desktop continuous and phone replayable continue to use their own trusted clientMode, existing owner/lease, and the same shared-host runtime.

Shared CLI process startup is merged at the physical process layer; configuration snapshots, capability initialization, and message ownership are still prepared per logical workspace, and read-only subscription and sending share the preparation barrier. Releasing a preheated draft only closes the corresponding deferred session and does not reclaim the shared process.
Explicit process rebuilds or process exits publish invalidation to all bound workspaces, and the next allocation is allowed only after process-tree cleanup completes.

## Workspace Identity

- `workspaceIdentity` is identity/isolation, and `workspacePath` is the real file path. All identity decisions uniformly use `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
- Identity semantics include tab deduplication, session binding, cache/queue/persistence keys, cross-process request correlation, workspace config-directory isolation, and remote history matching.
- File reads/writes, command cwd, Git operations, path display, and user path input continue to use `workspacePath`.
- Remote workspaces must pass `workspaceIdentity`; construction/parsing reuses shared utilities such as `buildRemoteWorkspaceIdentity`, and business code must not hand-write concatenation rules.
- Local workspaces may still omit identity and use the path fallback; do not add a new local identity format. Workspace isolation interfaces support optional identity, keeping old calls compatible.
- The remote-control link carries `workspaceIdentity` and `remoteSessionId` throughout; bridge, snapshot, queue, owner command, and cache/dedup keys must not match by path alone.

## Input and Realtime Messages

```text
Desktop desktop-continuous ─ direct continuous realtime link ─┐
                                                              ├─ same task owner
Phone web-remote-replayable ─ snapshot + gap recovery ─────────┘

Desktop/phone submit input → trusted attachment injects clientMode → owner/lease routing
                           → CLI/runtime CommandInbox serial admission → FIFO execution
Renderer: unsubmitted draft + pending optimistic overlay
```

- Desktop defaults to direct continuous; phone remote control defaults to replayable. Desktop does not splice in the phone's runtime-state recovery messages, and the phone does not bypass replayable gap/snapshot recovery.
- When changing `getTaskSnapshot`, dynamic task events, stream mirror, runtime snapshot, queued prompts, task commands, permission/elicitation, stop generation, or reconnect recovery, explicitly pass/check `clientMode` and `deliveryKind`.
- Submitted busy/running input is uniformly received by the CLI/runtime `CommandInbox`, and FIFO order follows CLI serial admission order. The Host's owner/lease only routes and does not save a second accepted input queue; commands retain the clientMode injected by the trusted attachment.
- owner/lease/owner command still handle single-owner running tasks, cross-host routing, blocking-request responses, and stale-run protection. Do not delete these checks merely because the shared-host main path exists; changes must prove that dependencies from remote workspaces, bot/proxy, and cross-host fallback have all been handled.

Before changing the remote-control/realtime behavior above, read the following current fact documents as the issue requires; historical plans/specs are background only:

- [Remote-control architecture](../web-remote-control/web-remote-control-architecture.md): attachment, process responsibilities, and remote workspaces.
- [Realtime sync](../web-remote-control/task-realtime-sync.md): continuous/replayable, snapshot, gap, and reconnect.
- [Input queue](../web-remote-control-task-command-queue.md): CommandInbox, admission, and cross-end command routing.

## Runtime Evidence

- RPC channels use [LoggingChannelServer / LoggingChannelClient](../../packages/rpc/src/logging-middleware.ts) to record channels, commands, and durations; prefer existing logs to locate call chains.
- Agent session traces are in `~/.pixcode/cli/rollout` or `~/.pixcode/cli/debug`, and CLI logs are in `~/.pixcode/cli/log`.
- For UI reproduction, prefer agent-browser; if that fails, CDP debugging can be used directly. The development default port is 9229; verify the actual listening port before connecting.
- Verification covers the affected desktop-local and phone remote-control paths separately, recording owner, event order, identity, and delivery-boundary evidence; missing required environments are handled under the blocking rules in the root AGENTS.md.
