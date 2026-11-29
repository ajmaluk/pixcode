# PixCode Protocol Model-Backed Control Requests Made Asynchronous

## Background

The App communicates with the PixCode Protocol of `apps/pixcode-cli` through subprocess stdio. The protocol client treats an ordinary request as a short communication request with a default 30-second timeout; the agent-side NDJSON transport also serially processes incoming messages. If a protocol handler synchronously waits for a model request, subsequent messages queue and may even block responses to agent -> app reverse requests.

`session/send` ACKs quickly, the real model turn runs in the background, and progress is pushed through session events / `state.updated`. In the past, when `session/compact` and `prompt/enhance` synchronously waited for model requests, they encountered the same class of problem:

- After a model request exceeded the ordinary communication timeout, the host might judge the agent client stale and clean up the process.
- Protocol requests from other sessions in the same workspace were blocked by the serial queue.
- Responses to agent -> app reverse requests such as provider runtime headers, permission, and user input might be blocked by a long handler.

## Goals

- The protocol ACK for a model-backed control request does not carry the model lifecycle.
- Agent -> app responses / error responses are not blocked by any long handler.
- Stop / cancel control messages can bypass long handlers.
- `session/compact` retains session turn semantics, and results continue through the compact timeline and snapshot.
- `prompt/enhance` retains composer draft tool semantics, and results go through an independent job notification without writing into the session timeline.
- Desktop continues using the direct continuous chain; mobile `/remote` continues recovering state through shared-host attachment and replayable session/task boundaries.

## Communication Rules

### Transport bypass

The agent-side NDJSON transport must let the following messages bypass the serial processing queue:

- response
- error response
- `session/stop`
- `prompt/enhance/cancel`

Reason: a response / error response is the completion signal for an existing reverse request and cannot wait again for the current request handler to end; stop / cancel are control signals and must be able to interrupt background operations.

### `session/compact`

`session/compact` is a session-scoped model operation.

Request handling does only:

1. Validate the session, revision, and active turn.
2. Handle duplicate compact: if the current active turn is already compact, return `already_running`.
3. Create and register an `AbortController`.
4. Start the background `/compact` turn.
5. Quickly return an ACK snapshot.

Terminal states such as completion, failure, interruption, and skipping continue to be expressed by existing compact timeline events and snapshots. Callers cannot treat the return value of `session/compact` as a terminal result.

When the App side calls `session/compact`, it uses a compact-specific ACK timeout rather than the ordinary request's 30-second default. The reason is that compact involves model maintenance state, a larger session snapshot, and historical/compatible agents may still have minute-level processing windows; 30 seconds would misjudge recoverable compaction as a stale agent. That long timeout protects only the ACK boundary and does not change the semantics that background compact terminal state is still driven by timeline / snapshot.

The suggested result structure retains old fields and adds compact metadata:

```ts
{
  response: "",
  snapshot,
  compact: {
    state: "accepted" | "already_running",
    inputId?: string,
    operationId?: string
  }
}
```

`session/stop` still interrupts background compact through `record.activeAbortController`.

### `prompt/enhance`

`prompt/enhance` is a workspace/session-associated utility model job, not a session turn.

The protocol is split into:

- `prompt/enhance/start`
- `prompt/enhance/cancel`
- `prompt/enhance/result`, an agent -> app notification

`start` quickly returns:

```ts
{
  requestId: string,
  accepted: true
}
```

After the background job completes, it sends a notification:

```ts
{
  requestId: string,
  status: "completed" | "failed" | "cancelled",
  enhanced?: string,
  errorMessage?: string
}
```

`prompt/enhance/start` parameters must carry `requestId` and support an optional `sessionId`. With a `sessionId`, that session's model configuration and provider runtime headers are used; only without a session is a temporary app created by workspace. This way multiple sessions in the same workspace do not randomly reuse the first active session's model state.

The UI's "Cancel enhancement" must call `prompt/enhance/cancel` and cannot merely invalidate the old result. The UI still needs to retain requestId overwrite protection, avoiding an old result overwriting new input after cancellation or after the user continues editing.

## App / Service Responsibilities

