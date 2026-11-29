// The synthesis rules of user plane products on the observation plane (docs/dynamic-workflow/authoring.md):
// `artifactsOf` and the `artifacts` key on the final state snapshot.
//
// ⚠ Terminology: The artifact in this file is the output of the script published to the user via `artifact.*` ** (journal
// `kind = "artifact"` line), not `RunSettlement.artifact` (the top-level return value of the script, called on the snapshot
// `output`). Two meanings of the same word, spec's "term" list being the only point of ambiguity - both appear side by side in assertions in this document.
//
// The two queries for the port (`listArtifactRows` / `listArtifactItems`) are not on the engine's JournalStorePort,
// Therefore, the production path is connected by capability detection; here a memory journal with/without that method is used to run both.
import { describe, expect, it, vi } from "vitest";
import { InMemoryJournalStore, type NodeRecord, type RunStatus } from "@pixcode/dynamic-workflow";
import {
  artifactsOf,
  snapshotOf,
  type RunRegistryEntry,
} from "../src/app/dynamic-workflow-run-observation.js";

/** Journal with `listArtifactRows`: memory double of the host query on adapters side. */
class ArtifactAwareJournalStore extends InMemoryJournalStore {
  listArtifactRows(runId: string): NodeRecord[] {
    // The real implementation takes the rows with `kind = 'artifact'` in ascending order by id (insertion order = version order); the memory implementation of listNodes
    // It is already in insertion order, so just filter.
    return this.listNodes(runId, { kinds: ["artifact"], withResult: true });
  }
}

function makeRun(journal: InMemoryJournalStore, runId: string, status: RunStatus): void {
  journal.createRun({ runId, caps: { maxConcurrency: 4 }, spentTokens: 0, status });
}

function putArtifact(
  journal: InMemoryJournalStore,
  runId: string,
  ordinal: number,
  record: Record<string, unknown>,
  overrides: { status?: "completed" | "failed"; artifactId?: string } = {},
): void {
  journal.putNode({
    runId,
    siteId: `artifact#${ordinal}`,
    ordinal,
    kind: "artifact",
    inputHash: `hash-${ordinal}`,
    status: overrides.status ?? "completed",
    artifactId: overrides.artifactId ?? (record.id as string),
    ...(overrides.status === "failed"
      ? { error: { code: "ArtifactSourceMissing", message: "gone" } }
      : { result: record }),
  });
}

function putTaggedReport(
  journal: InMemoryJournalStore,
  runId: string,
  ordinal: number,
  artifactId?: string,
): void {
  journal.putNode({
    runId,
    siteId: "report#1",
    ordinal,
    kind: "report",
    inputHash: `report-${ordinal}`,
    status: "completed",
    ...(artifactId === undefined ? {} : { artifactId }),
    result: { round: ordinal },
  });
}

