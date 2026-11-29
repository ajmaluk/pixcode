// Workspace transcript reading surface (docs/dynamic-workflow/transcript-and-notifications.md):
// Authorization chain (run belongs to this session), row mapping of manifest, conformal boundedization of body.
//
// The same orientation as the product reading test of run service: negative examples assert "nothing is released" one by one, instead of only looking at positive examples.
// The storage layer uses an in-memory journal stand-in with `listWorldNodes` - its shape is that of adapters
// `DwfRunIntrospectionQueries.listWorldNodes` (the SQL there is nailed in the tests of adapters).
import { describe, expect, it } from "vitest";
import type { DwfWorldNodeRow } from "@pixcode/adapters/storage";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import type { NodeRecord, RunRecord } from "@pixcode/dynamic-workflow";
import {
  boundWorkspaceResult,
  listWorkspaceNodesFrom,
  readWorkspaceNodeResultFrom,
} from "../src/app/dynamic-workflow-run-workspace.js";

const PARENT = "ses_parent";
const RUN = "dwfrun-1";

/** Memory journal + one `listWorldNodes`: filter by kind, by order of storage, without text, with summary in the library. */
class WorkspaceJournal extends InMemoryJournalStore {
  private order = 0;
  private readonly seen = new Map<string, number>();

  override putNode(record: NodeRecord): void {
    const key = `${record.runId}/${record.siteId}@${record.ordinal}`;
    if (!this.seen.has(key)) this.seen.set(key, ++this.order);
    super.putNode(record);
  }

  listWorldNodes(runId: string): DwfWorldNodeRow[] {
    return this.listNodes(runId, { kinds: "all", withResult: true })
      .filter((node) => node.kind === "world-read" || node.kind === "world-run")
      .sort(
        (a, b) =>
          this.seen.get(`${a.runId}/${a.siteId}@${a.ordinal}`)! -
          this.seen.get(`${b.runId}/${b.siteId}@${b.ordinal}`)!,
      )
      .map((node) => {
        const { result, ...rest } = node;
        const serialized = result === undefined ? undefined : JSON.stringify(result);
        const summary =
          serialized === undefined
            ? {}
            : {
                resultBytes: Buffer.byteLength(serialized, "utf8"),
                ...(Array.isArray(result) ? { resultCount: result.length } : {}),
                ...(typeof result === "object" && result !== null && !Array.isArray(result)
                  ? {
                      exitCode: (result as { exitCode: number }).exitCode,
                      stdoutBytes: Buffer.byteLength((result as { stdout: string }).stdout),
                      stderrBytes: Buffer.byteLength((result as { stderr: string }).stderr),
                    }
                  : {}),
              };
        return { ...rest, timeCreated: 1_000, timeUpdated: 2_300, ...summary };
      });
  }
}

function run(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    runId: RUN,
    parentSessionId: PARENT,
    caps: { maxConcurrency: 4 },
    spentTokens: 0,
    status: "running",
    ...overrides,
  };
}

function seed(journal: WorkspaceJournal, runOverrides: Partial<RunRecord> = {}) {
  journal.createRun(run(runOverrides));
  journal.putNode({
    runId: RUN,
    siteId: "world-read#1",
    ordinal: 1,
    kind: "world-read",
    inputHash: "g",
    input: { op: "glob", args: ["src/**/*.ts"] },
    status: "completed",
    result: ["src/a.ts", "src/b.ts"],
  });
  journal.putNode({
    runId: RUN,
    siteId: "ask#1",
    ordinal: 1,
    kind: "ask",
    inputHash: "a",
    status: "completed",
    result: { text: "done" },
  });
  journal.putNode({
    runId: RUN,
    siteId: "world-read#2",
    ordinal: 1,
    kind: "world-run",
    inputHash: "r",
    input: { op: "run", args: ["pnpm", ["test"]] },
    status: "completed",
    result: { exitCode: 1, stdout: "1 failed\n", stderr: "boom" },
  });
  journal.putNode({
    runId: RUN,
    siteId: "world-read#2",
    ordinal: 2,
    kind: "world-run",
    inputHash: "r2",
    input: { op: "run", args: ["pnpm", ["test"]] },
    status: "failed",
    error: { code: "DriverError", message: "x".repeat(3_000) },
  });
  journal.putNode({
    runId: RUN,
    siteId: "world-read#3",
    ordinal: 1,
    kind: "world-read",
    inputHash: "old",
    status: "running",
  });
}

