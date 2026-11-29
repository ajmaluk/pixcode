/**
 * User interface product on the engine side (docs/dynamic-workflow/authoring.md "Journal rows and events" two lines + error code table).
 * The compilation side is in tests/artifacts.test.ts.
 *
 * ⚠ Terminology: The artifacts of this file are always **user interface products** (the outputs released by the script for users to see), not
 * `RunSettlement.artifact` (the top-level return value of the script, it is normal to call it artifact in other tests).
 */

import { describe, expect, it } from "vitest";
import {
  InMemoryJournalStore,
  WorkflowEngine,
  WorkflowError,
  type ArtifactVersionRecord,
  type Caps,
} from "../../src/engine/index.js";
import { ARTIFACT_CAPS } from "../../src/facade/artifact-caps.js";
import { FakeDriver, type FakeDriverOptions } from "./fake-driver.js";

const RUN = "run";
const CHART = { x: { field: "round" }, y: { field: "ms" } };

function setup(opts: { journal?: InMemoryJournalStore; caps?: Caps } & FakeDriverOptions = {}) {
  const { journal: given, caps, ...driverOptions } = opts;
  const journal = given ?? new InMemoryJournalStore();
  const driver = new FakeDriver(journal, driverOptions);
  const engine = new WorkflowEngine({
    runId: RUN,
    driver,
    caps: caps ?? { maxConcurrency: 16 },
    askSpecs: new Map(),
    validate: () => [],
  });
  return { journal, driver, engine };
}

/** The entire payload of a certain type of event (asserted event flow). */
const published = (driver: FakeDriver): ArtifactVersionRecord[] =>
  driver.eventsOfType("artifact-published").map((event) => event.artifact);

/** Capture a run-level failure (settled after failRun is cashed into errored). */
async function failure(engine: WorkflowEngine): Promise<WorkflowError> {
  const settlement = await engine.settled;
  if (settlement.status !== "errored")
    throw new Error(`expected errored, got ${settlement.status}`);
  return settlement.error;
}

