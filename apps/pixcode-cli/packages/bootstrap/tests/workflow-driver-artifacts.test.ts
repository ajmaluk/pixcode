/**
 * Driver-side execution of user-side products (docs/dynamic-workflow/authoring.md "Publishing content" + Tests table
 * driver line). According to the shape of workflow-driver-world-run.test.ts: only touch the driver port itself, without script,
 * Without going through the engine - the type signature of the facade, the compile-time literal rules of id and the version number derivation are all upstream. What is being prevented here is
 * Wiring errors outside the compilation period, and the mapping contract of "one release → one drop record / one naming rejection".
 *
 * ⚠ Terminology: The artifacts in this file always refer to **user interface products** (the bytes delivered by the script to the user), not internal to the engine
 * That artifact (the top-level return value, shown to the model). See spec's Glossary.
 *
 * The file system uses the **real** temporary directory + NodeFileSystemAdapter: two things to prove on this side (the soft link is based on the real path
 * Cross-border detection, cap+1 detection) are properties of the real file system, and cannot be proven using a fake port. store is fake——
 * Its placement behavior does not belong to this slice. This slice is only responsible for the "written parameters".
 */

import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileSystemError } from "@pixcode/contracts";
import type {
  ExecutionPort,
  FileSystemPort,
  SessionId,
  ToolArtifactStorePort,
  ToolArtifactWriteResult,
  ToolBinaryArtifactWriteRequest,
} from "@pixcode/contracts";
import { createNodeFileSystemAdapter } from "@pixcode/adapters/fs";
import {
  ARTIFACT_CAPS,
  InMemoryJournalStore,
  WorkflowError,
  type ArtifactPublishRequest,
  type WorkflowDriver,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";

const SESSION_ID = "sess_parent" as SessionId;

/** Execution port that fails when touched: Product release should not start the process. */
function unsupportedExecutionPort(): ExecutionPort {
  return new Proxy({} as ExecutionPort, {
    get(_target, name) {
      return () => {
        throw new Error(`executionPort.${String(name)} must not be touched by artifact publishing`);
      };
    },
  });
}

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

interface RecordedWrite {
  kind: "text" | "binary";
  sessionId: string;
  toolCallId: string;
  toolName: string;
  retention: string | undefined;
  contentType: string;
  extension: string | undefined;
  byteLength: number;
  text?: string;
}

/** Record the fake store for writing parameters. `binary: false` creates a store written only in text (for capability detection). */
function fakeArtifactStore(options?: { binary?: boolean; failWith?: Error }): {
  store: ToolArtifactStorePort;
  writes: RecordedWrite[];
} {
  const writes: RecordedWrite[] = [];
  const receipt = (index: number, bytes: number, contentType: string): ToolArtifactWriteResult => ({
    id: `artifact-${index}`,
    uri: `pixcode-artifact://${SESSION_ID}/artifact-${index}`,
    path: `/store/${SESSION_ID}/artifact-${index}`,
    bytes,
    contentType,
    createdAt: new Date("2026-09-04T00:00:00.000Z"),
  });
  const store: ToolArtifactStorePort = {
    writeToolResultArtifact: async (request) => {
      if (options?.failWith) throw options.failWith;
      const byteLength = Buffer.byteLength(request.content, "utf8");
      writes.push({
        kind: "text",
        sessionId: request.sessionId,
        toolCallId: String(request.toolCallId),
        toolName: request.toolName,
        retention: request.retention,
        contentType: request.contentType ?? "",
        extension: undefined,
        byteLength,
        text: request.content,
      });
      return receipt(writes.length, byteLength, request.contentType ?? "text/plain");
    },
    readToolResultArtifact: async () => {
      throw new Error("readToolResultArtifact must not be touched by this case");
    },
  };
  if (options?.binary !== false) {
    store.writeToolResultBinaryArtifact = async (request: ToolBinaryArtifactWriteRequest) => {
      if (options?.failWith) throw options.failWith;
      writes.push({
        kind: "binary",
        sessionId: request.sessionId,
        toolCallId: String(request.toolCallId),
        toolName: request.toolName,
        retention: request.retention,
        contentType: request.contentType,
        extension: request.extension,
        byteLength: request.content.byteLength,
      });
      return receipt(writes.length, request.content.byteLength, request.contentType);
    };
  }
  return { store, writes };
}

function makeDriver(input: {
  cwd: string;
  fileSystemPort?: FileSystemPort;
  artifactStore?: ToolArtifactStorePort;
  parentSessionId?: SessionId;
}): WorkflowDriver {
  return createAgentRuntimeWorkflowDriver({
    journal: new InMemoryJournalStore(),
    emit: () => undefined,
    fileSystemPort: input.fileSystemPort ?? createNodeFileSystemAdapter(),
    executionPort: unsupportedExecutionPort(),
    escalationRegistry: createWorkflowEscalationRegistry(),
    cwd: input.cwd,
    runId: "run-1",
    ...(input.artifactStore === undefined ? {} : { artifactStore: input.artifactStore }),
    ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
    runtimeFactory: () => {
      throw new Error("runtimeFactory must not be touched by artifact publishing");
    },
  })(noopSink());
}

function fileRequest(overrides: Partial<ArtifactPublishRequest> = {}): ArtifactPublishRequest {
  return {
    runId: "run-1",
    siteId: "artifact#1",
    ordinal: 1,
    op: "file",
    id: "report",
    version: 1,
    path: "out/report.pdf",
    ...overrides,
  };
}

function markdownRequest(overrides: Partial<ArtifactPublishRequest> = {}): ArtifactPublishRequest {
  return {
    runId: "run-1",
    siteId: "artifact#2",
    ordinal: 1,
    op: "markdown",
    id: "summary",
    version: 1,
    content: "# Conclusion\n\nIt works.",
    ...overrides,
  };
}

/** Assert that a release is rejected with a certain structured code, and return the error to the caller for message assertion. */
async function rejection(promise: Promise<unknown>, code: string): Promise<WorkflowError> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught, "publishing should have been rejected").toBeInstanceOf(WorkflowError);
  const error = caught as WorkflowError;
  expect(error.code).toBe(code);
  return error;
}

