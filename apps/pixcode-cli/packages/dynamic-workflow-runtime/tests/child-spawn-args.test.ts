/**
 * The **spawn policy** contract for the sandbox process (`RunWorkflowOptions.childSpawn`).
 *
 * After 2026-09-09 (docs/dynamic-workflow/launch.md), the payload no longer passes through the command line: harness first
 * The entry file is written to `<cwd>/.pixcode/workflow-runs/<runId>.mjs`, and argv only has the path.
 *   - Default policy: `node --max-old-space-size=… <entry>` (without `--input-type` / `--eval`);
 *   - SEA (the root cause of the bug is in the "SEA subcommand" of the same spec): SEA single-file binary **does not interpret Node CLI flags**,
 *     Therefore harness allows the caller (bootstrap, only under SEA) to use `childSpawn.argsPrefix` instead:
 *     `execPath [...argsPrefix, <entry>]`, zero flag.
 *
 * Two assertion directions are indispensable:
 *   - The argv shape of the default branch (flags, entry paths, `ELECTRON_RUN_AS_NODE`) must be pinned, otherwise SEA will
 *     Smoothly return to the existing fix of desktop Electron helper;
 *   - The argsPrefix branch must **really be able to complete a run**. Just asserting the argv shape can only prove that we spelled the string correctly.
 *     It cannot be proved that the form of "import entry file and call start" on the sub-process side is also true. Here a stand-in script for SEA CLI is used
 *     (Exactly what dwf-child-command.ts does) Run the real link.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { spawn as spawnType } from "node:child_process";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { askSpecsFor } from "./helpers.js";

// Includes a layer of true spawn: only args/options are intercepted, and the child process is started as usual - bridging and settlement all follow the real path.
const spawnCalls: Array<{ args: readonly string[]; options: Record<string, unknown> }> = [];
vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const wrapped: typeof spawnType = ((...args: Parameters<typeof spawnType>) => {
    spawnCalls.push({
      args: (args[1] ?? []) as readonly string[],
      options: (args[2] ?? {}) as Record<string, unknown>,
    });
    return actual.spawn(...args);
  }) as typeof spawnType;
  return { ...actual, spawn: wrapped };
});

const SCRIPT = ['const a = agent("a");', 'const r = await a.ask("hello");', "return r;"].join("\n");

const roots: string[] = [];

afterEach(async () => {
  spawnCalls.length = 0;
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

async function tempRoot(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

/** Run a real run (one ask, AutoDriver returns "hi"), return settlement and run cwd. */
async function runOnce(extra: Partial<Parameters<typeof runWorkflowScript>[0]> = {}) {
  const cwd = await tempRoot("dwf-spawn-args-cwd-");
  const journal = new InMemoryJournalStore();
  const driver = new AutoDriver(journal, { asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) } });
  const settlement = await runWorkflowScript({
    scriptText: SCRIPT,
    runId: "run",
    cwd,
    caps: { maxConcurrency: 16 },
    askSpecs: askSpecsFor(SCRIPT),
    validate: () => [],
    makeDriver: (sink) => {
      driver.attach(sink);
      return driver;
    },
    timeoutMs: 20000,
    ...extra,
  });
  return { settlement, cwd };
}

/** Extract the embedded payload from the entry file text (do not import it: import will run its top-level logic in the test process). */
async function readEntryPayload(entryPath: string): Promise<Record<string, unknown>> {
  const text = await readFile(entryPath, "utf8");
  const match = /^export const payload = (.*);$/m.exec(text);
  expect(match).not.toBeNull();
  return JSON.parse(match![1]!) as Record<string, unknown>;
}

/**
 * Write a stand-in for SEA CLI: it is the smallest form of `dwf-child-command.ts` - import entry file, inject real
 * deps calls `start`. The key is that it doesn't accept any Node flags, only the path at the end of argv - exactly how the SEA binary behaves.
 */
async function writeSeaCliStandIn(): Promise<string> {
  const root = await tempRoot("dwf-sea-standin-");
  const scriptPath = join(root, "sea-cli-stand-in.mjs");
  await writeFile(
    scriptPath,
    `import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { createContext, runInContext } from "node:vm";

// Strictly simulate the SEA main program: except for the entry path at the end of argv, any extra tokens are errors.
if (process.argv.length !== 3) {
  process.stderr.write("sea-cli-stand-in: unexpected argv " + JSON.stringify(process.argv.slice(2)) + "\\n");
  process.exit(1);
}

const entry = await import(pathToFileURL(process.argv[2]).href);
await entry.start({
  vm: { createContext, runInContext },
  createInterface,
  stdin: process.stdin,
  stdout: process.stdout,
});
`,
    "utf8",
  );
  return scriptPath;
}