describe("publishArtifact — content member", () => {
  it("Publish via driver, drop completed line, send artifact-published, and give ref to script", async () => {
    const { engine, driver, journal } = setup();
    const ref = await engine.publishArtifact("artifact#1", "file", [
      "book",
      "out/book.pdf",
      { title: "Book" },
    ]);

    expect(ref).toEqual({ id: "book", version: 1 });
    // The request shape received by the driver: the version number is calculated and passed on by the engine (it must be included in the toolCallId of the store).
    expect(driver.artifactPublishes).toEqual([
      {
        runId: RUN,
        siteId: "artifact#1",
        ordinal: 1,
        op: "file",
        id: "book",
        version: 1,
        path: "out/book.pdf",
        opts: { title: "Book" },
      },
    ]);
    const node = journal.getNode(RUN, "artifact#1", 1);
    expect(node?.kind).toBe("artifact");
    expect(node?.status).toBe("completed");
    expect(node?.artifactId).toBe("book");
    expect((node?.result as ArtifactVersionRecord | undefined)?.uri).toBe(
      "pixcode-artifact://fake/book/1",
    );
    expect(published(driver).map((r) => [r.id, r.version])).toEqual([["book", 1]]);
  });

  it("Re-release with the same id is a new version, and the version number is derived from the number of completed lines.", async () => {
    const { engine } = setup();
    const first = await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    const second = await engine.publishArtifact("artifact#1", "file", ["book", "b.pdf"]);
    expect([first.version, second.version]).toEqual([1, 2]);
  });

  it("markdown uses content instead of path", async () => {
    const { engine, driver } = setup();
    await engine.publishArtifact("artifact#1", "markdown", ["notes", "# hi"]);
    expect(driver.artifactPublishes[0]?.content).toBe("# hi");
    expect(driver.artifactPublishes[0]?.path).toBeUndefined();
  });

  it("A journal hit is a short circuit: the driver is not adjusted and the event is not retransmitted.", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    await first.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    const ref = await resumed.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    expect(ref).toEqual({ id: "book", version: 1 });
    expect(resumed.driver.artifactPublishes).toEqual([]);
    expect(published(resumed.driver)).toEqual([]);
  });

  it("Version numbers are consecutive across resumes", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    await first.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    // The first call replays the hit (v1), the second is the new ordinal: if the version count was not restored from the journal, it would be 1.
    await resumed.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    const next = await resumed.engine.publishArtifact("artifact#1", "file", ["book", "b.pdf"]);
    expect(next.version).toBe(2);
  });

  it("If the inputHash is mismatched, the entire run will fail (never silent offset)", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    await first.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    await expect(
      resumed.engine.publishArtifact("artifact#1", "file", ["book", "OTHER.pdf"]),
    ).rejects.toMatchObject({ code: "InputHashMismatch" });
    expect((await failure(resumed.engine)).code).toBe("InputHashMismatch");
  });

  it("Version 17 was rejected (node ​​level, script can catch), run continues to live", async () => {
    const { engine } = setup();
    for (let i = 1; i <= ARTIFACT_CAPS.maxVersionsPerArtifact; i++) {
      await engine.publishArtifact("artifact#1", "file", ["book", `v${i}.pdf`]);
    }
    await expect(
      engine.publishArtifact("artifact#1", "file", ["book", "v17.pdf"]),
    ).rejects.toMatchObject({ code: "ArtifactVersionCapExceeded" });
    expect(engine.status()).toBe("running");
  });

  it("33rd id rejected", async () => {
    const { engine } = setup();
    for (let i = 1; i <= ARTIFACT_CAPS.maxArtifactsPerRun; i++) {
      await engine.publishArtifact("artifact#1", "markdown", [`doc${i}`, "x"]);
    }
    await expect(
      engine.publishArtifact("artifact#1", "markdown", ["overflow", "x"]),
    ).rejects.toMatchObject({ code: "ArtifactCapExceeded" });
  });

  it("Reusing an id across member categories is a node-level rejection", async () => {
    const { engine } = setup();
    await engine.publishArtifact("artifact#1", "file", ["x", "a.pdf"]);
    await expect(
      engine.publishArtifact("artifact#2", "markdown", ["x", "hi"]),
    ).rejects.toMatchObject({ code: "ArtifactKindMismatch" });
    expect(engine.status()).toBe("running");
  });

  it("Assembly with no product storage loudly rejects and fails in the journal", async () => {
    const { engine, journal, driver } = setup({ withoutArtifactStore: true });
    await expect(
      engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]),
    ).rejects.toMatchObject({ code: "ArtifactStoreUnavailable" });
    const node = journal.getNode(RUN, "artifact#1", 1);
    expect(node?.status).toBe("failed");
    expect(node?.error?.code).toBe("ArtifactStoreUnavailable");
    expect(node?.artifactId).toBe("book");
    // Failure sends its own event, with what it takes to render a failure card.
    expect(published(driver)).toEqual([]);
    expect(driver.eventsOfType("artifact-failed")).toEqual([
      {
        type: "artifact-failed",
        instance: { siteId: "artifact#1", ordinal: 1 },
        id: "book",
        op: "file",
        error: node?.error,
      },
    ]);
  });

  // 2026-09-04 Ruling: The product site does not enter any images, so a node-settled line dropped on it will appear in the run panel.
  // Becomes an unknown node (the projection reduces node-settled into nodes[], and the layer cannot find it by site id).
  it("Failure **not** issued node-settled——the product site has no nodes to settle in the graph", async () => {
    const { engine, driver } = setup({ withoutArtifactStore: true });
    await expect(
      engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]),
    ).rejects.toMatchObject({ code: "ArtifactStoreUnavailable" });
    expect(driver.eventsOfType("node-settled")).toEqual([]);
    expect(driver.eventsOfType("node-queued")).toEqual([]);
    expect(driver.eventsOfType("node-dispatched")).toEqual([]);
  });

  // Duality on the success side (the parity with report is intentional): only artifact-published, no node lifecycle.
  it("If successful, only artifact-published will be sent, and no node life cycle events will be sent.", async () => {
    const { engine, driver } = setup();
    await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]);
    expect(driver.eventsOfType("artifact-published")).toHaveLength(1);
    for (const type of ["node-queued", "node-dispatched", "node-settled"] as const) {
      expect(driver.eventsOfType(type)).toEqual([]);
    }
  });

  it("replay hits a failed record and does not resend the event", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal, withoutArtifactStore: true });
    await expect(
      first.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]),
    ).rejects.toMatchObject({ code: "ArtifactStoreUnavailable" });
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    await expect(
      resumed.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf"]),
    ).rejects.toMatchObject({ code: "ArtifactStoreUnavailable" });
    expect(resumed.driver.artifactPublishes).toEqual([]);
    expect(resumed.driver.eventsOfType("artifact-failed")).toEqual([]);
    expect(resumed.driver.eventsOfType("artifact-published")).toEqual([]);
  });

  // Guardrails in the shape of actual parameters are deterministic rejections: the conclusion is determined only by args, there is no driver round trip, so it is neither feasible nor feasible.
  // There is no event - there is no ID to write, and making one up will make readers think that there is such a product.
  it("If the actual parameter shape is incorrect, it will be directly rejected without any execution or event.", async () => {
    const { engine, journal, driver } = setup();
    await expect(engine.publishArtifact("artifact#1", "file", [42, "a.pdf"])).rejects.toMatchObject(
      { code: "DriverError" },
    );
    await expect(
      engine.publishArtifact("artifact#2", "markdown", ["notes", 7]),
    ).rejects.toMatchObject({ code: "DriverError" });
    expect(
      journal
        .listNodes(RUN, { kinds: "all", withResult: true })
        .filter((n) => n.kind === "artifact"),
    ).toEqual([]);
    expect(driver.eventsOfType("artifact-failed")).toEqual([]);
  });

  it("Driver rejection is node failed + catchable structured error", async () => {
    const { engine, journal, driver } = setup({ deferArtifactPublishes: true });
    const promise = engine.publishArtifact("artifact#1", "file", ["book", "missing.pdf"]);
    driver.artifactDeferrals[0]?.reject(
      new WorkflowError("ArtifactSourceMissing", "out/book.pdf does not exist"),
    );
    await expect(promise).rejects.toMatchObject({ code: "ArtifactSourceMissing" });
    expect(journal.getNode(RUN, "artifact#1", 1)?.status).toBe("failed");
    expect(driver.eventsOfType("artifact-failed").map((e) => [e.id, e.op, e.error.code])).toEqual([
      ["book", "file", "ArtifactSourceMissing"],
    ]);
    expect(engine.status()).toBe("running");
  });

  it("A failed release does not occupy the id quota, and retry will still be version 1.", async () => {
    const { engine, driver } = setup({ deferArtifactPublishes: true });
    const first = engine.publishArtifact("artifact#1", "file", ["book", "missing.pdf"]);
    driver.artifactDeferrals[0]?.reject(new WorkflowError("ArtifactSourceMissing", "no"));
    await expect(first).rejects.toMatchObject({ code: "ArtifactSourceMissing" });

    const second = engine.publishArtifact("artifact#1", "file", ["book", "now-there.pdf"]);
    driver.artifactDeferrals[1]?.resolve({ id: "book", kind: "file", version: 1 });
    expect(await second).toEqual({ id: "book", version: 1 });
  });
});

