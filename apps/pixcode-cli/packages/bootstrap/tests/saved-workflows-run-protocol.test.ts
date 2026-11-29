// Complete the two protocol methods of the card (docs/dynamic-workflow/transcript-and-notifications.md "Saving the run,
// and running it again"; docs/dynamic-workflow/launch.md "Data path"): `workflows/save` Press runId
// Take the original script in the journal and copy it to disk, and `workflows/forRun` will answer "Which saved workflow does this run correspond to?"
// Real tmp directory + core's real store / codec / type checker; only journal has a fake implementation with capability detection.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pixcodeWorkflowsForRunResultSchema, pixcodeWorkflowsSaveResultSchema } from "@pixcode/shared";
import { parseSavedWorkflow, serializeSavedWorkflow } from "@pixcode/core";
import {
  findSavedWorkflowForRunOp,
  saveSavedWorkflowFromRunOp,
} from "../src/pixcode-protocol/saved-workflows-run.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

const SCRIPT = [
  'const reviewer = agent("Inspector");',
  "const found = await reviewer.ask<string>(`inspect ${String(args.target)}`);",
  "return found;",
  "",
].join("\n");

const OTHER_SCRIPT = ['const a = agent("another");', 'return await a.ask<string>("hi");', ""].join(
  "\n",
);

let cwd = "";
let home = "";
let prevHome: string | undefined;
let prevUserProfile: string | undefined;

interface FakeRun {
  runId: string;
  name?: string;
  scriptText?: string;
  args?: Record<string, unknown>;
}

function workspace() {
  return { workspacePath: cwd, workspaceKey: cwd };
}

/** Only implement `getRun`: the two methods read only this line from the journal. */
function contextWithRuns(runs: readonly FakeRun[]): PixCodeProtocolAgentServerContext {
  const journal = {
    getRun: (runId: string) => {
      const run = runs.find((candidate) => candidate.runId === runId);
      return run === undefined
        ? undefined
        : { caps: { maxConcurrency: 1 }, spentTokens: 0, status: "completed", ...run };
    },
  };
  return {
    deps: { env: {}, sessionStore: { workflowJournalStore: () => journal } },
    sessions: new Map(),
  } as unknown as PixCodeProtocolAgentServerContext;
}

function projectDir() {
  return join(cwd, ".pixcode", "workflows");
}

function globalDir() {
  return join(home, ".pixcode", "workflows");
}