describe("dynamic workflow run workspace — capability detection", () => {
  it("Journal without reading surface: the list returns undefined (the gateway normalizes it to an empty list), and the main text is not released.", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun(run());
    expect(await listWorkspaceNodesFrom({ journal, parentSessionId: PARENT }, RUN)).toBeUndefined();
  });
});

describe("dynamic workflow run workspace — Checklist", () => {
  it("Only the world line is returned, in the order of dropping into the library, without text; op / args comes from input, and the summary comes from the calculation in the library", async () => {
    const journal = new WorkspaceJournal();
    seed(journal);
    const nodes = await listWorkspaceNodesFrom({ journal, parentSessionId: PARENT }, RUN);
    expect(nodes?.map((node) => `${node.siteId}@${node.ordinal}`)).toEqual([
      "world-read#1@1",
      "world-read#2@1",
      "world-read#2@2",
      "world-read#3@1",
    ]);
    expect(nodes?.[0]).toEqual({
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      op: "glob",
      args: ["src/**/*.ts"],
      status: "completed",
      summary: { resultBytes: JSON.stringify(["src/a.ts", "src/b.ts"]).length, resultCount: 2 },
      createdAt: 1_000,
      updatedAt: 2_300,
    });
    expect(nodes?.[1]).toMatchObject({
      kind: "world-run",
      op: "run",
      summary: { exitCode: 1, stdoutBytes: 9, stderrBytes: 4 },
    });
    for (const node of nodes ?? []) expect("result" in node).toBe(false);
  });

  it("Failed lines have truncated error and no summary; running lines have neither; history lines have no op/args", async () => {
    const journal = new WorkspaceJournal();
    seed(journal);
    const nodes = (await listWorkspaceNodesFrom({ journal, parentSessionId: PARENT }, RUN))!;
    const failed = nodes[2]!;
    expect(failed.status).toBe("failed");
    expect(failed.error?.code).toBe("DriverError");
    expect(failed.error?.message.length).toBe(2_000);
    expect(failed.error?.message.endsWith("…")).toBe(true);
    expect("summary" in failed).toBe(false);
    const running = nodes[3]!;
    expect(running.status).toBe("running");
    expect("op" in running).toBe(false);
    expect("args" in running).toBe(false);
    expect("summary" in running).toBe(false);
  });

  it("Truncated input reveals inputTruncated", async () => {
    const journal = new WorkspaceJournal();
    journal.createRun(run());
    journal.putNode({
      runId: RUN,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-run",
      inputHash: "t",
      input: { op: "run", args: ["node", '["-e","…'], truncated: true },
      status: "running",
    });
    const nodes = await listWorkspaceNodesFrom({ journal, parentSessionId: PARENT }, RUN);
    expect(nodes?.[0]).toMatchObject({ op: "run", inputTruncated: true });
  });

  it("Negative examples of authorization: runs that are not of this session, old rows whose parentSessionId is NULL, and unknown runs all return undefined, and the three are indistinguishable.", async () => {
    const other = new WorkspaceJournal();
    seed(other, { parentSessionId: "ses_other" });
    expect(
      await listWorkspaceNodesFrom({ journal: other, parentSessionId: PARENT }, RUN),
    ).toBeUndefined();

    const legacy = new WorkspaceJournal();
    seed(legacy, { parentSessionId: undefined });
    expect(
      await listWorkspaceNodesFrom({ journal: legacy, parentSessionId: PARENT }, RUN),
    ).toBeUndefined();

    const mine = new WorkspaceJournal();
    seed(mine);
    expect(
      await listWorkspaceNodesFrom({ journal: mine, parentSessionId: PARENT }, "dwfrun-nope"),
    ).toBeUndefined();
  });
});

