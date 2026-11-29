# Browser Use Node REPL MCP Runtime Specification

> Status: historical specification; superseded from 2026-08-06 by `docs/mcp-stateless-node-repl.md`.
> Date: 2026-07-13.

> Migration note: tool identity, Browser Use-only routing, `code + title` model schemas, and code-only runtime compatibility
> remain valid; persistent kernels, session-scoped MCP processes, and independent `browser_use` handle schemes are deprecated.
> Current implementation is workspace-shared MCP `2026-07-28` `node_repl` frontends, each `js` using one-time kernels.

## 1. Goals and Factual Adjudication

browser-use plugins themselves declare no MCP servers. They provide only skills, documentation, and
`scripts/browser-client.mjs`, skills requiring execution through host-provided Node REPL MCP:

```text
mcp__node_repl__js
mcp__node_repl__js_reset
mcp__node_repl__js_add_node_module_dir
```

In target forms `node_repl` is independent stdio MCP servers; `js` then starts persistent Node kernels. browser clients
initialize `agent.browsers` in kernels, accessing browser backends through product-trusted bridges.

PixCode's current `js/js_reset/js_add_node_module_dir` are Agent core built-in tools, REPL also running in Agent
processes. Although object graphs and most cell semantics are in place, tool identity, process lifecycles, MCP status/tool
discovery, and stdio fault isolation do not match target forms.

This round's goal changes PixCode model-visible boundaries to real MCP servers while retaining existing BrowserControl product links without regression:

```text
model
  -> mcp__node_repl__js
  -> host-reserved server: node_repl (stdio child; not declared by browser manifest)
  -> persistent NodeReplSession
  -> import browser-use plugin scripts/browser-client.mjs
  -> authenticated local pipe
  -> current Agent session BrowserControlPort
  -> existing PixCode Protocol interaction/browserExecute
  -> shared host -> desktop main/IAB
```

## 2. Tool Contracts

### 2.0 Browser Use Model Routing Boundaries

`node_repl` is Browser Use trusted execution mechanisms, not general JavaScript freely selectable by models,
file processing, Shell, package inspection, or data-processing tools. Model-visible MCP server instructions and `js` tool
descriptions must clearly state at beginnings:

- Use `node_repl` only when Browser Use skills require browser control;
- Non-browser tasks must not choose `node_repl` merely because JavaScript can implement them;
- `js_reset` and `js_add_node_module_dir` serve only the same Browser Use workflows.

That constraint belongs to model routing contracts without changing underlying persistent kernel execution capabilities or rejecting historical calls at execution layers;
otherwise old providers, historical replays, and browser-client initialization code fail due to contract upgrades.

2026-07-28 defect cause: host MCP described only persistent JavaScript kernel capabilities without Browser Use
usage boundaries. Models identify it as general code executors, wrongly selecting high-privilege
`mcp__node_repl__js` in browser-unrelated tasks. PixCode `node_repl` has only Browser Use
as legitimate scenarios, so this single scenario and reverse disable conditions must both enter server instructions and three tool
descriptions, locked by `tools/list` automation.

Current model routing and Browser Use guidance contracts release with Browser Use plugin `0.3.0`. Plugin package `package.json`,
`.pixcode-plugin/plugin.json`, `OFFICIAL_PLUGIN_DEFINITIONS`, SEA `officialSeaPlugins`, and
`NODE_REPL_SERVER_VERSION` versions must exactly match; bootstrap automation validates first three, SEA build
automation validates package/manifest/SEA lists, MCP server automation validates serverInfo and package,
mechanically closing five version sources through overlapping fact sources. Plugin content upgraded while official seeds, SEA asset paths, or
MCP runtimes still write old versions must never recur.

### 2.1 `js`

Model-side input contracts reuse `@pixcode/contracts` `JsInputJsonSchema`, forbidding MCP servers writing another drifting
JSON Schema:

- `code: string`, required.
- `timeout_ms?: integer >= 1`, default 60000ms, maximum 120000ms. Defaults cover entire cell execution including
  browser operations and all async waits. Models expecting whole cells over 30000ms must explicitly pass `timeout_ms`
  at least expected total durations plus 15000ms overhead; results over 120000ms must split into multiple calls.
