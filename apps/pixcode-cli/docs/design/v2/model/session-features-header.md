# Session capability attribution Header: `x-pixcode-session-features`

## background

Online statistics need to filter model requests by "which capabilities were used in the session", for example, only look at sessions that used dynamic workflow. Existing attribution header
Answered another question:

| Header | Question answered | Value |
| ---------------------- | ------------------------ | -------------------------- |
| `x-pixcode-session-type` | What type of session the request belongs to | 4 fixed values, already used by the server |
| `x-pixcode-query-source` | From which call point this request is issued | Single value, mutually exclusive |

"What abilities have been used" is multi-valued and accumulates as the session progresses. Neither the above two heads can express it. Without a dedicated head, statistics can only
Scan the request body text. The request body will be truncated or left empty when the context is long, making scanning slow and leaky.

## Target

- All outbound model requests within a session send `x-pixcode-session-features`, whose value is the capability tag used **so far** in this session.
- Labels only increase but not decrease: compact, rewind, and cold recovery do not cancel existing labels.
- Each session only reports the abilities it has used. Sub-agent, workflow sub-actor are independent sessions and have no labels when they are born.
  Tags from the parent session are also not inherited.
- All ability tags share one header and one word list. Subsequently added abilities will only add tags, not new headers.
- Same as other attribution headers: only used for statistics, diagnosis and auditing, not used as a basis for authentication, billing, current limiting or business routing.

## non-target

- Do not modify headers in provider static configuration.
- Do not put code, paths, tool parameters, etc. in the header, only put fixed tag names.
- Don't roll up child session tags to parent session. Statistics are aggregated by `x-pixcode-trace-id`.

## Header format

- Values ​​are comma-separated tags, sorted lexicographically, deduplicated, for example `workflow_auto,workflow_cmd`.
- Each tag matches `^[a-z0-9_]{1,64}$`, and the entire value does not exceed 256 characters.
- This header is not sent when this session has no tags. If the value is illegal, the entire header will be omitted, and the header with the same name in the provider's static configuration will not be returned.
- The headers with the same name (case-insensitive) in the provider static configuration are all removed, and the attribution value cannot be overridden by the static configuration.
- Workspace independent requests (`scope: "workspace"`, such as git commit message, connection test) do not send this header:
  This type of request will borrow the runtime of a session in the same workspace, and the label will string the capabilities of that session to unrelated requests.

## Tag vocabulary list

The vocabulary is defined in `ModelRequestSessionFeature` in `contracts/src/model/invocation-context.ts`. rule:

- The tag name is lowercase snake_case, and the meaning will not be modified once published.
- Only append, not rename; obsolete tags retain constants and do not reuse their names.

