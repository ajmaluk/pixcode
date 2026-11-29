// Five workspace-level protocol methods for the saved workflow GUI hub (docs/dynamic-workflow/launch.md).
// Real tmp directory + real store/codec of core; only journal uses capability detection fake implementation.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  pixcodeWorkflowsDeleteResultSchema,
  pixcodeWorkflowsGetResultSchema,
  pixcodeWorkflowsListResultSchema,
  pixcodeWorkflowsMoveResultSchema,
  pixcodeWorkflowsRunsParamsSchema,
  pixcodeWorkflowsRunsResultSchema,
  pixcodeWorkflowsUpdateMetaResultSchema,
} from "@pixcode/shared";
import { SavedWorkflowEntrySchema, SavedWorkflowMetaSchema } from "@pixcode/contracts";
import { parseSavedWorkflow, serializeSavedWorkflow } from "@pixcode/core";
import {
  deleteSavedWorkflowOp,
  getSavedWorkflowOp,
  listSavedWorkflowRunsOp,
  listSavedWorkflowsOp,
  moveSavedWorkflowOp,
  updateSavedWorkflowMetaOp,
} from "../src/pixcode-protocol/saved-workflows.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

const SCRIPT = [
  'const reviewer = agent("Inspector");',
  "const found = await reviewer.ask<string>(`inspect ${String(args.target)}`);",
  "return found;",
  "",
].join("\n");

let cwd = "";
// An isolated HOME for each use case: the global file is located in `<HOME>/.pixcode/workflows/`, and the core always takes `os.homedir()`
// (On POSIX this is `$HOME`). Without isolation, the global variant of list/get/move will read the real home directory and the result will be uncertain.
let home = "";
let prevHome: string | undefined;
let prevUserProfile: string | undefined;

function workspace() {
  return { workspacePath: cwd, workspaceKey: cwd };
}

function contextWith(sessionStore?: unknown): PixCodeProtocolAgentServerContext {
  return {
    deps: { env: {}, sessionStore },
    sessions: new Map(),
  } as unknown as PixCodeProtocolAgentServerContext;
}

function projectDir() {
  return join(cwd, ".pixcode", "workflows");
}

function globalDir() {
  return join(home, ".pixcode", "workflows");
}

async function seedWorkflow(name: string, meta: Parameters<typeof serializeSavedWorkflow>[0]) {
  await mkdir(projectDir(), { recursive: true });
  const path = join(projectDir(), `${name}.dwf.ts`);
  await writeFile(path, serializeSavedWorkflow(meta, SCRIPT), "utf8");
  return path;
}

async function seedGlobalWorkflow(
  name: string,
  meta: Parameters<typeof serializeSavedWorkflow>[0],
) {
  await mkdir(globalDir(), { recursive: true });
  const path = join(globalDir(), `${name}.dwf.ts`);
  await writeFile(path, serializeSavedWorkflow(meta, SCRIPT), "utf8");
  return path;
}

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "pixcode-saved-workflows-protocol-"));
  home = await mkdtemp(join(tmpdir(), "pixcode-saved-workflows-home-"));
  prevHome = process.env.HOME;
  prevUserProfile = process.env.USERPROFILE;
  process.env.HOME = home;
  process.env.USERPROFILE = home;
});

afterEach(async () => {
  if (prevHome === undefined) delete process.env.HOME;
  else process.env.HOME = prevHome;
  if (prevUserProfile === undefined) delete process.env.USERPROFILE;
  else process.env.USERPROFILE = prevUserProfile;
  await rm(cwd, { recursive: true, force: true });
  await rm(home, { recursive: true, force: true });
});