describe("primary（docs/dynamic-workflow/authoring.md「Ids, tags and versions」）", () => {
  it("The engine puts the flag on the record, and events and journal lines carry it", async () => {
    const { engine, driver, journal } = setup();
    await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: true }]);
    expect(published(driver)[0]?.primary).toBe(true);
    expect(journal.getNode(RUN, "artifact#1", 1)?.result).toMatchObject({ primary: true });
    // Unlabeled records do not have this key (absent is not false).
    await engine.publishArtifact("artifact#2", "file", ["notes", "n.pdf"]);
    expect("primary" in (published(driver)[1] ?? {})).toBe(false);
  });

  it("Stick by id: The next version will not write primary again, so it will still be primary.", async () => {
    const { engine, driver } = setup();
    await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: true }]);
    await engine.publishArtifact("artifact#1", "file", ["book", "b.pdf"]);
    expect(published(driver).map((r) => [r.version, r.primary])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it("The second id wants to be the primary, which is a node-level rejection: failed line + artifact-failed, run continues to live.", async () => {
    const { engine, driver, journal } = setup();
    await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: true }]);
    await expect(
      engine.publishArtifact("artifact#2", "markdown", ["notes", "hi", { primary: true }]),
    ).rejects.toMatchObject({ code: "ArtifactPrimaryConflict" });
    expect(journal.getNode(RUN, "artifact#2", 1)?.status).toBe("failed");
    expect(driver.eventsOfType("artifact-failed")).toHaveLength(1);
    expect(engine.status()).toBe("running");
    // The losing one did not occupy the ID: it will be posted again without the flag, which is its first version.
    const ref = await engine.publishArtifact("artifact#2", "markdown", ["notes", "hi"]);
    expect(ref.version).toBe(1);
  });

  it("The two concurrent primary releases have passed the admission, and the one that arrived later will take the failure path during settlement.", async () => {
    const { engine, driver } = setup();
    const results = await Promise.allSettled([
      engine.publishArtifact("artifact#1", "file", ["a", "a.pdf", { primary: true }]),
      engine.publishArtifact("artifact#2", "file", ["b", "b.pdf", { primary: true }]),
    ]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(published(driver).map((r) => r.id)).toEqual(["a"]);
    expect(driver.eventsOfType("artifact-failed")[0]?.error.code).toBe("ArtifactPrimaryConflict");
  });

  it("The failed record replay is still rejected and the flag is not claimed.", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    await first.engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: true }]);
    await expect(
      first.engine.publishArtifact("artifact#2", "file", ["other", "o.pdf", { primary: true }]),
    ).rejects.toMatchObject({ code: "ArtifactPrimaryConflict" });
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    await resumed.engine.publishArtifact("artifact#1", "file", [
      "book",
      "a.pdf",
      { primary: true },
    ]);
    await expect(
      resumed.engine.publishArtifact("artifact#2", "file", ["other", "o.pdf", { primary: true }]),
    ).rejects.toMatchObject({ code: "ArtifactPrimaryConflict" });
    // Resume reconstruction: book is still primary, so the third id is also rejected.
    await expect(
      resumed.engine.publishArtifact("artifact#3", "file", ["third", "t.pdf", { primary: true }]),
    ).rejects.toMatchObject({ code: "ArtifactPrimaryConflict" });
    expect(resumed.driver.artifactPublishes).toEqual([]);
  });

  it("A non-Boolean primary is a deterministic guardrail: DriverError, no fallback, no events", async () => {
    const { engine, driver, journal } = setup();
    await expect(
      engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: "yes" }]),
    ).rejects.toMatchObject({ code: "DriverError" });
    expect(journal.getNode(RUN, "artifact#1", 1)).toBeUndefined();
    expect(driver.eventsOfType("artifact-failed")).toEqual([]);
  });

  it("Preset can also be used as primary: record with flag; second id is marked with failRun", async () => {
    const { engine, driver } = setup();
    engine.declareArtifact("artifact#1", "board", [
      "triage",
      { key: "id", status: "s", columns: ["x"], primary: true },
    ]);
    expect(published(driver)[0]?.primary).toBe(true);
    engine.declareArtifact("artifact#2", "chart", ["perf", { ...CHART, primary: true }]);
    expect((await failure(engine)).code).toBe("ArtifactPrimaryConflict");
  });

  it("The content primary comes first, and the preset is marked with primary, which is also a failRun.", async () => {
    const { engine } = setup();
    await engine.publishArtifact("artifact#1", "file", ["book", "a.pdf", { primary: true }]);
    engine.declareArtifact("artifact#2", "chart", ["perf", { ...CHART, primary: true }]);
    expect((await failure(engine)).code).toBe("ArtifactPrimaryConflict");
  });

  it("The non-boolean primary in spec is ArtifactSpecInvalid", async () => {
    const { engine } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", { ...CHART, primary: 1 }]);
    const err = await failure(engine);
    expect(err.code).toBe("ArtifactSpecInvalid");
    expect(err.message).toContain("primary must be a boolean");
  });
});