| Label                 | When to apply                                                                                                                                                                                                                                                                                                   | Can it be deduced from history during cold recovery?                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workflow_cmd` | Built-in `/workflow` commands entered by the user are expanded into workflow templates. Grayscale is turned off and the command is not opened when it is not expanded | Yes: the original text of the user message starts with `/workflow` |
| `workflow_auto` | The model call `CreateWorkflow` successfully started the background run (tool output `status: "backgrounded"`). If the compilation fails and the host does not have a run port, it will not be opened. The GUI directly starts the saved workflow, which is not a model call, and does not open | Capable: `CreateWorkflow` The display of the tool result is `create_workflow` and `ok: true` |
| `workflow_auto_attempt` | The model calls `CreateWorkflow` and this call has a settlement result, regardless of success or failure: successful startup, compilation failure, no run port, parameter verification failure, and handler error. The error type is `permission_denied` (denied when confirming permission, hook or rule interception) or `tool_not_found` (the tool is not registered in this session). The GUI is started directly without hitting the screen (see below) | Partial capabilities: `CreateWorkflow` tool part status is `completed`; parts in `error` status cannot distinguish permission denial, only rely on entry (see below) |
| `tool_search_native` | The ToolSearch **actual effective** mode requested by the main loop is native. Get the request preparation result `prepared.toolSearch` (`enabled` is true and `mode` is `native`), do not take the setting value: when set to `auto`, the model is parsed into native or local; when there is no deferred tool or the control tool is missing, it is actually closed and does not open | No, only rely on entry (see below) |
| `tool_search_local`  | Same as above, the actual effective mode is local                                                                                                                                                                                                                                                                                 | No, just rely on entry                                                                                                                                       |
| `tool_search_called` | The model calls ToolSearch and executes successfully. The name seen by the model in local mode is `LocalToolSearch`, and the executor is uniformly changed to the canonical name `ToolSearch`; `isToolSearchName` is used for judgment. No matching results (`No matching deferred tools found`) are also considered successful calls. Execution failure (for example, the request does not enable ToolSearch) does not work | Can: the assistant's tool part name satisfies `isToolSearchName` and the status is `completed`. The original name is written in the pending/running stage, and the canonical name is written in the completed stage. Both writing methods cover |
| `browser_use` | The model code calls the browser runtime via node_repl: `list` or `execute`. When the request reaches the browser proxy broker of the main thread of node-repl-host, it will be called, regardless of whether the result is successful or failed. The model is only mentioned in the code and is not called when the code is not executed until the call is made; the request is rejected in the Worker and is not called when it does not reach the broker (see below) | No, only entry (see below) |
| `computer_use` | The model code calls any CUA API through node_repl: the request will be fired when it reaches the CUA broker of the main thread, regardless of success or failure, and it will be fired if it is rejected on the broker side; it will only be booted and will not be fired when it is rejected in the Worker thread (see below). The old version of the MCP tool only recognizes registered tools that have passed the official CUA certification (the `permissionCapabilityGroup` of the registry entry is `official_cua`), and will be used when there is a settlement result, regardless of success or failure | No, only rely on the entry (see below) |
| `site_deploy` | The official command endpoint will hit after receiving the `POST /api/v1/sites/{siteId}/deployments` of this session, regardless of the result: no login identity, upstream unreachable, non-2xx. Other methods and paths are not used (see below) | No, only entry |

`workflow_auto` only indicates the fact "CreateWorkflow was successful" and does not exclude `/workflow`. The user first enters `/workflow`,
When the model calls CreateWorkflow again, both labels appear at the same time. Calibers such as "initiated by the model" are derived from a combination of statistical methods.

Additional rules for CreateWorkflow try caliber:

- Why the new tag: `workflow_auto` is the "successful startup" caliber. CreateWorkflow is called but compilation fails, verification fails or
  Sessions that throw errors will not be selected by the statistics side, and the failure rate in the sample will be low (the same reason why BUA/CUA switched to the "real attempt" caliber).
  The meaning of published tags cannot be changed, so `workflow_auto_attempt` is added and `workflow_auto` remains unchanged. Two tabs on successful launch
  Also, `workflow_auto_attempt` is a superset of `workflow_auto`.
- When the tool results are settled (`settleToolResults`), it is the same entry as `workflow_auto` and will be carried from the next request. Parameter verification,
  `resolveInput` (skill gate, disk reading), hook rewritten verification, and permission determination are all exited early in the executor, and the returned failure results are also processed
  Settlement, no additional processing.
- Exclude `permission_denied`: the ability is not really used. At the result level, only error types are retained, and it is impossible to tell who the rejection comes from, so the following
  Excluded together: the user rejects or Refine in the confirmation window; PreToolUse hook intercepts, PermissionRequest hook responds to deny;
  disallowedTools, project deny rules, auto mode; in non-guarded mode, the broker throws non-CoreError
  (`permission-flow.ts` is packaged as `Permission request failed`).
- Counted permission phase failures: broker failure in guarded mode (`tool_execution_failed`, `permission_timeout`,
  `configuration_error`), broker timeout (`permission_timeout`), and waiting for confirmation or user stop before execution
  (`tool_cancelled`). The model actually made the call, and statistics can be distinguished from the full log. plan mode does not intercept CreateWorkflow:
  It declares `alwaysAsk`, and a pop-up window will pop up to confirm in any mode, which is the same as in normal mode.
- Exclude `tool_not_found`: workflow sub-actor is structurally disabled for CreateWorkflow and is not registered before grayscale shutdown or on-demand activation;
  When the model is used automatically, the tool name of the result is still `CreateWorkflow`, and it is not ruled out that these sessions will be mislabeled. `DeferredToolCall` wrapper call
  When the admission phase fails, the result retains the package name, which is not a hit in the first place.
- The GUI directly launches a saved workflow without going through settlement: it just writes a user message with `workflowLaunch` metadata and uses the synthesized
  The descriptor registers background tasks and does not write the CreateWorkflow tool part, so neither tag is hit, nor is the history derivation hit.
- Historical derivation only recognizes `completed` CreateWorkflow tool part (successfully started, no run port, compilation failure are all completed
  `completed`), do not look at the display. The part of `error` state only saves the free text `error` and `metadata.modelContent`, but does not save it.
  Error type; the user's rejection feedback and the hook's reason are both arbitrary texts, and cannot be distinguished from permission rejection, so they are not used and only rely on entry.
  Limited impact: only sessions with missing entries (read and write failures, fork subsessions, pre-upgrade sessions) and each attempt ends with `error`
  Use less labels. The pending/running part has no settlement result and is not hit.

Additional rules for the ToolSearch tag:

- The mode tag is only placed on the main loop request, that is, the main_turn / subagent / workflow_child request issued by `turn-loop`.
  Compact, target completion verification, and Memory also call `prepareRuntimeProviderRequest`, but do not label it. compact request even
  With the ToolSearch definition, it is only used for summarization and does not execute the tool. The management is done in the caller's `turn-loop`, and the request preparation step itself is not written yet.
  Any status (`docs/design/v2/tool/19-tool-search.md` "Independent request preparation phase").
- The mode tag is printed after the request is prepared and before the model is called, so it is included in this request. `tool_search_called` is called when tool results are settled.
  Bring it from next request.
- The mode is fixed according to the latest settings during new creation and cold recovery. Two modes may be used before and after the same session. In this case, `tool_search_native` and
  `tool_search_local` appears at the same time.
- The mode tag cannot push the history: the announcement metadata `toolSearchAnnouncement` has nothing to do with the mode, the mode only affects the rendered copy;
  ToolSearch results are placed in the same `tool_reference` array (`state.metadata.modelContent`) in both modes,
  local is expanded to text only when a projection is requested. local Although in the
  `modelCallWrapper` is left on the tool part called by `DeferredToolCall`, but only covers the session where the actual wrapper was called,
  It is asymmetrical to native, so it is not used. Limited impact: Each new turn will be relabeled according to the mode in effect at that time before the first request.
  Only when the entry is missing, the schema before cold recovery is lost.

Additional rules for BUA/CUA tags:

- The caliber is "real attempts", not "successes". The label determines which sessions the statistician classifies into the BUA/CUA category, and the statistician then calculates them from the complete log.
  success rate. If only successful sessions are tagged, all sessions that failed to call (no permissions, cannot find the application, and are not connected to the browser) will not be labeled.
  If selected, the failure rate in the sample will be low. So as long as the request reaches the main thread broker, it will be called. The results are `ok: false`, `isError`,
  It doesn't matter if an error is thrown; it doesn't matter whether the entire tool result is `isError`: a cell may be called successfully first and then an error occurs in the subsequent code.
- node_repl is executed in the `node-repl-host` child process, and core can only know the runtime call from the `_meta` of the tool result. two keys
  The ledger output is called by node_repl (`docs/design/v2/tool/20-node-repl-call-ledger.md`), and `pixcode/nodeReplCuaApp`,
  Screenshots subscripted from the same source:
  - The browser proxy broker records `facts.browserUse` when it receives the `list` / `execute` request with the token of this call. Remember to check
    Before upstream and forwarding, so upstream errors and commands `ok: false` are also counted.
  - CUA broker records `facts.computerUse` when it receives a request with this call token. Remember to verify the request format and subagent before checking,
    Therefore, rejections on the broker side, runtime errors, and the result `isError` are all counted.
  - Requests with invalid tokens (forged, expired, or the call has ended) will not be recorded.
  - `toMcpRunResult` first deletes the key with the same name in `_meta` (the model can be passed through `nodeRepl.setResponseMeta`,
    `nodeRepl.emitStructuredResult` or embedded `_meta` is written), and then written back only based on the facts of the ledger
    `pixcode/nodeReplBrowserUse: true` / `pixcode/nodeReplComputerUse: true`. The result message sent by the Worker is only regarded as content.
    After cell passes `require("node:worker_threads").parentPort.postMessage(...)`, the result of impersonation cannot write these two keys.
    (MR !3207 Review CR-01).
  - core only reads these two keys when the tool name is `mcp__node_repl__js`. Third-party MCPs can also write keys with the same name in their own results.
    Not admissible.
- Known gap (same as the ledger): cell can connect to the node-repl-host main thread through `node:inspector` to execute code and modify the ledger or results.
  Assembly (20-node-repl-call-ledger.md "Trust Boundary"). These two keys are also affected. Before this gap is blocked, they cannot be used as
  Strong guarantees for cells. Only statistical signals are affected, and triggering requires deliberately writing such code.
- Accounting is only done on the broker side, in exchange for the key not being forged by impersonating the Worker; the cost is that the request is rejected in the Worker, and there is no
  Attempts to reach the broker no longer count:
  - Only the `setupComputerUseRuntime` boot was executed and the CUA method was not called once: the SDK only calls the Worker side during boot
    Bridge's `assertAvailable` does not send a request.
  - CUA attempt in subagent: Worker side bridge checks `runtime_scope` before booting and each method call, and finds that it is subagent
    Just report `Computer Use is not available in subagent` directly. The same name check on the broker side only bypasses the bridge and directly connects
    socket requests, such requests are counted.
  - When node-repl-host does not get the CUA Helper credentials, or PixCode does not configure the browser upstream: there is no broker address in the Worker,
    Bridge directly reports that it is unavailable.
  - Calling of the old cell after kernel reset: bridge reports binding stale and does not send a request.
- Known boundaries: no trusted key will be generated during timeout, crash, or stop. Accounting is done on the broker side, and requests that have reached the broker before timeout are also recorded.
  Ledger; but when the cell exceeds `timeout_ms` (default 60s, upper limit 120s) or the Worker exits early, `tools/call` reports an MCP protocol error
  end (e.g. `The operation was aborted due to timeout`, `node_repl worker exited before returning a result`),
  Without going through `toMcpRunResult`, the ledger entry is closed when the call ends, and facts does not enter any results; when the user stops, the core directly cancels this time
  call. The timeout given by core to node_repl is 600s (`bootstrap/src/app/built-in-node-repl.ts`), so the timeout occurs on the host side.
  The label is session-level, and only sessions that "every cell that called the runtime ended with a timeout, crash, or stop" will be missed, such as CUA Helper
  Couldn't get up. Statisticians can estimate the proportion of such sessions using random samples that do not rely on this label. The supplementary solution is to allow timeouts and crashes to return with
  The `isError` result of facts; this changes what the model sees when all node_repl times out (now there is only one line of errors, and the log before the timeout is also
  will be lost), open another MR evaluation.
- Do not reuse the existing `pixcode/browserUse`: it is written when the browser backend returns meta, it will also be written when the command fails, and it is Browser Use
  Part of the meta contract (`docs/browser-use/2026-07-10-browser-use-spec.md`), the meaning does not change with this rule.
- All calls to the browser proxy come from model code, including SDK methods such as `browser.finalize()` and `nameSession()`;
  Life cycle commands such as closeSession and turnEnded are issued by the host through `browserControlPort` and do not go through the bridge and
  acting. Therefore, `list` and `execute` are executed upon receiving the request, and there is no exclusion list.
- The node_repl path cannot push out the history: when the tool part is downloaded, only `display`, `serialization`, etc. are saved, but `_meta` is not saved;
  There is also no browser tag in node_repl's display. CUA's display has the target application `app` field, but `list_apps`,
  `request_access` does not have this field and can only push out part of it, so it is not used. Do not use the `code` field for string derivation: the model only
  As mentioned in the comments, the code will be hit even before the call is executed. Limited impact: only when the entry is missing (read and write failure, fork sub-session), it will be deleted
  Label, it will be added when the session is called again.
- The old computer-use MCP tool only recognizes official CUA certification: the `permissionCapabilityGroup` of the registry entry is
  `official_cua`, this value is only written by `core/src/mcp/index.ts` when the unforgeable official authority gate is established. Not by tool name
  Prefix judgment: From 2026-09-18, the official CUA has been changed to node_repl, and the plug-in no longer declares MCP server, and the name is
  `mcp__computer-use__` / `mcp__computer_use__` tools are mostly from third-party servers with the same name. The tool part placed on the tray does not come with certification
  information, so this path also cannot derive history, only entry.

Additional rules for the Sites deployment tag:

- Hit the official command endpoint (`docs/design/v2/official-command-endpoint.md`). `pixcode-site` CLI does not hold credentials, Sites interfaces all go through
  For this endpoint, the endpoint recognizes the session by the session token. Only check whether the interface for creating deployment is called, not the result.
- When the endpoint receives the request, it first calls back the observer of the session, then takes the identity and forwards it, so the label is already in the memory before Bash ends.
  The first model request must be brought. When the CLI fails before sending the request (for example, the local check fails), the endpoint cannot receive the request and does not call.
- Exception: The child agent shares the execution port and endpoint token of the parent session, so the deployment in the child agent is on the parent session, and the child agent's own request
  No.
- History cannot be deduced: the message only contains the command text and CLI output, and is not deduced based on the text.

## State owner and timing

```text
Management (only the only entry for owner is adjusted) owner: AgentRuntime (one instance for each session)
─────────────────────────────────          ───────────────────────────────────────────
/workflow expansion (bootstrap create-app) ──┐ sessionFeatures: Set (memory, only source of truth)
Tool result settlement (settleToolResults) ──┤
After main loop request preparation (turn-loop) ──┤
The official command endpoint receives create deployment (create-app)──┴─▶ recordSessionFeature(tag)
                                              ├ Already have this tag: no-op
                                              ├ New tab: Synchronously join Set
                                              └ The session has been placed: queue to write session entry
                                                (Serial; read entries first, merge and then write; only record warn if failure occurs)

