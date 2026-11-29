# node_repl Three-Tool Specification (T2, Historical Implementation)

> 2026-07-13: this spec records the old core built-in route, superseded by
> `docs/browser-use/2026-07-13-node-repl-mcp-runtime-spec.md`. The current official browser-use plugin exposes `mcp__node_repl__js*` through a real
> `node_repl` MCP server; old handlers remain only as compatibility code and are no longer enabled by the plugin.

> Status: implemented.
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`; depends on T1 `NodeReplSession`.
> Scope: wrap the `NodeReplSession` engine as three agent built-in tools (`js`/`js_reset`/`js_add_node_module_dir`). Generic infrastructure, decoupled from browser.

## 1. Tools (Built-In, No mcp\_\_ Prefix)

| Tool name                | Input              | Output                         | Semantics                                      |
| ------------------------ | ------------------ | ------------------------------ | ---------------------------------------------- |
| `js`                     | `{ code: string }` | `{ result?, logs, error? }`    | Execute code in that session's persistent REPL |
| `js_reset`               | `{}`               | `{ ok: true }`                 | Rebuild context, clear cross-call state        |
| `js_add_node_module_dir` | `{ dir: string }`  | `{ ok: true, dirs: string[] }` | Append module resolution directories           |

## 2. Three-Part Landing Points

- **contracts** `apps/pixcode-cli/packages/contracts/src/tools/node-repl.ts` (new):
  - `JsInputSchema`/`JsOutputSchema`, `JsResetInputSchema`/`...Output`, `JsAddModuleDirInputSchema`/`...Output` (zod), each with `toToolJsonSchema()` JsonSchema.
  - Add `export * from "./node-repl.js"` in `contracts/src/tools/index.ts`.
- **core handler** `apps/pixcode-cli/packages/core/src/tool/handlers/node-repl.ts` (new):
  - Module-level `const sessions = new Map<SessionId, NodeReplSession>()` (persistent across tool calls, key=`context.sessionId`).
  - `getSession(ctx)`: if absent, `new NodeReplSession({ injectedGlobals })` (T2 stage injectedGlobals empty; T6 injects browser execute + agent).
  - Three `ToolEntry` exports: `jsToolEntry`/`jsResetToolEntry`/`jsAddModuleDirToolEntry`.
  - `js` handler: `session.run(code, { signal: ctx.abortSignal })` → returns `{result,logs,error}`; large logs go through `resultBudget` artifacts (per CLAUDE.md large-result disk landing).
  - Session lifecycle: temporarily resident with Map (P0 sufficient); later can dispose on session close (handled by T9 lifecycle tasks).
- **Registration** `handlers/index.ts`: add three entries to `builtInTools`; add `includeNodeRepl?: boolean` to `RegisterBuiltInToolsOptions`, registering only when that switch is on (Desktop on, pure CLI as needed).

## 3. ToolEntry Key Fields

- `metadata`: `readOnly:false`, `destructive:false`, `concurrentSafe:false` (shared context must serialize), `sideEffectScope:"system"`, `riskLevel:"high"`, `needsApproval:true`, `timeoutMs` (js default 60s, js_reset/add_dir short).
- `permission`: `permission:"node_repl"`, `riskLevel:"high"`, `sideEffectScope:"system"`, `needsApproval:true`, `patternSources:["code"]` (js). Reason: vm has the same authority as bash and can run arbitrary JS.
- `timeout`/`cancellation`: reuse default policies; js handlers pass `ctx.abortSignal` through to `run`.
- `formatModelContent`: organize `{result,logs,error}` into model-readable text (error first, logs next, result last).

## 4. Safety and Errors

- `run()` inside handlers already returns structured errors without throwing; handlers wrap another try/catch fallback for session-acquisition failures.
- Large output: logs exceeding thresholds go through artifacts (`resultBudget` strategy:"artifact"), returning only previews + references.
- Concurrency: `concurrentSafe:false` makes runtimes serialize same-session js calls (shared vm contexts cannot run concurrently).

## 5. Verification Points (T2 Unit Tests `packages/core/tests/node-repl-tools.test.ts`)

- After `js` executes `globalThis.x=1`, another `js` reads it (same sessionId reuses sessions).
- Different sessionId isolation (separate sessions).
- State clears after `js_reset`.
- `js_add_node_module_dir` accumulates and echoes dirs.
- js throws → output contains structured error without throwing.
- Large logs → go through artifact previews (if artifactStore test stubs exist).
- Schema: JsInputSchema parse/reject; JsonSchema generation non-empty.
- Registration: when `includeNodeRepl` is on, three tools are in registry; when off, they are not.

## 6. Chat-Area Display Specification

### 6.1 Change Summary and Clarification Record

| Field               | Conclusion                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User-visible goals  | Ordinary users see only "what is being done, whether it is complete, and what result was obtained", without exposing tool implementation names or raw protocol structures |
| Summary titles      | Newly initiated `js` must provide `input.title`, UI displays it verbatim first; only old records missing titles display fallback copy by state                            |
| Operation icons     | Browser operation cards use Lucide `square-mouse-pointer`, expressing web pointing and clicking semantics                                                                 |
| Result hierarchy    | After expanding tools, results display first; executed code and error stacks go into secondary "View execution details"                                                   |
| Result cleanup      | Dedicated cards remove `=> ` completion-value markers from projected text; underlying results, persisted content, and model communication remain unchanged                |
| Result presentation | Retain inner "Result" titles and result-area borders; remove outermost cards wrapping results, images, and execution details; copy and wrap operations remain             |
| Detail entries      | "View execution details" defaults to weak prompt text colors, changing to primary text colors on hover; all states retain transparent backgrounds                         |
| Code cleanup        | Execution content removes blank lines at input beginnings while retaining first valid lines' own indentation                                                              |
| Raw data            | Raw JSON such as `toolId`, `toolName`, `kind`, and `raw` does not display in ordinary chat areas, retained only for developer debugging entries                           |
| Auxiliary tools     | `js_reset` displays "Reset operation environment", `js_add_node_module_dir` displays "Configure runtime directory", success does not display `{ ok: true }`               |
| User confirmation   | 2026-07-13: users confirmed interfaces must not emit technical terms such as `js` or `javascript`, and confirmed the above user-friendly plan                             |

`input.title` is user-visible product copy. Tool contracts must require models to describe this operation's goals in current user languages without using implementation names as titles. Dynamic titles remain verbatim without UI guessing or translation; runtimes continue compatibility with old calls missing titles, and UI provides localized fallback only for old records.

### 6.2 Domain and State Boundaries

| Domain                   | Decision                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| UI renderer              | Add dedicated display and output normalization; do not reuse generic fallback Parameters / Result / raw JSON                       |
| Tool identity            | Three tools belong to the same display family, routed by exact tool names without fuzzy guessing by title/kind                     |
| Agent runtime / protocol | Do not modify execution, permissions, result budgets, events, or schemas; continue consuming existing input/output/raw             |
| Desktop / Web / mobile   | Share `packages/ui` renderer; narrow screens arrange vertically without Desktop-specific interaction                               |
| Continuous / replayable  | Change only final UI projections without changing `desktop-continuous` and `web-remote-replayable` delivery and recovery semantics |
| Theme / locale           | Use only semantic tokens; add Chinese-English copy, dynamic `input.title` retains original text                                    |

State authority remains tool calls' `status/input/output/raw`. UI may normalize the same results from provider-projected strings, `{ type: "text", value }`, or `rawOutput` structures, but must not write parsing results back to session/store or change tool states based on UI copy.

### 6.3 Candidate Combinations and Pruning

| Case ID   | Preconditions                                               | Display results                                                                                                          | State    |
| --------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------- |
| NRP-UI-01 | `js` running, user-friendly title exists                    | Summaries display title + "Processing"; tool implementation names do not display                                         | accepted |
| NRP-UI-02 | `js` completed, text results                                | Summaries display title + "Completed"; after expansion results first, code in secondary details                          | accepted |
| NRP-UI-03 | `js` completed, no title, no output                         | Summaries display "Operation completed"; expanded results display "No displayable results"                               | accepted |
| NRP-UI-04 | `js` failed, structured error/stack                         | Summaries display "Operation failed"; readable causes enter results, code and stack enter secondary details              | accepted |
| NRP-UI-05 | `js` results exceed budgets and persist                     | Display cleaned previews, result sizes, and "View complete results"; do not display `<persisted-output>` wrappers        | accepted |
| NRP-UI-06 | `js_reset` completed                                        | Display "Operation environment reset" without expanding success JSON                                                     | accepted |
| NRP-UI-07 | `js_add_node_module_dir` completed                          | Display "Runtime directory configured" and target directories without expanding success JSON                             | accepted |
| NRP-UI-08 | Desktop or phone, light/dark themes, Chinese-English locale | Reuse the same vertical layouts and semantic tokens, static copy changes with locale                                     | accepted |
| NRP-UI-09 | Browser operation tool summaries                            | Use Lucide `square-mouse-pointer`, other tool icons unaffected                                                           | accepted |
| NRP-UI-10 | Newly initiated `js` calls                                  | Tool contracts require user-readable `title`; streaming and completed states both display that title first               | accepted |
| NRP-UI-11 | Projected completion-value text starts with `=> `           | User results display only body text without technical markers; other tools and underlying results unaffected             | accepted |
| NRP-UI-12 | Expand ordinary text results                                | Display "Result" titles, body text, and operation buttons, retaining result-area borders; do not display outermost cards | accepted |
| NRP-UI-13 | Hover "View execution details"                              | Text changes from weak prompt colors to primary text colors without background colors                                    | accepted |
| NRP-UI-14 | Execution content starts with one or more blank lines       | Remove blank lines when displaying while retaining first valid lines' indentation                                        | accepted |

The following combinations prune by invariants: provider/model does not change display semantics, retaining only one structured and one text-projection representative; workspace identity does not participate in display determination; continuous/replayable does not change final tool-call cards, each responsible only for existing event delivery; runtime reset/add-dir success payloads have no additional user information and therefore do not display raw objects.

### 6.4 Verification Evidence

- Identity unit tests: all three exact tool names enter dedicated families, other unknown tools still take fallback.
- Parser unit tests: cover title/code, code-leading blank lines, string output, completion-value marker cleanup, text wrappers, structured logs/result/error, and persisted large-result envelopes.
- Renderer unit tests: cover dedicated routing, user-friendly summaries, result areas retaining titles and inner borders without outer cards, transparent detail entries, secondary execution details, reset/add-dir, and ordinary views not showing Parameters, Result, raw JSON, or tool implementation names.
- This change adds no conversation E2E: Desktop and phones share the same renderer, first proving responsive DOM contracts with component tests; if end-specific differences or replay-recovery-specific states are introduced later, add catalog/matrix and formal E2E.
