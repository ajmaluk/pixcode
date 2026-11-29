# Remote Workspace Directory Selection Hang: A Permanently Pending RPC Poisons the Provider Sync In-Flight Cache

> Incident forensics + fix design. Corresponding branch `fix/ssh-hang-2`.
> Incident version: 3.8.1 (commit `99f955e2`); forensic material: the user log bundle `pixcode-logs-full-20260821-100852-ssh-hang` (2026-08-21, local timezone UTC+8).
> The Provider Refactor has wholly deleted the Registry sync feature involved, so this document describes only the 3.8.1 incident and the generic RPC
> dispose invariants and no longer applies to the current Provider architecture. Historical symbols and logs are retained as-is for forensics.
> 2026-09-07 note: `packages/ui/src/lib/remoteWorkspaceProviderSync.ts` in this document (including the in-flight cache and
> `remoteWorkspaceProviderSync.test.ts`) and the E2E candidate `SSH-P0-LIFE-03` have been withdrawn together with the Provider refactor merge
> (Provider refactor route A), and `ssh-remote-p0-e2e-plan.md` no longer registers that number;
> this document is only a historical incident record. The only parts still in force are the two generic RPC invariants: `ChannelClient.dispose()` rejecting in-flight requests and
> the renderer-side `RemoteWorkspaceSession.dispose`.

## 0. Fix analysis conclusions (summary)

**Conclusion: confirmed — the root cause is confirmed and the fix plan is ready.**

- **Nature of the problem**: the violated invariant is "every RPC call in a remote scope either receives a reply or settles with an error when its transport carrier terminates". `ChannelClient` neither fails nor closes pending requests when the transport dies (`dispose()` at `packages/rpc/src/channelClient.ts:233-242` does not reject pending requests), and the module-level in-flight cache (`packages/ui/src/lib/remoteWorkspaceProviderSync.ts:245-248`) amplifies one permanently pending request into silent hangs for every subsequent open of that workspaceKey. This directly conflicts with the contract already declared in the r1 architecture document (`docs/architecture/r1-single-window-host-refactor.md` L109 "asynchronous results from an old generation must not overwrite a new connection", L232 "generation change fails closed") — the implementation failed to deliver an existing design contract, and no new product decision is needed.
- **Evidence**: at 09:57:44 `updateProviderRegistry` reached the remote end, and 0.3 seconds later the connection closed with no host completion record (against 11 normal `OK/FAIL (~2s)` records that day); at 10:01 the victim flow had zero follow-up after the snapshot read while file RPCs on the same connection succeeded within seconds (ruling out a transport fault); `unregisterRemoteWorkspaceSession` cleans up only bound keys while sync precedes bind (the poisoning residue has a code-path-level explanation); 6 red-signal assertions passed twice. See §2.
- **Impact scope**: all of 3.8.1, common to SSH/WSL/Docker; a connection dying inside the provider sync window poisons that workspaceKey, and the wizard/sidebar reconnect/history entries all hang, recoverable only by restarting the app. Isolation argument: the mobile `web-remote-replayable` bridge session does not inject a disposer (the store change is a no-op for it); `remote.ts` reconnects go through `replaceSocket` and do not trigger dispose (replay semantics unchanged); `@pixcode/protocol` and persistence formats are untouched.
- **Recommended fix** (the minimal complete change; both points are indispensable, see §4):
  1. **A1** `ChannelClient.dispose(reason?)` rejects all pending Promise requests (the 5 production dispose call sites have each been audited and are all connection-termination paths);
  2. **A2** Add a transport-termination outlet on the renderer side: a new `messageport.ts` helper returns `{services, dispose}`, `RemoteWorkspaceSession` gains an optional `dispose`, the store calls it on unregister/generation replacement, and desktop injects it at registration reusing the error code `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED`.
  - Rejected: adding a timeout (masks the symptom, conflicts with slow links, violates the "do not pile up fallbacks" principle); clearing only the in-flight map (the current flow still hangs); fixing only the host side (the race where the reply path and the attachment break together would miss renderer hangs).
