# node_repl calls the ledger: the trusted facts in the result only come from outside the Worker

## background

Each call to `mcp__node_repl__js` opens a new Worker in the node-repl-host process to execute the JavaScript written by the model.
Code (hereinafter referred to as cell). In addition to the cell, the Worker also has the host's bridge (browser, Computer Use) and closing code; closing code
Send the running results to the main thread via `worker_threads.parentPort`. The main thread regards the **first message** as the result and assembles it into MCP
Tool results.

There are several items in the resulting `_meta` that are used downstream as trusted facts:

| key                                                     | Downstream use                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pixcode/nodeReplCuaApp` | The tool card displays the icon of the operated application (`docs/cua/cua-tool-app-identity-summary.md`) |
| `pixcode/browserScreenshotContentIndices` | core uses this to determine which images are browser screenshots explicitly taken by the model, and decide whether to place the original image |
| `pixcode/nodeReplBrowserUse`, `pixcode/nodeReplComputerUse` | core tags session capabilities accordingly `browser_use` / `computer_use` (`docs/design/v2/model/session-features-header.md`) |

It turns out that these items are recorded into the running status by the bridge in the Worker, and then sent to the main thread along with the result message (the last two items were added by MR!3207, first edition
Likewise). cell can use the complete Node `require`: it can
`require("node:worker_threads").parentPort.postMessage(...)` preemptively sends a fake result, which the main thread cannot distinguish.
These facts can be falsified (MR !3207 Review CR-01). vm is not a security sandbox
(`core/src/repl/node-repl-session.ts`), there is no channel in the Worker that the cell cannot write to: the private MessagePort is also
Possibly the overridden `MessagePort.prototype` was intercepted, so the fix cannot stay in the Worker.

In addition, the two brokers originally directly accepted session information such as `sessionId` and `runtimeScope` in the request. cell bypasses bridge,
When sending a request directly to the broker, you can pretend to be another session, or pretend to be the main session in the subagent.

## Target

- The credible fact is only recorded by the main thread when the call request is actually received. The result message of pretending to be a Worker cannot make it true. The scope of this guarantee is found in
  "Trust boundary": The cell can still affect the main thread via `node:inspector`.
- The session information used by the broker only comes from the MCP request (`com.pixcode/request-context`) issued by the core, and the value self-reported by the Worker is not accepted.
- The visible behavior of the model remains unchanged: the content of tool results, error text, browser and Computer Use execution results are all consistent with the original.

## non-target

- Does not change the trustworthiness of other `_meta` keys. `pixcode/browserUse`, `pixcode/toolSurface`,
  `pixcode/browserTurnScreenshot` etc. are still written by the Worker and can still be forged by the cell; they do not serve as trusted facts.
- Do not prevent the cell from directly connecting to the broker to send a request: that is a real call in itself, and the ledger will record it as usual.
- Do not handle the built-in `js` tool in core (`core/src/tool/handlers/node-repl.ts`). It's not on the production path,
  The logging interface for `NodeReplSession` remains unchanged for its use.

## design

```text
node-repl-host main thread (trusted) Worker (cell and bridge, untrusted)
──────────────────────────────────────────────                 ──────────────────────────────
tools/call ──▶ ledger.open(requestMeta) ──▶ token of this call ──workerData──▶ bridge
                                                                       │
CUA broker  ◀──────── { token, method, input } ────────────────────────┤
  │ token → ledger entry; session information is taken from the entry's requestMeta │
  │ Record facts.computerUse as soon as the request is received (including rejected ones) │
  │ subagent → deny; execute; record target application from response → facts.cuaApps │
  ▼                                                                    │
CUA Helper                                                             │
Browser proxy broker ◀── { token, op, … } ─────────────────────────────────┘
  │ token → ledger entry; session information is taken from the entry's requestMeta; replaced with upstream token
  │ list / execute remember facts.browserUse; forward, screenshot response → facts.browserScreenshots
  ▼
Browser broker (bootstrap) of PixCode main process

Worker result message (may be impersonated)──▶ ​​toMcpRunResult(run, facts)
                                   Trusted key only takes facts and ignores fields with the same name in run
