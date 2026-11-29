/**
 * Sandbox process logic. **One implementation, one entry file, two startup methods**:
 *   - {@link renderChildEntry} renders {@link childMain} via `toString()` together with the payload.
 *     Self-contained ESM, harness written to `<cwd>/.pixcode/workflow-runs/<runId>.mjs` (child-entry-file.ts);
 *   - Ordinary Node: `node --max-old-space-size=N <entry>`, the entry file starts automatically when it finds that it is the process entry;
 *   - SEA single-file binary: CLI's hidden subcommand `__pixcode-dwf-child <entry>` `import()` imports this file and calls
 *     The `start(deps)` it exports is injected into vm/readline/stdio of the CLI process (the SEA main program does not interpret the Node CLI
 *     flag, `--eval` path is blocked).
 *
 * The Windows command line limit is 32,767 characters.
 * `--eval CHILD_SOURCE -- <base64url payload>` will put the entire lowered script on the command line. The script
 * `spawn ENAMETOOLONG` once it gets past about 18 KB, and every slightly longer run on Windows won't start.
 *
 * structure:
 *   - The outer realm ({@link childMain} itself) is ordinary Node code: it holds stdio, readline, vm and is responsible for transmission.
 *   - The evaluation unit is an **independent realm** created by `vm.createContext(...)`: only containing ES intrinsics + injected `__host`.
 *     The bare vm context naturally does not have `process`/`require`/`Buffer`/`fetch`, nor does it have a timer; we only add `__host`
 *     with runtime bans. channel/future and stall detection (docs/dynamic-workflow/authoring.md "Streams")
 *     Both are implemented in the cell: the former is a pure promise mechanism, and the latter is established because there is no other wake-up source in the cell.
 *
 * Cross-realm convergence (anti-prototype leakage/prototype pollution): everything touched by the script (Promise, JSON parsed
 * host result, Error) are all constructed within **context**; only strings cross the boundary between the outer layer and context: outbound travel via `__send`,
 * Inbound travel via `__deliver` (the string is a raw value, without realm ownership). Therefore `Array.isArray`/`instanceof`/
 * The prototype chain is all context-native from the script perspective and never incorporates the intrinsics of the outer realm.
 *
 * This convergence is also the boundary to prevent vm escape: as long as the script touches a function or object of the outer realm, it can
 * `.constructor.constructor("return process")()` Gets the host process. For specific rules, see {@link childMain}
 * According to the comments in the sandbox construction, the regression tests are in the "realm boundary" groups of tests/security.test.ts.
 *
 * Dynamic import: runFn compiled with `vm.runInContext` (Script, no importModuleDynamically callback provided),
 * `import()` throws `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING` during runtime. `eval`/`Function` are bound to the same set
 * context global.
 *
 * ⚠ This file is a **handwritten image** of the protocol.ts line protocol: childMain in the entry file runs as an embedded string and cannot be imported
 * protocol.ts. Changing either location must synchronize the other location. Therefore {@link childMain} only allows import **type** (compile time erasure),
 * Runtime package dependencies are never introduced; the only value of this module, import (the boot string of child-cell-streams.ts), is only
 * {@link renderChildEntry} reads and embeds the entry file, and childMain itself gets it through deps.
 */

import { CELL_STREAMS_BOOTSTRAP } from "./child-cell-streams.js";
import type { ChildPayload } from "./protocol.js";

/** The entire surface of `node:vm` used by {@link childMain} (as narrow as just two functions - this is the vm contract of the child process). */
export interface ChildVmModule {
  createContext(sandbox: object, options?: { name?: string }): object;
  runInContext(code: string, sandbox: object, options?: { filename?: string }): unknown;
}

/** The `readline.Interface` surface used by {@link childMain}. */
export interface ChildReadlineInterface {
  on(event: "line", listener: (line: string) => void): unknown;
  close(): void;
}

/**
 * Host capabilities injected into {@link childMain}. **The two startup methods each provide real implementation**: The entry file starts from
 * `node:vm` / `node:readline` / `process` is fetched, the SEA subcommand is fetched from the CLI process.
 */