/** The workspace shared by this package: the real temporary directory, including an out-of-bounds target for the soft link use case to point to. */
let workspace: string;
let outside: string;

beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-dwf-artifact-"));
  workspace = join(root, "workspace");
  outside = join(root, "outside");
  await mkdir(join(workspace, "out"), { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, "secret.txt"), "TOP SECRET", "utf8");
  await writeFile(join(workspace, "out", "report.pdf"), "%PDF-1.7\n…", "utf8");
});

afterAll(async () => {
  await rm(join(workspace, ".."), { recursive: true, force: true });
});

describe("workflow driver — product release (artifact.file)", () => {
  it("Write the bytes into the store and hand over a complete storage record", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });
    const before = Date.now();

    const record = await driver.executeArtifactPublish!(
      fileRequest({
        version: 3,
        opts: { title: "regression report", description: "this round's performance regression" },
      }),
    );

    expect(record).toMatchObject({
      id: "report",
      kind: "file",
      version: 3,
      title: "regression report",
      description: "this round's performance regression",
      contentType: "application/pdf",
      bytes: Buffer.byteLength("%PDF-1.7\n…", "utf8"),
      uri: `pixcode-artifact://${SESSION_ID}/artifact-1`,
      sourcePath: "out/report.pdf",
    });
    // publishedAt is filled in by the driver (the engine has no clock) and must be the time during this call.
    expect(record.publishedAt ?? 0).toBeGreaterThanOrEqual(before);
    expect(record.publishedAt ?? 0).toBeLessThanOrEqual(Date.now());
    expect(writes).toHaveLength(1);
  });

  it("Write store according to the four parameters of spec (retention / toolName / toolCallId / sessionId)", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await driver.executeArtifactPublish!(
      fileRequest({ runId: "run-42", siteId: "artifact#7", ordinal: 5 }),
    );

    expect(writes[0]).toMatchObject({
      kind: "binary",
      sessionId: SESSION_ID,
      // Each version has one byte, and (run, site, serial number) uniquely identifies a release.
      toolCallId: "run-42:artifact#7@5",
      toolName: "CreateWorkflow",
      // The product must survive the session (the hub reads the run history across sessions).
      retention: "project",
      contentType: "application/pdf",
      // The extension is handed over together with the bytes: when the store reads back, the type is pushed back according to the file name of the disk.
      extension: "pdf",
    });
  });

  it("The dots and segments of the workspace relative path are normalized and the subdirectory source is retained.", async () => {
    await mkdir(join(workspace, "a", "b"), { recursive: true });
    await writeFile(join(workspace, "a", "b", "note.txt"), "hi", "utf8");
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(
      fileRequest({ path: "./a/b/../b/note.txt" }),
    );

    expect(record.sourcePath).toBe("a/b/note.txt");
    expect(record.contentType).toBe("text/plain");
  });

  it("Relative path outside workspace rejected by ArtifactPathOutsideWorkspace", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const error = await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "../outside/secret.txt" })),
      "ArtifactPathOutsideWorkspace",
    );
    expect(error.message).toContain("../outside/secret.txt");
    expect(writes).toHaveLength(0);
  });

  it("Absolute paths are also treated as out-of-bounds (there is no displayable source outside the workspace)", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: join(outside, "secret.txt") })),
      "ArtifactPathOutsideWorkspace",
    );
  });

  it("Soft links in the workspace that point to the outside are judged to be out of bounds based on the parsed real path.", async () => {
    // This is the boundary between publishing and world reading: files.read only does lexical checking, while publishing copies bytes into a persistent
    // The store is placed in front of the user, so the soft link must be blocked.
    const link = join(workspace, "leak.txt");
    await rm(link, { force: true });
    await symlink(join(outside, "secret.txt"), link);
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "leak.txt" })),
      "ArtifactPathOutsideWorkspace",
    );
    expect(writes).toHaveLength(0);
  });

  it("Soft links within the workspace can be released as usual (the criterion is the landing point of the real path, not whether it is a soft link)", async () => {
    const link = join(workspace, "alias.pdf");
    await rm(link, { force: true });
    await symlink(join(workspace, "out", "report.pdf"), link);
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(fileRequest({ path: "alias.pdf" }));
    expect(record.sourcePath).toBe("alias.pdf");
    expect(record.contentType).toBe("application/pdf");
  });

  it("The path does not exist / the directories pointed to are ArtifactSourceMissing", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const missing = await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "out/nope.pdf" })),
      "ArtifactSourceMissing",
    );
    expect(missing.message).toContain("out/nope.pdf");
    await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "out" })),
      "ArtifactSourceMissing",
    );
  });

  it("Files exceeding the 20 MiB limit are rejected instead of truncated and the message gives the next step", async () => {
    const big = join(workspace, "out", "huge.bin");
    await writeFile(big, Buffer.alloc(ARTIFACT_CAPS.maxFileBytes + 1, 0));
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const error = await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "out/huge.bin" })),
      "ArtifactTooLarge",
    );
    // code has been asserted by rejection(); only the variable part (the upper limit) of the message is rejected.
    expect(error.message).toContain(String(ARTIFACT_CAPS.maxFileBytes));
    expect(writes).toHaveLength(0);
    await rm(big, { force: true });
  });

  it("Press cap+1 to probe the port for capping (exactly cap bytes must be allowed to pass and not be confused with overflow)", async () => {
    const seen: (number | undefined)[] = [];
    // Just delete readBinaryFile: path analysis uses the real file system (soft link review requires real path),
    // And "What is the maxBytes received by the port" is the only thing that needs to be verified in this use case.
    const port = {
      readBinaryFile: async (request: { path: string; maxBytes?: number }) => {
        seen.push(request.maxBytes);
        return {
          path: request.path,
          content: new Uint8Array(ARTIFACT_CAPS.maxFileBytes),
          bytesRead: ARTIFACT_CAPS.maxFileBytes,
          sizeBytes: ARTIFACT_CAPS.maxFileBytes,
        };
      },
    } as unknown as FileSystemPort;
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      fileSystemPort: port,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(fileRequest());
    expect(seen).toEqual([ARTIFACT_CAPS.maxFileBytes + 1]);
    expect(record.bytes).toBe(ARTIFACT_CAPS.maxFileBytes);
    expect(writes).toHaveLength(1);
  });

  it("The too_large reported by the port itself is also normalized to ArtifactTooLarge", async () => {
    const port = {
      readBinaryFile: async () => {
        throw createFileSystemError({ code: "too_large", message: "too big" });
      },
    } as unknown as FileSystemPort;
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      fileSystemPort: port,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(driver.executeArtifactPublish!(fileRequest()), "ArtifactTooLarge");
  });
});

