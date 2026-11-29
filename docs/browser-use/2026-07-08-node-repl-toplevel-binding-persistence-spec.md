# node_repl top-level bindings persisting across calls (route B, A-ready seam) design

Date: 2026-07-08 Status: implemented (route B, commit 9c5472724 T1 / ae5742031 T2 / 69336b1b1 T3; core tests pass. The document status header previously lagged; corrected here)

## 1. Background and goals

A real-device trace (sess_91161ac5) reproduced: the model writes `const tab = await agent.browsers.open(...)`, and the next `js` call referencing `tab` → `ReferenceError: tab is not defined`. Root cause: to support top-level await, `NodeReplSession.run` wraps code in `(async () => { ... })()`, so top-level `const/let/var/function` are captured by the IIFE's local scope and never land in the persistent vm context; only `globalThis.x =` survives across calls.

The complete way to make top-level bindings persist across calls (route A below) is: **meriyah.parseModule parses → instrument top-level declarations → `vm.SourceTextModule` runs in a persistent `vm.createContext` (native ESM TLA, needs `--experimental-vm-modules`) → harvest bindings from `module.namespace`**.

Goal: let the model write `const tab = ...` and reuse it across `js` calls (eliminating such not-defined errors). Adopt **route B (no `--experimental-vm-modules` flag)**: keep the async-IIFE for TLA, but use a parser to instrument top-level declarations into "copy to the persistent context". At the same time leave the seam ready so that if the flag can be added later, upgrading to **route A (SourceTextModule)** is low-cost.

Why A is not chosen for the first release: `vm.SourceTextModule` strongly depends on `--experimental-vm-modules`, and the packaged PixCode agent runs through `ELECTRON_RUN_AS_NODE`, where adding the flag is unverified; B needs zero flags, is low-risk, and is the stable landing point if A proves infeasible.

## 2. Route B mechanism

For each `js` code snippet:

1. **Parse**: `meriyah` (ESTree; `ecmaVersion:"latest"`, `allowAwaitOutsideFunction:true`, `allowReturnOutsideFunction:true`) parses the original code into an AST. Parse failure → fall back to "wrap the original in an async-IIFE and execute" (keeping existing behavior; instrumentation never crashes it).
2. **Collect top-level binding names**: traverse `ast.body`, collecting binding names from `VariableDeclaration`/`FunctionDeclaration`/`ClassDeclaration`, including **destructuring** (ObjectPattern/ArrayPattern/RestElement/AssignmentPattern). (This phase does not handle `for`/`for-of` init/left — those declarations are loop-local by nature and the model rarely needs to reuse them across calls; phase A can complete them.)
3. **Instrument**: after each top-level declaration statement, inject `globalThis.<name> = <name>;` (copying the just-declared binding to the persistent context). Assign name by name in a collision-resistant way.
4. **Wrap and execute**: `(async () => {\n<instrumented code>\n})()`, `runInContext` in the persistent context (unchanged from today). In the next call, bare `tab` resolves through the scope chain to `globalThis.tab`, achieving persistence.

### Semantic notes (differences from route A, acceptable)

- Route A (SourceTextModule) preserves true `const` TDZ and "cross-call redeclaration errors"; in B, a same-name `const` in a new call's IIFE is a new local that **shadows** the same-name globalThis without erroring (more lenient). Harmless for model use; phase A naturally gains the stricter semantics.
- Only top-level declarations persist; block/function-internal declarations do not (as expected).

## 3. A-ready seam (key: B→A swaps only the executor, no rewrite)

Add `packages/core/src/repl/instrument.ts`, pure functions, independently unit-testable:

- `parseReplCode(code): { ast } | { parseError }` — encapsulates meriyah.parseModule (swapping the parser implementation touches only here).
- `collectTopLevelBindingNames(ast): string[]` — traverses top-level declarations + destructuring to collect binding names. **A reuses it directly**.
- `instrumentForContextPersistence(code, ast): string` — route B's rewrite (injects globalThis assignments). A writes a separate `instrumentForModuleHarvest` reusing `collectTopLevelBindingNames`.

`NodeReplSession` hides "execute+persist" behind an internal strategy:

- `interface ReplExecutor { run(code, context, signal?): Promise<{ result?, error? }> }`
- B implements `IifeContextExecutor`: instrument → async-IIFE → runInContext.
- A will later implement `SourceTextModuleExecutor`: instrument (harvest version) → SourceTextModule.evaluate → harvest the namespace.
- `NodeReplSession.run()` only calls `this.executor.run(...)`; switching the executor switches the route, and the main body is untouched.

## 4. Dependencies

- Add `meriyah` to `apps/pixcode-cli/packages/core` (zero dependencies, ESTree-compatible, bundled with tsup).

## 5. Implementation tasks (TDD)

- **T1**: the three pure functions in `instrument.ts` + unit tests: `collectTopLevelBindingNames` covers `const a`, `let a,b`, `var`, destructuring `const {x,y}=o` / `const [p,[q]]=arr` / rest, `function f(){}`, `class C{}`; ignores block/function-internal declarations. `instrumentForContextPersistence` asserts injections such as `globalThis.a=a`; the parse-failure path.
- **T2**: the `ReplExecutor` interface + `IifeContextExecutor`; `NodeReplSession.run` switches to the executor. Unit tests (existing node-repl-session tests + new ones): `const tab=1` (call1) → next `tab` (call2) reads 1; destructuring persists; top-level await still works; block-internal `const` does not persist; parse-failure fallback still runs; reset clears.
- **T3**: documentation rollback — `documentation()` and the `js` tool description return to demonstrating `const tab = await agent.browsers.open(url)` (usable across calls), removing the transitional "use globalThis" note (once B lands, const already persists).

## 6. Affected files

- Add `apps/pixcode-cli/packages/core/src/repl/instrument.ts` + tests
- Modify `apps/pixcode-cli/packages/core/src/repl/node-repl-session.ts` (executor seam + run goes through instrument)
- Modify `apps/pixcode-cli/packages/core/src/browser-client/facade.ts` (documentation rolls back to the const demonstration)
- Modify `apps/pixcode-cli/packages/core/src/tool/handlers/node-repl.ts` (js description rollback)
- `apps/pixcode-cli/packages/core/package.json` (add meriyah)