export interface ChildMainDeps {
  vm: ChildVmModule;
  createInterface(options: { input: NodeJS.ReadableStream }): ChildReadlineInterface;
  /** The source of the inbound response (parent process stdin pipe). Holding it also keeps the event loop alive. */
  stdin: NodeJS.ReadableStream;
  /** Where to go for outbound NDJSON; {@link childMain} pads the newlines yourself. */
  stdout: { write(chunk: string): unknown };
  /**
   * The payload of this run ({@link import("./protocol.js").ChildPayload}). The entry file treats it as JSON
   * Literals are embedded and passed in as is - no argv, no base64.
   */
  payload: ChildPayload;
  /**
   * The second boot script of cell: channel/future and stagnation detection (child-cell-streams.ts
   * {@link import("./child-cell-streams.js").CELL_STREAMS_BOOTSTRAP}). Same way as payload——
   * The entry file embeds it as a string literal and passes `start` in as it is - because the self-contained constraint of childMain does not allow it
   * Referencing a module-scoped binding, leaving it in this file would violate the single-file line limit. It comes after BOOTSTRAP,
   * The lowered body was previously run in the same context, and the context global created by BOOTSTRAP using `var` was used to read and write.
   */
  streamsBootstrap: string;
}

/**
 * The **only** exit for sandbox processes. The returned promise is fulfilled after the script execution terminates (complete is emitted, stdin is closed).
 *
 * Why it must be awaitable: The SEA subcommand runs in the CLI process, and the CLI entry will hang for 1s after `run()` returns.
 * Exit watchdog (`scheduleCliExitWatchdog` in shutdown.ts). If the child process logic is just "install readline"
 * "Return synchronously", watchdog will force the entire child process to exit when the run just starts. This promise is not needed when the entry file is started.
 * (The event loop naturally exits when it is empty), but the two entries share the same implementation, so childMain gives a unified termination signal.
 *
 * ⚠ Self-contained constraints (loadability, not style). {@link renderChildEntry} relies on `childMain.toString()` to convert this function
 * When **source code** is embedded, the function body must be a program that can be established independently. Two rules:
 *   1. Only reference Node globals such as parameters, language intrinsics and `Buffer`, and **never reference any bindings in the module scope**
 *      (constants, auxiliary functions, import). The sandbox bootstrap is therefore inline in the function body, rather than module-level constants.
 *   2. **Inner functions are not allowed to have names** - For reasons and pitfalls encountered, see the comment in the function body (esbuild's
 *      `minify + keepNames` will apply the module-scoped `__name` helper to them).
 * Both constraints need to be verified in real packaging/compression form. This type of regression cannot be caught by source code testing alone.
 */
