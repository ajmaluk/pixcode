# PixCode Protocol Agent Server

## background

The z-code desktop will no longer be compatible with multiple agents through PixCode app-server, but will only integrate pixcode-cli as a private agent server. In desktop, SSH, and Docker scenarios, the GUI/host process needs to connect to pixcode-cli in a thin client manner, and the server holds the session, model, depth of thinking, mode, message, and running state in a unified manner.

## scope

- Added `pixcode app-server --stdio` entry, the output only carries PixCode Protocol NDJSON frame.
- `agent-server --stdio` is used as an alias for the same capability to facilitate subsequent naming switching.
- PixCode Protocol schema is still exported by the `packages/shared/src/pixcode-protocol/index.ts` single file in the outer z-code workspace.
- v1 only implements stdio transport; WebSocket is left to cloud IDE/remote sandbox for subsequent reuse of the same envelope.

## Status ownership

Plugins `plugins/referenceCatalog` and `plugins/referenceCatalogWithCategory` join along existing listing
Optional `description` / `descriptionI18n` projected by full plugin ID. Field used only by Picker to display description by language,
Do not enter Session frozen capability identity or model-only reminder; the UI is left blank when the old Host field is missing.
For language fallback and acceptance rules, see [Plugin Dialogue Reference](../../../../../docs/plugin-reference-mention.md#2-four-confirmed-product-decisions).

- The server is responsible for maintaining the core state of the session: current model, optional model, last model, depth of thinking, mode, permissions, projection, eventSeq, stateRevision, messages and events.
- TUI/GUI only maintains presentation preferences such as scroll position, focus, panel collapsed state, and uncommitted drafts.
- `session/subscribe` returns the subscription confirmation, gap event and optional snapshot; the client does not mistake this wrapper for a snapshot.

## Entry link

```txt
pixcode app-server --stdio
  -> runPixCodeProtocolAgent
  -> PixCodeProtocolNdjsonConnection
  -> PixCodeProtocolAgentServer
  -> createPixCodeApp / AgentRuntime / SessionStore
```

## stdio output boundary

The stdout of `app-server --stdio` and `agent-server --stdio` is strictly PixCode Protocol NDJSON
Frame channel, not a generic log stream. The host continues to enforce strict schema on every non-empty stdout line
Parsing; non-JSON lines must not be ignored for compatibility reasons.

After CLI recognizes the stdio protocol command, it must load `run.ts`, bootstrap and third-party SDK
The process-level console boundary was previously installed: `console.log/info/warn/debug/error` is written to stderr uniformly.
Only protocol outputs are allowed to write to stdout (including initiating store status frames). This boundary is maintained until the process exits;
Independent assembly testing restores the original console through disposer. Entry and run reuse parameter definitions, only based on actual commands
Enable the life cycle, and the values ​​of options such as prompt/cwd cannot be mistakenly recognized as app-server.

```txt
PixCodeProtocolNdjsonConnection -> stdout -> Host JSON/schema parser
console.* / dependency logs    -> stderr -> Host log collector
```

This boundary applies to both desktop local and SSH/WSL/Docker remote agents; it does not change the protocol
Delivery semantics for message, desktop continuous, or web remote replayable.

## Protocol process life cycle

The CLI entry takes over stdin/stdout and signals before the first asynchronous initialization and has a unique shutdown deadline.
Use an input buffer with backpressure to catch protocol bytes at startup, and do not drop requests to observe EOF. bootstrap passed
`RunPixCodeProtocolAgentOptions.lifecycle` receives the cancellation signal, initiates exit and reads the same absolute deadline;
It only releases runtime resources and does not determine the process exit code. `--prepare-storage` Worker and plugin-host maintain their own life cycles.

```mermaid
stateDiagram-v2
  [*] --> starting
  starting --> serving: initialization completed
  starting --> draining: stdin EOF
  serving --> draining: stdin EOF
  draining --> stopping: The received request is completed or the 100ms drain expires
  starting --> stopping: stdin/stdout errors, signals, uncaught exceptions
  serving --> stopping: stdin/stdout errors, signals, uncaught exceptions
  stopping --> exited: Cleanup and output flush are completed, or expire 1500ms from the first shutdown
```

- EOF stops receiving orders; a limited number of received requests can complete the response, and the suspended handler cannot exit indefinitely.
  The lock reason, exit code, and deadline are closed for the first time; subsequent SIGTERM, EOF, and error do not reset the budget.
- Only stderr errors do not close the health protocol. Entrance to the real stderr installation write boundary: synchronous throw, asynchronous error
  They only set the outlet as unavailable, and then no longer write to the stream, and do not recursively report write failures; all consoles/diagnostics share this boundary.
- Models, tools, and request errors that have been processed by the business layer retain the original protocol behavior. Unknown reaching process boundary
  uncaughtException/unhandledRejection is diagnosed only once, then the run is canceled, cleaned up, and exited with a non-zero code.
- The server first rejects new requests, cancels reverse requests and operations, then closes all created apps, and finally releases the gateway.
  Late app creation must also be closed. This path does not call product session/close, does not send session.removed, and does not delete persistent sessions.
  bootstrap shuts down sampler, MCP/broker, shared storage, registry, and telemetry within the same remaining budget; failure of a single item does not prevent others from being tried.
- Host immediately invalidates the old protocol, but stderr remains collected until stream is closed or bounded drain; exit is reported after drain
  Bind the original runtime identity and first time reason. The normal EOF grace period is 1800ms, and process tree forced killing is still subject to the original total budget.
  The CLI's E2E coverage can reserve an additional 500ms for writing disk, and the Host continues to use the coverage EOF window.
- Host creates a new generation according to the existing on-demand mechanism and does not automatically resend user commands. Mobile attachment disconnected
  Shared CLI exit is not triggered; owner and recovery semantics of desktop continuous / mobile replayable remain unchanged.

Acceptance includes real broken pipes not self-exciting, only stderr disconnection still responding, startup/idle/in-transit EOF, unknown exceptions and
Repeated signal bounded exit, short request half-close response, hung and late handler cleanup, last line diagnostic collection.

## v1 method

- session: `create`, `resume`, `list`, `read`, `messages`, `events`, `subscribe`, `send`, `stop`, `setModel`, `setThoughtLevel`, `setMode`, `close`
- `session/releaseUnderDirectory { directory }`: Select all resident sessions whose cwd (`record.workspace.workspacePath`) is located in this directory. If any session is busy (resident blocking work, pending interactions or queued commands, the same as the judgment of complete deletion of data), all will not be unloaded, and `{ released: [], busy }` will be returned; otherwise, all will be resident and deactivated, and `{ released, busy: [] }` will be returned. Persistent sessions are not deleted and `session.removed` is not issued. Used before Host deletes a managed worktree (`docs/git/worktree.md` §8.3), provided with the `worktreeCwd` capability.
- workspace: `readState`
- process: `childProcesses` - Returns the MCP child processes `{ pid, serverName, mcpSource, pluginName? }` that still have surviving processes in the MCP tracker memory. Pure memory, no I/O; `pluginName` comes from the `plugin:<name>:<key>` namespace, and the official plug-in is checked by the MCP (such as `node_repl`) injected by the host CLI according to `OFFICIAL_PLUGIN_DEFINITIONS.hostMcpServerNames`. Used by Desktop Resource Manager to assign pids in the `ps` process tree on the Host side to built-in/community plugins (see desktop repository `docs/electron/resource-manager.md`), CPU/memory sampling is not done within the CLI.
- blocking request: subsequently expanded by `interaction/requestPermission` and `interaction/requestUserInput` through server-to-client request

## verify

### Launch convention for desktop bytecode experiments

- `PIXCODE_DESKTOP_AGENT_BYTECODE=1` is an experimental switch passed to the Host by the Dev desktop launcher and is turned off by default;
  Normal Dev startup is explicitly turned off, `pnpm dev:desktop:bytecode` is explicitly turned on. When not enabled, residual bytecode is ignored.
- Only Electron's workspace dist resolution path selects the same directory `pixcode.bytecode.cjs`; explicit
  `PIXCODE_AGENT_SERVER_COMMAND` keeps the highest priority, non-Electron/remote keep the original entry.
- After opening, an error will be reported directly if the bytecode entry is missing; it is forbidden to fall back to JS to avoid A/B data distortion.
- `app-server --stdio`, `--surface`, cwd, stdin EOF, stdout frames and stderr diagnostic contracts unchanged.
  `storagePreparationEntry` still points to the normal `pixcode.cjs` and does not change the Host Worker's preparation protocol.
- Electron/Node/V8, platform/architecture and V8 cache identifiers when bytecode bindings are generated, must be rebuilt after upgrade.
  Coverage builds and bytecode experiments are mutually exclusive; see full build/measurement boundaries
  [Desktop Bundle Document](../../../../../docs/electron/desktop-bundle.md#desktop-stdio-agent-bytecode-experiment).

- Bootstrap unit tests cover the return form of create/read/subscribe and the `state.updated` notification of server-owned model state mutation.
- CLI unit test coverage `app-server --stdio` distributed to `runPixCodeProtocolAgent`.
- CLI protocol entry test covers when third-party code calls `console.debug`, stdout is still empty and the log enters stderr, and verifies that the console is restored after the command ends.
- The real child process returns to using the MCP server that does not declare the `tools` capability, constrains `mcp/list` to return legal JSON and the transport does not have `protocol_parse_error`.
- App joint debugging smoke test coverage `IPixCodeAgentService.initialize()` starts stdio agent, `session/create` returns snapshot, `session/read` reads the same session.

### Scan the QR code to remotely control the telemetry source

Host injects optional `inputOrigin=desktop|mobile` into the V4 command envelope, and the CLI reuses the input intent.
Save to various new inputs (first launch, goal, edit/retry); queue promotion retains the original intent source. TurnStarted
Telemetry only projects the source and running configuration without context, and does not transfer into the context. Historical hydration/recovery does not generate telemetry.
Execute service consumption live fact and close remote control completion/step; mobile phone replayable and desktop continuous delivery remain unchanged.