- `title: string`, 1..120 characters, required; must describe this operation's goals in current user languages without using
  `js`, `JavaScript`, `node_repl`, or other implementation terms.
- `additionalProperties: false`.

Model contracts and runtime compatibility contracts must separate: `tools/list`-exposed schemas require `code + title`, ensuring all new calls
have user-visible titles; MCP server execution parsing continues accepting old calls missing `title`, ensuring historical records, old providers,
and replay links do not fail from contract upgrades. UI uses localized fallbacks only for those old data without guessing titles for new calls.

2026-07-14 defect cause: after node_repl migrated from core built-in to host MCP, server handwritten schemas marked `title`
optional with `required` only `code`, overwriting core's existing "model-required, runtime-compatible" contracts. Models consequently continuously
issued titleless browser-use calls, UI displaying only fixed `Operation completed`. Fixes must eliminate that handwritten
model schema and automate assertions that `tools/list.required` contains both `code` and `title`.

2026-07-14 timeout defect cause: models in one browser cell first sent messages then fixed-waited 30000ms; old MCP defaults
timeouts were also 30000ms, aborting before click, input, and result-read overhead. Defaults adjusted to 60000ms requiring execution layers,
server instructions, and tool descriptions reuse one constant avoiding renewed model copy and real timeout drift. Explicit
`timeout_ms` 120000ms caps remain unchanged.

Model-side `timeout_ms` field descriptions and `js` tool descriptions must simultaneously carry above 30000ms decision thresholds,
15000ms reserve rules, and 120000ms split boundaries; cannot write only "Optional per-call timeout", or models cannot derive from
field types when defaults must be overridden.

Outputs use MCP `CallToolResult`:

- Text outputs enter `content: [{type:"text", text}]`.
- `nodeRepl.emitImage(...)` appends one MCP image content block each time.
- `nodeRepl.setResponseMeta(...)` and browser response meta shallow-merge into top-level `_meta`.
- JS exceptions return `isError: true` and readable text without crashing MCP servers.

Kernels persist across `js` calls; timeout/cancel must discard old contexts, late continuations must not write new cells.

### 2.2 `js_reset`

- Inputs empty objects forbidding extra fields.
- Rebuild kernels clearing cell bindings and old browser/tab bindings.
- Added module search roots retained.
- annotations: `readOnlyHint:true`, `destructiveHint:false`, `openWorldHint:false`.

### 2.3 `js_add_node_module_dir`

- Inputs `{path: string}`; accept only absolute `node_modules` directories.
- New additions return `true`, duplicate additions return `false`.
- search roots retain within this MCP server lifecycle including after `js_reset`.
- annotations same as `js_reset`.

## 3. Host and Plugin Naming Boundaries

- `node_repl` injected by bootstrap as host-reserved stdio MCP servers, browser-use plugin manifests declare no MCP,
  i.e. MCP servers belong to hosts, skills and assets to plugins. browser-use packages are only current server bundles' physical asset carriers released with products.
- Host `node_repl` is PixCode built-in runtimes; Settings pages (plugin and MCP pages) display neither it nor `node-repl-host` plugins
  (2026-11-05, see `docs/plugin-capabilities-settings.md` "Scope semantics"). Official plugin definitions'
  `hostMcpServerNames` serve only Agent-internal reverse process-ownership lookup without projecting to `plugins/list`; runtime names remain `node_repl`,
  not changed to `plugin:browser:node_repl`.
- Host `node_repl` overrides same-name items after user/plugin MCP merging; third-party/inline plugins still force
  `plugin:<plugin>:<server>` namespaces, cannot impersonate `mcp__node_repl__*`.
- browser-use plugins add `scripts/browser-client.mjs`. Skills must read plugin roots from host-injected
  `PIXCODE_PLUGIN_ROOT` (compatible `CLAUDE_PLUGIN_ROOT`), then generate cross-platform absolute file URLs through `node:path.join` and
  `node:url.pathToFileURL` for dynamic import; retaining `<plugin root>` placeholders is forbidden,
  as is guessing plugin roots from Skill base directories. This depends neither on model path reasoning nor core pre-injecting
  `agent.browsers` in each REPL context.
- MCP initialize-returned `serverInfo.version` matches current browser-use package versions, mechanically compared by automation with
  `package.json`; it denotes current bundled server implementation versions without maintaining unexplained independent version lines.