export function childMain(deps: ChildMainDeps): Promise<void> {
  /**
   * Bootstrap script that runs within the vm context (pure JS, no backtick/${} for safe inlining).
   * Define `__host` (Boundary A shims), `__deliver` (consume inbound response), `__execute` (run lowered fn),
   * and impose runtime bans (Date.now / argless new Date() / Math.random) - belt; compile-time diagnostics are suspenders.
   */
  const BOOTSTRAP = String.raw`
"use strict";

// ——Transmission (the only exit across realms)——
// The two host functions __send / __finish placed globally by the outer realm must be closed and closed before any other code is run.
// Delete globally. Reason: As long as the script gets an outer function, fn.constructor is the Function of the outer realm.
// Function("return process")() gets the host process (VM escapes, executes arbitrary commands with zero approval).
// The wrapping layer also swallows everything thrown by the host function: host exceptions also belong to the outer realm (for example, entering the host function when the stack is almost full
// overflowed RangeError), its .constructor.constructor is also the outer Function. Only strings are out of bounds.
var __emitLine;
var __finishExecution;
(function (send, finish) {
  __emitLine = function (line) {
    try {
      send(line);
    } catch (hostError) {
      throw new Error("workflow transport failed");
    }
  };
  __finishExecution = function () {
    try {
      finish();
    } catch (hostError) {}
  };
})(__send, __finish);
delete globalThis.__send;
delete globalThis.__finish;

var __nextLocal = 0;
var __nextReq = 0;
var __pending = new Map();
// The blank space that has been completed in this world: site id → body text. When the same station is reached again (loop), it will be evaluated directly without crossing the line.
var __fills = new Map();

function __emit(obj) {
  __emitLine(JSON.stringify(obj));
}

function __createActor(siteId, name, persona) {
  // Synchronously create the child-local handle and forget about create-actor; the parent process completes the mapping according to stdio FIFO before subsequent ask.
  var localId = "local#" + (++__nextLocal);
  __emit({ kind: "create-actor", localId: localId, siteId: siteId, name: name, persona: persona });
  return localId;
}

function __ask(siteId, actor, instructions) {
  var id = "r" + (++__nextReq);
  return new Promise(function (resolve, reject) {
    __pending.set(id, { resolve: resolve, reject: reject });
    __emit({ kind: "request", id: id, type: "ask", siteId: siteId, actor: actor, instructions: instructions });
  });
}

function __worldRead(siteId, op, args) {
  // args is a lowering packaged positional parameter group; this shim is transparently transmitted as it is, without looking at the op or verifying the arity (owned by the driver).
  var id = "r" + (++__nextReq);
  return new Promise(function (resolve, reject) {
    __pending.set(id, { resolve: resolve, reject: reject });
    __emit({ kind: "request", id: id, type: "world-read", siteId: siteId, op: op, args: args });
  });
}

function __evaluateFill(evaluate, code) {
  // evaluate is lowering issued at the site (__src) => eval(__src): eval directly, closing the author's code
  // For all the bindings at that point (including __host), find the function (async () => { ... }); adjust it, and the result will be the blank value.
  // A new evaluate is created every time it is reached, so the blank space in the loop can see each round's own binding. Evaluation failed (syntax error) with body
  // Rejections appear on this promise and fall on the site, so the script can catch it.
  return Promise.resolve().then(function () {
    return evaluate(code)();
  });
}

function __hole(siteId, name, prompt, evaluate, body) {
  // Completed (the body is in the script): adjust the body directly without crossing the line. Synchronous throws are converted into rejections, the same as future.
  if (body !== undefined) {
    try {
      return Promise.resolve(body());
    } catch (e) {
      return Promise.reject(e);
    }
  }
  var remembered = __fills.get(siteId);
  if (remembered !== undefined) return __evaluateFill(evaluate, remembered);
  var id = "r" + (++__nextReq);
  return new Promise(function (resolve, reject) {
    __pending.set(id, { resolve: resolve, reject: reject });
    __emit({ kind: "request", id: id, type: "hole", siteId: siteId, name: name, prompt: prompt });
  }).then(function (answer) {
    __fills.set(siteId, answer.code);
    return __evaluateFill(evaluate, answer.code);
  });
}

function __log(message) {
  __emit({ kind: "event", type: "log", message: String(message) });
}

function __enterPhase(name) {
  // Stage mark: No site, no journal, only let the engine send one event - so go through the event channel with the log.
  __emit({ kind: "event", type: "phase-entered", name: String(name) });
}

function __publishArtifact(siteId, op, args) {
  // The content artifact is an effect: the script awaits it and can catch its rejection, so go with ask / world-read
  // request/response. args is lowering packed positional parameters ([id, path|content, opts]), which are passed through as they are.
  var id = "r" + (++__nextReq);
  return new Promise(function (resolve, reject) {
    __pending.set(id, { resolve: resolve, reject: reject });
    __emit({ kind: "request", id: id, type: "publish-artifact", siteId: siteId, artifactOp: op, args: args });
  });
}

function __declareArtifact(siteId, op, args) {
  // The preset product is a statement: void is returned synchronously, there is nothing to wait for, so the event channel is used. It shares the same clause with report
  // FIFO - A tagged report must arrive at the parent process later than its declaration, and order is guaranteed by this.
  __emit({ kind: "event", type: "declare-artifact", siteId: siteId, op: op, args: args });
}

function __report(siteId, item, artifactId) {
  // Fire and forget: the script never awaits it, so goes through the event channel instead of request/response. Parent process by siteId ×
  // ordinal falls into a line of journal, so the **arrival order** of this message is load-bearing (stdio FIFO guarantees it).
  // If there is a loop in item, the JSON.stringify here will throw an error - at the call point of report(), the script will either catch
  // Or let run fail. Both are better than silently emitting a complete item; the parent process has the same guardrails.
  // In the absence of artifactId, JSON.stringify directly discards the key, so there is "no tag" online.
  __emit({ kind: "event", type: "report", siteId: siteId, item: item, artifactId: artifactId });
}

// ——Run actual parameters (args of Boundary A)——
// Like the budget, it is constructed using JSON.parse within the context, so the script gets the context-native object.
// The outer realm's intrinsics are not incorporated at all (cross-realm convergence constraints at the top of this document).
// ⚠ Object.freeze is a **shallow** freeze: nested objects are not frozen, and scripts can still modify args.foo.bar. v1 accept this
// Boundary - it blocks "hand-sliding reassignment of args", not a safety boundary (the actual parameters are originally given by the caller).
var __args = Object.freeze(JSON.parse(__argsJson));
// The run identity (the run global of the facade) is the same construct: JSON.parse within the context, shallow freezing (itself flat).
var __run = Object.freeze(JSON.parse(__runJson));

globalThis.__host = {
  args: __args,
  run: __run,
  createActor: __createActor,
  ask: __ask,
  worldRead: __worldRead,
  publishArtifact: __publishArtifact,
  declareArtifact: __declareArtifact,
  report: __report,
  log: __log,
  enterPhase: __enterPhase,
  hole: __hole,
};

// ——Inbound response consumption (called by the outer realm as a line string)——
globalThis.__deliver = function (line) {
  var msg = JSON.parse(line);
  if (msg.kind !== "response") return;
  var waiter = __pending.get(msg.id);
  if (!waiter) return;
  __pending.delete(msg.id);
  if (msg.ok) {
    waiter.resolve(msg.value);
    return;
  }
  // Reject out-of-bounds context-native Error and bring code/violations/finalText for script try/catch structured processing.
  var e = msg.error || {};
  var err = new Error(e.message || "workflow host error");
  if (e.name) err.name = e.name;
  if (e.code !== undefined) err.code = e.code;
  if (e.violations !== undefined) err.violations = e.violations;
  if (e.finalText !== undefined) err.finalText = e.finalText;
  waiter.reject(err);
};

// run Whether complete has been issued. Stall detection (__checkStalled in deps.streamsBootstrap) also reads and writes it.
var __settled = false;

function __complete(ok, payload) {
  // Idempotent: After the stall detection has ended the run with error-complete, the script (theoretically) will not send a second message after it is completed.
  if (__settled) return;
  __settled = true;
  if (ok) {
    __emit({ kind: "complete", ok: true, value: payload });
    return;
  }
  var wire;
  if (payload instanceof Error) {
    wire = {
      name: payload.name,
      message: payload.message,
      stack: payload.stack,
      code: payload.code,
      violations: payload.violations,
      finalText: payload.finalText,
    };
  } else {
    wire = { name: "Error", message: String(payload) };
  }
  __emit({ kind: "complete", ok: false, error: wire });
}

// The outer realm calls it to run the script, and finally notifies the outer layer (off stdin) via __finishExecution. The outer layer is not returned here.
// Promise call then: The script can rewrite Promise.prototype.then to receive the callback passed in from the outer layer (another escape path).
// Therefore, this function must swallow everything by itself and go to __finishExecution unconditionally.
globalThis.__execute = async function (runFn) {
  try {
    try {
      var value = await runFn(globalThis.__host);
      __complete(true, value);
    } catch (e) {
      __complete(false, e);
    }
  } catch (completeError) {
    // __complete will only be thrown when the script changes the intrinsics of the cell; run still needs to be completed, and the parent process will
    // "Exiting without completion" treats it as interrupted.
  }
  __finishExecution();
};

// —— Runtime bans (belt; compile diagnostics are suspenders): Date.now / argless new Date() / Math.random ——
var __NativeDate = Date;
class __WorkflowDate extends __NativeDate {
  constructor() {
    if (arguments.length === 0) throw new Error("argless new Date() is disabled in workflows");
    super(...arguments);
  }
  static now() {
    throw new Error("Date.now() is disabled in workflows");
  }
  static parse(value) {
    return __NativeDate.parse(value);
  }
  static UTC() {
    return __NativeDate.UTC.apply(__NativeDate, arguments);
  }
}
globalThis.Date = __WorkflowDate;
Math.random = function () {
  throw new Error("Math.random() is disabled in workflows");
};
`;

  // ⚠ The second self-contained constraint (see the comment above the function) is easier to ignore than "don't import": **Inner functions must not have names**.
  // Root cause (I actually stepped on it before writing this test): CLI's desktop-agent is built with `minify + keepNames`,
  // Under that combination esbuild will**Able to deduce names**The inner function (variable declaration `const send = …`, function declaration,
  // Object literal attribute) is rewritten as `__name(fn, "send")`, and `__name` is a helper injected in the module scope.
  // Once it appears in the text of `toString()`, the embedded subprocess program will raise ReferenceError——**Only in compressed
  // Release product is defective**, the source code test is all green. member assignment(`sandbox.__send = …`) and the anonymous function with the actual parameter position will not be overwritten,
  // Therefore, these two forms will be used below. During verification, you need to run the actual packaged and compressed product.

  const payload = deps.payload;

  // Independent realm: the bare context only has ES intrinsics, injecting two transfer functions __send / __finish + actual parameter JSON.
  // Absent arguments (inline run, old journal lines) are encoded as "{}": `args` is always defined as a script-side invariant,
  // This side of the sandbox is where it's set up.
  //
  // Crossing realm boundaries (execution-engine.md "The vm cell"). Each of the following corresponds to a measured available vm escape——
  // The script gets any function or object of the outer realm, `.constructor.constructor` is the outer Function,
  // `Function("return process")()` is the host process:
  //   1. The sandbox object must be a null prototype. The outer `{}` will cause the context global property lookup to fall to the outer layer.
  //      On Object.prototype, `globalThis.constructor.constructor` is directly the outer Function.
  //   2. __send / __finish collect the first sentence of BOOTSTRAP into the closure and delete the global; they only receive strings and never force transfer
  //      For other values ​​(`${symbol}` will throw the TypeError of the outer realm here), the cell side wraps and swallows all host exceptions.
  //   3. The three entries (__deliver / __execute / __checkStalled) are taken away before the script is run, and then adjusted naked: when the current transfer is performed
  //      The script can replace them, and `sandbox.__deliver(line)` will also pass the outer sandbox object as `this`.
  //   4. Do not call then on the cell's promise: the script can rewrite Promise.prototype.then to receive the outer callback. ending changed to
  //      cell calls __finish notification.
  const sandbox = Object.create(null) as {
    __send: (line: unknown) => void;
    __finish: () => void;
    __argsJson: string;
    __runJson: string;
    __deliver: (line: string) => void;
    __execute: (runFn: unknown) => Promise<void>;
    __checkStalled: () => boolean;
  };
  sandbox.__argsJson = JSON.stringify(payload.args ?? {});
  sandbox.__runJson = JSON.stringify(payload.run);
  sandbox.__send = (line) => {
    if (typeof line === "string") deps.stdout.write(line + "\n");
  };
  // When the script execution ends (complete has been issued), the cell calls __finish: close stdin and cash out the return value of childMain.
  let settleExecution: (() => void) | undefined;
  const execution = new Promise<void>((resolve) => {
    settleExecution = resolve;
  });
  sandbox.__finish = () => {
    reader.close();
    settleExecution?.();
  };
  deps.vm.createContext(sandbox, { name: "workflow-sandbox" });
  deps.vm.runInContext(BOOTSTRAP, sandbox, { filename: "workflow-bootstrap.js" });
  deps.vm.runInContext(deps.streamsBootstrap, sandbox, { filename: "workflow-streams.js" });
  // Booting is complete and the script has not yet been compiled: the three entries taken at this moment are bootstrap's own functions (see item 3 above).
  const deliver = sandbox.__deliver;
  const execute = sandbox.__execute;
  const checkStalled = sandbox.__checkStalled;

  // Compile lowered function body (context-native async fn; its await generates context Promise, import() without callback will throw an error).
  let runFn: unknown;
  try {
    runFn = deps.vm.runInContext(`(async (__host) => {\n${payload.lowered}\n})`, sandbox, {
      filename: "workflow-script.js",
    });
  } catch (error) {
    // Lowered body compilation fails: terminate directly after sending error-complete. Deliberately **not** call process.exit - written to the pipeline
    // stdout is asynchronous, and exiting immediately will truncate the complete message just issued (the parent process will only see "exited without completing" instead.
    // Throw away SyntaxError details). At this time, there is no reader in the event loop, and the child process will exit naturally after flushing.
    const err = error as { name?: string; message?: string; stack?: string } | undefined;
    deps.stdout.write(
      `${JSON.stringify({
        kind: "complete",
        ok: false,
        error: {
          name: err?.name ?? "SyntaxError",
          message: err?.message ?? String(error),
          stack: err?.stack,
        },
      })}\n`,
    );
    return Promise.resolve();
  }

  // stdin keeps the event loop alive; each line is fed to the context's deliver.
  const reader = deps.createInterface({ input: deps.stdin });
  // Stall detection (execution-engine.md "The vm cell"): After each response is delivered and the script starts,
  // Each cell is asked once on **setImmediate** "Is there anything else to do?" setImmediate all microtasks scheduled in this round
  // After that - every continuation that can be triggered by response has been run - and there are no timers and I/O in the cell, so
  // "No Zaifei request and unfinished" is established at this moment and will always be established. When hit, the cell has sent error-complete; here only
  // Collect the reader (execute will never reach __finish, the finalization must be done through this path). setImmediate is Node global,
  // Both startup paths (entry file self-start/SEA subcommand) are in Node, complying with the self-contained constraints of this function.
  // ⚠ Directly inline the two places setImmediate rather than taking a commission `const scheduleStallCheck = …`: one that can deduce the name
  // The inner function will be minify + keepNames with the `__name` helper of the module scope (see the comment above the function),
  // tests/child-source-bundled.test.ts caught this one.
  reader.on("line", (line: string) => {
    if (!line.trim()) return;
    deliver(line);
    setImmediate(() => {
      if (checkStalled()) reader.close();
    });
  });

  // Run the script; the returned cell promise is deliberately discarded (see item 4 above), and the final step is __finish. Process loops with idle events
  // Exit naturally (the parent process will also be killed after receiving complete).
  void execute(runFn);
  setImmediate(() => {
    if (checkStalled()) reader.close();
  });
  return execution;
}

