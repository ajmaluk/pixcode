# CUA: SDK + `node_repl` Migration Spec

## Status

Completed

## Goal

CUA no longer injects into models as 30 independent MCP tools. Models call only unified `node_repl` MCP,
bootstrapping CUA SDKs in each JS Worker, then executing existing CUA contracts through private bridges.

## Model and SDK contracts

Model-visible tool surfaces fix at node_repl's three tools: `js`, `js_add_node_module_dir`, and
`js_reset`. CUA plugin manifests no longer declare MCP servers.

SDK entries are:

```js
const { join } = await import("node:path");
const { pathToFileURL } = await import("node:url");
const computerUseRoot =
  process.env.PIXCODE_CUA_PLUGIN_ROOT ??
  process.env.PIXCODE_PLUGIN_ROOT ??
  process.env.CLAUDE_PLUGIN_ROOT;
const { setupComputerUseRuntime } = await import(
  pathToFileURL(join(computerUseRoot, "scripts", "computer-use-client.mjs")).href
);

await setupComputerUseRuntime({ globals: globalThis });
const app = await agent.computerUse.getApp("Notes");
await app.getAXState();
```

`agent.computerUse` exposes **bound-object APIs** (`getApp` / `getState` / `listApps` /
`requestAccess` / `stop`, plus Target `getAXState` / `click` / `setValue` / `elements` and other
camelCase methods); the original snake_case tools converge into escape hatch
`agent.computerUse.computer.<tool>`, method names frozen by SDK fixed union `COMPUTER_METHOD_NAMES`
(14 existing, sourced from pixcode-cua `src/tools/manifest.ts` `TOOL_NAMES`; `open_application`
and 16 others deleted producer-side, with startup/activation merged into `get_app_state` transparent launches). Parameter schemas match
producer `.strict()` zod verbatim, no longer exposing internal runtime MCP envelopes to
Workers. Private bridges use `{ method, input, context }`, adapting internally to current staging
`ComputerUseRuntime.execute({ toolName, arguments, ... })`, so BrokerClient, Helper,
frame freshness, and action-state semantics remain unified in staging runtimes. SDKs cannot access broker
sockets, tokens, or native modules.

Each `mcp__node_repl__js` call creates fresh Workers, making bootstrap single-cell prerequisite contracts,
not one-time session initialization: every CUA-using cell must first re-import and execute
`setupComputerUseRuntime({ globals: globalThis })`, then call
`agent.computerUse.<method>()` in the same cell. Placing bootstrap in previous calls and actions in later calls is prohibited,
as is relying on previous Workers' `agent`, `runtime`, or import bindings. Bootstrap templates live only in skills and
on-demand documentation, consistent across both; `js` tool descriptions only remind about per-call bootstrap without repeating templates or CUA usage.

Browser Use and Computer Use can coexist in one Worker; both share
`agent.documentation.get`, routing their own document names without overwriting each other's document loaders.
Sharing covers `node_repl` channels, not plugin runtime directories: CUA's `PIXCODE_CUA_PLUGIN_ROOT`
preferentially provides `sharp` and other native closures plus CUA documentation, while Browser Use roots handle only browser
bridges and host servers. Screenshots, zoom, and screenshot-bearing state reads never depend on Browser Use `node_modules`.

### Structured results and Worker output

CUA SDKs expose no producer legacy MCP `content` envelopes to Workers, nor create identical-content
`content[0].text`, `text`, `message` mirrors. Single JSON object text results (e.g.
`list_windows` window tables) normalize into top-level SDK fields; ordinary successful actions return only stable receipt
fields. Non-JSON read results alone retain single `text` fields.

Host structured-result sinks carry only two information kinds:

1. Official CUA images with adjacent `image_ref`, plus `_meta` required to issue that content;
2. App-display `_meta`, action-state, and other sidebands that must not enter model bodies, with `content` required empty then.

Error results may retain producer error `content`. Successful plain-text action/metadata results must not re-enter
tool results through structured sinks, or they splice into two outputs with cell-final `nodeRepl.write(...)`.
`toMcpRunResult` keeps treating structured images as authoritative sources, preventing accidental
`console.log(JSON.stringify(result))` from breaking official CUA `image`/`image_ref` adjacency.
Observation methods (`getAXState` / `getScreenshot` / `getAXStateAndScreenshot` / `getState` /
`listApps`) **display results themselves**, so skills explicitly prohibit passing their return values to `nodeRepl.write(...)`
or `nodeRepl.emitImage(...)`: second rasters in one result violate one-raster rules, removing whole frames and
yielding no images at all. Pass `{ emit: false }` to take values without display. `getApp` only binds without display.

CUA bridge broker credential injection eligibility and official CUA frame authority are two independent sets.
`node_repl` may obtain the former for shared-host CUA runtime access, but only CUA MCP descriptors carrying real plugin authority
obtain the latter; generic node_repl/Browser Use results must not enter exact-raster
validation paths thereby. For CUA SDK results inside shared node_repl, Hosts dynamically enable that protection only when one result simultaneously carries producer-
issued `pixcode.cua/official-frame-integrity-v1`, legal adjacent `image_ref`, and rasters;
Browser Use results in the same server keep ordinary media paths.

## Runtime boundaries

```text
node_repl MCP / shared host
  └─ CuaRuntimePool (isolated by workspaceKey + sessionId + remoteSessionId)
       └─ AccessibilitySession + KillSwitch + InputHoldRegistry
            └─ BrokerClient → signed Computer Use Helper
```