describe("sandbox child spawn strategy", () => {
  it("spawns only the heap flag and the entry path when childSpawn is absent", async () => {
    const { settlement, cwd } = await runOnce();

    expect(settlement).toEqual({ status: "completed", artifact: "hi" });
    expect(spawnCalls).toHaveLength(1);
    const args = spawnCalls[0]!.args;

    // There are only flags and paths on the command line - neither the payload nor the subprocess source code is here (Windows has a 32,767 character limit).
    expect(args).toEqual(["--max-old-space-size=256", join(cwd, ".pixcode", "workflow-runs", "run.mjs")]);
    await expect(readEntryPayload(args[1]!)).resolves.toMatchObject({ lowered: expect.any(String) });
    expect(spawnCalls[0]!.options.env).toMatchObject({ ELECTRON_RUN_AS_NODE: "1" });
    expect(spawnCalls[0]!.options.cwd).toBe(cwd);
  });

  it("keeps host-only run metadata out of the child payload (launch stays host-side)", async () => {
    // Only `args` is out of bounds - the sandbox script needs to read it. The rest of the run metadata (lineage pointer, tool call id, parent session,
    // The display name, and the entire launch block: launch anchor and subagent model) are all host facts. Write them into the import file
    // This will only create an extra copy of the run-level fact that will never be read, and that copy will remain in the project with the entry file.
    // .pixcode directory. This is especially true for `subagentModel` in launch: the model is entirely on the host side (the child process only
    // ask is passed back through the bridge), it is useless for the child process to know which model it is running on, and there is no code path to read it.
    //
    // All five are really passed on, otherwise "not in the payload" is nonsense.
    const { settlement, cwd } = await runOnce({
      launch: { inputId: "input-origin", subagentModel: "acme/glm-5.3-flash$high" },
      resumedFrom: "run-predecessor",
      toolCallId: "call-origin",
      parentSessionId: "sess_parent",
      name: "nightly triage",
      args: { topic: "release" },
    });

    expect(settlement).toEqual({ status: "completed", artifact: "hi" });
    const payload = await readEntryPayload(join(cwd, ".pixcode", "workflow-runs", "run.mjs"));
    // The one that crossed the boundary is still there: This assertion makes it impossible to get by with an empty payload.
    expect(payload.args).toEqual({ topic: "release" });
    for (const field of ["launch", "resumedFrom", "toolCallId", "parentSessionId", "name"]) {
      expect(field in payload).toBe(false);
    }
  });

  it("maps maxOldSpaceSizeMb onto the node flag on the default path", async () => {
    await runOnce({ maxOldSpaceSizeMb: 512 });

    expect(spawnCalls[0]!.args[0]).toBe("--max-old-space-size=512");
  });

  it("spawns argsPrefix + entry path with zero node flags, and the run still settles", async () => {
    const standIn = await writeSeaCliStandIn();

    const { settlement, cwd } = await runOnce({ childSpawn: { argsPrefix: [standIn] } });

    // The conclusion of this branch is that the real link is completed: argv is spelled correctly, and the "import entry, call start" state on the sub-process side is also established.
    expect(settlement).toEqual({ status: "completed", artifact: "hi" });
    expect(spawnCalls).toHaveLength(1);
    const args = spawnCalls[0]!.args;
    expect(args).toEqual([standIn, join(cwd, ".pixcode", "workflow-runs", "run.mjs")]);
    // No flags are allowed to leak out - the SEA main program will treat them as unknown parameters and exit with an error.
    expect(args.some((arg) => arg.startsWith("--"))).toBe(false);
    // The upper limit of the heap can only change with the payload (there is no flag to pass on the argsPrefix path) and is imposed by the entry file best-effort.
    await expect(readEntryPayload(args[1]!)).resolves.toMatchObject({ maxOldSpaceSizeMb: 256 });
    // Existing fixes for the Electron helper apply to both branches.
    expect(spawnCalls[0]!.options.env).toMatchObject({ ELECTRON_RUN_AS_NODE: "1" });
  });

  it("forwards every argsPrefix token in order, entry path last", async () => {
    const standIn = await writeSeaCliStandIn();

    // The stand-in script only accepts argv.length === 3, so one more token will inevitably cause its readme to fail - this just proves
    // "The prefix is ​​passed through as it is, and the entry path is at the last position" is not established by coincidence.
    const { settlement } = await runOnce({
      childSpawn: { argsPrefix: [standIn, "__pixcode-dwf-child"] },
      timeoutMs: 20000,
    });

    // The child process exits non-zeroly without complete: host-side failure, stopped (interrupted).
    expect(settlement).toMatchObject({ status: "stopped", reason: "interrupted" });
    expect(spawnCalls[0]!.args).toEqual([
      standIn,
      "__pixcode-dwf-child",
      expect.stringMatching(/run\.mjs$/),
    ]);
  });
});
