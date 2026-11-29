# MCP 2026-07-28 Stateless Node REPL Specification

> Status: In implementation.
> Date: 2026-08-06.
> Protocol basis: MCP `2026-07-28`, SEP-2567 Sessionless MCP.
> Product boundary: Browser Use continues using `mcp__node_repl__js`, adding no model-visible
> `browser_use` server, context handle, or replacement tool semantics.

## 1. Goals

This change alters only `node_repl`'s runtime lifecycle and MCP wire era:

1. Built-in `node_repl` fixedly uses MCP `2026-07-28`, and sessions with the same
   `workspaceKey = workspaceIdentity?.trim() || workspacePath` reuse one MCP frontend.
2. Each `js` call uses an independent one-shot worker and `NodeReplSession`; after the call ends the worker is destroyed, prohibiting
   `globalThis`, timers, dynamic import module cache, response meta, or Browser wrappers from continuing across calls.
3. Browser Use and Computer Use share the same model entry `mcp__node_repl__js` (when this specification was written only
   Browser Use existed, and CUA joined the same host in 2026-08). Pages, tabs, permissions, and backend generation continue to be managed by the existing
   BrowserControl/session registry, and the model re-bootstraps on each call and recovers pages by stable tab id;
   the CUA side corresponds to shared-host's `CuaControlPort` and frame registry.
4. Code-only runtime compatibility is retained, avoiding changes to existing tool identity and replay contracts. `js_reset` and
   `js_add_node_module_dir` were deleted on 2026-09-18 together with the moduleDirs capability (see "The Two Deleted Tools" below),
   and the replay contract is borne by UI name mapping.
5. Ordinary third-party MCPs continue using dual-era `auto`; known legacy servers and SSE continue taking legacy.

"Stateless" specifically means the execution kernel is stateless; it does not mean deleting all compatibility configuration or closing browser pages:

```text
session A ─┐
           ├─ lease ─> workspace-scoped node_repl MCP frontend (2026-07-28)
session B ─┘                         |
                                      +─ js(A) -> one-shot worker A -> dispose
                                      +─ js(B) -> one-shot worker B -> dispose
                                      `─ small session-keyed module-dir config

Browser/page authority
sessionId -> BrowserControlPort.requireSession -> workspace/remote/clientMode
          -> Browser backend/tab registry (existing owner; not MCP frontend state)
```

## 2. Model-Visible Tool Contract

The model sees only one host tool:

- `mcp__node_repl__js`

`node_repl`'s server instructions and that tool description state capability and routing prohibitions together in one sentence:

- **Capability**: `js` runs with PixCode agent permissions, has no sandbox (unsandboxed), and can load arbitrary local modules. The copy must not imply a
  module allowlist or capability restriction. The vm context is responsible only for per-call global-state isolation; the protocol-protected `process` facade protects only
  MCP stdio and host process lifecycle.
- **Approval path differs from Bash**: `js` is approved under MCP high/system capability. Build mode asks each time (always-allow is possible);
  guarded mode has no dangerous-command matching and releases under the YOLO base policy; Bash command-prefix rules also cannot govern it. Therefore it cannot be said that
  "the security boundary is the same as Bash".
- **Routing prohibition**: use it only when an official Browser Use or Computer Use skill instructs controlling a browser or computer; explicitly prohibit use for shell,
  files, package checks, and data processing, requiring specialized tools instead. The prohibition is written on the ground that it "does not go through Bash dangerous-command confirmation" and must not be weakened into a suggestion,
  otherwise the model using `js` as a shell would bypass guarded confirmation. It must not prompt the model to switch to a specialized `browser_use` tool.
- Do not write import rules. Any description of parsing rules will be read as a module allowlist; import forms follow the official skill's bootstrap example.
- Keep the copy short and do not enumerate specific capabilities (reading/writing files, starting processes, etc.), avoiding reading like usage guidance.
- Tool description and server instructions write only cross-skill runtime contracts: routing and capability, `title`, `timeout_ms`,
  the `nodeRepl.write` / `nodeRepl.emitImage` output APIs, and bootstrapping on every call. Browser Use and Computer Use usage
  (tab recovery, observation output, element targets, coordinates, bootstrap templates) is written only in their respective skills; tool descriptions are sent with every request, and duplicating a copy would drift from the
  skills.

(2026-11-05 rewrite: the old copy's "Import only …" was understood by an external security assessment as a restricted runtime, leading it to judge loading
`node:child_process` as a "sandbox escape". The capability itself is unchanged; the description changed, and the routing prohibition retains its original strength.)

(2026-11-06 import sentence deleted: the previous version's "`node:*` or absolute `file://` URL, bare package names do not resolve" was still read as an allowlist, and
"bare package names do not resolve" was inaccurate — `require` is created by `createRequire(cwd)`, and bare package names resolve from the workspace `node_modules`.)