- `PixCodeAgentService.enhancePrompt()` may continue exposing a Promise to the UI, but internally it should encapsulate start, result notification, and cancel.
- The service holds pending prompt enhance jobs; relay and desktop main only pass through and hold no business state.
- `PixCodeSessionService.compactSession()` and the task facade's `compactSession()` no longer broadcast a terminal snapshot after returning an ACK; terminal state is driven by session event / snapshot synchronization.
- The mobile replayable path must not bypass the shared host and must not sink prompt enhance job state into relay/main.

## Verification Checklist

- `/compact` ACK uses the compact-specific long timeout, and compaction completion is updated by the timeline.
- During `/compact`, other sessions in the same workspace can read/create/send.
- During `/compact`, `session/stop` can interrupt compaction.
- The provider runtime headers response before a compact model request is not blocked by the queue.
- Prompt enhance exceeding 30 seconds does not trigger stale agent dispose.
- Prompt enhance cancel truly aborts the agent-side model request, and an old result does not overwrite the user's subsequent input.
- With multiple sessions in the same workspace, prompt enhance uses the current session's model configuration.
- Mobile `/remote` compact state recovers through replayable snapshot/timeline.

## Session Routing and Termination Guarantees for Reverse Requests (2026-09-09 Addendum)

### Phenomenon

In the 2026-09-09 user log (`pixcode-logs-20260909-035718`, build 3.11.2 / c4d5b5bc), all 8 subagents of two dwf runs
(`dwfrun-920daa62` with 5 subagents and `dwfrun-5e8d371f` with 3 subagents, both with provider
`builtin:account-provider-start-plan`) each emitted one `model.request.started` and then no
further events until log export 80 minutes later: no completion, no failure, and no `model.stream.stalled` (the 600-second
stream idle timer starts only after the first SSE event, and the request was never sent). The last line for each subagent on the CLI side was
`pixcode_protocol.session.require_missing`, and the desktop side had 8 corresponding
`pixcode-agent.respondProviderRuntimeHeaders FAIL … Session is not active: sess_dwf-…` entries; all 38 similar exchanges for the main session that day were OK.

### Root Cause Chain

```
2026-09-09T06:35:38Z  dwfrun-920daa62 / actor_1_1..actor_1_5

 actor runtime            CLI protocol server          desktop service        UI
   │ pre-refresh before attempt 1          │                            │                │
   ├─ refreshBeforeModelRequest(sessionId = sess_dwf-…-actor_1_1)              │
   │                            ├─ interaction/requestProviderRuntimeHeaders ─►│
   │                            │                            ├─ security validation ─────►│
   │                            │                            │◄─ headers ─────┤
   │                            │◄─ updateRuntimeModelConfig(sess_dwf-…) ──────┤
   │                            ├─ requireSession → sessionUnavailable         │
   │                            │  (throw occurs before client.respond)         │
   │                            │                            ╳ respond never sent │
   │ ⏳ waits forever: requestClient has no timeout and no second exit besides abort             │
   │ 🎫 and the admission ticket is already held at this point (admitAttempt before resolveModelForAttempt)      │
```

Two independent defects stack:

1. **Routing identity taken incorrectly**. A child runtime has two identity axes, but the code has only one:

   ```
   Ledger identity sessionId                      Routing identity clientSessionId
   ├─ event persistence / transcript              ├─ interaction/requestPermission
   ├─ trace archiving                           ├─ interaction/requestProviderRuntimeHeaders
   └─ session store                        └─ interaction/requestUserInput
      child runtime = itself                       child runtime = parent (recursive to root)
   ```

   `ProviderRuntimeHeadersPort.refreshBeforeModelRequest` formerly received `sessionId` in its input, and core's call site
   filled in `runtime.sessionId`. Core built-in subagents relied on a private wrapper
   (`createSubagentProviderRuntimeHeadersPort`) to replace it with the parent session; the dwf actor and legacy workflow child
   assembly points directly put `appOptions.providerRuntimeHeadersPort` unchanged into runtime deps, so they sent the child session
   identity. The same drift also occurred in `permissionBroker`: core wrapped
   `createSubagentInteractionBroker`, while the other two places did not — once a dwf actor's permission / AskUserQuestion occurred,
   it would take the same dead path. **The existence of a private wrapper is itself a signal that the interface design is wrong**: as long as a call site can still choose a sessionId, the Nth
   child assembly point will get it wrong again.