describe("artifactsOf — journal line → artifacts of port", () => {
  it("Ability is absent (journal does not have listArtifactRows) ⇒ The entire field is absent and will never be thrown", () => {
    const journal = new InMemoryJournalStore();
    makeRun(journal, "run-plain", "completed");
    expect(artifactsOf("run-plain", journal)).toEqual({});
  });

  it("zero rows / unknown run ⇒ whole field absent (empty array reads like \"ran but no output\")", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-empty", "completed");
    expect(artifactsOf("run-empty", journal)).toEqual({});
    expect(artifactsOf("run-unknown", journal)).toEqual({});
  });

  it("Multiple rows with the same ID are grouped into one, versions are sorted in ascending order, and the top field takes the latest version.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-versions", "completed");
    putArtifact(journal, "run-versions", 1, {
      id: "audit",
      kind: "file",
      version: 1,
      title: "legacy",
      contentType: "text/plain",
      sourcePath: "out/audit.txt",
      bytes: 10,
      uri: "pixcode-artifact://one",
      publishedAt: 1,
    });
    putArtifact(journal, "run-versions", 2, {
      id: "audit",
      kind: "file",
      version: 2,
      title: "audit report",
      contentType: "application/pdf",
      sourcePath: "out/audit.pdf",
      bytes: 4_096,
      uri: "pixcode-artifact://two",
      publishedAt: 2,
    });

    const { artifacts } = artifactsOf("run-versions", journal);
    expect(artifacts).toHaveLength(1);
    const audit = artifacts![0]!;
    expect(audit.id).toBe("audit");
    expect(audit.version).toBe(2);
    expect(audit.title).toBe("audit report");
    expect(audit.contentType).toBe("application/pdf");
    expect(audit.sourcePath).toBe("out/audit.pdf");
    // The version history is kept intact and in ascending order; bytes and uri are only hung on the version item.
    expect(audit.versions.map((version) => version.version)).toEqual([1, 2]);
    expect(audit.versions[1]?.bytes).toBe(4_096);
    expect(audit.versions[0]?.uri).toBe("pixcode-artifact://one");
    // There are always 0 content products.
    expect(audit.itemCount).toBe(0);
  });

  // Deliverable (docs/dynamic-workflow/authoring.md "Ids, tags and versions"): The flag is stamped by the engine on the version record,
  // Stick by id; Projection lifts it to the top and lets it take the lead - the order is determined once here, and every upper bound downstream cannot cut it.
  it("primary is raised from the version record to the top level, with the deliverables taking the lead and the rest maintaining the order of first release.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-primary", "completed");
    putArtifact(journal, "run-primary", 1, { id: "perf", kind: "chart", version: 1, publishedAt: 1 });
    putArtifact(journal, "run-primary", 2, { id: "notes-a", kind: "markdown", version: 1, publishedAt: 2 });
    putArtifact(journal, "run-primary", 3, { id: "notes-b", kind: "markdown", version: 1, publishedAt: 3 });
    putArtifact(journal, "run-primary", 4, {
      id: "report",
      kind: "markdown",
      version: 1,
      title: "audit report",
      description: "conclusions and remediation suggestions",
      primary: true,
      publishedAt: 4,
    });
    putArtifact(journal, "run-primary", 5, {
      id: "report",
      kind: "markdown",
      version: 2,
      title: "audit report",
      primary: true,
      publishedAt: 5,
    });

    const { artifacts } = artifactsOf("run-primary", journal);
    expect(artifacts!.map((artifact) => artifact.id)).toEqual(["report", "perf", "notes-a", "notes-b"]);
    const report = artifacts![0]!;
    expect(report.primary).toBe(true);
    expect(report.versions.map((version) => version.primary)).toEqual([true, true]);
    // The key for non-deliverables is absent, not false.
    for (const other of artifacts!.slice(1)) expect("primary" in other).toBe(false);
    for (const version of artifacts![1]!.versions) expect("primary" in version).toBe(false);
  });

  it("The order and shape of no deliverables are exactly the same as the lines dropped by the old CLI (flags are never inferred)", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-no-primary", "completed");
    putArtifact(journal, "run-no-primary", 1, { id: "b", kind: "markdown", version: 1, publishedAt: 1 });
    putArtifact(journal, "run-no-primary", 2, { id: "a", kind: "markdown", version: 1, publishedAt: 2 });
    const { artifacts } = artifactsOf("run-no-primary", journal);
    expect(artifacts!.map((artifact) => artifact.id)).toEqual(["b", "a"]);
    expect(artifacts!.some((artifact) => "primary" in artifact)).toBe(false);
  });

  it("The failed release does not enter the version history (it does not occupy the id or version number)", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-failed", "completed");
    putArtifact(journal, "run-failed", 1, {
      id: "audit",
      kind: "file",
      version: 1,
      publishedAt: 1,
    });
    putArtifact(
      journal,
      "run-failed",
      2,
      { id: "audit" },
      { status: "failed", artifactId: "audit" },
    );

    const { artifacts } = artifactsOf("run-failed", journal);
    expect(artifacts).toHaveLength(1);
    expect(artifacts![0]!.versions).toHaveLength(1);
    expect(artifacts![0]!.version).toBe(1);
  });

  it("itemCount only counts report rows with the id label; unlabeled ones and other ids are not counted.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-items", "completed");
    putArtifact(journal, "run-items", 1, {
      id: "perf",
      kind: "chart",
      version: 1,
      publishedAt: 1,
      spec: { x: { field: "round" }, y: { field: "ms" } },
    });
    putArtifact(journal, "run-items", 2, {
      id: "board",
      kind: "board",
      version: 1,
      publishedAt: 2,
      spec: { key: "id", status: "state", columns: ["todo"] },
    });
    putTaggedReport(journal, "run-items", 1, "perf");
    putTaggedReport(journal, "run-items", 2, "perf");
    putTaggedReport(journal, "run-items", 3, "board");
    putTaggedReport(journal, "run-items", 4);

    const { artifacts } = artifactsOf("run-items", journal);
    expect(artifacts?.map((artifact) => [artifact.id, artifact.itemCount])).toEqual([
      ["perf", 2],
      ["board", 1],
    ]);
    // The spec of the preset Kanban board is brought out as is (the UI is rendered according to it).
    expect(artifacts![0]!.spec).toEqual({ x: { field: "round" }, y: { field: "ms" } });
  });

  /**
   * There are 50 rows in the central page, and this function is called once for each row: the `itemCount` of the content product is always 0. Scanning the entire table for it is pure waste.
   * This assertion is the only stop on that path.
   */
  it("Do not scan the node table when there are only content products; scan once when there is a preset billboard.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-content", "completed");
    putArtifact(journal, "run-content", 1, {
      id: "notes",
      kind: "markdown",
      version: 1,
      publishedAt: 1,
    });
    const contentSpy = vi.spyOn(journal, "listNodes");
    contentSpy.mockClear();
    artifactsOf("run-content", journal);
    // listArtifactRows itself will call listNodes (implementation details of memory double), so the criterion is "no purpose"
    // "Count again": once to query by yourself, and the second time to count.
    expect(contentSpy).toHaveBeenCalledTimes(1);

    makeRun(journal, "run-preset", "completed");
    putArtifact(journal, "run-preset", 1, {
      id: "perf",
      kind: "chart",
      version: 1,
      publishedAt: 1,
      spec: {},
    });
    contentSpy.mockClear();
    artifactsOf("run-preset", journal);
    expect(contentSpy).toHaveBeenCalledTimes(2);
  });

  it("Lines with different shapes are skipped entirely: non-object result, missing version, unknown kind", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-bad", "completed");
    journal.putNode({
      runId: "run-bad",
      siteId: "artifact#1",
      ordinal: 1,
      kind: "artifact",
      inputHash: "h1",
      status: "completed",
      artifactId: "a",
      result: "not an object",
    });
    putArtifact(journal, "run-bad", 2, { id: "b", kind: "file", publishedAt: 1 });
    putArtifact(journal, "run-bad", 3, { id: "c", kind: "hologram", version: 1, publishedAt: 1 });
    putArtifact(journal, "run-bad", 4, { id: "d", kind: "file", version: 1, publishedAt: 1 });

    const { artifacts } = artifactsOf("run-bad", journal);
    expect(artifacts?.map((artifact) => artifact.id)).toEqual(["d"]);
  });

  // driver always writes publishedAt (it is only optional depending on the engine type). Give 0 instead of dropping rows when absent: one without
  // The product of the timestamp is still visible, throwing it away will make the version number look holey in the UI.
  it("The old row without publishedAt is still readable and the timestamp falls to 0", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-old", "completed");
    putArtifact(journal, "run-old", 1, { id: "legacy", kind: "markdown", version: 1 });
    const { artifacts } = artifactsOf("run-old", journal);
    expect(artifacts![0]!.versions[0]?.publishedAt).toBe(0);
  });
});