Each `js` call's Worker is short-lived; CUA sessions, frame registries, action-state,
and kill switches are held by shared host runtimes. `js_reset` resets only JS Workers without destroying CUA
runtimes.

All workspace identity uses:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

Remote `/remote` can only attach to existing desktop shared hosts, never creating independent Helpers,
independent Agent runtimes, or relay-side CUA state. Desktops keep `desktop-continuous`, phones keep
`web-remote-replayable`.

## Authorization and errors

Outer `mcp__node_repl__js` performs one high-risk approval only; inner layers reuse Helper/TCC, kill switch,
frame freshness, possibly-sent, and input-hold cleanup. `request_access` can still trigger
system permission flows without adding model-level per-action approvals.

Stale frames, Helper unavailable, permission denial, `possibly_sent`, and attachment loss must all
fail closed with structured results returned. Subagent requests directly return CUA unavailable.

## Post-action observation boundaries

Action tools return only action results by default, without automatically calling `get_app_state` inside actions. After element writes,
shared runtimes still mark old state as needing refresh and reject reusing old `state_id` before refresh completes;
disabling implicit observation therefore never relaxes stale-state safety validation. Every model-generated `node_repl` cell containing one or more UI actions
must explicitly observe once at the end (`app.getAXState()`), with that method displaying results itself —
**never** wrap another `nodeRepl.write(state.text)` layer (see the previous section's output contracts); actions and observations share one outer
tool call, avoiding separate `mcp__node_repl__js` launches. One cell may batch tightly related actions
while observing only once at the end.

Default action results carry no `state_sync_status`; only explicit `return_state="compact"|"full"` requests
attach one post-state with its `state_sync_status`. Ordinary workflows keep
`return_state="none"`, captured once by cell-final explicit `get_app_state`, avoiding per-SDK-action
internal `capture_app` generation and separate node_repl tool calls after operations.

Windows operation indicators and macOS PiP keep consuming shared-host sideband events; for
`mcp__node_repl__js`, sidebands carry only fixed `operationAction` parsed from SDK call names, never
JS source, parameters, or credentials. Browser Use-only `agent.browsers.*` calls never trigger CUA indicators.

> **Superseded (2026-09-14)**: the `operationAction` agreement here relied on extracting action names from model source,
> wholly mismatching after `e2d7a9f2e9` reshaped SDK surfaces and disabling Windows indicators with it. Sidebands now carry only
> boolean fact `computerUse` (anchored on bootstrap statement `setupComputerUseRuntime`). See
> `2026-09-14-windows-cua-indicator-repair-spec.md`. The "no source/parameters/credentials" and
> "Browser Use never triggers indicators" conclusions are unchanged.

### 2026-08-25 Log-driven observation contract hardening

`get_app_state` `structuredContent` is Worker SDKs' sole structured fact source, required throughout

```text
Helper capture_app
  -> CuaRuntime / observation mapper
  -> broker JSON response
  -> node_repl bridge
  -> computer-use-client.mjs
```

Complete, `delta`, and `no_change` observation modes must all return identical AppState fields (at least including
`state_id`, `elements`, `app`, `window`, `text`); incremental modes may compress AX tree text into change summaries
without omitting structured actionable element lists. Because each `js` is a fresh Worker, SDKs cannot rely on previous
Worker memory to recover missing `state_id` or elements.

SDKs receiving `get_app_state` responses without complete AppState must throw stable
`STRUCTURED_STATE_UNAVAILABLE` contract errors (`ComputerUseError.code`) and stop later actions, prohibiting models from
receiving `undefined` and guessing or hardcoding old `state_id` themselves. Observation results emit automatically through SDKs (`{ emit: false }`
disables), with models no longer manually re-feeding AX text.

Non-displaying observations must self-report: `getApp` binding observations, `getScreenshot` (no tree text), and `elements()`
(structured arrays only) all pass `tree_shown_to_model: false`, or producer index-shift ledgers record unseen trees as seen,
degrading validation into current trees comparing against themselves; those paths also clear SDK-side `treeSeen`,
forcing next `getAXState` full trees and preventing models from receiving diffs against undisplayed trees.

Worker views retain only model-needed SDK fields, removing legacy `content`, duplicate `message`, `_meta`,
image base64, and internal frame authorization, avoiding repeated sensitive/large-volume
envelope dumps under `console.log(JSON.stringify(result))`. Skills must fix "explicit observation at action-cell ends writing AX text" as templates, prohibiting action-
result JSON as cell output.

## Migration and history

- Delete CUA standalone MCP servers, old tool projections, aliases, and new execution paths.
- New calls uniformly use generic node_repl renderers; screenshots/structured results keep node_repl image paths.
- Historical transcripts retain read-only old `mcp__computer-use__*` parsing, prohibiting re-registration or execution.

## Acceptance

1. New-session tool lists contain no `mcp__computer-use__*`, with first turns containing only node_repl tool descriptions.
2. Surviving 14 CUA contracts called through SDKs preserve original schemas, state validation, and external oracle coverage;
   deleted tool names must appear in no model-visible documentation (contract tests pin this).
3. Multiple Worker calls on one shared host create no independent CUA MCP processes and no linear runtime memory growth.
4. Browser Use, desktop continuous, phone replayable, subagent isolation, and old transcript replay all pass regression.