tools/call ends ──▶ ledger entry is closed: subsequent requests with this token will be rejected
```

### Ledger and token

- Each time `js` is called, a ledger entry is opened, a random token that belongs only to this call is generated, and is handed to the Worker via `workerData`.
  It replaces the original CUA broker token shared by the entire process; the browser bridge originally read the upstream token from the environment variable, and now it does the same
  Use the token of this call instead.
- The broker finds the entry by token after receiving the request. If it cannot be found (forged or expired), it will be rejected. The copywriting is consistent with the original token verification failure.
- Entry is closed at the end of `tools/call`. Requests that are late after timeout or cancellation will no longer be accepted, nor will the returned results be overwritten.
- The cell only gets the token for this call, so at most it can only record one more real call for this call, without affecting other sessions or calls.

### CUA broker

- Session information (`sessionId`, `runtimeScope`, workspace, `turnId`, trace, etc.) by broker
  `requestMeta` construct. The construction rules are moved from the original Worker side `requestContext` as is, and the error text when fields are missing remains unchanged.
  Worker only sends `{ id, token, method, input }`.
- When the entry's `runtimeScope` is subagent, the broker rejects and returns `Computer Use is not available in subagent`.
  The original check with the same name on the Worker side is retained, and the behavior of the normal path remains unchanged; the broker's check covers requests that bypass the bridge.
- After the token parses out the entry, record `facts.computerUse` as true immediately, before verifying the request format and subagent check: rejected request,
  The error thrown by the runtime and the result `isError` are counted as a real attempt (for the caliber of the session capability tag `computer_use`, see
  `session-features-header.md` "Supplementary rules for BUA/CUA tags"). No attempt to reach the broker (only SDK boot, Worker side
  Bridge's subagent rejects) is not remembered.
- The target application identity is read from the producer's `app-associations` when the broker gets the runtime result. The rules are the same as the original
  The `readPrimaryAppIdentity` on the bridge side is the same: only `primary` is taken, and the one that appears later in a cell overwrites the one that appears first.

### Browser proxy broker

- Add a native socket service to the main thread (`.sock` file for Linux/macOS, named pipe for Windows) to forward Worker's
  The browser requests the browser broker of the PixCode main process. The upstream address and token are still determined by PixCode via environment variables
  `PIXCODE_NODE_REPL_BROWSER_BROKER_SOCKET` / `_TOKEN` is handed over to node-repl-host and is only read in the main thread;
  Remove these two variables from the Worker's environment when starting it.
- When forwarding, use the `requestMeta` of the entry to rewrite `runtimeScope`, `sessionId`, `turnId`, and trace, and replace them with the upstream token.
  The remaining fields are forwarded as they are, and the upstream schema checksum errors remain unchanged.
- When the upstream is not configured, it directly returns `Browser control is unavailable for this node_repl session`, which is the same as the original Worker side.
  The copywriting is consistent. The over-limit copy also follows the original statement according to the direction: a request exceeding 1 MiB is `Node REPL browser broker request exceeded 1 MiB`
  (original copywriting of the upstream broker), the response exceeding 32 MiB is `Browser broker response exceeded the 32 MiB limit` (original Worker side
  bridge copywriting).
- The agent runs on the main thread shared by all sessions. The cost of reading rows must increase linearly with the amount of data: the data block is stored in the array first, and only newlines are found in the newly arrived block.
  Once found, it will be spliced ​​together once; only the response to the screenshot command will parse JSON, and only once, and the original bytes will still be forwarded.
- When token parses out an entry and `op` is `list` or `execute`, immediately record `facts.browserUse` as true before checking the upstream and forwarding:
  Upstream error reports and commands `ok: false` are also counted as a real attempt (the caliber of the session capability tag `browser_use`).
- The response is forwarded to the Worker unchanged. When the `screenshot` command of `execute` succeeds and brings a picture, the picture is recorded in `facts.browserScreenshots`.
- The upstream connection is closed when the connection on the Worker side is disconnected; the browser broker has regarded the disconnection of the opposite end as cancellation.

### Result Assembly

`toMcpRunResult(run, facts)`：

- `pixcode/nodeReplCuaApp` takes the last one of `facts.cuaApps`; `run.cuaApp` is ignored.
- `pixcode/browserScreenshotContentIndices` is obtained by matching `run.images` and `facts.browserScreenshots` byte by byte
  (The matching rules are the same as the original rules of `NodeReplSession`, and the public pure functions of core are extracted for reuse); `run.browserScreenshotImageIndices`
  neglect. Even if cell pretends to be the result and puts the bytes of the real screenshot in `images`, the marked screenshot is indeed that screenshot.
- `pixcode/nodeReplBrowserUse`, `pixcode/nodeReplComputerUse` only when `facts.browserUse`, `facts.computerUse` is true
  Write `true`; there is no corresponding field on `run`, and fake result messages with the same field will not be accepted.
- Delete the key with the same name written to the sandbox meta channel (`setResponseMeta`, `emitStructuredResult`, embedded `_meta`) first,
  Disposal is the same as before.

## Trusted Boundary

- Each transaction in the ledger corresponds to a real request arriving at the main thread broker. Impersonating Worker result messages cannot add any more records to the ledger.
- **Known gap: cells can affect the main thread via `node:inspector`. ** The code in Worker can be used
  `inspector.Session#connectToMainThread()` connects to the inspector of the main thread of node-repl-host, executes the code in the main thread, and then changes
  Ledger, result assembly or reading environment variables of the main thread (MR!3219 review SG-01, tested and feasible). This capability existed before the introduction of ledgers,
  It is not introduced by the ledger. Before it is blocked, the ledger can only prevent the path of "impersonating Worker result messages" and cannot be used as a strong guarantee for the cell.
  - Current trade-off: only the statistical signals and tool card display are affected, and permissions are not involved; triggering requires deliberately writing such code.
  - Do not disable the `inspector` series of modules in cell module loading: `node_repl` is a general JavaScript execution tool that depends on
    The inspector's library (performance analysis, coverage collection, etc.) will report errors due to this, affecting the normal use of users; and cell and Worker are in the same realm,
    Disabling it can only raise the threshold, but does not guarantee that there is no other way around it.
  - The fundamental solution is to move the cell to an independent sub-process for execution: the sub-process's inspector is isolated from node-repl-host. This rewrites node_repl
    The execution model (process startup overhead, bridge communication, timeouts, cancellation, kernel reset) is evaluated separately as a follow-up direction.
  - Prior to this, when adding new capabilities built on the ledger (such as session capability tags), the impact must be assessed based on this gap. Two of the session capability tags
    The key has been evaluated as follows: only statistical signals are affected (`session-features-header.md` "Supplementary rules for BUA/CUA tags").