describe("workflow driver — the content type of the product", () => {
  const table: [string, string][] = [
    ["pdf", "application/pdf"],
    ["html", "text/html"],
    ["htm", "text/html"],
    ["md", "text/markdown"],
    ["markdown", "text/markdown"],
    ["txt", "text/plain"],
    ["csv", "text/csv"],
    ["json", "application/json"],
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["jpeg", "image/jpeg"],
    ["gif", "image/gif"],
    ["webp", "image/webp"],
    ["svg", "image/svg+xml"],
    ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ];

  it.each(table)("extension .%s → %s", async (extension, contentType) => {
    const name = `typed.${extension}`;
    await writeFile(join(workspace, "out", name), "x", "utf8");
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(fileRequest({ path: `out/${name}` }));
    expect(record.contentType).toBe(contentType);
    expect(writes[0]?.contentType).toBe(contentType);
  });

  it("Both out-of-table extensions and no extensions fall into application/octet-stream (no content sniffing is performed)", async () => {
    await writeFile(join(workspace, "out", "blob.zzz"), "x", "utf8");
    await writeFile(join(workspace, "out", "Makefile"), "x", "utf8");
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    expect(
      (await driver.executeArtifactPublish!(fileRequest({ path: "out/blob.zzz" }))).contentType,
    ).toBe("application/octet-stream");
    expect(
      (await driver.executeArtifactPublish!(fileRequest({ path: "out/Makefile" }))).contentType,
    ).toBe("application/octet-stream");
  });

  it("opts.contentType overrides the extension table", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(
      fileRequest({ opts: { contentType: "text/html" } }),
    );
    expect(record.contentType).toBe("text/html");
    // The extension is still taken from the source file: it is the display type that is overridden, not the dropped file name.
    expect(writes[0]).toMatchObject({ contentType: "text/html", extension: "pdf" });
  });

  it("contentType with parameters rejected (showing side-click naked MIME-accurate dispatch)", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const error = await rejection(
      driver.executeArtifactPublish!(
        fileRequest({ opts: { contentType: "text/markdown; charset=utf-8" } }),
      ),
      "DriverError",
    );
    // Only the variable part of the message is tested: the rejected contentType appears unchanged.
    expect(error.message).toContain("text/markdown; charset=utf-8");
  });
});

