/**
 * Sandbox security: Isolation contract for the vm.createContext evaluation unit ("The sandbox" in docs/execution-engine.md).
 * By design, these scripts cannot pass facade typecheck (directly touch process/import, etc.), so they bypass the compiler and write them by hand.
 * The lowered function body is directly fed to the harness - the vm contract itself is the object under test, which is a legitimate approach.
 */

import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { InMemoryJournalStore, type RunSettlement } from "@pixcode/dynamic-workflow";
import { CELL_STREAMS_BOOTSTRAP } from "../src/child-cell-streams.js";
import { childMain } from "../src/child-source.js";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { TEST_CWD } from "./helpers.js";

/** Directly feed handwritten lowered body (free identifier only `__host`), return settlement. */
async function runLowered(lowered: string): Promise<RunSettlement> {
  const journal = new InMemoryJournalStore();
  const driver = new AutoDriver(journal);
  return runWorkflowScript({
    cwd: TEST_CWD,
    lowered,
    caps: { maxConcurrency: 4 },
    askSpecs: new Map(),
    validate: () => [],
    makeDriver: (sink) => {
      driver.attach(sink);
      return driver;
    },
    timeoutMs: 15000,
  });
}

/** Convenient: run a sandbox with a direct return expression to retrieve the artifact. */
async function evalInSandbox(expr: string): Promise<unknown> {
  const settlement = await runLowered(`return ${expr};`);
  expect(settlement.status).toBe("completed");
  return (settlement as { status: "completed"; artifact: unknown }).artifact;
}

describe("sandbox security — Node globals are absent", () => {
  it("process / fetch / require / globalThis.process are undefined", async () => {
    expect(await evalInSandbox('typeof process')).toBe("undefined");
    expect(await evalInSandbox('typeof fetch')).toBe("undefined");
    expect(await evalInSandbox('typeof require')).toBe("undefined");
    expect(await evalInSandbox('typeof globalThis.process')).toBe("undefined");
    expect(await evalInSandbox('typeof Buffer')).toBe("undefined");
    expect(await evalInSandbox('typeof global')).toBe("undefined");
  });

  it("ES intrinsics are present (curated globals, not a stripped realm)", async () => {
    expect(await evalInSandbox('typeof JSON')).toBe("object");
    expect(await evalInSandbox('typeof Promise')).toBe("function");
    expect(await evalInSandbox('Array.isArray([1,2])')).toBe(true);
  });
});

describe("sandbox security — dynamic import throws", () => {
  it("import() rejects with ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING", async () => {
    const result = await evalInSandbox(
      '(await (async () => { try { await import("node:fs"); return "NO-THROW"; } catch (e) { return String(e && (e.code || e.name)); } })())',
    );
    expect(result).toContain("ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING");
  });
});

describe("sandbox security — runtime nondeterminism bans (belt)", () => {
  it("Date.now() throws", async () => {
    expect(await evalInSandbox('(() => { try { Date.now(); return "NO"; } catch (e) { return e.message; } })()')).toContain(
      "Date.now()",
    );
  });

  it("argless new Date() throws; new Date(ms) is allowed", async () => {
    expect(await evalInSandbox('(() => { try { new Date(); return "NO"; } catch (e) { return e.message; } })()')).toContain(
      "argless new Date()",
    );
    // Constructs with parameters are still available (only non-argument-free forms are prohibited).
    expect(await evalInSandbox("new Date(0).getTime()")).toBe(0);
  });

  it("Math.random() throws", async () => {
    expect(
      await evalInSandbox('(() => { try { Math.random(); return "NO"; } catch (e) { return e.message; } })()'),
    ).toContain("Math.random()");
  });
});

describe("sandbox security — eval binds to the same curated globals", () => {
  it('eval("process") sees undefined; eval("Date.now()") throws', async () => {
    // Dynamically created code is also bound to the same set of curated globals: proving that isolation does not rely on static rewriting of script text.
    expect(await evalInSandbox('eval("typeof process")')).toBe("undefined");
    expect(await evalInSandbox('(() => { try { eval("Date.now()"); return "NO"; } catch (e) { return "THREW"; } })()')).toBe(
      "THREW",
    );
  });
});

