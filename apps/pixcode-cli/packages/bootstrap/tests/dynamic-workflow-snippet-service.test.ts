/**
 * dwf snippet service (execution surface of EvalWorkflowSnippet). See docs/dynamic-workflow/authoring.md.
 *
 * These use cases go through the **real sandbox** (runWorkflowScript spawns a node child process, the e2e precedent of the runtime package),
 * But world read falls on the memory fs pile - the object under test is the orchestration of the service layer: scratch facade compilation,
 * Diagnostic paths, settlement mapping, logs capture, timeouts, product caps. The connection with the real file system is provided by
 * workflow-driver-world-read-args.test.ts overrides runtime e2e.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ExecutionPort, FileSystemPort, TraceContext } from "@pixcode/contracts";
import { NodeExecutionAdapter } from "@pixcode/adapters/exec";
import { WORLD_RUN_LITERAL_CODE } from "@pixcode/dynamic-workflow";
import { createDynamicWorkflowSnippetService } from "../src/app/dynamic-workflow-snippet-service.js";
/**
 * Independent run cwd: harness writes the entry file to `<cwd>/.pixcode/workflow-runs/<runId>.mjs` and retains it.
 * Using process.cwd() will leave the archive in the package directory and let parallel test files overwrite each other's entry files with the same name.
 */
const TEST_CWD: string = mkdtempSync(join(tmpdir(), "dwf-bootstrap-test-cwd-"));