2. **A reverse request's response is not unconditional**. Desktop `respondProviderRuntimeHeaders` first performs a side effect
   (pushing runtime model config to that session), and when the side effect throws, `pending.client.respond(...)` never executes.
   The 2026-08-16 web remote-control freeze (a headers request stranded in `pendingProviderRuntimeHeaders`) is another
   trigger for the same class of failure.

### Contracts

**Contract 1: A client-facing port binds routing identity at construction time, and call sites do not pass sessionId.**

- The runtime-side `ProviderRuntimeHeadersPort.refreshBeforeModelRequest` input **no longer has** `sessionId`.
- The workspace-level implementation remains session-parameterized and is separately named `SessionRoutedProviderRuntimeHeadersPort`,
  appearing only in `PixCodeAppOptions` and the protocol assembly layer.
- Between the two there is only one bridge, `bindProviderRuntimeHeadersPort(port, clientSessionId)`, and binding occurs only when
  create-app assembles the **main** runtime. At the type level, an unbound port cannot enter runtime deps, so call sites have no way to choose wrongly.

**Contract 2: A child runtime's external ports can be minted only by the parent runtime.**

- `AgentRuntime.createChildClientPorts(context)` is the sole exit and internally goes through `deriveChildClientPorts`;
  `parentSessionId` is filled in by the parent runtime itself and cannot be given by the caller.
- Three child assembly points (core subagent, dwf actor `script-workflow-child-runtime.ts`, and legacy
  `workflow-facade.ts`) uniformly obtain `permissionBroker` and `providerRuntimeHeadersPort` through it, no longer each taking them from
  `appOptions`.
- Any depth automatically converges to the root session with no extra rules:
  - `providerRuntimeHeadersPort` is already bound and has no session parameter, so pass-through is idempotent;
  - `permissionBroker` rewrites `request.sessionId` at each layer, with the **outer layer (closer to the client) writing later**, so the final value is the root;
    `origin` conversely retains the innermost existing value, and subagent ownership is not overwritten by outer layers.

**Contract 3: A reverse request's response is sent unconditionally.**

- A side-effect failure in `respondProviderRuntimeHeaders` (runtime model config push) must not swallow the response:
  change it to side-effect exception → first `respond({ headersApplied: false, errorMessage })`, then rethrow the original exception to the caller.
- On receiving `headersApplied:false`, the CLI side throws `ProtocolRequestError(-32031)` through the existing path, and the attempt fails with the real reason
  rather than hanging forever.
- No requestClient timeout is added here: the official version's security-validation interaction can legitimately wait minutes for the user, and a timeout would only replace one guess with another;
  the request is already cancelled with the run's abort signal, and after the response is guaranteed no second exit is needed.

### Verification Checklist

| Assertion                                                                                                           | Coverage method                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| A dwf actor's headers refresh goes through the parent runtime's bound port, and its input no longer has `sessionId` | `bootstrap/tests/script-workflow-child-runtime.test.ts` (real adapter attempt chain)                                    |
| A parent-minted permission broker carries parent session identity + subagent origin                                 | Same as above                                                                                                           |
| With two nested layers, `sessionId` converges to the root and `origin` retains the innermost layer                  | `core/tests/child-client-ports.test.ts`                                                                                 |
| Core subagent routing behavior is unchanged (after the private wrapper is deleted, unified derivation covers it)    | `core/tests/subagent-explore.test.ts` (including a regression guard that "port input must no longer contain sessionId") |
| When desktop-side runtime model config push throws, the CLI still receives a response                               | `packages/services/test/pixcodeAgentService.providerRegistry.test.ts`                                                   |
| An unbound `SessionRoutedProviderRuntimeHeadersPort` cannot enter runtime deps                                      | `pnpm typecheck` (the two types are incompatible, and all three child assembly points are in src)                       |
| Legacy workflow child and dwf actor go through the same derivation                                                  | Same call site + types; the facade currently has no test assembly and no independent case                               |