describe("workflow driver — product release (artifact.markdown)", () => {
  it("Use the text writing channel, always text/markdown, and without sourcePath", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(
      markdownRequest({ opts: { title: "summary" } }),
    );

    expect(record).toMatchObject({
      id: "summary",
      kind: "markdown",
      version: 1,
      title: "summary",
      contentType: "text/markdown",
    });
    expect(record.sourcePath).toBeUndefined();
    expect(writes[0]).toMatchObject({
      kind: "text",
      contentType: "text/markdown",
      toolName: "CreateWorkflow",
      retention: "project",
      toolCallId: "run-1:artifact#2@1",
      text: "# Conclusion\n\nIt works.",
    });
  });

  it("The text is measured in bytes in UTF-8: exactly 256 KB is allowed, one more byte is ArtifactTooLarge", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const exact = "a".repeat(ARTIFACT_CAPS.maxMarkdownBytes);
    const ok = await driver.executeArtifactPublish!(markdownRequest({ content: exact }));
    expect(ok.bytes).toBe(ARTIFACT_CAPS.maxMarkdownBytes);

    const error = await rejection(
      driver.executeArtifactPublish!(markdownRequest({ content: `${exact}a` })),
      "ArtifactTooLarge",
    );
    expect(error.message).toContain(String(ARTIFACT_CAPS.maxMarkdownBytes));
    expect(writes).toHaveLength(1);
  });

  it("Multibyte characters are capped by UTF-8 instead of by character count", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    // "Medium" is 3 bytes: the number of characters is far from exceeding the limit, and the number of bytes just crosses the line.
    const content = "中".repeat(Math.floor(ARTIFACT_CAPS.maxMarkdownBytes / 3) + 1);
    expect(content.length).toBeLessThan(ARTIFACT_CAPS.maxMarkdownBytes);
    await rejection(
      driver.executeArtifactPublish!(markdownRequest({ content })),
      "ArtifactTooLarge",
    );
  });

  it("markdown does not read opts.contentType (this family is constant text/markdown)", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(
      markdownRequest({ opts: { contentType: "text/html" } }),
    );
    expect(record.contentType).toBe("text/markdown");
  });
});