async function seed(dir: string, name: string, script: string, description = "existing") {
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${name}.dwf.ts`);
  await writeFile(path, serializeSavedWorkflow({ description }, script), "utf8");
  return path;
}

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "pixcode-saved-workflows-run-"));
  home = await mkdtemp(join(tmpdir(), "pixcode-saved-workflows-run-home-"));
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

describe("workflows/save", () => {
  it("According to the runId, the original script text in the journal is taken and written byte by byte; the metadata is placed in the frontmatter according to the same set of rules of SaveWorkflow.", async () => {
    const context = contextWithRuns([{ runId: "run-1", scriptText: SCRIPT }]);
    const result = await saveSavedWorkflowFromRunOp(context, {
      workspace: workspace(),
      runId: "run-1",
      name: "pr-review",
      meta: { description: "layered review" },
    });
    expect(() => pixcodeWorkflowsSaveResultSchema.parse(result)).not.toThrow();
    expect(result).toEqual({
      ok: true,
      name: "pr-review",
      scope: "project",
      path: join(projectDir(), "pr-review.dwf.ts"),
      overwritten: false,
    });
    const parsed = parseSavedWorkflow(
      await readFile(join(projectDir(), "pr-review.dwf.ts"), "utf8"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.meta.description).toBe("layered review");
    // Byte by byte: This is the premise of the rule "Press run to recognize the saved copy."
    expect(parsed.script).toBe(SCRIPT);
  });

  it("The global file is located in the home directory of the agent machine; if another file has the same name, it will be blocked.", async () => {
    await seed(projectDir(), "pr-review", OTHER_SCRIPT);
    const context = contextWithRuns([{ runId: "run-1", scriptText: SCRIPT }]);
    const result = await saveSavedWorkflowFromRunOp(context, {
      workspace: workspace(),
      runId: "run-1",
      name: "pr-review",
      meta: { description: "global copy" },
      scope: "global",
    });
    expect(result).toMatchObject({
      ok: true,
      scope: "global",
      path: join(globalDir(), "pr-review.dwf.ts"),
      shadowing: "hidden_by_project",
    });
  });

  it("Overwriting is the user's decision: the target already exists and it is rejected without being overwritten, and a single byte is not touched; it is written only after being told and returned to overwritten.", async () => {
    const path = await seed(projectDir(), "pr-review", OTHER_SCRIPT);
    const before = await readFile(path, "utf8");
    const context = contextWithRuns([{ runId: "run-1", scriptText: SCRIPT }]);
    const params = {
      workspace: workspace(),
      runId: "run-1",
      name: "pr-review",
      meta: { description: "new" },
    };
    expect(await saveSavedWorkflowFromRunOp(context, params)).toEqual({
      ok: false,
      reason: "target_exists",
      path,
    });
    expect(await readFile(path, "utf8")).toBe(before);

    const result = await saveSavedWorkflowFromRunOp(context, { ...params, overwrite: true });
    expect(result).toMatchObject({ ok: true, overwritten: true });
    expect(await readFile(path, "utf8")).toContain("reviewer.ask");
  });

  it("Failed branches are business results rather than protocol errors: illegal names, no such run found, scripts not saved in old records, type checking failed", async () => {
    const context = contextWithRuns([
      { runId: "old", name: "old run" },
      { runId: "broken", scriptText: "const x: number = 'nope';\nreturn x;\n" },
    ]);
    const base = { workspace: workspace(), meta: { description: "d" } };
    expect(
      await saveSavedWorkflowFromRunOp(context, { ...base, runId: "old", name: "../escape" }),
    ).toEqual({ ok: false, reason: "invalid_name" });
    expect(
      await saveSavedWorkflowFromRunOp(context, { ...base, runId: "missing", name: "a" }),
    ).toEqual({ ok: false, reason: "run_not_found" });
    expect(await saveSavedWorkflowFromRunOp(context, { ...base, runId: "old", name: "a" })).toEqual(
      {
        ok: false,
        reason: "script_missing",
      },
    );
    const failed = await saveSavedWorkflowFromRunOp(context, {
      ...base,
      runId: "broken",
      name: "broken",
    });
    expect(failed).toMatchObject({ ok: false, reason: "compile_failed" });
    if (failed.ok) return;
    expect(failed.detail).toMatch(/^L\d+:C\d+ /u);
    // Compilation fails and not a single byte is written.
    await expect(readFile(join(projectDir(), "broken.dwf.ts"), "utf8")).rejects.toThrow();
  });
});

describe("workflows/forRun", () => {
  it("Three rules are hit in order: Candidates for dialogue claim → The scripts are the same byte by byte → The names are the same; if they are not hit, only the actual parameters are returned", async () => {
    await seed(projectDir(), "distilled", OTHER_SCRIPT);
    await seed(projectDir(), "verbatim", SCRIPT);
    await seed(projectDir(), "named-run", OTHER_SCRIPT);
    const context = contextWithRuns([
      { runId: "r", name: "named-run", scriptText: SCRIPT, args: { target: "main" } },
    ]);

    const byCandidate = await findSavedWorkflowForRunOp(context, {
      workspace: workspace(),
      runId: "r",
      candidates: [{ name: "gone" }, { name: "distilled", scope: "project" }],
    });
    expect(() => pixcodeWorkflowsForRunResultSchema.parse(byCandidate)).not.toThrow();
    expect(byCandidate).toMatchObject({
      entry: { name: "distilled", scope: "project" },
      match: "candidate",
      runArgs: { target: "main" },
    });

    const byScript = await findSavedWorkflowForRunOp(context, {
      workspace: workspace(),
      runId: "r",
    });
    expect(byScript).toMatchObject({ entry: { name: "verbatim" }, match: "script" });
    // The lines of entry and list are identical: without script body.
    expect(JSON.stringify(byScript)).not.toContain("reviewer.ask");

    await rm(join(projectDir(), "verbatim.dwf.ts"));
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toMatchObject({ entry: { name: "named-run" }, match: "name" });

    await rm(join(projectDir(), "named-run.dwf.ts"));
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toEqual({
      runArgs: { target: "main" },
    });
  });

  it("The script compares the project file before the global file; if the user deletes that copy, it is no longer true.", async () => {
    await seed(globalDir(), "global-copy", SCRIPT);
    await seed(projectDir(), "project-copy", SCRIPT);
    const context = contextWithRuns([{ runId: "r", scriptText: SCRIPT }]);
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toMatchObject({ entry: { name: "project-copy", scope: "project" }, match: "script" });

    await rm(join(projectDir(), "project-copy.dwf.ts"));
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toMatchObject({ entry: { name: "global-copy", scope: "global" }, match: "script" });

    await rm(join(globalDir(), "global-copy.dwf.ts"));
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toEqual({});
  });

  it("When the run record cannot be found, only the two rules of script and name are skipped: candidates are still counted, and actual parameters are not returned.", async () => {
    await seed(projectDir(), "distilled", OTHER_SCRIPT);
    const context = contextWithRuns([]);
    expect(
      await findSavedWorkflowForRunOp(context, {
        workspace: workspace(),
        runId: "evicted",
        candidates: [{ name: "distilled" }],
      }),
    ).toEqual({
      entry: expect.objectContaining({ name: "distilled" }),
      match: "candidate",
    });
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "evicted" }),
    ).toEqual({});
  });

  it("When the run name is not a legal file name (label in user language), the name rule does not participate and no error is thrown.", async () => {
    const context = contextWithRuns([
      { runId: "r", name: "PR layered review · Security", scriptText: SCRIPT },
    ]);
    expect(
      await findSavedWorkflowForRunOp(context, { workspace: workspace(), runId: "r" }),
    ).toEqual({});
  });
});
