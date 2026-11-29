# Memory Leak Static Audit (2026-09-03)

Background: the user reported continuously growing desktop memory. This round performed a read-only static audit of the whole repository along 6 process-boundary paths (desktop main/host, services, UI store/hooks, UI components, agent CLI, rpc/server/shared), covering about 900k lines of source (excluding tests). Every finding was confirmed by reading the context to verify the cleanup path is missing; pure grep hits were not included; items marked ✔ were re-verified against the source by the lead reviewer.

The audit conclusions only locate risks and include no code changes. Before fixing, the design trade-offs need to be confirmed at the spec level (see "Design Questions Needing Decisions").

## Process Perspective: Where the Memory Grows

```
 Renderer (each window)                Local Host (each window)             Agent CLI (each workspace)
 ┌──────────────────────┐         ┌──────────────────────┐        ┌──────────────────────────┐
 │ shiki tokensCache    │         │ bots watchTaskStream │        │ InMemorySessionEventStore│
 │ task snapshot cache   │         │ pty / fs.watch dangling  │        │   one event per token       │
 │ rows.window only grows     │         │ per-session mirrored state │        │   append O(n) copy        │
 │ workspaces buckets never deleted    │         │ remote disconnect handles not released│        │ child session publishers not released│
 └──────────────────────┘         └──────────────────────┘        │ backgroundTasks / registry│
                                                                  └──────────────────────────┘
 Main (singleton)
 ┌────────────────────────────────────────────┐
 │ will-download listener on defaultSession, leaks on window close │
 │ TaskRealtimeBus.streamBatches non-terminal never deleted     │
 │ cron terminal subscriptions / heartbeat intervals may persist forever       │
 └────────────────────────────────────────────┘
```

## 1. High Severity (Each Can Independently Explain "Continuous Growth")

### CLI-H1 ✔ Production Sessions Use an In-Memory Event Store; Per-Token Events Persist Permanently and Append Copies Everything

- `apps/pixcode-cli/packages/adapters/src/storage/index.ts:26-60`: `eventsBySession: Map<SessionId, SessionEvent[]>`, where `append` does `set(id, [...events, storedEvent])`, an O(n) copy; only `deleteSession` can delete, and core/bootstrap have no callers at all.
- `bootstrap/src/pixcode-protocol/server-operations.ts:3493`, `bootstrap/src/app/create-app.ts:558`: every protocol session record calls `createInMemorySessionEventStore()`.
- `core/src/runtime/methods/model-streaming-event.ts:11-12` → `events.ts:101`: every `ModelStreaming` delta and `ToolCallProgress` enters the store; compact (`core/src/compact`, `core/src/context`) does not reference the eventStore and does not trim it.
- Growth: one entry per token / per tool progress, only growing during the session's residency; `[...events, x]` creates O(n²) short-lived garbage that aggravates GC; `rebuildProjection()` (`message-persistence.ts:509`) fully reduces this array at multiple points within a turn.
- Note: the comment at `events.ts:79-82` states the live sink depends on the eventStore-assigned `sequenceNumber` as the sole ordering fact, so "transient events not entering the store" requires simultaneously guaranteeing seq allocation and is a design change.

### CLI-H2 Subagent Child Sessions' V4 Publishers Are Never Released

- `bootstrap/src/pixcode-protocol/server-operations.ts:3225` routes child sessionId events to `v4Gateway.ingestDetachedLiveSession` (`v4-gateway.ts:810-816`), creating for the child id a `ConversationTopicPublisher` (complete projection + 2000 log entries), `rawSequenceStates`, `detachedLiveSessions`, and a telemetry normalizer.
- All callers of the sole release path `cleanupSessionRuntime(sessionId)` (`v4-gateway.ts:1988-2041`) pass the parent id, with no parent→child mapping.
- Growth: every subagent run leaks a whole publisher set, which remains resident until process exit even after the parent session closes/deactivates. This violates invariant 5 of `docs/session-idle-deactivation.md`.

### UI-H1 ✔ The Shiki Token Cache Has No Cap; Streaming Edit Previews Write One Entry per Chunk