- Disabling browser-use plugins removes only skill/browser bootstrap capabilities without removing general `node_repl` MCP servers.
- When MCP servers disabled or connections fail, do not fallback-expose same-name core built-in `js`, avoiding models seeing two state owners.

## 4. Browser Bridge and Security Boundaries

MCP children do not directly hold Desktop/main/service implementations. Current Agent sessions at bootstrap create Node REPL
local IPC brokers:

- Unix uses session-specific Unix domain sockets; Windows uses session-specific named pipes.
- Endpoints use random UUIDs plus independent random tokens; each request validates tokens.
- Wire uses one JSON request/response per line; requests allow only `list` and `execute`.
- Brokers runtime-schema-validate commands then call injected `BrowserControlPort`.
- MCP tool `_meta` explicitly carries `sessionId`, `turnId`, and trace; children derive no identity from cwd/path.
- Socket disconnects or MCP call cancels abort BrowserControlPort requests, continuing existing
  `cancelRequest` links notifying Desktop backends.
- After kernel generation changes, old browser bridges immediately report stale; old async continuations must not borrow new calls'
  session/turn/signal.
- Browser brokers inject only when browser-use plugins enabled and BrowserControlPort available; pure CLI general REPL can still execute JS,
  browser client discovery returning explicit unavailable.

`node_repl` MCP still has shell-equivalent local code execution capabilities; permission systems must treat it as high-risk MCP tools. This round does not
sink browser command action confirmation to relay/main or let MCP children bypass existing URL, download,
file-selection, and backend capability policies.

MCP kernels use protocol-protected `process` facades (`protectProtocolStdio`) intercepting `require/import("node:process")`,
preventing cells directly accessing stdin/stdout/stderr, exit/kill/chdir, avoiding corrupting MCP stdio or closing children. It protects only protocol channels and
host process lifecycles without limiting capabilities: cells can still through `node:child_process`, `node:fs`, `node:net`, or arbitrary local modules do
anything agents can do. `node_repl` is not sandboxes. `js` approval paths differ from Bash: approve by MCP high/system capabilities,
guarded modes perform no dangerous-command matching, allow by YOLO base policies, unconstrained by Bash prefix rules; model-visible copy routing prohibitions limit it to official skill
uses (see `docs/mcp-stateless-node-repl.md` §2).

## 5. Multi-End and Workspace Boundaries

- MCP children are current Agent sessions' execution runtimes, not mobile independent Agent runtimes/local hosts.
- Desktop `desktop-continuous` and mobile `web-remote-replayable` continue sharing existing host attachment and
  BrowserControlPort; this round adds no task events, snapshots, queues, or replay states.
- `workspaceIdentity` / `remoteSessionId` / `clientMode` still injected by ProtocolBrowserControlBroker from session
  records. MCP pipes pass only `sessionId/turnId/trace` without building isolation keys from `workspacePath`.
- MCP server lifecycles belong to current sessions' MCP adapters; session close simultaneously closes children, pipe brokers, and
  browser sessions without putting connection states in relay or Desktop main.
- macOS, Linux use Unix sockets; Windows uses named pipes. Paths generated only by `node:path`, `node:os`, and
  `node:net` without hardcoding POSIX separators.

## 6. Migration and Compatibility

- Delete browser runtime registration of core built-in `js/js_reset/js_add_node_module_dir`; retain underlying
  `NodeReplSession` as MCP servers' reusable execution engines.
- UI node-repl renderers simultaneously recognize old historical tool names and new MCP fully-qualified names; historical sessions not rewritten.
- permission, result budget, image artifact, and response `_meta` use existing MCP tool bridges; necessary
  node-repl-specific budgets configure by exact MCP tool names without reverse-parsing UI text.
- Subagents obtain the same MCP servers only when allowlist/required MCP servers explicitly include `node_repl`; do not start
  ownerless runtimes able to connect Desktop tabs.

## 7. Acceptance Cases