describe("declareArtifact — prefab member", () => {
  it("Drop a line completed, send artifact-published, spec and title are both in the record", () => {
    const { engine, driver, journal } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", { ...CHART, title: "performance" }]);

    const node = journal.getNode(RUN, "artifact#1", 1);
    expect(node?.kind).toBe("artifact");
    expect(node?.status).toBe("completed");
    expect(node?.artifactId).toBe("perf");
    const record = node?.result as ArtifactVersionRecord;
    expect(record).toMatchObject({ id: "perf", kind: "chart", version: 1, title: "performance" });
    expect(record.spec).toEqual({ ...CHART, title: "performance" });
    expect(published(driver)).toHaveLength(1);
  });

  it("Without driver", () => {
    const { engine, driver } = setup();
    engine.declareArtifact("artifact#1", "table", ["rows", { columns: [{ field: "n" }] }]);
    expect(driver.artifactPublishes).toEqual([]);
  });

  it("Repeated declarations with the same id and the same spec are idempotent no-op: no new lines and no events.", () => {
    const { engine, driver, journal } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    engine.declareArtifact("artifact#2", "chart", ["perf", { ...CHART }]);
    expect(published(driver)).toHaveLength(1);
    expect(journal.getNode(RUN, "artifact#2", 1)).toBeUndefined();
    expect(
      journal
        .listNodes(RUN, { kinds: "all", withResult: true })
        .filter((n) => n.kind === "artifact"),
    ).toHaveLength(1);
  });

  it("The same id but different spec will cause the entire run to fail (void returns no rejected channel)", async () => {
    const { engine } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    engine.declareArtifact("artifact#2", "chart", [
      "perf",
      { x: { field: "round" }, y: { field: "OTHER" } },
    ]);
    expect((await failure(engine)).code).toBe("ArtifactRedeclared");
  });

  it("The spec shape is invalid, that is, failRun. The message tells you what is wrong.", async () => {
    const { engine } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", { x: { field: "" }, y: CHART.y }]);
    const error = await failure(engine);
    expect(error.code).toBe("ArtifactSpecInvalid");
    expect(error.message).toContain("x.field");
  });

  it("Each preset is checked against its own required fields", async () => {
    const cases: Array<[Parameters<WorkflowEngine["declareArtifact"]>[1], unknown]> = [
      ["chart", { x: { field: "r" } }],
      ["table", { columns: [] }],
      ["metrics", { metrics: "not a list" }],
      ["board", { key: "id", status: "s", columns: [] }],
    ];
    for (const [op, spec] of cases) {
      const { engine } = setup();
      engine.declareArtifact("artifact#1", op, ["x", spec]);
      expect((await failure(engine)).code).toBe("ArtifactSpecInvalid");
    }
  });

  it("The two titles of the board are verified separately: title is the name of the board, and cardTitle is the field name.", async () => {
    const good = setup();
    good.engine.declareArtifact("artifact#1", "board", [
      "b",
      { title: "memory regression", key: "id", status: "state", columns: ["todo"], cardTitle: "name" },
    ]);
    expect(good.engine.status()).toBe("running");

    const bad = setup();
    bad.engine.declareArtifact("artifact#1", "board", [
      "b",
      { key: "id", status: "state", columns: ["todo"], cardTitle: "" },
    ]);
    const error = await failure(bad.engine);
    expect(error.code).toBe("ArtifactSpecInvalid");
    expect(error.message).toContain("cardTitle");
  });

  it("Overly long titles and oversized specs are both illegal specs.", async () => {
    const long = setup();
    long.engine.declareArtifact("artifact#1", "chart", [
      "perf",
      { ...CHART, title: "x".repeat(ARTIFACT_CAPS.maxTitleLength + 1) },
    ]);
    expect((await failure(long.engine)).code).toBe("ArtifactSpecInvalid");

    const big = setup();
    big.engine.declareArtifact("artifact#1", "table", [
      "rows",
      { columns: [{ field: "n", label: "y".repeat(ARTIFACT_CAPS.maxSpecSerializedBytes + 1) }] },
    ]);
    expect((await failure(big.engine)).code).toBe("ArtifactSpecInvalid");
  });

  it("The preset and content share the same id, which is failRun (the preset family does not have a reject channel)", async () => {
    const { engine } = setup();
    await engine.publishArtifact("artifact#1", "markdown", ["x", "hi"]);
    engine.declareArtifact("artifact#2", "chart", ["x", CHART]);
    expect((await failure(engine)).code).toBe("ArtifactKindMismatch");
  });

  it("The 33rd id causes run to fail", async () => {
    const { engine } = setup();
    for (let i = 1; i <= ARTIFACT_CAPS.maxArtifactsPerRun; i++) {
      engine.declareArtifact(`artifact#${i}`, "chart", [`c${i}`, CHART]);
    }
    engine.declareArtifact("artifact#33", "chart", ["overflow", CHART]);
    expect((await failure(engine)).code).toBe("ArtifactCapExceeded");
  });

  it("replay silently skips when hit", () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    first.engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    resumed.engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    expect(published(resumed.driver)).toEqual([]);
    expect(
      journal
        .listNodes(RUN, { kinds: "all", withResult: true })
        .filter((n) => n.kind === "artifact"),
    ).toHaveLength(1);
  });

  it("After resume, it will still be recognized that this id has been declared (idempotency and labels rely on it)", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    first.engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    first.engine.complete(undefined);

    const resumed = setup({ journal });
    resumed.engine.report("report#1", { round: 1 }, "perf");
    expect(resumed.driver.eventsOfType("report")[0]?.artifactId).toBe("perf");
    expect(resumed.engine.status()).toBe("running");
  });
});