- **Why the risk is lowest**: the fix is at the invariant's ownership boundary (the RPC client), and the existing catch paths of the upper-layer sync/wizard/reconnect take over unchanged (they were designed for rejection); `call()` already rejects after disposal, and A1 only makes in-flight requests consistent with it, with no API semantic fork; optional dispose injection means zero change for web/mobile; no protocol, persistence, or UI changes; a single commit can be rolled back as a whole.
- **Verification and remaining risks**: the regression test reproduces the 09:57→10:01 poisoning scenario (it must fail before the fix); neighboring unit tests + gates + the E2E candidate are in §5; remaining risks (rejection visibility during teardown, the unclosed server early exit) are in §6.

## 1. Symptoms

The user connected to an SSH project (`demo@203.0.113.10:22`) through the remote connection wizard; in step 4, "Select directory", the connection succeeded and the directory list displayed normally, but after clicking "Select directory" the button stayed permanently on "Loading..." (`selecting=true`) for over 7 minutes until the user submitted feedback. Closing the dialog and retrying hung the same way; only restarting the app recovered it.

## 2. Forensic conclusions (confirmed)

### 2.1 Event chain

```
09:57:20  Old instance exits, new instance (pid 92739) starts
09:57:34  Auto-reconnect demo  requestId=733d0a9a → remoteSessionId=dde16ff8
09:57:43.914  bind workspace context (/home/demo)
09:57:43.937  getProviderRegistrySnapshot OK
09:57:44.03   updateProviderRegistry sent ──► remote end received it and began processing
                ([remote pid 561744] "Starting the PixCode agent for the read-only session control plane",
                 "Starting request workspace/updateProviderRegistry", agent started)
09:57:44.499  ✗ Connection closed (stream.onClose path = the remote pixcode-server process exited,
              no backend-disconnect detail) ──► the reply can never arrive
              ├─ ChannelClient does not reject the pending request → the updateProviderRegistry Promise is permanently pending
              ├─ syncTask is permanently pending, stranded in the module-level remoteWorkspaceAppGlobalSyncInFlight
              │ (key = remote:ssh:203.0.113.10:22:demo:/home/demo)
              └─ unregisterRemoteWorkspaceSession cleans up only by "bound keys";
                 this session died before binding the store mapping → cleaned 0 → [poisoning residue]
10:00:00  The user removes that entry (settings write + credential.delete)
10:00:58  The user reconnects through the wizard  requestId=28bf1fee → remoteSessionId=afb4e4d9
10:01:22.875  Handshake succeeds (3.8.1) → step 4; 10:01:23.6 directory list loads normally
10:01:25.95≈  The user clicks "Select directory" (/home/demo)
10:01:25.972  file.resolvePath OK (22.1ms)   ← the new connection is fully healthy
10:01:25.973  bind OK (attachment 04fe4b07 changes generation to 36c16718)
10:01:25.994  getProviderRegistrySnapshot OK (0.6ms)
              ──► awaits the poisoned 09:57 in-flight Promise → [permanent hang]
              (updateProviderRegistry was never sent: zero remote receive logs;
               commit never ran: the 10:04:25 lastWorkspaceSession write does not contain demo;
               the tab was never created; no error of any kind)
10:08:10  The user opens feedback → 10:08:43 ticket created → 10:08:52 logs exported
```

### 2.2 Determination basis (facts)