| Case   | Scenario          | Assertions                                                                                                                                                                           |
| ------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NRM-01 | app bootstrap     | MCP status has host `node_repl`, model tool names `mcp__node_repl__js*`, no bare `js*`                                                                                               |
| NRM-02 | MCP tools/list    | Three tools' names and strict schemas correct; `js` model contracts require `code + title`, runtimes still accept old code-only calls                                                |
| NRM-03 | Two `js`          | Top-level bindings persist; different MCP processes/sessions isolated                                                                                                                |
| NRM-04 | `js_reset`        | binding/browser generations cleared, module roots retained                                                                                                                           |
| NRM-05 | add dir           | Absolute paths first true, duplicate false, relative paths rejected                                                                                                                  |
| NRM-06 | output            | write/console/result, BigInt/circular errors, image blocks, `_meta` projection correct                                                                                               |
| NRM-07 | timeout/cancel    | kernel reset, old async continuations and old browser bridges unreusable                                                                                                             |
| NRM-08 | browser bootstrap | Using host `PIXCODE_PLUGIN_ROOT` constructing cross-platform file URLs importing `scripts/browser-client.mjs`, `agent.browsers` available; do not guess paths from Skill directories |
| NRM-09 | browser command   | Pipes validate token/schema/context calling same-session BrowserControlPort                                                                                                          |
| NRM-10 | forged pipe       | Wrong tokens, illegal op/command, wrong sessions all fail closed                                                                                                                     |
| NRM-11 | plugin disabled   | Browser skill/client bridges not injected, host `node_repl` still executes general JS                                                                                                |
| NRM-12 | namespace         | user/plugin same-name servers cannot override host-reserved `node_repl`                                                                                                              |
| NRM-13 | desktop/mobile    | clientMode/workspaceIdentity/remoteSessionId still determined by shared-host session records                                                                                         |
| NRM-14 | packaging         | filesystem seed, SEA, Desktop, production remote, development remote all include servers and browser-client; development hashes cover client scripts                                 |
| NRM-15 | MCP settings      | Under browser-use plugins read-only display `node_repl`, statuses and 3 tools from real `mcp/list`, runtime names without plugin prefixes                                            |

## 8. Implementation Results and Remaining Risks

Completed:

- Host-reserved `node_repl`, real stdio MCP servers, explicit browser-client bootstrap, local authenticated brokers,
  MCP `_meta` passthrough, UI old/new identity, SEA/Desktop/production remote asset collection implemented with automation coverage;
  development remote must reuse the same top-level asset contracts explicitly covering `scripts`.
- MCP Settings pages display `node_repl` through official browser-use plugins' host MCP association metadata without changing host
  identity; filesystem seed and SEA use consistent top-level asset allowlists, Dev caches must include
  `scripts/browser-client.mjs`.
- Browser bootstrap no longer lets models relativize `scripts/browser-client.mjs` to `skills/control-browser`; plugin roots
  provided by `node_repl` MCP children read-only `process.env.PIXCODE_PLUGIN_ROOT`, converted in Skill templates with
  `pathToFileURL(join(...))` to portable ESM import URLs.
- `node_repl` MCP model input schemas reuse `@pixcode/contracts`; new calls force user-readable titles, execution layers continue
  accepting old code-only calls avoiding UI returning to fixed completion copy while retaining historical compatibility.
- Black-box contract verification performed per this specification: PixCode tools/list, strict schemas, empty code,
  module dir first/duplicate results, and illegal-path `-32602` boundaries all match expectations.
- browser-use-plugin typecheck/lint/build/test passed; core, bootstrap, adapter, UI, SEA, Desktop related targeted
  tests passed; Agent workspace full typecheck passed.
- Root `pnpm typecheck` passed; root `pnpm lint` passed (78 current repository pre-existing warnings, 0 errors).
- Real PixCode MCP stdio child smoke passed: tools/list three expected tools, cells obtained `42`, standard
  `await import("node:path")` available, restricted `process.stdout` invisible. Fake BrowserControlPort
  MCP → browser-client → pipe → broker integration links passed.

Current worktrees simultaneously contain Browser Settings development changes unrelated to this feature; their gates recovered passing, but this submission modifies
or stages none of those concurrent files.

Real-device supplementary verification still needed:

- PixCode Dev IAB real navigate + DOM snapshot (this round completed broker integration tests without impersonating real devices with mock results).
- Windows named pipe, mobile Web remote, SSH/WSL/Docker remote workspace regression.
- SEA and Electron three-platform installer launch-level smoke; currently only asset collection and bundle contract automation.