describe("report product tags", () => {
  it("Labels fall on node rows and events", () => {
    const { engine, driver, journal } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    engine.report("report#1", { round: 1, ms: 12 }, "perf");

    expect(journal.getNode(RUN, "report#1", 1)?.artifactId).toBe("perf");
    const event = driver.eventsOfType("report")[0];
    expect(event?.artifactId).toBe("perf");
    expect(event?.item).toEqual({ round: 1, ms: 12 });
  });

  it("Untagged reports do not grow artifactId keys", () => {
    const { engine, driver, journal } = setup();
    engine.report("report#1", { a: 1 });
    expect(journal.getNode(RUN, "report#1", 1)?.artifactId).toBeUndefined();
    expect(driver.eventsOfType("report")[0]?.artifactId).toBeUndefined();
  });

  it("The tag points to the undeclared id i.e. failRun and the message lists the declared presets", async () => {
    const { engine } = setup();
    engine.declareArtifact("artifact#1", "chart", ["perf", CHART]);
    engine.report("report#1", { a: 1 }, "nope");
    const error = await failure(engine);
    expect(error.code).toBe("ArtifactUndeclared");
    expect(error.message).toContain("perf");
  });

  it("The tag pointing to the content artifact is also ArtifactUndeclared (it is not a preset)", async () => {
    const { engine } = setup();
    await engine.publishArtifact("artifact#1", "markdown", ["doc", "hi"]);
    engine.report("report#1", { a: 1 }, "doc");
    expect((await failure(engine)).code).toBe("ArtifactUndeclared");
  });
});