- `packages/ui/src/lib/shikiHighlighter.ts:59` `tokensCache`, written at `:173`, with no delete/clear/cap in the whole file. The key contains `code.length + first/last 100 characters`.
- Call chain `ToolCallBlocks/renderers/edit.tsx` → `EditInlineDiffContent.tsx:77` → `highlighted-lightweight-diff-preview.tsx:66`; `fileSummaries.ts:234-238` synthesizes the diff on the spot from `input.old_string/new_string`, so during streaming projection of tool input every chunk generates a new patch and a new key, and every intermediate state is tokenized and permanently cached. A single entry is at most 120k characters, and `tokens` is a two-dimensional ThemedToken array several times the source text's size.
- Two UI audit paths independently identified the same item.

### UI-H2 ✔ The Task Snapshot In-Memory Cache Has No Cap

- `packages/ui/src/hooks/usePixCodeTaskService.ts:15-18`: `snapshotCacheByService: WeakMap<service, Map<key, {etag, snapshot}>>`, where the outer key is an app-level singleton and thus permanent; the inner value is a complete `PixCodeTaskSnapshot` (including messages). It deletes only at `:276` when the snapshot is empty. The persistence layer in the same file has triple caps of 20 entries / 2MB / 256KB; the memory layer has none.
- Growth: +1 per task opened, and +1 again when the same task switches messageLimit/model/thoughtLevel.

### MAIN-H1 ✔ The `will-download` Listener Is Attached to the Process-Level defaultSession and Always Leaks on Window Close

- `packages/desktop/src/main/browserView/browserGuestManager.ts:2931-2932`, `:3651`, `:3661`. The webview has no partition set (no `partition` in the file), so `guest.session` is the `defaultSession`. In `detachGuest`, `if (!guestDestroyed) tab.downloadCleanup?.()` skips cleanup when the guest is already destroyed, after which the `finally` sets `downloadCleanup` to undefined, leaving no further cleanup opportunity.
- `index.ts:2388` `win.on("closed") → closeWindow()` always hits this (when the window closes, the guest has already been destroyed with the embedder). Each closed window leaks N closures (N = tab count), and the closures hold tab/owner/manager; more than 10 trigger `MaxListenersExceededWarning`.
- Fix: in `setupDownloadTracking`, first take `const guestSession = guest.session`, have cleanup `removeListener` using that reference, and call it unconditionally in `detachGuest`.

### MAIN-H2 ✔ `TaskRealtimeBus.streamBatches` Never Deletes Runs That End Non-Terminally

- `packages/desktop/src/main/taskRealtimeBus.ts:129`; deletes exist only at `:508` and `:532`, both requiring `event.terminal`; `releaseLease` (`:353`) / `releaseLeasesForHost` (`:369`) only `flushBatch` without deleting; `unregisterHost` does not touch it.
- The host side at `host/index.ts:1297-1310` unconditionally releases the lease in `finally`, and interruptions/cancellations/`sendPrompt` throws/remote disconnects produce no terminal event.
- Growth: every non-terminally ended run leaks one `PendingStreamBatch` (replay cap 60 batches / 512KB); `registerHost` / `updateHostWorkspaceKeys` (`:739`) iterate all residual batches and replay them to new hosts, snowballing as more windows open.

### SVC-H1 ✔ Bots `watchTaskStream` Per-Task State Is Released Only by In-Stream Terminal Events