/** Minimalist memory fs port (in the shape of workflow-driver-world-read-args.test.ts stub). */
function stubFileSystemPort(glob: string[], read: string, globHangs: boolean): FileSystemPort {
  const unsupported = (name: string) => () => {
    throw new Error(`stubFileSystemPort.${name} must not be touched`);
  };
  return {
    async searchFiles(request: { path: string; pattern: string }) {
      // Never-answered world read: The only legal form of keeping a snippet "alive but with nothing to do" is a flying host request
      // (The same applies to the HANG of the runtime package tests/failures.test.ts); a naked promise that will never be fulfilled will be stopped by the cell on the spot.
      if (globHangs) await new Promise<never>(() => {});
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

function unsupportedExecutionPort(): ExecutionPort {
  return {
    run: () => {
      throw new Error("this case must not touch ExecutionPort (git.* world-read)");
    },
  };
}

const trace: TraceContext = {
  traceId: "trace-snippet-test",
  spanId: "span-1",
  sessionId: "sess_test",
} as TraceContext;

function makeService(options?: { glob?: string[]; read?: string; globHangs?: boolean }) {
  return createDynamicWorkflowSnippetService({
    fileSystemPort: stubFileSystemPort(
      options?.glob ?? [],
      options?.read ?? "",
      options?.globHangs ?? false,
    ),
    executionPort: unsupportedExecutionPort(),
    availableParallelism: () => 4,
  });
}

function request(code: string, timeoutMs = 30_000) {
  return { code, cwd: TEST_CWD, timeoutMs, trace };
}

describe("dynamic workflow snippet service", () => {
  it("returns diagnostics for agent() without executing anything", async () => {
    const service = makeService();
    const result = await service.evalSnippet(request(`return await agent("a").ask("x");`));
    expect(result.kind).toBe("diagnostics");
    if (result.kind !== "diagnostics") return;
    expect(result.diagnostics[0]?.message).toContain("Cannot find name 'agent'");
  });

  it("runs a world-read + pure-logic snippet and returns the artifact", async () => {
    const service = makeService({ glob: ["b.ts", "a.ts", "a.test.ts"] });
    const result = await service.evalSnippet(
      request(
        `const paths = await files.glob("**/*.ts");\n` +
          `log(\`saw \${paths.length}\`);\n` +
          `return paths.filter((p) => p.endsWith(".test.ts"));`,
      ),
    );
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") return;
    // Facade normalization: workspace relative + lexicographic order (the nail of the glob accident is on the driver side, where the end-to-end shape is asserted).
    expect(result.artifact).toEqual(["a.test.ts"]);
    expect(result.logs).toEqual(["saw 3"]);
    expect(result.logsTruncated).toBe(false);
  });

  it("returns completed without artifact when the snippet has no return", async () => {
    const service = makeService();
    const result = await service.evalSnippet(request(`log("side quest only");`));
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") return;
    expect("artifact" in result).toBe(false);
    expect(result.logs).toEqual(["side quest only"]);
  });

  it("maps a script throw to a structured failure with the sandbox message", async () => {
    const service = makeService();
    const result = await service.evalSnippet(request(`throw new Error("boom from snippet");`));
    expect(result.kind).toBe("failed");
    if (result.kind !== "failed") return;
    expect(result.error.code).toBe("DriverError");
    expect(result.error.message).toContain("boom from snippet");
  });

  it("kills the sandbox on wall-clock timeout and fails structurally", async () => {
    // Hanging on a world read that never responds: the request is flying, the cell will not be judged to be stalled, and only the wall clock can end it.
    const service = makeService({ globHangs: true });
    const result = await service.evalSnippet(request(`await files.glob("**");`, 1_000));
    expect(result.kind).toBe("failed");
    if (result.kind !== "failed") return;
    // The wall clock timeout is a host-side fault: engine settlement stopped(interrupted) (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
    // Decision 12); snippet does not have resume semantics, it is still a structured failure for the caller, and the code reveals Interrupted.
    expect(result.error.code).toBe("Interrupted");
    expect(result.error.message).toContain("1000ms");
  }, 20_000);

  it("fails a stalled snippet at once instead of waiting for the wall clock", async () => {
    // A promise that is never fulfilled without a request on the fly is stuck (execution-engine.md "The vm cell" stuck detection):
    // The cell ends the run with ScriptStalled, and snippet immediately gets the structured failure instead of waiting for a 30s timeout.
    const service = makeService();
    const result = await service.evalSnippet(request(`await new Promise(() => {});`, 30_000));
    expect(result.kind).toBe("failed");
    if (result.kind !== "failed") return;
    expect(result.error.code).toBe("DriverError");
    expect(result.error.message).toContain("Stalled");
  }, 10_000);

  it("rejects an oversized return value with ArtifactTooLarge", async () => {
    const service = makeService();
    const result = await service.evalSnippet(
      // 300KB string product: exceeds 256KB serialization limit.
      request(`return "x".repeat(300 * 1024);`),
    );
    expect(result.kind).toBe("failed");
    if (result.kind !== "failed") return;
    expect(result.error.code).toBe("ArtifactTooLarge");
    expect(result.error.message).toContain("262144");
  });

  it("caps captured logs and marks truncation", async () => {
    const service = makeService();
    const result = await service.evalSnippet(
      request(`for (let i = 0; i < 120; i++) log("line " + i);`),
    );
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") return;
    expect(result.logs.length).toBe(100);
    expect(result.logsTruncated).toBe(true);
  });

  it("surfaces world-read cap rejections as catchable inside the snippet", async () => {
    // 2001 files exceed the 2000 upper limit of files.glob: service does not truncate, script catch to structured rejection.
    const service = makeService({ glob: Array.from({ length: 2001 }, (_, i) => `f${i}.ts`) });
    const result = await service.evalSnippet(
      request(
        `try {\n  await files.glob("**");\n  return "no-cap";\n} catch (error) {\n` +
          `  return (error as { code?: string }).code ?? "caught";\n}`,
      ),
    );
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") return;
    expect(result.artifact).toBe("WorldReadCapExceeded");
  });
});

describe("dynamic workflow snippet service — world.run", () => {
  const outputRoot = mkdtempSync(join(tmpdir(), "dwf-snippet-world-run-"));
  afterAll(() => rmSync(outputRoot, { force: true, recursive: true }));

  function makeWorldRunService() {
    return createDynamicWorkflowSnippetService({
      fileSystemPort: stubFileSystemPort([], ""),
      // Real execution port: The e2e meaning of world.run is "the same driver faces real commands".
      executionPort: new NodeExecutionAdapter({
        outputRootDir: outputRoot,
        processEnv: process.env as Record<string, string>,
      }) as unknown as ExecutionPort,
      availableParallelism: () => 4,
    });
  }

  it("runs a real command and hands the nonzero exit code back to script logic", async () => {
    const service = makeWorldRunService();
    const result = await service.evalSnippet(
      request(
        `const r = await world.run("node", ["-e", "console.log('hi'); process.exit(3)"]);\n` +
          `return { code: r.exitCode, out: r.stdout.trim() };`,
        30_000,
      ),
    );
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") return;
    // A non-zero exit value: the gating logic branches within the script, without exception control flow.
    expect(result.artifact).toEqual({ code: 3, out: "hi" });
  }, 30_000);

  it("rejects a non-literal cmd with the positioned world.run diagnostic", async () => {
    const service = makeWorldRunService();
    const result = await service.evalSnippet(
      request(`const cmd = "node";\nawait world.run(cmd, []);`),
    );
    expect(result.kind).toBe("diagnostics");
    if (result.kind !== "diagnostics") return;
    expect(result.diagnostics[0]?.code).toBe(WORLD_RUN_LITERAL_CODE);
    expect(result.diagnostics[0]?.line).toBe(2);
  });
});
