# agent→host→main browser execution channel spec (T4)

> Status: implemented.
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`; depends on T3's `BrowserControlPort` + `interaction/browserExecute` protocol.
> Scope: connect the agent's `BrowserControlPort.execute` → PixCode Protocol → host router → parentPort → main three-leg channel. T4 does not include main-side CDP execution (T5 provides the executor; the T4 bridge first returns a stub / passes through to an injectable main handler).

## 1. Three-leg path

```
agent: BrowserControlPort.execute(cmd)   [ProtocolBrowserControlBroker]
  → context.requestClient("interaction/browserExecute", {requestId,sessionId,command}, resultSchema)
      │ stdio JSON-RPC reverse request
host: pixcodeAgentService client.onRequest case interactionBrowserExecute
  → validate params → browserControlMainBridge.execute({sessionId,command}) → client.respondResult/respondError
  (pure RPC relay: no emitSessionEvent, no pending sessionEvent, unlike permission)
      │ parentPort.postMessage(BrowserExecuteRequest{requestId,payload}) + pending map
main: desktopHostProcess child.on("message") case BrowserExecuteRequest
  → browserCommandExecutor.execute(...)  [provided by T5; T4 first wires an injectable executor]
  → child.postMessage(BrowserExecuteResult{requestId,ok,result|error})
      │ host pending map resolve
```

## 2. Leg A: agent broker

- File: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/browser-control-broker.ts` (new).
  ```ts
  export function createProtocolBrowserControlBroker(
    context: PixCodeProtocolAgentServerContext,
  ): BrowserControlPort {
    return {
      async execute({ sessionId, command }) {
        return context.requestClient(
          pixcodeProtocolMethods.interactionBrowserExecute,
          { requestId: randomUUID(), sessionId, command },
          pixcodeBrowserExecuteResultSchema,
        );
      },
    };
  }
  ```
- Injection: in the options object of `createWorkspacePixCodeApp(context, workspace, { ... })` in `server-operations.ts`, alongside `permissionBroker: createProtocolInteractionBroker(context)`, add
  `browserControlPort: createProtocolBrowserControlBroker(context)`. `createWorkspacePixCodeApp` already passes `...options` through to createApp (same pattern as providerRuntimeHeadersPort).

## 3. Leg B: host router + host↔main bridge

### host router (`packages/services/src/pixcode-agent/pixcodeAgentService.ts` onRequest)

- Before the trailing `respondError(-32601)`, add a case `request.method === pixcodeProtocolMethods.interactionBrowserExecute`:
  - `pixcodeBrowserExecuteParamsSchema.safeParse(request.params)`; on failure `respondError(-32602)`.
  - Call `browserControlMainBridge.execute({sessionId, command})` (an injected optional dependency).
  - On success `client.respondResult(request.id, result)`; on exception `client.respondError(request.id, {code:-32000,message})`.
  - Do **not** emitSessionEvent and do **not** enter the pending sessionEvent map (pure RPC relay, unlike permission's UI-blocking semantics).
  - Bridge absent (non-desktop / remote control without main) → return a structured `{ok:false, error:{code:"backend_unavailable"}}` (no throw; readable by the model).
- `browserControlMainBridge` is injected as an optional dependency of `createPixCodeAgentService` (add a field to `PixCodeAgentServiceDeps`), passed in when the desktop host is assembled.

### host↔main bridge (`packages/desktop/src/host/browserControlMainBridge.ts`, new, or merged into host/index.ts)

- Modeled on `createFullFeedbackLogArchiveViaMain`: `pendingBrowserExecute = Map<requestId,{resolve,reject,timer}>`; `execute(payload)` → `parentPort.postMessage({type:HostResponseTypes.BrowserExecuteRequest, requestId, payload})` + timeout (default 30s; navigate/screenshot may take longer).
- `requestId` is the correlation key of the pending Promise. If the Map already holds the same ID, immediately return
  `duplicate_request_id` and never overwrite; this rule is not relaxed by session/scope, because result replies carry only the bare requestId.
- Timeout, send exceptions, and result returns may only compare-and-delete the `PendingEntry` they captured; they must not unconditionally delete the same key.
- main replies `HostMessageTypes.BrowserExecuteResult{requestId, ok, result, error}` → host `parentPort.on("message")` dispatches resolve/reject (merged into host/index.ts's existing message dispatch).
- `channels.ts`: add `BrowserExecuteRequest:"browser-execute-request"` to `HostResponseTypes`; add `BrowserExecuteResult:"browser-execute-result"` to `HostMessageTypes`.

## 4. Leg C: main receiver (T4 placeholder, T5 implements the executor)

- In `packages/desktop/src/main/desktopHostProcess.ts`, `child.on("message")` gains a `BrowserExecuteRequest` case:
  - T4: call an injected `browserCommandExecutor?.execute(sessionId, command)`; by default return `{ok:false,error:{code:"backend_unavailable",message:"browser executor not ready"}}`.
  - `child.postMessage({type:HostMessageTypes.BrowserExecuteResult, requestId, ...})`.
  - T5 provides the real executor (WebContentsView+CDP).

## 5. Verification points (T4 unit tests, logic layer, no Electron)

- agent broker: fake `requestClient` (records method+params, returns a preset result) → `execute(cmd)` emits `interaction/browserExecute`, requestId present, command passed through, result returned unchanged.
- host router: fake client (onRequest triggered) + fake bridge → browserExecute hits bridge.execute and respondResult is called; invalid params → respondError(-32602); bridge absent → backend_unavailable.
- host↔main bridge: fake parentPort (records postMessage + manually replies result) → execute resolves; timeout → reject/structured timeout; requestId correlation correct (two concurrent requests do not cross); concurrent duplicate requestIds in the same scope and across scopes
  both fail immediately without affecting the original entry.

## 6. Boundaries

- browser/execute does not change desktop-continuous / web-remote-replayable semantics: it is a one-shot agent→app RPC and does not enter stream/snapshot. Remote control without main yields backend_unavailable.
- Single source of truth: params/result are validated with T3's shared zod schemas (host router side).