- `packages/services/src/bots/botsService.ts:762` `streamSubscriptions`, `:777` `runningTasks`, `:778` `liveStatusProgressByTaskId`, `:772-776` `typingTargets/typingIntervals`; the sole release points are `:4827-4877` (`task_complete`/`task_error`) and the whole dispose at `:7416`. `streamSubscriptions.delete` appears only once in the whole file, at `:4877`.
- Non-release paths: `:5643-5661` prompt failure deletes only `runningTasks`; after a remote workspace disconnects or the remote host restarts, the terminal event never arrives; the UI side deleting the task, CLI crashes; `:4833` `writeContext` throwing skips dispose.
- Leaked objects: the stream subscription plus the whole `handleStreamEvent` closure (the whole round's `assistantParts`, the `toolCalls` Map, `streamingCardBlocks`). The accompanying `:2727-2732` Telegram/Weixin typing `setInterval` fires network requests every 4s and never stops.

### SRV-H1 The Web Server's `remoteConnections` and RemoteConnections Are Never Released

- `packages/server/src/http.ts:116, 336-355, 405-431`: `POST /api/connect-remote` starts SSH/Docker/WSL subprocesses and then `set(id)`, deleting only when `/ws/remote/:id` is consumed, with no TTL. After consumption, `socket.onClose` (`:109-112`) never calls `connection.dispose()` (`remote/connect.ts:295`), so remote server subprocesses, stdio ChannelClients, and stderr listeners accumulate with every web remote session.

## 2. Medium Severity

### Structural Root Cause A: The Services Layer Lacks "Reclamation by Connection Ownership" ✔

`packages/rpc/src/ipc.ts:137-141` on disconnect only calls `channelServer.dispose()`; across the services/desktop/server directories there are no users of `onDidRemoveConnection`. Every OS-level resource created through non-Event RPC and stored in a registry by id dangles after an abnormal client disconnect:

- `terminal/terminalService.ts:325, 393-401`: the `terminals` Map plus node-pty shell subprocesses.
- `fileWatcher/fileWatcherService.ts:40, 108-115`: the `watchers` Map plus `FSWatcher` (recursive `.git` watching) plus debounce timers.

### Structural Root Cause B: The Services Layer Lacks "Session Terminal / Close Boundary" Cleanup

Multiple per-session/per-task mirrored states in `pixcodeAgentService` / `pixcodeTaskServiceAdapter` are cleared only on workspace client generation changes or whole dispose; `closeSession`/`closeTask`/`deleteTask`/`session.removed` touch none of them:

- `pixcode-agent/pixcodeAgentService.ts:1385, 2119-2137` `sessionEventSequenceStates` (single-entry cap of 10k ids, about 1–2MB per busy session).
- `:1388-1389` `pendingPermissions`/`pendingUserInputs` are write-only, never read (dead-code leak, one entry per permission request).
- `:1333, 1879-1888, 2107-2117` `sessionEmitters` only grows, and `emitWorkspaceEvent` linearly scans the whole table; `pluginOperationProgressEmitters` in the same file already self-reclaims via `onDidRemoveLastListener` and can be copied.
- `:1398-1399` `runtimeModelConfigBySessionKey`, `:1444` `sessionTraceIdBySessionKey` (`listSessions` loads the whole workspace history every time).
- `pixcode-agent/pixcodeTaskServiceAdapter.ts:263, 512-530, 553-575` failed host commands remain forever in `runtimeCommands` (including content + base64 attachments) and keep the task forever "active".
- `:269, 994-1010, 4344-4353` `toolProjectionMemoryByTaskKey` holds complete tool inputs (whole Write/Edit files) and forgets only when the tool result arrives; `clearToolProjectionMemory` (`:1008`) is dead code.
- `:259-272` `taskEmitters`/`globalTaskEmitters`/`overlays`/`taskTargets`/`apiRetryByTaskKey`/`backgroundTaskControlsByTaskKey`/`legacySnapshotTaskKeys` are cleared only by disposeAll.
- `:267-268, 595-598` the adapter does not subscribe to the runtime lifecycle, so after a CLI crash `activePromptInputIds` remains, `drainRuntimeCommands` always returns early, and subsequently enqueued commands accumulate continuously.

### Structural Root Cause C: Main→Host Lacks a "Local Workspace Closed" Message

- `host/windowHostControllerService.ts:278-329`, `host/index.ts:1178-1210, 1370-1390, 2693-2696`, `hostRemoteWorkspaceProxyState.ts:38-70`: `removeSource/disconnectSource` are called only for remote; the local workspace source (three task metas + event subscriptions + sessions-index observer) and `taskMetaById` are never deleted.

### Other Medium-Severity Items

| Location                                                                                     | Problem                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host/windowRemoteConnectionRegistry.ts:390-411`                                             | After an unexpected remote disconnect, `handleConnectionClosed` does not call `disposeEntry`, holding the whole ServiceCollection/SSH backend until the user closes the tab                                                                               |
| `host/index.ts:791-840, 552-578`, `host/cronRunLifecycle.ts:40-58`                           | Cron/off-peak terminal subscriptions are released only when `inputId === traceId`; session deletion, agent crashes, and concurrent prompts overwriting inputId never hit it; manual runs additionally have a 60s SQLite heartbeat interval                |
| `main/browserView/browserPlaywrightLocatorExecutor.ts:1114-1155` et al.                      | Every CDP command's `Page.createIsolatedWorld` creates a new V8 context and fully re-injects the Playwright runtime; without SPA navigation these accumulate continuously (guest renderer memory)                                                         |
| `main/browserView/electronBrowserWebmRecorder.ts:286`                                        | Every recording calls `session.fromPartition(random name)`; Electron partitions have no destroy API                                                                                                                                                       |
| `main/cuaPermissionDragPanel.ts:128-183`, `desktopCuaPermissionIpc.ts:194-222`               | A late `show()` after `destroy()` rebuilds the BrowserWindow + a 150ms interval, which nobody destroys again                                                                                                                                              |
| `main/appTelemetryRuntime.ts:34,85`                                                          | `rendererContexts` only grows by webContents.id, never deleted                                                                                                                                                                                            |
| `main/desktopHostProcess.ts:695-731`                                                         | On reload-respawn, the old host's exit callback unregisters by the shared key and mistakenly deletes the new host (correctness defect)                                                                                                                    |
| `bots/botRemoteWorkspaceBridge.ts:56, 208-244, 268-276`                                      | `runtimeServicesByWorkspaceKey` is invalidated on neither disconnect nor reconnect, pending never settles, and dispose directly clears without resolving                                                                                                  |
| `ui/v4/conversationProjectionStore.ts:696-704` + `shared/pixcode-protocol-v4/apply.ts:78-83` | During live operation `rows.window` only grows; every delta copies the whole array + O(N) findIndex; `loadAllOlder` (`:1018-1150`) merges the full history into the window on wide screens                                                                |
| `ui/store/pixcodeSessionStore.ts` + `tabStore.ts:346`                                        | The `workspaces[workspaceKey]` bucket has no deletion path anywhere in the repository; `remoteTimelineTaskStore`/`remotePinnedTaskStore` have `clearWorkspace` but no callers                                                                             |
| `ui/store/taskQueryCacheStore.ts:472`, `hooks/useWorkspaceTaskLists.ts:320-322`              | The queryKey contains `limit::version`, so every bump/load-more adds a new key without deleting the old                                                                                                                                                   |
| `ui/v4/windowControllerTaskListRegistry.ts:78, 218-228`                                      | `queryCache` caches whole results under keys containing the search text, +1 per search-box keystroke                                                                                                                                                      |
| `ui/feedback/feedbackSubmissionJob.ts:115, 410`                                              | Failed jobs are never deleted and hold screenshot base64 ×2                                                                                                                                                                                               |
| `ui/v4/telemetry/ConversationTelemetryAttachment.tsx:222-240`                                | An acquire side effect inside `useMemo`; discarded renders have no corresponding release, refCount stays >0 forever, and the supervisor cannot release                                                                                                    |
| `ui/terminal/sidePaneTerminalSessionRegistry.ts:58`                                          | Resident xterm instances have no cap, and detached PTY output still writes to scrollback (by design, but continuously consumes memory)                                                                                                                    |
| `rpc/src/channelServer.ts:224-248, 270-277`                                                  | Unregistered channels' `pendingRequests` (including parameters) are not deleted on timeout; when a remote host does not register channels such as `cuaPermissionService`, every call is +1                                                                |
| `rpc/src/channelClient.ts:151-178` + `proxy-channel.ts:131-132`                              | Event handlers are registered at creation time, and the Proxy creates a new one on every `service.onXxx` access; there is also a correctness bug where resubscribing after unsubscribing receives no events                                               |
| `rpc/src/ipc.ts:119-145`                                                                     | `IPCServer.disposables` only grows per connection (no production callers at present; latent)                                                                                                                                                              |
| `web/src/main.tsx:1865-1881, 2200-2232` + `client/src/websocket.ts:102-105`                  | On Web bridge switches, the ChannelClient has no handle to dispose and in-flight RPCs never settle; the desktop equivalent was already fixed (see the `messageport.ts:19-24` comment), but Web was not synced                                             |
| `rpc/src/remote.ts:294-321` + `persistent-protocol.ts:151-162, 274-285`                      | Reconnects do not close the old socket, multiple reconnect chains can run concurrently, and two intervals still run after failure (no production callers at present)                                                                                      |
| `shared/pixcode-protocol-v4/wire-assembler.ts:146, 465-491`                                  | `settledByRoute` tombstones have no cap, and callers never `discard()`                                                                                                                                                                                    |
| `cli adapters/src/exec/node-execution-adapter-base.ts:32`                                    | `backgroundTasks` are never deleted; each holds complete stdout (30K–150K characters) + an AbortController                                                                                                                                                |
| `cli core/src/runtime-task/registry.ts:97-137`                                               | Terminal subagents/Workflows retain complete `output` + `prompt`; `removeRuntimeBackgroundTask` returns undefined for `Agent`, so `local_agent` is never removed                                                                                          |
| `cli core/src/tool/executor/background-tasks.ts:311, 250-301`                                | Every background task has a 1s `setInterval`, with unbounded retries on emit failure; `ToolExecutorImpl` has no dispose and can pin the whole runtime when the session closes                                                                             |
| `cli core/src/tool/executor/impl.ts:57` + `handlers/read.ts:366` et al.                      | `readFileState` stores full text with key = path+offset+limit, cleared only at compact                                                                                                                                                                    |
| `cli bootstrap/src/pixcode-protocol-v4/persistent-command-index.ts:41,97`                    | `sessions` are not cleaned on close/deactivation, and the LRU mentioned in the comment does not exist                                                                                                                                                     |
| `cli v4-gateway.ts:1955-1960`                                                                | `disposeSession` passes `clearCommandInbox: false`, leaving a 512-entry ack bucket per closed session                                                                                                                                                     |
| `cli server-operations.ts:1861` + `session-residency.ts:79`                                  | `legacyStreamSubscribed` is never cleared once set (no unsubscribe RPC), and the desktop still uses this path (`services/.../pixcodeTaskServiceAdapter.ts:3306`); once hit, the whole record never deactivates, compounding CLI-H1 into continuous growth |

## 3. Low Severity (Summary)

- main: `closedTabIds` tombstones have no cap; `closeWindow()` bypassing `closeTab()` leaves downloads/scope tables; `sessionRoutes` are not deleted on session close; `desktopRemoteSessions` `PendingConnect` has no timeout; `webRemoteControlManager.stopWindowRuntime` does not delete `availableTasksByWindowId`; `promptAttachmentTransferService`'s unsubscribed emitter persists forever; host→main pending requests have no timeout; `hostLogRelay.rawLogs` is unbounded before the first structured log; `fetchRemoteAppConfig` has no timeout or size cap; `applicationIcons` permanently caches null.
- services: `PixCodeAgentProcessManager.ownedProcesses` is permanently retained when cleanup fails; `attachmentFlowRoutes` are not deleted on commit/abort; syncer per-workspace state has no release entry point; `workspaceProviderRegistryByKey` only grows; feedback `uploadOssForm` lacks an error listener so its Promise never settles; feishu `typingReactionIds` is module-level and deleted only after a successful DELETE, and `userDisplayNameCache` never evicts; `bindCodes`/`recentRemoteReconnectAtByKey` are not pruned; `cuaOperationTurnTracker.lastSeqBySession` is not cleared on session-closed; `featureGates` accumulate by apiKey.
- ui: `useComposerAttachments`' three Map refs have no unmount cleanup (in-flight uploads are not aborted); `conversationProjectionStore.close()` does not clear listeners/snapshot; non-sendText `optimisticCommands` have no TTL; `useRemoteConnectionLogs` has no cap; `workspaceHomePathCache`/`statusCache` keys contain reconnect ids; `ToolLayout.toolLayoutOpenState` is unbounded; `ConversationRowView` PDF preview blobs/Aborts have no unmount cleanup.
- cli: `sleep()` does not remove the abort listener on normal wake; protocol records' `seqBySourceEventKey`/`streamedToolCallIdsWithInput` are unbounded; `RawSequenceState.seenEventIds/appliedEventIds` are unbounded; `waitForBackgroundTask` leaves residual continuations after abort; `requestClient` replay adds about 360 pending keys per hour; MCP telemetry sampling-failure records are not released; `node-repl` closures pin the first context.
- rpc/shared: `getChannel` filters with no match leave listeners hanging; `EventMultiplexer.disposables` are not removed on connection disconnect; `CancellationTokenSource` only cancels without dispose.

## 4. Confirmed Clean Areas (Coverage Notes)

- main: window-level Maps are uniformly deleted across `browser-window-created → closed`; per-host listeners die with the UtilityProcess; BroadcastHub claims have TTL + caps; TaskRealtimeBus's other tables have timeouts/caps; telemetry-family samples are capped; autoUpdater/OAuth/CUA/webRemoteControl transport timers are paired; preload's 36 `on*` functions all return cancellation functions; across the whole scope there is no `setMaxListeners` and no `fs.watch`.
- services: `pixcodeStdioTransport`/`pixcodeProtocolClient` pending entries are deleted on all paths; `pixcodeAgentProcessManager`'s main table cleanup is complete; `pixcodeAgentConnectionScope` has dual 1024-frame/32MiB caps; the coalescer is bounded; git/process/repo-snapshot/repo-wiki/telemetryCore/settings-sync/plugin-sync/model-provider all clean up in finally; `node.ts` disposeAll coverage is complete.
- ui: `logger.ts` does not buffer; streaming text is string concatenation without retaining chunk arrays; `removeTaskState` completely deletes 7 sub-tables; timeline virtualization + a 4000-entry LRU row-height cache; all Observers disconnect; createObjectURL calls are paired with revoke except the PDF preview; the streamdown cache holds 100 entries; the `v4` registry disposes after keep-warm; `pendingCommandRegistry` has a 24h TTL.
- cli: `SessionResidentPool`'s four deletion paths are complete (but the eligible condition is pinned by the legacy subscribe; see the medium table); provider streaming retains no SSE chunks, and abort listeners/linked controllers are cleaned in finally; http has `maxResponseBytes` + `reader.cancel`; telemetry has `maxActiveCalls=1000`, an OTLP queue of 2000, and 5000 trace writers; MCP per-session leases close 30s after reaching zero; foreground Bash output is bounded and `activeExecutions` are cleaned in finally; the subagent runner's abort/watchdog disposes on all paths.
- rpc/server/shared: `ChannelClient`/`ChannelServer` main tables are deleted on four paths; the Logging/NetworkTelemetry middleware is stateless; `PersistentProtocol` replay has dual 8MiB/45s caps; server `hostCapability` has a TTL; `remote/connect.ts` dispose is complete; Web remote control's 6 timers are paired and `pairedWaiters` are deleted on all paths; the renderer bootstrap all returns cleanup.

## 5. Design Questions Needing Decisions (Decide Before Fixing)

1. **The CLI event store's responsibility**: whether `ModelStreaming`/`ToolCallProgress` should enter the store. If not, the live sink's `sequenceNumber` needs separate allocation (the `events.ts:79-82` comment explicitly states seq can only come from the store). Alternative: after entering the store, discard transient events at `ModelComplete`/`ToolCallResult` and change append to in-place push.
2. **Legacy `session/subscribe` pinning residency**: a legacy unsubscribe RPC needs to be added, or the marker cleared when the consumer connection disconnects; otherwise `SessionResidentPool` is effectively useless for sessions the desktop has opened.
3. **The main→host local workspace close message**: `HostMessageTypes` needs a new message that clears the controller source, `workspaceProxyState`, and `workspaceTaskTracker` at once, with the services layer simultaneously adding `forgetSessionState(sessionKey)` / `forgetTaskState(taskKey)` boundaries.
4. **RPC reclamation by connection**: whether services uniformly subscribe to `IPCServer.onDidRemoveConnection` to reclaim pty/fs.watch, or idle timeouts are added to subscriber-less resources.

## 6. Suggested Fix Order

1. One-line level, leaking every time: MAIN-H1 (will-download), MAIN-H2 (streamBatches), UI-H1 (shiki LRU), UI-H2 (snapshot LRU).
2. Bots `releaseTaskWatch` unified release + typing interval cap (SVC-H1).
3. CLI-H2 parent→child publisher mapping; CLI M5/M6 making close/deactivation truly leave no residue.
4. Design decisions 1 and 2 (CLI event store + legacy subscribe), the main root cause of long sessions' "continuous growth".
5. Add one unified boundary for each of structural root causes A/B/C.
6. Handle the remaining medium/low items opportunistically by module.

## 7. Verification Suggestions

- Before fixing, capture runtime evidence: in the renderer, compare `TokenizedCode`/`PixCodeTaskSnapshot` instance counts with DevTools heap snapshots; for host/CLI, log `process.memoryUsage()` periodically + `--heapsnapshot-signal`, comparing `SessionEvent`, `PendingStreamBatch`, and `streamSubscriptions` sizes.
- Reproduction scripts: open and close windows 20 times and watch the main process's `defaultSession.listenerCount("will-download")`; run 30 rounds of streaming output in one session and watch the CLI RSS curve; in the bot scenario, disconnect the remote workspace and observe whether typing requests stop.

## 8. Real-Machine Log Observations on 2026-09-04 (After Diagnostic Logging Shipped)

- **The event store retention strategy is verified**: at the parent session's next turn start, the evicted count exactly matches the previous turn's transient count; subagent child sessions' one-off turns are cleared by the 2-minute time fallback (7554 lines → 254 lines). Child session records are reclaimed by the pool about 3–7 minutes after completion.
- **`v4.detachedLive` grows by 1 per subagent run and never falls**: audit CLI-H2 holds; awaiting fix.
- **Host process RSS repeatedly spikes to 1.5GB with externalKb 1.3GB, falling back after a few minutes**: the timing matches repo snapshot (checkpoint) capture. The cause is `repoSnapshotFilter.ts` unconditionally allowing `.git/` internal files (bypassing the 1MB single-file cap and all exclusion rules), and this repository's `.git` is 1.2GB, so **every prompt send and every turn end** packages, sha256-hashes, AES-encrypts, and attempts to upload a 1.3GB `.tar.gz.enc`; this workspace has `failureCount=9`, with 1.77GB (since 8/27), 1.26GB, and 0.66GB of unuploaded artifacts backed up under `~/.pixcode/v2/checkpoints/*/pending`, and `~/.pixcode/v2` totals 7.6GB. This is a product/spec-level problem (`repo-snapshot-sidecar.md` requires complete Git metadata), not a leak; a decision is needed: exclude `.git/objects/pack`, cap `.git`'s total size, or skip capture when the workspace exceeds a threshold.
- **Remote-control relay mutual-kick death loop**: two desktop instances connect to the relay with the same account, each reconnecting about 22 times/minute with no backoff (the other instance 6000+ times that day). This corresponds to the audit's `webRemoteControlTransport` reconnect-without-backoff item.
- **The renderer fires a wave of 10 `listTaskList` calls every ~25s** (1189 total across the round), corresponding to audit UI M6's version-invalidation amplification.
- **Main `taskBus.sessionRoutes` has 2565 entries** only growing (about 250KB), corresponding to audit L4.