/** In the entry file name, all runId characters outside the safe character set will be replaced by `_` (the file name and the header comment share the same sanitization). */
function safeRunId(runId: string): string {
  return runId.replace(/[^A-Za-z0-9._-]/g, "_");
}

/**
 * Rendering sandbox entry file: a self-contained ESM, harness writes it to disk and starts it as `node <entry>`.
 *
 * Content: payload as JSON literal (the output of `JSON.stringify` is a legal JS expression), via `toString()`
 * Embedded {@link childMain}, exported `start(deps)`, and two pieces of top-level logic:
 *   - Heap upper limit best-effort: The default path is taken into effect by the true flag `--max-old-space-size`; SEA cannot be passed from re-exec
 *     Flag, only `v8.setFlagsFromString` is used when `execArgv` does not have it (the effect is not guaranteed, it is the same as the atomic command side);
 *   - Autostart judgment: `realpath(argv[1])` is the same path as this file (`node <entry>`) with process
 *     vm/readline/stdio starts automatically; it is judged as false by the SEA subcommand `import()`, and is called `start` by the subcommand.
 *     Compare realpath instead of bare path: macOS's tmpdir via `/var → /private/var` symlink,
 *     `import.meta.url` is the real path after parsing. Naked comparison will cause the child process to silently not start.
 *
 * The only interpolation is between the source text of childMain and the payload JSON. It's not a problem for childMain to bring its own template literal - interpolation is
 * **Run-time string concatenation**, the embedded text will not be parsed again; the real risk lies in the self-contained constraints of childMain
 * that side (see its notes). The generated top-level code deliberately does not use template literals to avoid fighting with the outer `${}`.
 */
