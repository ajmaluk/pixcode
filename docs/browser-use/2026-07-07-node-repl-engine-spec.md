# NodeReplSession engine specification (T1, general infrastructure)

> Status: implemented.
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`.
> Scope: the **persistent JS execution engine** inside the agent process, fully decoupled from browser (usable without browser). This document defines node_repl execution semantics.

## 1. Scope and placement

- File: `apps/pixcode-cli/packages/core/src/repl/node-repl-session.ts` (new).
- A pure engine with no tool definitions (tools are in T2). It can be covered by minimal unit tests (`packages/core/tests/node-repl-session.test.ts`).
- One `NodeReplSession` instance per pixcode session, managed by the T2 handler with `Map<sessionId, NodeReplSession>` (attached to the agent runtime lifecycle).

## 2. Execution semantics

- **Persistent context**: `node:vm`'s `vm.createContext(replGlobals)`. The replGlobals object is the `globalThis` the model sees, held for the session's lifetime.
- **Cross-call state**: `globalThis.x = ...` or properties on `replGlobals` persist across multiple `run()` calls; top-level `let/const/function` do **not** persist across calls (each vm runInContext is an independent script scope — the model hangs persistent state on globalThis).
- **Top-level await**: user code is wrapped as `(async () => { <code> })()`; `vm.runInContext` returns that promise, which is awaited.
- **Dynamic module loading**: the underlying layer still injects `importModule(specifier)` (passing through the host `import()`); since 2026-07-13 the executor rewrites the user code's standard `await import(...)` to that loader based on the AST, so the skill and model contract uniformly use standard `await import(...)` and no private helper is exposed.
- **Module directories**: `addModuleDir(dir)` accumulates into the list; relative specifiers resolve against the registered directories.

## 3. Interface draft

```ts
export interface NodeReplWriteSink {
  write(text: string): void;
}

export interface NodeReplRunResult {
  /** Stringification of the expression/final value (may be undefined). */
  result?: string;
  /** Output collected during this run from nodeRepl.write + console. */
  logs: string;
  /** Structured error when thrown (does not crash the process). */
  error?: { name: string; message: string; stack?: string };
}

export interface NodeReplSessionOptions {
  /** Extra globals injected into the REPL globals (such as the browser execute bridge, the agent object). */
  injectedGlobals?: Record<string, unknown>;
  /** Module resolution base directories (accumulated by js_add_node_module_dir). */
  moduleDirs?: string[];
}

export class NodeReplSession {
  constructor(options?: NodeReplSessionOptions);
  /** Executes a piece of code; signal supports cancellation (timeout/stop). */
  run(code: string, options?: { signal?: AbortSignal }): Promise<NodeReplRunResult>;
  /** Discards and rebuilds the context, clearing all cross-call state. */
  reset(): void;
  /** Appends a module resolution directory. */
  addModuleDir(dir: string): void;
  /** Releases resources. */
  dispose(): void;
}
```

## 4. REPL built-in globals

The vm context serves only to isolate each call's global state; it is not a security sandbox: a cell has the same privileges as the agent and can load arbitrary Node modules.

The REPL globals injected into the vm context: `console` (teed to the sink), `process`, `Buffer`, `URL`, `URLSearchParams`, `TextEncoder`/`TextDecoder`, `setTimeout`/`clearTimeout`/`setInterval`/`clearInterval`/`queueMicrotask`, `structuredClone`, `require` (host createRequire), `nodeRepl: { write }` (the sink), and `injectedGlobals` (including the browser `execute` and the `agent` skeleton). `globalThis` self-references this REPL globals object.

## 5. Output and errors

- **logs**: `nodeRepl.write(...)` and `console.log/info/warn/error` within this run append to the buffer, returned as `logs` when the run ends. Empty means the empty string.
- **result**: if the run's return value (the async IIFE resolve value) is not undefined, it is safely stringified (JSON preferred; circular references/functions degrade to `String()`).
- **error**: a run throw (including rejection) → try/catch capture → structured `{name,message,stack}` return, **never thrown out of the engine** (guaranteeing the agent process does not crash).
- **AbortSignal**: on signal abort, interruption is best-effort (vm has no forced interruption; it relies on convention + timeout; `run` races the signal's abort promise, and after abort returns `error:{name:"AbortError"}`). Note that a vm infinite loop cannot truly be interrupted — mitigated by the T2 tool layer's timeout + documentation constraints; this engine guarantees only that after abort the result is no longer adopted.

## 6. Verification points (T1 unit tests, pure, no browser)

- After `globalThis.x=1`, the next run reads `x===1` (cross-call persistence).
- After `reset()`, `x` disappears.
- Top-level await: `return await Promise.resolve(42)` → result "42".
- `nodeRepl.write("hi")` → logs contains "hi"; `console.log("yo")` → logs contains "yo".
- Throw: `throw new Error("boom")` → error.message "boom", with nothing thrown out.
- Dynamic import: `const m = await import("node:path"); return m.sep` → normal result.
- injectedGlobals: inject `{ping:()=>"pong"}`, run `return ping()` → "pong".
- addModuleDir accumulation and dispose idempotency.