describe("snapshotOf — artifacts on a final state snapshot", () => {
  function entryFor(): Map<string, RunRegistryEntry> {
    return new Map();
  }

  it("Artifacts are only included in the final state; not a single line of the running snapshot is read.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-live", "running");
    putArtifact(journal, "run-live", 1, {
      id: "notes",
      kind: "markdown",
      version: 1,
      publishedAt: 1,
    });
    const listNodes = vi.spyOn(journal, "listNodes");

    const running = snapshotOf("run-live", entryFor(), journal);
    expect(running?.status).toBe("running");
    expect(running && "artifacts" in running).toBe(false);
    expect(running && "reports" in running).toBe(false);
    // When flying, neither the node table nor the product row is scanned: `getTask` will be polled repeatedly by the background tracker.
    expect(listNodes).not.toHaveBeenCalled();

    journal.updateRunStatus("run-live", "completed", { result: "done" });
    const settled = snapshotOf("run-live", entryFor(), journal);
    expect(settled?.artifacts).toHaveLength(1);
    expect(settled?.artifacts?.[0]?.id).toBe("notes");
    // ⚠ Two artifacts are juxtaposed: `output` is the top-level return value of the script, and `artifacts` is the output published to the user.
    expect(settled?.output).toBe("done");
  });

  it("errored has the same artifacts as stopped snapshots (things delivered halfway are still in front of the user)", () => {
    // The status of the snapshot base class is a common vocabulary for background task trackers (errored → failed, stopped → canceled);
    // The real word is on runStatus (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
    for (const [status, taskStatus] of [
      ["errored", "failed"],
      ["stopped", "cancelled"],
    ] as const) {
      const journal = new ArtifactAwareJournalStore();
      const runId = `run-${status}`;
      makeRun(journal, runId, "running");
      putArtifact(journal, runId, 1, { id: "notes", kind: "markdown", version: 1, publishedAt: 1 });
      journal.updateRunStatus(runId, status, {
        ...(status === "stopped" ? { stopReason: "interrupted" as const } : {}),
        failure: { code: status === "stopped" ? "Interrupted" : "DriverError", message: "boom" },
      });

      const snapshot = snapshotOf(runId, entryFor(), journal);
      expect(snapshot?.status).toBe(taskStatus);
      expect(snapshot?.runStatus).toBe(status);
      expect(snapshot?.artifacts).toHaveLength(1);
    }
  });

  it("The whole field is absent when the part is in use; it is also absent when the journal does not have the ability.", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-none", "completed");
    const snapshot = snapshotOf("run-none", entryFor(), journal);
    expect(snapshot && "artifacts" in snapshot).toBe(false);

    const plain = new InMemoryJournalStore();
    makeRun(plain, "run-plain", "completed");
    putArtifact(plain, "run-plain", 1, {
      id: "notes",
      kind: "markdown",
      version: 1,
      publishedAt: 1,
    });
    const plainSnapshot = snapshotOf("run-plain", entryFor(), plain);
    expect(plainSnapshot && "artifacts" in plainSnapshot).toBe(false);
  });

  // The reading shape of the final state snapshot (docs/execution-engine.md "Reading the journal"): report item read only
  // The bounds of the snapshot, the total number is count, and the tag count is read-only metadata - no read reads the entire node table together with the item.
  it("reads report items only up to the snapshot bound and counts everything else", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-share", "running");
    putArtifact(journal, "run-share", 1, {
      id: "perf",
      kind: "chart",
      version: 1,
      publishedAt: 1,
      spec: {},
    });
    putTaggedReport(journal, "run-share", 1, "perf");
    putTaggedReport(journal, "run-share", 2);
    journal.updateRunStatus("run-share", "completed");
    const listNodes = vi.spyOn(journal, "listNodes");

    const snapshot = snapshotOf("run-share", entryFor(), journal);
    expect(snapshot?.reports).toHaveLength(2);
    expect(snapshot?.reportCount).toBe(2);
    expect(snapshot?.artifacts?.[0]?.itemCount).toBe(1);
    expect(listNodes.mock.calls.map(([, opts]) => opts)).toEqual([
      { kinds: ["report"], withResult: true, limit: 256, maxResultBytes: 8 * 1024 * 1024 },
      // Memory double for listArtifactRows
      { kinds: ["artifact"], withResult: true },
      // The store without countTaggedReports returns to reading report metadata (without item)
      { kinds: ["report"], withResult: false },
    ]);
  });

  it("carries the first 256 items and the true total when a run reported more", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-many", "running");
    for (let ordinal = 1; ordinal <= 300; ordinal += 1)
      putTaggedReport(journal, "run-many", ordinal);
    journal.updateRunStatus("run-many", "completed");

    const snapshot = snapshotOf("run-many", entryFor(), journal);
    expect(snapshot?.reportCount).toBe(300);
    expect(snapshot?.reports).toHaveLength(256);
    // Reporting order: first 256 items, none will be skipped.
    expect(snapshot?.reports?.[0]).toEqual({ round: 1 });
    expect(snapshot?.reports?.[255]).toEqual({ round: 256 });
  });

  it("leaves reports and reportCount out when the run reported nothing", () => {
    const journal = new ArtifactAwareJournalStore();
    makeRun(journal, "run-quiet", "completed");
    const snapshot = snapshotOf("run-quiet", entryFor(), journal);
    expect(snapshot && "reports" in snapshot).toBe(false);
    expect(snapshot && "reportCount" in snapshot).toBe(false);
  });
});