(2026-11-09 skill-specific content deleted: the CUA passage in the tool description was still v1 SDK form — requiring `nodeRepl.write(state.text)`
and using `state.state_id`, contrary to the current skill's "observation results display themselves, do not write again"; `state_id` is also no longer in model-visible text.
Other sentences on tab recovery, coordinates, and bootstrap in the same cell were already covered by skills and were deleted together.)

Model guidance uses the pre-upgrade `control-browser` skill and Browser API documentation as its content baseline. Except for the following statements directly conflicting with kernel
lifecycle, navigation, locating, popup recovery, screenshots, security, tab lifecycle, and error recovery rules must be retained:

- `persistent kernel/binding/module cache` changes to fresh on each `js` call;
- cross-cell reuse of `globalThis.browser/globalThis.tab` changes to re-obtaining the browser according to the current user selection after each bootstrap,
  then recovering the tab using complete tab facts and a stable id;
- `js_reset` and `js_add_node_module_dir` have been deleted, and guidance must no longer mention them or imply a persistent kernel awaiting rebuild
  or a model-configurable module search root.

Compressing or rewriting other guidance to explain statelessness is prohibited. Each call's bootstrap example is responsible only for loading
`scripts/browser-client.mjs` and executing `setupBrowserRuntime`, and must not hard-code
`agent.browsers.getDefault()` in a generic template, lest it override an IAB, extension, or CDP backend the user has already explicitly selected.

### `js`

- The `tools/list` model schema continues requiring `code + title` and retains `additionalProperties: false`.
- The `code` field description must apply simultaneously to core's compatible REPL and the fresh-kernel MCP, must no longer declare a
  "persistent Node REPL session" to the Browser Use model, and must not fabricate cross-call state.
- The runtime parser continues accepting historical code-only input; the UI uses the existing localized fallback for old data.
- `timeout_ms` continues using a 60-second default, a 120-second cap, and existing timeout copy.
- Each call creates a one-shot worker; inside the worker it creates a `NodeReplSession`, injects the Browser bridge, executes,
  returns the result, and destroys it.
- Module loading sets no allowlist and performs no host injection (`resolveSpecifier` and moduleDirs were deleted with the tools). Actual parsing rules:
  `require` is created by `createRequire(cwd)`, and bare package names resolve from the workspace `node_modules`; dynamic `import()` is rewritten to
  `importModule` and then passes directly to host `import()`, where `node:*`, absolute paths, and `file://` URLs can load, while bare package names and relative paths
  resolve by host module location rather than the workspace. These rules are not written into model-visible copy (see §2 above).
- `js` calls in the same session are serial; different sessions may run concurrently.

### The Two Deleted Tools (2026-09-18)

`js_reset` and `js_add_node_module_dir` were removed wholesale from `tools/list`, handlers, and the execution chain, and `node_repl`
retains only `js`. Calling them returns a tool-not-found error (`<tool_use_error>Error: No such tool available: …</tool_use_error>`). Measured call volumes for both were 0 (310 local sessions, 17134 real
`js` calls).

`js_reset`: after the fresh-kernel change it had no executable semantics left — the next `js` is already a new kernel, and its only residual behavior was
queueing into the same session's serial queue, while model tool_use is naturally serial and different sessions use different sessionKeys, so that barrier
was always empty. It carried about 117 tokens of tool definition in every request round, and because it fixedly returned success and never failed, a weak model would not change strategy
(ticket ZCT-2100503886992535552: 155 consecutive calls, 48.37 million input tokens in 19 minutes until 429). A failure result is
the signal a model needs to change strategy.