// Cross-realm escape regression (boundary rules of execution-engine.md "The vm cell"). Each one is a real one that was once available
// Escape path: The script gets any function of the outer realm, `.constructor` is the outer Function,
// `Function("return process")()` will get the host process - execute any command with the current user permissions without any approval.
// The assertion should always be written as "the script cannot see the Function of the outer realm" rather than "the process cannot get it" to avoid missing other exits.
describe("sandbox security — realm boundary: no outer-realm function reaches the script", () => {
  /** Determine "whether this value comes from the outer realm" in the cell as a string; `Function` is the context's own. */
  const FOREIGN = "(v) => (typeof v === 'function' || (typeof v === 'object' && v !== null)) && v.constructor !== undefined && v.constructor.constructor !== Function";

  it("the global object does not inherit from the outer realm", async () => {
    // Previously: The sandbox object was the `{}` of the outer realm, and the context global attribute search fell on the outer Object.prototype.
    expect(
      await evalInSandbox(
        '(() => { try { return typeof globalThis.constructor.constructor("return process")(); } catch (e) { return "blocked"; } })()',
      ),
    ).toBe("blocked");
  });

  it("the transport functions are not reachable from the script", async () => {
    // In the past: the host arrow function `__send` was hung on the global as it is, and `__send.constructor` was the outer Function.
    expect(await evalInSandbox("[typeof globalThis.__send, typeof globalThis.__finish]")).toEqual([
      "undefined",
      "undefined",
    ]);
  });

  it("no global and no __host member is an outer-realm value", async () => {
    const foreign = await evalInSandbox(
      `(() => {
        const foreign = ${FOREIGN};
        const hits = [];
        for (const k of Object.getOwnPropertyNames(globalThis)) {
          let v; try { v = globalThis[k]; } catch (e) { continue; }
          if (foreign(v)) hits.push(k);
        }
        for (const k of Object.keys(__host)) if (foreign(__host[k])) hits.push("__host." + k);
        return hits;
      })()`,
    );
    expect(foreign).toEqual([]);
  });

  it("a failing transport call throws a context-native error (non-string payload)", async () => {
    // Once: `${line}` evaluates Symbol in the host function, and throws the TypeError of the outer realm.
    // __emitLine is the cell-side function of the bootstrap package outside the transmission, and the script can directly call it.
    const result = await evalInSandbox(
      `(() => { const foreign = ${FOREIGN}; try { __emitLine(Symbol("x")); return "no-throw"; } catch (e) { return foreign(e) ? "FOREIGN" : "native"; } })()`,
    );
    expect(result).not.toBe("FOREIGN");
  });

  it("the outer realm never calls a function the script swapped in", async () => {
    // In the past: the outer layer pressed `sandbox.__deliver(line)` every time to retrieve and transfer, `this` was the sandbox object of the outer layer; the script was replaced
    // __deliver will get it. Now the outer layer takes away three entries before the script is run, and subsequent global rewrites have no effect.
    const result = await evalInSandbox(
      `await (async () => {
        const foreign = ${FOREIGN};
        const seen = [];
        globalThis.__deliver = function () { seen.push(foreign(this) ? "FOREIGN-this" : "called"); };
        globalThis.__checkStalled = function () { seen.push(foreign(this) ? "FOREIGN-this" : "called"); return false; };
        const paths = await __host.worldRead("world-read#1", "glob", ["*"]);
        return { paths, seen };
      })()`,
    );
    expect(result).toEqual({ paths: [], seen: [] });
  });

  it("the outer realm never calls then() on a cell promise", async () => {
    // Previously: The outer layer called `.then(hostFn, hostFn)` for the promise returned by __execute; the script was rewritten first
    // Promise.prototype.then, you can receive these two host functions.
    const result = await evalInSandbox(
      `await (async () => {
        const foreign = ${FOREIGN};
        const origThen = Promise.prototype.then;
        let leaked = "none";
        Promise.prototype.then = function (a, b) {
          if (foreign(a) || foreign(b)) leaked = "host";
          return origThen.call(this, a, b);
        };
        // The outer .then call (if any) occurs after __execute returns synchronously and before the microtask.
        await null;
        await __host.worldRead("world-read#1", "glob", ["*"]);
        Promise.prototype.then = origThen;
        return leaked;
      })()`,
    );
    expect(result).toBe("none");
  });
});

describe("sandbox security — realm boundary: stack overflow at the transport", () => {
  it("a stack overflow on entry to the transport throws a context-native error", async () => {
    // Previously: The host function was called when the stack was almost full, and a stack overflow RangeError was generated in the outer realm.
    // This directly drives childMain instead of the real child process: the overflow may also fall inside the real stdout pipe stream and write the stream badly.
    // The run ended with interrupted (the script only cheated itself and did not leak anything), and the result was that it could not be read back.
    // This is replaced with the simplest stdout to allow the probe results to be returned stably.
    const lines: string[] = [];
    await childMain({
      vm,
      createInterface,
      stdin: new PassThrough(),
      stdout: {
        write: (chunk: string) => lines.push(chunk),
      },
      streamsBootstrap: CELL_STREAMS_BOOTSTRAP,
      payload: {
        run: { id: "run" },
        maxOldSpaceSizeMb: 256,
        lowered: `
          const foreign = (v) => (typeof v === "function" || (typeof v === "object" && v !== null)) && v.constructor !== undefined && v.constructor.constructor !== Function;
          // Pre-serialization: When the stack is almost full, JSON.stringify itself will overflow first and the transmission entry cannot be detected.
          const line = JSON.stringify({ kind: "event", type: "log", message: "probe" });
          let probes = 0;
          let hits = 0;
          let transportThrows = 0;
          function dive() {
            try { dive(); } catch (e) {
              if (foreign(e)) hits++;
              if (probes >= 64) return;
              probes++;
              try { __emitLine(line); } catch (e2) { transportThrows++; if (foreign(e2)) hits++; }
              // Throw it again and let the previous frame be probed again: every time a frame goes back, the stack margin is a little more, and there will always be an overflow that falls on the transmission entry.
              throw e;
            }
          }
          dive();
          return { probes, hits, transportThrows };`,
      },
    });
    const complete = JSON.parse(lines.at(-1) ?? "null") as { kind: string; ok: boolean; value: unknown };
    expect(complete).toMatchObject({ kind: "complete", ok: true });
    const value = complete.value as { probes: number; hits: number; transportThrows: number };
    expect(value.probes).toBe(64);
    // At least one overflow actually fell on the transmission, otherwise this test proves nothing.
    expect(value.transportThrows).toBeGreaterThan(0);
    expect(value.hits).toBe(0);
  });
});