export function renderChildEntry(payload: ChildPayload, meta: { runId: string }): string {
  const runId = safeRunId(meta.runId);
  return `// pixcode dynamic workflow run ${runId}
// Generated by @pixcode/dynamic-workflow-runtime before every launch; safe to delete once the run has settled.
import { realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import vm from "node:vm";

export const payload = ${JSON.stringify(payload)};

// The second boot script of the cell (channel / future / stagnation detection) is also embedded in literals as the payload.
export const streamsBootstrap = ${JSON.stringify(CELL_STREAMS_BOOTSTRAP)};

const main = ${childMain.toString()};

export const start = (deps) => main({ ...deps, payload, streamsBootstrap });

if (
  typeof payload.maxOldSpaceSizeMb === "number" &&
  Number.isFinite(payload.maxOldSpaceSizeMb) &&
  payload.maxOldSpaceSizeMb > 0 &&
  !process.execArgv.some((arg) => arg.startsWith("--max-old-space-size"))
) {
  try {
    setFlagsFromString("--max-old-space-size=" + Math.trunc(payload.maxOldSpaceSizeMb));
  } catch {
    // best-effort: V8 may no longer pay attention to flags that have been consumed during the startup period, and failure shall not affect the run.
  }
}

let isProcessEntry = false;
try {
  isProcessEntry =
    process.argv[1] !== undefined &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
} catch {
  isProcessEntry = false;
}
if (isProcessEntry) {
  void start({ vm, createInterface, stdin: process.stdin, stdout: process.stdout });
}
`;
}