describe("workflows/* protocol methods", () => {
  it("list: The directory does not exist and returns empty (with dir); bad files enter invalid; legacy .workflow.js is invisible; the script text is not returned.", async () => {
    expect(await listSavedWorkflowsOp(contextWith(), { workspace: workspace() })).toEqual({
      workflows: [],
      invalid: [],
      dir: projectDir(),
    });

    await seedWorkflow("release-check", {
      description: "pre-release check",
      whenToUse: "when about to release",
      args: { target: { type: "string", required: true } },
    });
    await writeFile(join(cwd, ".pixcode", "workflows", "broken.dwf.ts"), "const x = 1;\n", "utf8");
    await writeFile(
      join(cwd, ".pixcode", "workflows", "legacy.workflow.js"),
      "export const meta = {};\n",
    );

    const result = await listSavedWorkflowsOp(contextWith(), { workspace: workspace() });
    // The protocol schema (shared) and the entry schema of contracts must agree on the same result - the shapes of both sides are nailed to each other.
    expect(() => pixcodeWorkflowsListResultSchema.parse(result)).not.toThrow();
    for (const entry of result.workflows) {
      expect(() => SavedWorkflowEntrySchema.parse(entry)).not.toThrow();
    }
    expect(result.workflows.map((entry) => entry.name)).toEqual(["release-check"]);
    expect(result.workflows[0]).toMatchObject({
      description: "pre-release check",
      whenToUse: "when about to release",
      scope: "project",
      path: join(cwd, ".pixcode", "workflows", "release-check.dwf.ts"),
    });
    expect(JSON.stringify(result)).not.toContain("reviewer.ask");
    expect(result.invalid).toHaveLength(1);
    expect(result.invalid[0]?.path).toBe(join(cwd, ".pixcode", "workflows", "broken.dwf.ts"));
    expect(result.invalid[0]?.reason).toContain("missing_frontmatter");
  });

  it("get: Hit back meta + script body; invalid_name / not_found / parse_error can be distinguished separately", async () => {
    await seedWorkflow("release-check", { description: "pre-release check" });
    await writeFile(
      join(cwd, ".pixcode", "workflows", "broken.dwf.ts"),
      "/* pixcode-workflow\nx: [\n*/\n",
    );

    const hit = await getSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "release-check",
    });
    expect(() => pixcodeWorkflowsGetResultSchema.parse(hit)).not.toThrow();
    expect(hit).toMatchObject({
      ok: true,
      name: "release-check",
      scope: "project",
      meta: { description: "pre-release check" },
      script: SCRIPT,
    });

    expect(
      await getSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "../etc" }),
    ).toMatchObject({
      ok: false,
      reason: "invalid_name",
    });
    expect(
      await getSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "missing" }),
    ).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(
      await getSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "broken" }),
    ).toMatchObject({
      ok: false,
      reason: "parse_error",
    });
  });

  it("updateMeta: After overwriting, the new meta can be read back, and the script text remains unchanged byte by byte; strict rejects unknown keys; does not exist → not_found and does not create the file", async () => {
    const path = await seedWorkflow("release-check", {
      description: "old description",
      args: { target: { type: "string", required: true } },
    });
    const scriptHashBefore = createHash("sha256").update(SCRIPT).digest("hex");

    const meta = {
      description: "new description",
      whenToUse: "when about to release, during a release, or before going live",
      args: {
        target: { type: "string", required: true, description: "package name or path to check" },
        skipTests: { type: "boolean", default: false },
      },
    };
    const updated = await updateSavedWorkflowMetaOp(contextWith(), {
      workspace: workspace(),
      name: "release-check",
      meta,
    });
    expect(() => pixcodeWorkflowsUpdateMetaResultSchema.parse(updated)).not.toThrow();
    expect(updated).toEqual({ ok: true, path });

    const parsed = parseSavedWorkflow(await readFile(path, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("unreachable");
    expect(parsed.meta).toEqual(SavedWorkflowMetaSchema.parse(meta));
    expect(createHash("sha256").update(parsed.script).digest("hex")).toBe(scriptHashBefore);

    await expect(
      updateSavedWorkflowMetaOp(contextWith(), {
        workspace: workspace(),
        name: "release-check",
        meta: { description: "x", permissionMode: "yolo" },
      }),
    ).rejects.toThrow();

    expect(
      await updateSavedWorkflowMetaOp(contextWith(), {
        workspace: workspace(),
        name: "ghost",
        meta: { description: "x" },
      }),
    ).toEqual({ ok: false, reason: "not_found" });
    await expect(readFile(join(cwd, ".pixcode", "workflows", "ghost.dwf.ts"))).rejects.toThrow();
  });

  it("delete: After deletion, the list will no longer be listed; not_found; illegal names will be rejected before touching the disk; .workflow.js with the same name will not be deleted.", async () => {
    const path = await seedWorkflow("release-check", { description: "pre-release check" });
    const legacyPath = join(cwd, ".pixcode", "workflows", "release-check.workflow.js");
    await writeFile(legacyPath, "export const meta = {};\n");

    const deleted = await deleteSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "release-check",
    });
    expect(() => pixcodeWorkflowsDeleteResultSchema.parse(deleted)).not.toThrow();
    expect(deleted).toEqual({ ok: true, path });
    expect(
      (await listSavedWorkflowsOp(contextWith(), { workspace: workspace() })).workflows,
    ).toEqual([]);
    await expect(readFile(legacyPath, "utf8")).resolves.toContain("export const meta");

    expect(
      await deleteSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "release-check" }),
    ).toEqual({
      ok: false,
      reason: "not_found",
    });
    for (const name of ["..", "../x", "a/b", "a\\b", "."]) {
      expect(await deleteSavedWorkflowOp(contextWith(), { workspace: workspace(), name })).toEqual({
        ok: false,
        reason: "invalid_name",
      });
    }
  });

  it("runs: If the journal is absent, an empty page will be returned; when there is a journal, press cwd + name to push down, take one more line and judge truncated, and the line will have the ownership field.", async () => {
    expect(
      await listSavedWorkflowRunsOp(contextWith(undefined), { workspace: workspace(), limit: 5 }),
    ).toEqual({
      runs: [],
    });

    const queries: unknown[] = [];
    const rows = [
      {
        runId: "run_2",
        name: "release-check",
        status: "completed",
        spentTokens: 38_200,
        timeCreated: 100,
        timeUpdated: 400,
        parentSessionId: "session-a",
        toolCallId: "call-2",
        args: { target: "packages/ui" },
        caps: { maxConcurrency: 1 },
      },
      {
        runId: "run_1",
        status: "errored",
        spentTokens: 6_100,
        timeCreated: 10,
        timeUpdated: 20,
        caps: { maxConcurrency: 1 },
      },
      {
        runId: "run_0",
        status: "stopped",
        spentTokens: 0,
        timeCreated: 1,
        timeUpdated: 2,
        caps: { maxConcurrency: 1 },
      },
    ];
    const journal = {
      countNodesByStatus: () => ({ completed: 0, failed: 0, running: 0 }),
      getRunRow: () => undefined,
      listRecentLogEvents: () => [],
      listRuns: (query: unknown) => {
        queries.push(query);
        return rows.slice(0, (query as { limit: number }).limit);
      },
    };
    const sessionStore = { workflowJournalStore: () => journal };

    const params = pixcodeWorkflowsRunsParamsSchema.parse({
      workspace: workspace(),
      name: "release-check",
      limit: 2,
    });
    const result = await listSavedWorkflowRunsOp(contextWith(sessionStore), params);
    expect(() => pixcodeWorkflowsRunsResultSchema.parse(result)).not.toThrow();
    expect(queries).toEqual([{ cwd, limit: 3, name: "release-check" }]);
    expect(result).toEqual({
      runs: [
        {
          runId: "run_2",
          name: "release-check",
          status: "completed",
          createdAt: 100,
          updatedAt: 400,
          spentTokens: 38_200,
          parentSessionId: "session-a",
          toolCallId: "call-2",
          args: { target: "packages/ui" },
        },
        { runId: "run_1", status: "errored", createdAt: 10, updatedAt: 20, spentTokens: 6_100 },
      ],
      truncated: true,
    });

    // Exactly limit bar: no probe line → without truncated key.
    const exact = await listSavedWorkflowRunsOp(contextWith(sessionStore), {
      workspace: workspace(),
      limit: 3,
    });
    expect(exact).not.toHaveProperty("truncated");
    expect(exact.runs).toHaveLength(3);
    expect(queries.at(-1)).toEqual({ cwd, limit: 4 });
    // The fake journal above does not have listArtifactRows: the ability is absent ⇒ the entire artifacts field in each row is absent
    // (The old CLI/injected test store remains verbatim). toEqual above has nailed this down.
  });

  // Central summary of user interface products (docs/dynamic-workflow/authoring.md "How the user sees them").
  // ⚠ Terminology: The artifact here is the output of the script published to the user via `artifact.*`, not the top-level return value of the script.
  it("runs: When the capability is present, the artifacts are summarized line by line by runId, and only the completed line and the latest version are taken.", async () => {
    const artifactRow = (
      runId: string,
      id: string,
      version: number,
      overrides: Record<string, unknown> = {},
    ) => ({
      runId,
      siteId: `artifact#${version}`,
      ordinal: version,
      kind: "artifact" as const,
      inputHash: "h",
      status: "completed" as const,
      artifactId: id,
      result: { id, version, publishedAt: version, ...overrides },
    });
    const artifactRows: Record<string, unknown[]> = {
      run_2: [
        artifactRow("run_2", "audit", 1, { kind: "file", title: "legacy", bytes: 10 }),
        artifactRow("run_2", "audit", 2, {
          kind: "file",
          title: "audit report",
          contentType: "application/pdf",
          bytes: 4_096,
        }),
        // Failed releases do not account for version numbers and should not be included in chips.
        {
          runId: "run_2",
          siteId: "artifact#3",
          ordinal: 3,
          kind: "artifact",
          inputHash: "h",
          status: "errored",
          artifactId: "broken",
          error: { code: "ArtifactSourceMissing", message: "gone" },
        },
        artifactRow("run_2", "perf", 1, { kind: "chart", spec: { x: { field: "round" } } }),
      ],
      run_1: [],
    };
    const journal = {
      countNodesByStatus: () => ({ completed: 0, failed: 0, running: 0 }),
      getRunRow: () => undefined,
      listRecentLogEvents: () => [],
      listRuns: (query: unknown) =>
        [
          { runId: "run_2", status: "completed", spentTokens: 1, timeCreated: 1, timeUpdated: 2 },
          { runId: "run_1", status: "errored", spentTokens: 1, timeCreated: 1, timeUpdated: 2 },
        ].slice(0, (query as { limit: number }).limit),
      listArtifactRows: (runId: string) => artifactRows[runId] ?? [],
      // The preset kanban board will be called only when it is present: the count of the label report rows.
      listNodes: (runId: string) =>
        runId === "run_2"
          ? [
              {
                runId,
                siteId: "report#1",
                ordinal: 1,
                kind: "report",
                inputHash: "h",
                status: "completed",
                artifactId: "perf",
                result: {},
              },
              {
                runId,
                siteId: "report#2",
                ordinal: 2,
                kind: "report",
                inputHash: "h",
                status: "completed",
                artifactId: "perf",
                result: {},
              },
              // Unlabeled reports do not count towards any production.
              {
                runId,
                siteId: "report#3",
                ordinal: 3,
                kind: "report",
                inputHash: "h",
                status: "completed",
                result: {},
              },
            ]
          : [],
    };
    const sessionStore = { workflowJournalStore: () => journal };

    const result = await listSavedWorkflowRunsOp(contextWith(sessionStore), {
      workspace: workspace(),
      limit: 5,
    });
    expect(() => pixcodeWorkflowsRunsResultSchema.parse(result)).not.toThrow();
    // The top-level field takes the latest version (the title is the "Audit Report" of v2 instead of the "old version" of v1); the failure line does not appear.
    expect(result.runs[0]?.artifacts).toEqual([
      { id: "audit", kind: "file", title: "audit report", version: 2, contentType: "application/pdf" },
      { id: "perf", kind: "chart", version: 1 },
    ]);
    // Part's run:integer field is absent, not an empty array.
    expect(result.runs[1]).not.toHaveProperty("artifacts");
  });
});