- Normal-completion controls: 11 `pixcode-session.updateProviderRegistry OK/FAIL (~2s)` host completion records that day from 09:04-09:35; neither 09:57 nor 10:01 has a completion record.
- Inside the hang window (10:01:26 → 10:08:52): zero `pixcode-session/pixcode-task` RPC completions, zero `[remote]` logs, zero demo persistence — 6 red-signal assertions passed in full across two runs.
- During the hang, `file.readdir` (147ms) and `file.resolvePath` (22ms) succeeded within seconds on the same connection → a transport-layer fault is ruled out.
- On the renderer side, "register the store's new services first, then ACK" (`registerRemoteWorkspaceServicePort` in `packages/desktop/src/renderer/src/main.tsx`, same order in v3.8.1) → "sent to an already-replaced dead port" is ruled out.

### 2.3 Recurrence surface

27 binds that day (08-21): 4 `updateProviderRegistry FAIL` (completed in ~2s with a user-visible error, not this defect); 1 confirmed poisoning + hang (this event); two binds of another old instance at 09:32:00 / 09:37:04 with no completion record (suspected same type, inference-level). That server dropped repeatedly that day (8 re-binds for /home/demo between 00:34-00:55), a high-risk trigger environment.

### 2.4 Unknowns (not closable from the client side)

Why the remote pixcode-server exited ~1 second after startup (a same-type historical record: "remote connection disconnected exitCode=0"). Characterizing it needs the remote machine's `~/.pixcode/server` logs or system logs; this is the trigger, not the root cause.

## 3. Root-cause layering

| Layer                          | Characterization                                                                                                                                                                                    | Location                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger                        | The remote pixcode-server exits right after startup (environment/server side; this fix does not address it)                                                                                         | 203.0.113.10                                                                                                                                                                                                         |
| **Root cause (design defect)** | RPC pending requests never settle when the transport terminates: `dispose()` does not reject pending requests, `send` failures are silently swallowed, and the whole pipeline has no timeout        | `packages/rpc/src/channelClient.ts:233-242`                                                                                                                                                                          |
| Amplifier                      | The module-level in-flight cache amplifies "one permanently pending request" into "every subsequent open of that workspaceKey hangs" (across connections and across wizard/reconnect entries)       | `packages/ui/src/lib/remoteWorkspaceProviderSync.ts:68-76,245-248`                                                                                                                                                   |
| Cleanup blind spot             | `unregisterRemoteWorkspaceSession` cleans up only bound workspaceKeys; sync precedes bind (in both the directory-selection and reconnect flows), so a session dying inside sync has no key to clean | `packages/ui/src/store/remoteWorkspaceSessionStore.ts:133-148`; flow order in `packages/ui/src/root/useRemoteWorkspaceHistory.ts:582-597` and `packages/ui/src/root/reconnectRemoteWorkspaceHistoryEntry.ts:161-182` |
| Symptom carrier                | `selecting` never resets → the button is permanently "Loading..."; the reconnect flow is the same (the spinner hangs forever and finally never runs)                                                | `packages/ui/src/SSHDialog.tsx:372-416`, `packages/ui/src/RemoteConnectionDialogContent.tsx:486-497`                                                                                                                 |

### The violated invariant

`docs/architecture/r1-single-window-host-refactor.md` already declares:

- L109: "Connection cancellation, late completion, and repeated dispose must be idempotent; **asynchronous results from an old generation must not overwrite a new connection**"
- L232: "Host generation changes continue to **fail closed**"

The current implementation neither fails nor closes pending requests on a dead transport — it **suspends** them. The fix changes "suspension" to "fail-closed" at the RPC client ownership boundary:

> **Invariant: every RPC call in a remote scope either receives the peer's reply or settles with an error when its transport carrier (attachment MessagePort / SSH stream) terminates.**

## 4. Fix design (minimal complete change)