> **Addendum 2026-09-11 (synchronized with staging: Contract 1's implementation form changes, Contract 2 is unchanged)**
>
> Staging's provider refactor (`docs/working-memory/provider-refactor/`) made core's
> `ProviderRuntimeHeadersPort.refreshBeforeModelRequest` input **carry `sessionId` again** (the official version's
> security-validation retries also go through it), with the main runtime filling in `runtime.sessionId`. Thus the "bound at construction, no sessionId in input"
> form no longer holds, and `bindProviderRuntimeHeadersPort` and `SessionRoutedProviderRuntimeHeadersPort`
> are deleted with it. Contract 1's **intent** — that a call site cannot choose the wrong routing identity — is instead realized by Contract 2's derivation layer:
> `deriveChildClientPorts` also wraps `providerRuntimeHeadersPort`, rewriting the input `sessionId` to the
> parent session; with multiple nested layers the outer layer writes later, so the final value is necessarily the root session (the same rule as `permissionBroker`). The three child assembly points
> (core subagent, dwf actor, legacy workflow child) still go only through `AgentRuntime.createChildClientPorts`.
> The two verification-checklist rows stating "input no longer has sessionId" change to assert `routedSessionId === parent session`
> (`script-workflow-child-runtime.test.ts`, `subagent-explore.test.ts`). For the row "when desktop-side runtime model
> config push throws, the CLI still receives a response": staging rewrote `respondProviderRuntimeHeaders`
> (account credential material parsing failure → `headersApplied: false` + reason, still responding unconditionally), and our case targeting the old
> `updateRuntimeModelConfig` side effect was deleted with the old path; Contract 3 is maintained by the new implementation.

**Contract 4: Browser Use is the only reverse request that "goes online with ledger identity".**

The `sessionId` in `interaction/browserList` / `interaction/browserExecute` is not a routing identity but the desktop
browser backend's **tab ownership** (`docs/browser-use/2026-07-14-browser-tab-conversation-isolation-spec.md`,
whose scope key includes `sessionId`). The desktop service is a pure relay for these two methods and does not look up a task by `sessionId`; the only things needing resolution from a session
are the workspace (`workspaceKey` / `workspacePath` /
`workspaceIdentity` / `remoteSessionId`) and `clientMode` filled in by the CLI-side `buildBrowserRequestContext`. So a dwf actor's browser request is:

```
actor runtime (sess_dwf-…-actor_2_1)
  │ mcp__node_repl__js  _meta.session_id = actor
  ▼
node_repl broker socket ──► ProtocolBrowserControlBroker (one state per server context)
                              │ sessions.get(actor) absent
                              │ childSessionParents.get(actor) = parent session  ← registered by forChildSession
                              │ requireSession(parent session) → workspace / clientMode
                              ▼
                  interaction/browserExecute { sessionId: actor, workspace…: parent session's }
                              ▼
                  desktop main: scope = (…, workspaceKey, sessionId=actor, clientMode)
```

- Registration can be derived only from a parent runtime's port: the child port returned by `BrowserControlPort.forChildSession({childSessionId, parentSessionId})`
  revokes registration after `closeSession` sends `{ method: "closeSession", closeTabs: true }`.
  A non-client session without registration uniformly returns `Session is not active`, without guessing a parent session from ID shape.
- Dwf actors and core `Agent` subagents receive child ports: a dwf actor (`tabOwner: "child"`) runtime calls `closeBrowserSession` on run dispose,
  closing tabs with it; a core subagent uses `tabOwner: "parent"`, and the issued `sessionId` is replaced with the parent session
  (sharing a tab with the current conversation, with the panel expanding accordingly), the child port's turnEnded / closeSession are not sent to desktop, and closeSession only revokes registration
  (`docs/browser-use/2026-07-16-subagent-browser-unavailable-spec.md`). A legacy `Workflow` child has no shutdown chain
  and is not given one. For details, see "Subagent sessions" in `apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md`.
- In the same server context, `createProtocolBrowserControlBroker` is called twice (the process-level node_repl broker and each
  app's runtime port). Connection memory (which browsers `turnEnded` / `closeSession` should be sent to) and child-session registration must both be
  shared by context: node_repl traffic goes through the process-level instance, while lifecycle goes through the app instance; if stored separately, the app instance has never seen a connection,
  and `turnEnded` / `closeSession` never reach the desktop.