`js_add_node_module_dir`: it pushed a host responsibility onto the model. The model cannot know by itself which `node_modules` to pass; only
skill documentation could tell it, and paths documentation knows the host can inject itself. Both official SDK bootstraps use only `node:*`
built-in modules plus absolute `file://` URLs based on the skill root and never need bare package-name resolution. Deleted with it were
`NodeReplExecuteInput.moduleDirs`, the worker passing chain, `NodeReplSession`'s `moduleDirs`/`addModuleDir`/
`getModuleDirs`, and `resolveSpecifier` (both of its branches had a `moduleDirs.length > 0` guard and never triggered on the always-empty production
path, so deletion changes no existing behavior). If an official skill truly needs to carry third-party packages in the future, the host should inject them when creating the
runtime and not open a configuration tool to the model again.

Deletion applies only to executable paths. Historical transcript rendering continues depending on name mapping in `packages/shared/src/tool-identity.ts`
and `packages/ui/src/lib/nodeReplToolDisplay.ts`, which must be retained: they read only toolName in historical records and are unrelated to the current `tools/list`; deleting them would degrade old sessions' call blocks to the unknown fallback renderer.

### No-Progress Prompt (Added 2026-10-26, Revoked 2026-11-20)

Version 0.6.2 once appended a "You may end this turn." prompt at the end of a `js` result by turn, with tiers at same-code 5/15/45…,
same-result 10/30/90…, and this-turn call volume 30/80/200 then every 200. The cause was ticket ZCT-2114629172776046592
(3.16.3, GLM-5.3, automation scheduled task), where a single turn made 439 `js` calls and was cancelled by the user after 66 minutes.

Version 0.7.1 revoked it wholesale: call-volume tiers look only at count, and normal long Browser Use / Computer Use tasks likewise reach 30 calls;
the prompt entered model context and conflicted with the CLI principle that "long-running tasks take priority and tool call count is not used as a hard stop".
A `js` result contains only execution output, the host does not count by turn, and it writes no `no-progress hint` to stderr.
Single-turn spinning of the ZCT-2114629172776046592 kind remains unguarded: core's repeated-call reminder signs by complete input,
and a model changing `code` resets it. Future protection should be based on progress signals, not call counts.

## 3. Browser Use and Request Identity

MCP `2026-07-28` `_meta` is a request envelope/context, not an independent authorization credential. The built-in chain validates in the following order:

```text
tools/call _meta["com.pixcode/request-context"]
  -> node_repl reads only the host namespace, not session fields in model parameters
  -> child uses a process-private broker socket + 256-bit token
  -> broker validates token (no longer rejects subagents by runtimeScope)
  -> BrowserControlPort.list/execute
  -> requireSession(sessionId; a child session maps to the parent session through forChildSession registration)
  -> restore workspaceIdentity / remoteSessionId / clientMode
  -> current session's backend/tab/permission policy
```

Therefore it cannot "trust only `_meta.session_id`"; the trusted boundary is jointly established by the private stdio child, private broker token, host-written
namespaced request context, and session registry. Page continuity no longer needs an additional opaque handle:
`BrowserControlPort` already manages tabs/pages by session, and a fresh kernel rebuilds only temporary `agent/browser/tab` wrappers.

A subagent can use Browser Use: after the parent runtime registers it through `BrowserControlPort.forChildSession` (`tabOwner: "parent"`),
the child session's requests are issued with the current conversation as tab ownership, the subagent can see all tabs of the conversation, tabs it opens expand in the panel,
and tabs are not closed at the end (`docs/browser-use/2026-07-16-subagent-browser-unavailable-spec.md`). An unregistered child session, a forged top-level
`_meta.session_id`, workspace path, or browser id cannot bypass the session registry.

## 4. Sharing, Reclamation, and Logging

- `node_repl` configuration is fixed to `protocolVersion="2026-07-28"` and `isolation="workspace"`.
- The connection-pool key remains `server config fingerprint + workspaceKey`; third-party servers still default to session isolation.
- Each session holds a lease; after the last lease is released, the frontend closes after the existing grace period.
- `mcp.server.connected` records `mcpConnectionId`, `workspaceKey`, `mcpIsolation=workspace`,
  `mcpProtocolEra=modern`, `mcpProtocolVersion=2026-07-28`, and the stdio PID.