describe("workflow driver — the actual parameter form of the product", () => {
  const cases: [string, unknown][] = [
    ["string", "title"],
    ["array", ["title"]],
    ["null", null],
  ];

  it.each(cases)("reject loudly when opts is %s", async (_label, opts) => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const error = await rejection(
      driver.executeArtifactPublish!(markdownRequest({ opts })),
      "DriverError",
    );
    expect(error.message).toContain("opts");
  });

  it("title/description must be string, never forced conversion", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const title = await rejection(
      driver.executeArtifactPublish!(markdownRequest({ opts: { title: 7 } })),
      "DriverError",
    );
    expect(title.message).toContain("opts.title");
    expect(title.message).toContain("number");
    const description = await rejection(
      driver.executeArtifactPublish!(markdownRequest({ opts: { description: {} } })),
      "DriverError",
    );
    expect(description.message).toContain("opts.description");
  });

  it("title / description is rejected instead of truncated by the upper limit of long press", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const title = await rejection(
      driver.executeArtifactPublish!(
        markdownRequest({ opts: { title: "x".repeat(ARTIFACT_CAPS.maxTitleLength + 1) } }),
      ),
      "ArtifactTooLarge",
    );
    expect(title.message).toContain(String(ARTIFACT_CAPS.maxTitleLength));
    await rejection(
      driver.executeArtifactPublish!(
        markdownRequest({
          opts: { description: "x".repeat(ARTIFACT_CAPS.maxDescriptionLength + 1) },
        }),
      ),
      "ArtifactTooLarge",
    );
    // Exactly equal to the upper limit of release.
    const ok = await driver.executeArtifactPublish!(
      markdownRequest({ opts: { title: "x".repeat(ARTIFACT_CAPS.maxTitleLength) } }),
    );
    expect(ok.title).toHaveLength(ARTIFACT_CAPS.maxTitleLength);
  });

  it("Unknown opts keys are silently ignored (blocked during compilation and will not be reported a second time during runtime)", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const record = await driver.executeArtifactPublish!(
      markdownRequest({ opts: { title: "summary", 未知键: 1 } }),
    );
    expect(record.title).toBe("summary");
  });

  it("Illegal id (character set/extremely long) is a wiring error and DriverError is reported.", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(
      driver.executeArtifactPublish!(markdownRequest({ id: "bad id/slash" })),
      "DriverError",
    );
    await rejection(
      driver.executeArtifactPublish!(
        markdownRequest({ id: "i".repeat(ARTIFACT_CAPS.maxIdLength + 1) }),
      ),
      "DriverError",
    );
  });

  it("The payload is absent or of the wrong type and fails loudly (second pass beyond the engine guardrail)", async () => {
    const { store } = fakeArtifactStore();
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: undefined })),
      "DriverError",
    );
    await rejection(
      driver.executeArtifactPublish!(markdownRequest({ content: undefined })),
      "DriverError",
    );
  });
});

describe("workflow driver — product storage absent", () => {
  it("When the assembly has no store, both content members are rejected as ArtifactStoreUnavailable", async () => {
    const driver = makeDriver({ cwd: workspace, parentSessionId: SESSION_ID });

    const file = await rejection(
      driver.executeArtifactPublish!(fileRequest()),
      "ArtifactStoreUnavailable",
    );
    expect(file.message).toContain("report");
    await rejection(driver.executeArtifactPublish!(markdownRequest()), "ArtifactStoreUnavailable");
  });

  it("The store does not support binary writing: the file is rejected and markdown is published as usual.", async () => {
    const { store, writes } = fakeArtifactStore({ binary: false });
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    await rejection(driver.executeArtifactPublish!(fileRequest()), "ArtifactStoreUnavailable");
    const record = await driver.executeArtifactPublish!(markdownRequest());
    expect(record.kind).toBe("markdown");
    expect(writes).toHaveLength(1);
  });

  it("The same fails loudly when the store is present but the parent session id is not wired (not guessing a session)", async () => {
    const { store, writes } = fakeArtifactStore();
    const driver = makeDriver({ cwd: workspace, artifactStore: store });

    await rejection(driver.executeArtifactPublish!(markdownRequest()), "ArtifactStoreUnavailable");
    expect(writes).toHaveLength(0);
  });

  it("The file is not read when the store is absent (the reason is that there is no placement point and should not be covered by an ArtifactSourceMissing)", async () => {
    const port = new Proxy({} as FileSystemPort, {
      get(_target, name) {
        return () => {
          throw new Error(`fileSystemPort.${String(name)} must not be touched when the store is absent`);
        };
      },
    });
    const driver = makeDriver({
      cwd: workspace,
      fileSystemPort: port,
      parentSessionId: SESSION_ID,
    });

    await rejection(
      driver.executeArtifactPublish!(fileRequest({ path: "out/nope.pdf" })),
      "ArtifactStoreUnavailable",
    );
  });

  it("Failure of the store to write itself is normalized to DriverError, and the reason text is included.", async () => {
    const { store } = fakeArtifactStore({ failWith: new Error("ENOSPC: no space left") });
    const driver = makeDriver({
      cwd: workspace,
      artifactStore: store,
      parentSessionId: SESSION_ID,
    });

    const error = await rejection(driver.executeArtifactPublish!(fileRequest()), "DriverError");
    expect(error.message).toContain("ENOSPC");
  });
});