The two change points restore the same invariant, and neither is dispensable (fixing only the host side would miss renderer-side hangs due to the race where the reply path and the attachment break at the same time; clearing only the in-flight map cannot release the current flow's own hang).

### 4.1 A1 — `ChannelClient.dispose()` rejects all pending Promise requests

`packages/rpc/src/channelClient.ts`:

- Add `pendingRejections: Map<number, (err: Error) => void>`, registered at the `requestPromise` entry point (**not** inside `doRequest` — covering queued requests where dispose precedes Initialize), and deleted together with `handlers.delete(id)` when the request settles.
- `dispose(reason?: Error)`: reject each one (default `new Error("ChannelClient disposed")`, `name="ConnectionClosed"`). The signature is backward compatible with `IDisposable`.
- Event-listener handlers (emitters registered by `requestEvent`) are outside the reject scope — the `handlers` map stores both kinds mixed together, so a separate map must distinguish them.
- `call()` already returns a rejection after disposal (`channelClient.ts:42-44`); this change makes in-flight semantics consistent with it.

**Dispose call-site audit** (all are connection-termination paths, so reject semantics are correct):

| Call site                                                     | Scenario                                                                                                                                                                                |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/server/src/remote/connect.ts:247` (`beginDisposal`) | host↔remote connection termination (this incident's 09:57:44 is this path) → also releases the host-side proxy handler's suspension                                                     |
| `packages/rpc/src/ipc.ts:138-139`                             | IPCServer detects a client disconnect                                                                                                                                                   |
| `packages/rpc/src/ipc.ts:259-260`, `305-306`                  | IPCServer / IPCClient teardown as a whole                                                                                                                                               |
| `packages/rpc/src/remote.ts:325`                              | Final teardown of the reconnect client (note: mid-course reconnects reuse the same ChannelClient through `replaceSocket` and do not trigger dispose, so replay semantics are unchanged) |

### 4.2 A2 — On renderer-side remote session generation change/unregistration, terminate the old transport

Current state: the `ChannelClient` and `MessagePortProtocol` created by `connectViaMessagePort` (`packages/client/src/messageport.ts:20-29`) are held by no one and have no release outlet; after an attachment generation change or session close, the old client hangs forever (`MessagePortProtocol.disconnect()` already exists but no one calls it, `packages/rpc/src/protocol.ts:391-396`).

- `packages/client/src/messageport.ts`: add the export `createMessagePortServiceConnection(port): { services: IServiceAccessor; dispose(reason?: Error): void }`, where dispose = `client.dispose(reason)` + `protocol.disconnect()`. Keep `connectViaMessagePort` for the window-lifetime base services (not released; a non-goal).
- `packages/ui/src/store/remoteWorkspaceSessionStore.ts`: add an optional `dispose?: (reason?: Error) => void` to `RemoteWorkspaceSession`; on `unregisterSession` and on `registerSession` (same sessionId replacement with a different object — i.e. a generation change), call the **removed entry's** dispose. Dependency injection; the store does not touch transport implementations.
- `registerRemoteWorkspaceServicePort` in `packages/desktop/src/renderer/src/main.tsx`: switch to the new helper and inject the disposer into registration; the reject reason carries the existing canonical error code `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED` (`packages/ui/src/lib/remoteWorkspaceServiceError.ts:1-2`; the `code` pass-through path at `channelClient.ts:84-97` already exists), keeping the same code as the "disconnect proxy" errors for subsequent calls.

### 4.3 Timing before and after the fix

```
Before the fix (09:57 poisoning → 10:01 victim):
  sync#1: updateProviderRegistry ──► SSH stream dies ──► Promise permanently pending
          in-flight[demoKey] stays forever (finally never runs)
  sync#2 (new connection): await in-flight[demoKey] ──► permanent hang, no UI error

After the fix:
  sync#1: updateProviderRegistry ──► stream dies ──► session close event
          → unregisterSession → session.dispose() → ChannelClient reject
          → syncTask rejects → finally deletes in-flight[demoKey]
          → reconnect flow catch: persists failed + toast (existing path); wizard catch: shows the error + resets the button (existing path)
  sync#2 (new connection): no in-flight → dispatches normally → OK → opens the workspace
```

### 4.4 What does not change (non-goals)

- No RPC timeout is added (it would mask the symptom and conflict with legitimate slow-link durations, violating the "do not pile up fallbacks" principle).
- `@pixcode/protocol`, persistence formats, host generation/attachment timing, and wizard UI are not changed.
- The mobile `web-remote-replayable` pipeline is untouched: the bridge session registered by `webRemoteControlWorkspaceBridgeSession.ts` does not inject dispose → the store change is a no-op for it; its "late dispose for the same sessionId" guard (object-identity comparison) is isomorphic to the store's replacement determination and they do not interfere.
- The server-side pixcode-server early exit needs the user's remote logs and is handled as a separate case; after the fix that scenario changes from "silent permanent hang" to "visible failure + retryable".

## 5. Verification plan (write tests before implementing)

1. **Regression test (reproducing this incident)**: a `remoteWorkspaceProviderSync` unit test — the first sync's RPC never resolves, session unregistration is triggered (the dispose-injected rejection) → assert that syncTask rejects, the in-flight entry is removed, and a second sync for the same workspaceKey dispatches normally and succeeds. Before the fix this test must fail (the second sync hangs).
2. `packages/rpc` `channelClient` unit tests: dispose rejects in-flight requests; queued requests also reject when dispose precedes Initialize; event listeners are unaffected; already-settled requests are unaffected; reason is passed through.
3. `remoteWorkspaceSessionStore` unit tests: unregister calls dispose; same-sessionId replacement disposes only the replaced old object; a session without dispose (the web bridge shape) is a no-op.
4. Wizard/reconnect boundary: when sync rejects, `handleSelectDirectory` shows the error and resets `selecting`; `reconnectRemoteWorkspaceHistoryEntry` persists failed + clears the spinner key (mostly existing cases, adding the poison scenario).
5. Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit:affected`.
6. E2E candidate (appended to `docs/testing/ssh-remote-p0-e2e-plan.md`): the SSH connection drops inside the provider sync window → reopening the same remote directory succeeds with no residual hang.

### Verification execution record (2026-08-21)

Fix commit `a30f1f453a` (fix(remote): settle pending RPCs on workspace disconnect); verification results:

- **Tests landed**: §5.1-5.3 correspond to `packages/ui/test/remoteWorkspaceProviderSync.test.ts` (poisoning regression, 250ms race), `packages/rpc/test/channels.test.ts` (dispose rejects in-flight / pre-Initialize / event subscriptions not harmed), `packages/ui/test/useWorkspaceServices.test.ts` (unregister terminates, generation change terminates only the old generation), and `packages/client/test/rendererLogging.test.ts` (disposer idempotency); §5.4 corresponds to `packages/ui/test/sshDialogDirectorySelection.test.ts` (after rejection, selecting resets + the error is visible + session reclamation falls back to the settings step).
- **Red-green verification**: temporarily restoring the pre-fix store → 3 cases failed; restoring the pre-fix channelClient → 2 cases failed and hung for the full 60s timeout (i.e. the incident behavior); in the fixed state all passed.
- **Gates**: `pnpm typecheck` passed; `pnpm lint` 0 errors (no new warnings in changed files); `pnpm test:unit:affected` 3536/3540 passed, the sole failure being a `vi.waitFor` timing flake in `repoWikiService.test.ts` (unrelated to this change; reruns and standalone runs both passed).
- **E2E candidate**: registered as `SSH-P0-LIFE-03` (candidate, spec not yet written); see `docs/testing/ssh-remote-p0-e2e-plan.md`.

## 6. Remaining risks

- Dispose-reject turns paths that were formerly "silently suspended" (in-flight calls during window/host teardown) into visible rejections; in the worst case there are a few more warn logs during teardown; the call sites have each been audited as termination paths.
- Dispose call sites that pass no reason report a generic error rather than `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED` — this does not affect settle semantics, only copy consistency.
- The server-side early-exit root cause is not closed (remote artifacts are needed); the fix only guarantees the client fails closed.