- The cell can connect to the broker's socket by itself and send a request using the token of this call: this is a real call and the record is established.
- If the cell obtains the address and token of the upstream browser broker from elsewhere (for example, the initial environment of the reading process `/proc/self/environ`),
  You can bypass the proxy and call the browser directly. At this time, the call actually occurs but there is no record in the ledger, only less is recorded, not more is recorded; session information is impersonated.
  The problem still exists on this path, which requires the upstream broker to authenticate itself by calling, which is beyond the scope of this document.

## verify

- Ledger: The token is only valid for this call; the same token is rejected after the entry is closed; the facts of different calls do not interfere with each other.
- CUA broker: unknown token, shared old token are rejected; session information is taken from the entry rather than the request; subagent entry is rejected;
  The target application identity is recorded in the entry; the `context` sent by the Worker is ignored; the request for a valid token (including subagent rejection and runtime error)
  Remember `computerUse`, unknown token is not remembered.
- Browser proxy: What the upstream receives is the session information of the upstream token and the entry; the screenshot is recorded in the entry; when the upstream is not configured, the original copy is returned;
  The upstream connection is closed when the Worker is disconnected; unknown tokens are rejected; `list`, `execute` (including upstream `ok: false`, upstream disconnection) are recorded
  `browserUse`, unknown token is not remembered.
- Result assembly: `run.cuaApp`, `run.browserScreenshotImageIndices` are ignored, the trusted key only takes facts; the sandbox channel writes
  `pixcode/nodeReplBrowserUse`, `pixcode/nodeReplComputerUse` were removed.
- Real Worker regression (`bundle-smoke.test.ts`): cell passes through `worker_threads` to impersonate the result, with `cuaApp`, screenshot subscript,
  `browserUse` / `computerUse` fields and two session capability keys. These four trusted keys do not appear in the tool results.