// Global scope (docs/dynamic-workflow/launch.md): Directed `scope` variant of five methods + workflows/move.
// Global files reside in the isolated `<HOME>/.pixcode/workflows/` (see beforeEach at top); project files with the same name are not involved.
describe("workflows/* global scope and workflows/move", () => {
  it("list: The project variant only lists project files + dir=project root (even if the directory does not exist); the global variant only lists global files + dir=global root", async () => {
    // If the project root does not exist, dir will be returned (GUI relies on it to watch).
    expect(
      await listSavedWorkflowsOp(contextWith(), { workspace: workspace(), scope: "project" }),
    ).toEqual({
      workflows: [],
      invalid: [],
      dir: projectDir(),
    });
    expect(
      await listSavedWorkflowsOp(contextWith(), { workspace: workspace(), scope: "global" }),
    ).toEqual({
      workflows: [],
      invalid: [],
      dir: globalDir(),
    });

    await seedWorkflow("proj-only", { description: "project-local copy" });
    await seedGlobalWorkflow("global-only", { description: "global copy" });

    const proj = await listSavedWorkflowsOp(contextWith(), {
      workspace: workspace(),
      scope: "project",
    });
    expect(() => pixcodeWorkflowsListResultSchema.parse(proj)).not.toThrow();
    expect(proj.dir).toBe(projectDir());
    expect(proj.workflows.map((entry) => entry.name)).toEqual(["proj-only"]);
    expect(proj.workflows[0]).toMatchObject({ scope: "project" });

    const glob = await listSavedWorkflowsOp(contextWith(), {
      workspace: workspace(),
      scope: "global",
    });
    expect(() => pixcodeWorkflowsListResultSchema.parse(glob)).not.toThrow();
    expect(glob.dir).toBe(globalDir());
    expect(glob.workflows.map((entry) => entry.name)).toEqual(["global-only"]);
    expect(glob.workflows[0]).toMatchObject({
      scope: "global",
      path: join(globalDir(), "global-only.dwf.ts"),
    });
  });

  it("list: When the same name exists in both files - the project variant only sees the project file, the global variant only sees the global file (the directional list is not blocked)", async () => {
    await seedWorkflow("shared", { description: "project copy" });
    await seedGlobalWorkflow("shared", { description: "global copy" });

    const proj = await listSavedWorkflowsOp(contextWith(), {
      workspace: workspace(),
      scope: "project",
    });
    expect(proj.workflows).toMatchObject([
      { name: "shared", description: "project copy", scope: "project" },
    ]);

    const glob = await listSavedWorkflowsOp(contextWith(), {
      workspace: workspace(),
      scope: "global",
    });
    expect(glob.workflows).toMatchObject([
      { name: "shared", description: "global copy", scope: "global" },
    ]);
  });

  it("get:scope:global reads the global file and is not obscured by the project file with the same name; the default (no scope) reads the project file", async () => {
    await seedWorkflow("shared", { description: "project copy" });
    await seedGlobalWorkflow("shared", { description: "global copy" });

    const glob = await getSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "shared",
      scope: "global",
    });
    expect(() => pixcodeWorkflowsGetResultSchema.parse(glob)).not.toThrow();
    expect(glob).toMatchObject({
      ok: true,
      name: "shared",
      scope: "global",
      path: join(globalDir(), "shared.dwf.ts"),
      meta: { description: "global copy" },
    });

    const def = await getSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "shared" });
    expect(def).toMatchObject({ ok: true, scope: "project", meta: { description: "project copy" } });

    // Only exists in global files: project variant not_found, global variant hit.
    await seedGlobalWorkflow("global-only", { description: "global only" });
    expect(
      await getSavedWorkflowOp(contextWith(), {
        workspace: workspace(),
        name: "global-only",
        scope: "project",
      }),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(
      await getSavedWorkflowOp(contextWith(), {
        workspace: workspace(),
        name: "global-only",
        scope: "global",
      }),
    ).toMatchObject({ ok: true, scope: "global" });
  });

  it("updateMeta: scope:global changes the global file and the project file with the same name unchanged.", async () => {
    const projPath = await seedWorkflow("shared", { description: "project as is" });
    await seedGlobalWorkflow("shared", { description: "global old description" });
    const projBefore = await readFile(projPath, "utf8");

    const updated = await updateSavedWorkflowMetaOp(contextWith(), {
      workspace: workspace(),
      name: "shared",
      meta: { description: "global new description" },
      scope: "global",
    });
    expect(() => pixcodeWorkflowsUpdateMetaResultSchema.parse(updated)).not.toThrow();
    expect(updated).toEqual({ ok: true, path: join(globalDir(), "shared.dwf.ts") });

    const globParsed = parseSavedWorkflow(
      await readFile(join(globalDir(), "shared.dwf.ts"), "utf8"),
    );
    expect(globParsed.ok).toBe(true);
    if (!globParsed.ok) throw new Error("unreachable");
    expect(globParsed.meta.description).toBe("global new description");
    // The project file remains unchanged verbatim.
    expect(await readFile(projPath, "utf8")).toBe(projBefore);
  });

  it("delete: scope:global deletes the global file and the project file with the same name and saves it; select the root by scope (do not write roots[0])", async () => {
    const projPath = await seedWorkflow("shared", { description: "project copy" });
    const globPath = await seedGlobalWorkflow("shared", { description: "global copy" });

    const deleted = await deleteSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "shared",
      scope: "global",
    });
    expect(() => pixcodeWorkflowsDeleteResultSchema.parse(deleted)).not.toThrow();
    expect(deleted).toEqual({ ok: true, path: globPath });
    await expect(readFile(globPath, "utf8")).rejects.toThrow();
    // Project files are retained.
    await expect(readFile(projPath, "utf8")).resolves.toContain("project copy");
    expect(
      (await listSavedWorkflowsOp(contextWith(), { workspace: workspace(), scope: "project" }))
        .workflows,
    ).toHaveLength(1);
    expect(
      (await listSavedWorkflowsOp(contextWith(), { workspace: workspace(), scope: "global" }))
        .workflows,
    ).toEqual([]);
  });

  it("runs: global variants span cwd (save cwd predicate), with cwd per line; project variants are still filtered by cwd", async () => {
    const queries: unknown[] = [];
    const rows = [
      {
        runId: "run_b",
        name: "research",
        status: "completed",
        spentTokens: 100,
        timeCreated: 20,
        timeUpdated: 30,
        cwd: "/repos/beta",
        caps: { maxConcurrency: 1 },
      },
      {
        runId: "run_a",
        name: "research",
        status: "errored",
        spentTokens: 50,
        timeCreated: 5,
        timeUpdated: 10,
        cwd: "/repos/alpha",
        caps: { maxConcurrency: 1 },
      },
    ];
    const journal = {
      countNodesByStatus: () => ({ completed: 0, failed: 0, running: 0 }),
      getRunRow: () => undefined,
      listRecentLogEvents: () => [],
      listRuns: (query: unknown) => {
        queries.push(query);
        return rows.slice(0, (query as { limit: number }).limit);
      },
    };
    const sessionStore = { workflowJournalStore: () => journal };

    const glob = await listSavedWorkflowRunsOp(contextWith(sessionStore), {
      workspace: workspace(),
      name: "research",
      limit: 10,
      scope: "global",
    });
    expect(() => pixcodeWorkflowsRunsResultSchema.parse(glob)).not.toThrow();
    // Global variant: query bag without cwd key (across all projects).
    expect(queries).toEqual([{ limit: 11, name: "research" }]);
    expect(glob.runs).toEqual([
      {
        runId: "run_b",
        name: "research",
        status: "completed",
        createdAt: 20,
        updatedAt: 30,
        spentTokens: 100,
        cwd: "/repos/beta",
      },
      {
        runId: "run_a",
        name: "research",
        status: "errored",
        createdAt: 5,
        updatedAt: 10,
        spentTokens: 50,
        cwd: "/repos/alpha",
      },
    ]);

    // Project variant: still with cwd predicate.
    await listSavedWorkflowRunsOp(contextWith(sessionStore), {
      workspace: workspace(),
      name: "research",
      limit: 10,
      scope: "project",
    });
    expect(queries.at(-1)).toEqual({ cwd, limit: 11, name: "research" });
  });

  // move only has global→project behavior (docs/dynamic-workflow/launch.md "Promote to global"): project→global
  // It is a generalization of the model "promoted to the overall situation", and there is no such thing in the protocol.
  it("move: global → project success - byte-by-byte same, source deleted, result {ok, from, to} (no to parameter)", async () => {
    const globPath = await seedGlobalWorkflow("mover", {
      description: "back to project",
      args: { target: { type: "string", required: true } },
    });
    const before = await readFile(globPath, "utf8");

    const result = await moveSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "mover",
    });
    expect(() => pixcodeWorkflowsMoveResultSchema.parse(result)).not.toThrow();
    const projPath = join(projectDir(), "mover.dwf.ts");
    expect(result).toEqual({ ok: true, from: globPath, to: projPath });
    // The source has been deleted.
    await expect(readFile(globPath, "utf8")).rejects.toThrow();
    // The destination is byte-for-byte identical.
    expect(await readFile(projPath, "utf8")).toBe(before);
  });

  it("move: with to parameter was rejected by -32602 (that no longer exists)", async () => {
    await seedWorkflow("mover", { description: "project copy" });
    await expect(
      moveSavedWorkflowOp(contextWith(), { workspace: workspace(), name: "mover", to: "global" }),
    ).rejects.toThrow();
    // The project file remains unchanged.
    await expect(readFile(join(projectDir(), "mover.dwf.ts"), "utf8")).resolves.toContain(
      "project copy",
    );
  });

  it("move: target_exists (the same name already exists in the project, not overwritten) with project drop point path", async () => {
    const projPath = await seedWorkflow("dup", { description: "project copy" });
    const globPath = await seedGlobalWorkflow("dup", { description: "global copy" });

    const result = await moveSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "dup",
    });
    expect(() => pixcodeWorkflowsMoveResultSchema.parse(result)).not.toThrow();
    expect(result).toEqual({ ok: false, reason: "target_exists", path: projPath });
    // Both copies are still there.
    await expect(readFile(join(projectDir(), "dup.dwf.ts"), "utf8")).resolves.toContain("project copy");
    await expect(readFile(globPath, "utf8")).resolves.toContain("global copy");
  });

  it("move: not_found (the global root does not have this name; the project file is not a source) and invalid_name (the name is a priori)", async () => {
    await seedWorkflow("ghost", { description: "only in the project" });
    expect(
      await moveSavedWorkflowOp(contextWith(), {
        workspace: workspace(),
        name: "ghost",
      }),
    ).toEqual({ ok: false, reason: "not_found" });

    const invalid = await moveSavedWorkflowOp(contextWith(), {
      workspace: workspace(),
      name: "../etc",
    });
    expect(invalid).toMatchObject({ ok: false, reason: "invalid_name" });
    expect(() => pixcodeWorkflowsMoveResultSchema.parse(invalid)).not.toThrow();
  });
});