- `mcp.pool.lease.acquired/released` separately records each sessionId with the same `mcpConnectionId`; shared-connection logs do not fabricate a unique owner.
- The host-injected `node_repl` configuration carries runtime source `builtin`. When the frontend main process exits unexpectedly (externally terminated or crashed),
  the adapter immediately restarts it in the background: during restart it retains the existing tool catalog, tries the 1st time immediately, then at intervals of 1/2/4/8 seconds after failure, at most 5 times;
  only after all 5 fail does it publish failed and clear the catalog. Restart does not depend on the model calling again: the frontend is a built-in server, the settings page has no switch,
  and once a tool in a session leaves the view, neither model nor user can trigger reconnection again.
- The same server automatically restarts at most 5 times within 10 minutes, preventing a loop of "exiting soon after startup". Beyond that it no longer restarts automatically
  and enters failed while retaining the catalog: the tool remains in the session, and the next call restarts it once through execution admission as an ordinary connection; when that restart fails, the catalog is cleared.
  Configuration changes, explicit reconnection, or execution-admission reconnection restart the count.
- This restart is judged by runtime source `builtin`, and stdio servers declared by official marketplace plugins likewise apply; for scope, see
  "Connection records" in `docs/mcp-async-tool-catalog-cache.md`.
- Because the kernel has no persistent state, restart needs no JavaScript recovery; Browser tabs/pages are still decided by the Agent/host's existing owners.

## 5. Multi-Client Boundaries

```text
desktop / desktop-continuous ──┐
                               ├─ existing shared host -> Agent -> node_repl lease
mobile / web-remote-replayable ┘

relay/main: auth + attachment + frame transport only
Agent: MCP pool + request routing
BrowserControl/desktop guest manager: tab/page authority
```

- Mobile `/remote` only attaches to the existing host/Agent of a desktop window and starts no separate Agent, MCP, or browser runtime.
- This change adds no task event, snapshot, queue, owner, or replay state.
- Desktop continuous does not splice replayable recovery messages; mobile replayable does not bypass gap/snapshot boundaries.
- Remote workspace identity continues through `workspaceIdentity + remoteSessionId` and cannot degrade to `workspacePath`.

## 6. Acceptance

- Tool identity is only `mcp__node_repl__js`; `js_reset` and `js_add_node_module_dir` are not in `tools/list`,
  and calling them returns a tool-not-found error; there are no built-in `mcp__browser_use__*` or `mcp__computer-use__*` model tools.
- In two consecutive `js` calls: the second sees none of the first's globals, timers, import module singleton modifications, or response meta;
  DOM/page state of the same Browser tab remains continuous.
- In Desktop IAB full-chain and multi-tab replay, each independent `js` re-bootstraps; the next call uses the dynamic stable tab id from the previous
  real tool result to execute `tabs.get`. Each tool terminal state first asserts completed and the result marker,
  and when V4 projection lags, the `tool_result.is_error` received by the model governs; failures such as `ReferenceError` must be directly
  exposed at the tool boundary and cannot degrade into later UI or provider matcher timeouts.
- Two sessions in the same workspace retain only one stable `pixcode-node-repl-mcp` frontend/PID; A/B globals,
  module dirs, tool results, permissions, and tabs are isolated.
- After the frontend process is terminated, a new frontend PID appears without waiting for a model call; during restart `mcp__node_repl__js` does not leave
  provider requests; the same session's next `js` succeeds and original tab/page state is continuous. When all 5 restarts fail it enters failed;
  a 6th exit within 10 minutes does not restart again.
- `tools/list` still requires title; direct runtime calls accept code-only.
- `control-browser` and Browser API documentation retain all pre-upgrade non-state guidance; only persistent/fresh,
  cross-cell binding, and reset semantics are replaced. Generic bootstrap does not select a default backend.
- Model-visible `js.code` schema contains no persistent copy conflicting with the fresh kernel.
- Model-visible descriptions, handlers, schemas, and the moduleDirs execution chain for `js_reset` and `js_add_node_module_dir` are all
  removed; UI name mapping is retained for historical replay rendering.
- A `js` result appends no no-progress or call-volume prompt.
- Both main and subagent Browser Use are usable; a subagent shares tabs with the current conversation and tabs are retained after it ends; after returning to main, the original tab/page can continue.
- Modern/legacy third-party MCP negotiation regression, focused tests, Desktop pending E2E, `pnpm typecheck`, and `pnpm lint` pass.