Outbound requests: The runtime model handle reads a snapshot of the Set on each generate/stream call
          → Call context modelRequestSessionFeatures → adapter writes header
```

- RBI updates the memory synchronously, so the first model request issued after RBI must carry a new label and does not depend on the placement result.
- The session entry type is `runtime/session_features`, and the id is fixed to `${sessionId}:runtime-session-features`,
  data is `{ features: string[] }`. Writing is idempotent upsert, `touchSession: false`.
- Writes are executed serially, and during execution, the latest collection is read and merged with the existing tags of entry, so the write completed later must contain all the tags of the write completed earlier.
- Only the memory is updated when the session has not yet been placed; it will be written once after the first placement (`ensureSessionPersisted`).
- The status is placed in the runtime field, not in the config: workflow child actor will expand the entire config of the parent runtime.
  Putting it in config will bring the parent session's tags to the child session.

## Inheritance and recovery

| scene                        | Behavior                                                                                                                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| compact | unchanged. Tags are in runtime memory and entry and have nothing to do with message pruning |
| rewind | unchanged. "Used" does not roll back with the branch |
| Cold recovery | label = label in entry ∪ label pushed out from all persistent messages (including those before rewind). If the union is longer than entry, add entry |
| fork | Do not copy the parent session's entries. When the fork child session is restored, labels are derived from the copied history, so the existing labels up to the fork point are inherited. The auxiliary chat (side chat, `x-pixcode-session-type: side_chat`) is also created by fork and is also inherited; statistics can be distinguished by session-type |
| subagent, workflow sub-actor | The new runtime is empty when it is born, and only records the abilities it has used |
| Hot recovery | Reuse the same runtime, the labels remain unchanged |

When a label outside the vocabulary appears in entry (for example, downgrading from a newer version), the label is ignored: it does not enter the memory and is not retained by subsequent writes.
So as long as you add a new label during the downgrade, it will be deleted from the entry. When retention across versions is required, additional storage rules are designed.

The reading and writing of entries are all best-effort. The tags are only used for statistics and cannot change the results of the main process:

- Read the entry before each write, and then merge it with the memory set before writing. The read tags are merged back into the memory at the same time; if it cannot be read, skip this write.
  Therefore, the tags recognized by the current version in the entry will never be overwritten by fewer tags, including tags that cannot be derived from history;
  Out-of-vocabulary tags are not covered by this guarantee (see above).
- If writing fails, only warn will be recorded, and the memory label will be retained.
- If the entry fails to be read during cold recovery (for example, SQLite busy), only warn will be recorded. The label will only take the historical derivation part, and the recovery will be completed as usual.
  No more writing. In subsequent operations, the entry is re-read and merged before writing. When the read is successful, the original tags in the entry are also returned to the memory.

## Implementation location

| layer          | document                                                                                                                                  | Responsibilities                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| contract | `contracts/src/model/invocation-context.ts`, `contracts/src/interfaces/session-store.port.ts`, `contracts/src/interfaces/mcp.port.ts` | Tag vocabulary and invocation context fields, entry type, node_repl trusted meta key |
| app (core) | `core/src/runtime/session-features/` (managed module `session-features`) | owner: management entry, entry reading and writing, cold recovery, label derivation from tool results and history |
| app(core) | `core/src/runtime/methods/runtime-model.ts` | The runtime layer reads tags on each call; workspace scope does not have |
| adapters | `adapters/src/model/runner-attribution.ts`, `runner-options.ts` | Verify and write out headers, and eliminate static headers with the same name |
| bootstrap | `bootstrap/src/app/create-app.ts` | When `/workflow` is expanded, hit `workflow_cmd`; when the endpoint callback is created and deployed, hit `site_deploy` |
| bootstrap | `bootstrap/src/official-command-endpoint/endpoint.ts` | The observer that calls back the session when a request to create a deployment is received |
| app (core) | `core/src/runtime/methods/turn-loop.ts` | After preparing the main loop request, press the ToolSearch mode label in the effective mode |
| node_repl | `node-repl-host/src/call-ledger/` (managed module `node-repl-call-ledger`, including browser agent broker), `cua-broker.ts`, `result.ts` | The broker keeps accounts when receiving the request; delete the forged key with the same name during the result assembly, and only write trusted keys according to the ledger facts |

## verify

- Adapter: generate/stream both take the lead; tag sorting to remove duplication; empty set, illegal tags, and overlong headers are omitted; static header with the same name
  (including uppercase and lowercase variations) are eliminated; the value remains unchanged during retry.
- Runtime layer: After the same model handle adds a label midway through the session, the next call will bring the new value; title, compact, and tool internal request inheritance
  The label of the host session; the workspace scope does not carry it; when the subagent reuses the parent handle, it only carries the label of the sub-session itself.
- owner: repeated management is idempotent; no entry is written when the order is not placed, and it is rewritten after the first placement; if writing fails, only warn is recorded and the memory label is retained;
  After concurrent management, entry contains all tags.
- Derivation: `CreateWorkflow` will only enable `workflow_auto` if it is `backgrounded`; if compilation fails, it will not be enabled if there is no port. Historical derivation coverage
  `/workflow` original text, `CreateWorkflow` successful display, and situations where it should not hit.
- CreateWorkflow attempts: successful startup, compilation failure, no port, handler throwing error, parameter verification failure, and cancellation all hit
  `workflow_auto_attempt` appears together with `workflow_auto` when successful; `permission_denied` and `tool_not_found` are not used.
  Historical derivation recognizes the tool part of `completed` (regardless of display), the parts of `error`, pending, and running are started directly by the GUI
  The message didn't hit. End-to-end: handler throws an error, parameter verification fails, and compilation fails in one round each. The next request after settlement is tagged and written.
  entry; not included when broker rejects; sub-agent is only recorded in its own session, not parent session; workflow sub-actor calls unregistered
  CreateWorkflow does not hit.
- ToolSearch: If the call is successful (including no matching result), `tool_search_called` will be called, if it fails, it will not be called; the history will only recognize the completed tool part.
  Canonical names and `LocalToolSearch` are both overridden. When the effective mode is native/local, the corresponding tag will be displayed. When `enabled` is false, it will not be displayed.
  End-to-end: one round each for native and local. The first request carries a mode tag, and subsequent requests carry `tool_search_called` and write
  entry; off without tag; compact and target completion verification request without mode tag.
- BUA/CUA: When the trusted key is true, the corresponding label will be marked. If the tool name is not `mcp__node_repl__js`, it will not be recognized; if the result is `isError`, it will also be marked.
  node-repl-host: The browser agent receives `list`, `execute` (including upstream `ok: false`, upstream disconnection) accounting, and invalid tokens are not recorded;
  CUA broker receives the request (including runtime error, result `isError`, broker-side subagent rejection) accounting; the result assembly is only based on facts
  Write a trusted key. The key with the same name written by the model through `setResponseMeta`, `emitStructuredResult`, and embedded `_meta` is deleted; cell
  Only mentions the runtime, only does CUA boot and does not write. Real Worker: The result of cell impersonated by `worker_threads` does not contain these two keys. The old version of the MCP tool only recognizes officially certified and registered ones, regardless of success or failure; the third party has the same name.
  server (`computer-use`, `computer_use`) is not typed; these two tags cannot be deduced from history. End-to-end: The next request after settlement is tagged.
- Sites deployment: When the endpoint receives `POST /api/v1/sites/{siteId}/deployments`, it calls back the observer of the session to which the token belongs, and the response is
  Both 2xx and 409 will be called back; other methods and paths will not be called back. End-to-end: When a deployment request is rejected by the upstream, subsequent requests will also be carried
  `site_deploy` and write entry.
- Cold recovery: only entry, only history, and the union of the two; supplementary writing when the union is longer than entry; tags outside the vocabulary are ignored; entry is read
  When an error is thrown, the recovery is completed, the tag comes from history, and no additional writing is performed; when a new tag is added later, it is merged back into the original tag of entry; writing is skipped if the read before writing still fails.
