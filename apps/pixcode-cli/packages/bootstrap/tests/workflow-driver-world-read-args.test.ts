/**
 * world-read actual parameter verification (driver side). See "World reads" in docs/execution-engine.md
 * with "Boundary B: the driver port".
 *
 * Boundary A's `worldRead(siteId, op, args)` brings the **position actual parameter group**: lowering is packaged as it is, without looking at the op.
 * The element number is not looked at, so the question of "how many actual parameters each op needs and what type" is only on the driver side.
 * (spec's "Driver owns arity and validation"). Here the port is adjusted directly without script: the type signature of facade is in
 * Abnormal calls are blocked during the compilation period, and what this line of defense needs to guard against are wiring errors outside the compilation period - line protocols, lowering,
 * Or you forgot to connect it in the driver when adding the op in the next step.
 *
 * Why separate it into a file and not merge it into workflow-driver.test.ts: The use case is imported by helpers at runtime.
 * `@pixcode/core` (real AgentRuntime). This file only touches the driver port itself (it only has
 * type import) and therefore does not depend on anything on the model side.
 */

import { describe, expect, it } from "vitest";
import type { ExecutionPort, FileSystemPort } from "@pixcode/contracts";
import { InMemoryJournalStore, type WorkflowReportSink } from "@pixcode/dynamic-workflow";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";

/** Minimalist memory fs port: only implements the two methods used by world-read, and the rest will fail if they are touched. */
function stubFileSystemPort(glob: string[], read: string): FileSystemPort {
  const unsupported = (name: string) => () => {
    throw new Error(`stubFileSystemPort.${name} must not be touched by world-read`);
  };
  return {
    async searchFiles(request: { path: string; pattern: string }) {
      return {
        path: request.path,
        pattern: request.pattern,
        durationMs: 0,
        files: glob,
        numFiles: glob.length,
        truncated: false,
      };
    },
    async readTextFile(request: { path: string }) {
      return {
        path: request.path,
        content: read,
        encoding: "utf-8",
        bytesRead: read.length,
        sizeBytes: read.length,
        truncated: false,
      };
    },
    createDirectory: unsupported("createDirectory"),
    stat: unsupported("stat"),
    readBinaryFile: unsupported("readBinaryFile"),
    readTextFileRange: unsupported("readTextFileRange"),
    writeTextFile: unsupported("writeTextFile"),
    removeFile: unsupported("removeFile"),
    listDirectory: unsupported("listDirectory"),
    searchText: unsupported("searchText"),
  } as unknown as FileSystemPort;
}

/**
 * The ExecutionPort placeholder in the use case where the child process is not used for world reading: fails when it is touched.
 *
 * executionPort in deps is **required** (see the field comments of workflow-driver.ts: optional will give a silent
 * Downgraded running path), so this cannot be omitted; and a throwable placeholder is better than an empty implementation - it makes "this use case actually ran"
 * A git" becomes an explicit failure rather than an ignored empty result.
 */
function unsupportedExecutionPort(): ExecutionPort {
  return {
    run: () => {
      throw new Error("this case must not touch ExecutionPort (git.* world-read)");
    },
  };
}

/** Report upward to sink: actual parameter verification does not go through the engine. If any callback is touched, it means the connection is wrong. */
function noopSink(): WorkflowReportSink {
  const unexpected = (name: string) => (): never => {
    throw new Error(`noopSink.${name} must not be touched`);
  };
  return {
    askSubmitAttempted: unexpected("askSubmitAttempted"),
    askTurnEnded: unexpected("askTurnEnded"),
    askProgress: unexpected("askProgress"),
    askStats: unexpected("askStats"),
    askFailed: unexpected("askFailed"),
  };
}

function makeDriver() {
  return createAgentRuntimeWorkflowDriver({
    journal: new InMemoryJournalStore(),
    emit: () => undefined,
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: stubFileSystemPort(["a.ts"], "body"),
    escalationRegistry: createWorkflowEscalationRegistry(),
    cwd: process.cwd(),
    runId: "run",
    runtimeFactory: () => {
      throw new Error("argument validation must not create an actor runtime");
    },
  })(noopSink());
}

describe("driver world-read argument validation", () => {
  it("passes well-formed positional args through to the fs port", async () => {
    await expect(makeDriver().executeWorldRead("glob", ["src/**"])).resolves.toEqual(["a.ts"]);
    await expect(makeDriver().executeWorldRead("read", ["a.ts"])).resolves.toBe("body");
  });

  it("rejects a missing argument with a structured DriverError (never a coerced path)", async () => {
    // `String(args[0])` will turn undefined into the path "undefined" and then read the file and report ENOENT
    // It doesn't point to the real error - so it must be a structured rejection that names the op and argument names.
    await expect(makeDriver().executeWorldRead("read", [])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(makeDriver().executeWorldRead("read", [])).rejects.toThrow(/read/);
    await expect(makeDriver().executeWorldRead("read", [])).rejects.toThrow(/path/);
  });

  it("rejects a wrong-typed argument", async () => {
    await expect(makeDriver().executeWorldRead("glob", [42])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(makeDriver().executeWorldRead("glob", [undefined])).rejects.toMatchObject({
      code: "DriverError",
    });
    await expect(makeDriver().executeWorldRead("glob", [["src/**"]])).rejects.toMatchObject({
      code: "DriverError",
    });
  });

  it("rejects extra arguments (only a wiring fault can produce them)", async () => {
    // The facade's `glob(pattern: string)` rejects redundant arguments at compile time, so multiple parameters appear at runtime.
    // It means something is wrong with the lowering/line protocol; silently ignoring is hiding a localizable bug as a semantically ambiguous read.
    await expect(makeDriver().executeWorldRead("glob", ["src/**", "extra"])).rejects.toMatchObject({
      code: "DriverError",
    });
  });

  it("rejects rather than throwing synchronously (so the node settles as failed)", async () => {
    // Synchronous errors will pass through engine.worldRead - the engine does `.then(...)` after accessing the journal.
    // This will leave a node running forever. executeWorldRead therefore must be async.
    const driver = makeDriver();
    let promise: Promise<unknown> | undefined;
    let threwSynchronously = false;
    try {
      promise = driver.executeWorldRead("glob", []);
    } catch {
      threwSynchronously = true;
    }
    expect(threwSynchronously).toBe(false);
    await expect(promise).rejects.toMatchObject({ code: "DriverError" });
  });
});