describe("dynamic workflow run workspace — text", () => {
  const deps = () => {
    const journal = new WorkspaceJournal();
    seed(journal);
    return { journal, parentSessionId: PARENT };
  };

  it("The completed line returns to the text; the failed line only has error; the running line has neither.", async () => {
    const d = deps();
    expect(
      await readWorkspaceNodeResultFrom(d, RUN, "world-read#2", 1, { maxBytes: 32_768 }),
    ).toEqual({
      status: "completed",
      result: { exitCode: 1, stdout: "1 failed\n", stderr: "boom" },
      truncated: false,
      totalBytes: JSON.stringify({ exitCode: 1, stdout: "1 failed\n", stderr: "boom" }).length,
    });
    const failed = await readWorkspaceNodeResultFrom(d, RUN, "world-read#2", 2, {
      maxBytes: 32_768,
    });
    expect(failed).toMatchObject({ status: "failed", truncated: false, totalBytes: 0 });
    expect(failed?.error?.code).toBe("DriverError");
    expect("result" in failed!).toBe(false);
    expect(
      await readWorkspaceNodeResultFrom(d, RUN, "world-read#3", 1, { maxBytes: 32_768 }),
    ).toEqual({
      status: "running",
      truncated: false,
      totalBytes: 0,
    });
  });

  it("Negative authorization examples: ask line, unknown node, and run that is not in this session all return undefined", async () => {
    const d = deps();
    expect(
      await readWorkspaceNodeResultFrom(d, RUN, "ask#1", 1, { maxBytes: 32_768 }),
    ).toBeUndefined();
    expect(
      await readWorkspaceNodeResultFrom(d, RUN, "world-read#9", 1, { maxBytes: 32_768 }),
    ).toBeUndefined();
    expect(
      await readWorkspaceNodeResultFrom(
        { ...d, parentSessionId: "ses_other" },
        RUN,
        "world-read#2",
        1,
        {
          maxBytes: 32_768,
        },
      ),
    ).toBeUndefined();
  });
});

describe("boundWorkspaceResult — Conformally bounded", () => {
  it("Return as is without exceeding the limit, truncated=false", () => {
    expect(boundWorkspaceResult(["a", "b"], 1024)).toEqual({
      result: ["a", "b"],
      truncated: false,
      totalBytes: 9,
    });
  });

  it("Strings are trimmed to ≤ maxBytes UTF-8 bytes, not in the middle of multi-byte characters", () => {
    const text = "é".repeat(100); // 2 bytes each
    const bounded = boundWorkspaceResult(text, 51);
    expect(bounded.truncated).toBe(true);
    expect(bounded.totalBytes).toBe(202);
    expect(Buffer.byteLength(bounded.result as string, "utf8")).toBeLessThanOrEqual(51);
    expect(bounded.result).toBe("é".repeat(25));
  });

  it("Arrays are accumulated item by item, and items that cannot fit are removed.", () => {
    const items = Array.from({ length: 50 }, (_, i) => `src/file-${i}.ts`);
    const bounded = boundWorkspaceResult(items, 200);
    expect(bounded.truncated).toBe(true);
    const kept = bounded.result as string[];
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(50);
    expect(kept).toEqual(items.slice(0, kept.length));
    expect(Buffer.byteLength(JSON.stringify(kept), "utf8")).toBeLessThanOrEqual(200);
  });

  it("The text of world.run: exitCode is always retained, stdout / stderr are budgeted separately, and the unused one is given to the other.", () => {
    const result = { exitCode: 2, stdout: "o".repeat(10_000), stderr: "e".repeat(10) };
    const bounded = boundWorkspaceResult(result, 1_024);
    expect(bounded.truncated).toBe(true);
    const value = bounded.result as { exitCode: number; stdout: string; stderr: string };
    expect(value.exitCode).toBe(2);
    expect(value.stderr).toBe("e".repeat(10));
    expect(value.stdout.length).toBeGreaterThan(900);
    expect(Buffer.byteLength(JSON.stringify(value), "utf8")).toBeLessThanOrEqual(1_024);
  });

  it("When other shapes exceed the limit, they degenerate into truncated JSON text.", () => {
    const bounded = boundWorkspaceResult({ big: "x".repeat(5_000) }, 100);
    expect(bounded.truncated).toBe(true);
    expect(typeof bounded.result).toBe("string");
    expect((bounded.result as string).startsWith('{"big":"xxx')).toBe(true);
  });
});
