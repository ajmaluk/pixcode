/**
 * Reason for repair: journal-contract.ts reaches the upper limit of oxlint max-lines (400 lines), and the use cases of the user interface product lines (kind: "artifact", artifactId column, report label) are split into this file;
 * The public side is still exported from journal-contract.ts (`runJournalStoreContract` calls the registration functions of each topic in the original order).
 *
 * Note: Only `it(...)` is registered here, no description is opened - the grouping and use case order of the suite must be the same verbatim as before splitting.
 */

import { expect, it } from "vitest";
import type { ArtifactVersionRecord, JournalStorePort, NodeRecord } from "../engine/index.js";
import { baseRun } from "./journal-contract-helpers.js";

export function registerArtifactCases(factory: () => JournalStorePort): void {
  // ———— User interface product (docs/dynamic-workflow/authoring.md) ————
  // ⚠ The artifact here is the deliverable that the script publishes to users, not `RunSettlement.artifact`
  // (Script top-level return value). Both meanings coexist, see the "term" list of spec.

  // The drop-in shape of the content member's successful release: `kind: "artifact"`, `result` is the entire ArtifactVersionRecord,
  // `artifactId` points to the artifact it was released from. Both implementations must read back verbatim - `uri` is byte unique
  // (bytes do not enter the journal), processing or discarding it is equivalent to turning a released product into a card that cannot be opened.
  it("round-trips a completed artifact node with its version record", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const record: ArtifactVersionRecord = {
      id: "book",
      kind: "file",
      version: 2,
      title: "book of attention",
      description: "59 pages typst typesetting",
      contentType: "application/pdf",
      bytes: 1_234_567,
      uri: "pixcode-artifact://ses_parent/abc123",
      sourcePath: "out/book.pdf",
      publishedAt: 1_725_000_000_000,
      primary: true,
    };
    const node: NodeRecord = {
      runId: "r1",
      siteId: "artifact#1",
      ordinal: 2,
      kind: "artifact",
      inputHash: "ah",
      status: "completed",
      result: record,
      artifactId: "book",
    };
    store.putNode(node);

    const stored = store.getNode("r1", "artifact#1", 2);
    expect(stored).toEqual(node);
    expect(stored?.result).toEqual(record);
  });

  // Line of preset declaration: same kind, same column artifactId, except that the result contains spec instead of byte metadata.
  // The Kanban board itself does not contain data (each point of it is a row of label report), so this row is the entire record of "this Kanban board has ever existed".
  it("round-trips a preset declaration artifact node with its spec", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const record: ArtifactVersionRecord = {
      id: "perf",
      kind: "chart",
      version: 1,
      title: "Query delay",
      spec: { type: "line", x: { field: "round" }, y: [{ field: "queryMsAfter" }] },
    };
    const node: NodeRecord = {
      runId: "r1",
      siteId: "artifact#2",
      ordinal: 1,
      kind: "artifact",
      inputHash: "ph",
      status: "completed",
      result: record,
      artifactId: "perf",
    };
    store.putNode(node);
    expect(store.getNode("r1", "artifact#2", 1)).toEqual(node);
  });

  // Failed releases must be logged into the library with artifactId: the reader must be able to say "this release with this id was not successful."
  // The failed line has no result (the bytes were never written) and the error is on error - this is the same as the settled failure that must be logged
  // It's the same replay sanity requirement.
  it("round-trips a failed artifact node with its error and artifact id", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const failed: NodeRecord = {
      runId: "r1",
      siteId: "artifact#1",
      ordinal: 3,
      kind: "artifact",
      inputHash: "ah3",
      status: "failed",
      error: { code: "ArtifactSourceMissing", message: "out/book.pdf does not exist" },
      artifactId: "book",
    };
    store.putNode(failed);

    const stored = store.getNode("r1", "artifact#1", 3);
    expect(stored).toEqual(failed);
    expect(stored !== undefined && "result" in stored).toBe(false);
  });

  // The content member uses "admission running → settlement" to write twice, and putNode is the upsert of the entire replacement:
  // If the artifactId is no longer included in the settlement, the product attribution will be erased, and the release will be based on "What products are there in this run?"
  // disappears from the reading surface. The engine takes it with it both times it writes, and this pins the shape to the storage layer.
  it("keeps the artifact id across the running → settled rewrite", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const running: NodeRecord = {
      runId: "r1",
      siteId: "artifact#1",
      ordinal: 1,
      kind: "artifact",
      inputHash: "ah",
      status: "running",
      artifactId: "book",
    };
    store.putNode(running);
    expect(store.getNode("r1", "artifact#1", 1)).toEqual(running);

    store.putNode({
      ...running,
      status: "completed",
      result: { id: "book", kind: "file", version: 1 } satisfies ArtifactVersionRecord,
    });
    const settled = store.getNode("r1", "artifact#1", 1)!;
    expect(settled.status).toBe("completed");
    expect(settled.artifactId).toBe("book");
  });

  // "Kanban is the projection of journal" The point of this invariant: each point of a kanban is a line
  // `kind = "report"` ∧ `artifactId` matches. The label must therefore fall on the report line at the same time as the item.
  it("round-trips the artifact tag on a report node", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const tagged: NodeRecord = {
      runId: "r1",
      siteId: "report#1",
      ordinal: 3,
      kind: "report",
      inputHash: "rh",
      status: "completed",
      result: { round: 3, queryMsAfter: 12.5 },
      artifactId: "perf",
    };
    store.putNode(tagged);
    expect(store.getNode("r1", "report#1", 3)).toEqual(tagged);
  });

  // Untagged report, ask, world-* and history lines before 0029 do not have this column: must be resolved to **absent key**
  // rather than a key with value undefined. When fetching numbers from the Kanban board, filter rows by "artifactId matching". The extra keys will cause
  // If the entire toEqual fails, it will also make "no label" and "label is undefined" indistinguishable on the reading surface.
  it("leaves artifactId absent on nodes that carry no artifact", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const plain: NodeRecord = {
      runId: "r1",
      siteId: "report#2",
      ordinal: 1,
      kind: "report",
      inputHash: "rh2",
      status: "completed",
      result: { finding: "untagged" },
    };
    store.putNode(plain);

    const stored = store.getNode("r1", "report#2", 1)!;
    expect("artifactId" in stored).toBe(false);
    expect(stored).toEqual(plain);
  });

  // listNodes is the access point for the engine recovery product version number ("the number of completed rows with this id + 1", the same as
  // reportCount's recovery method), so the tag must also be present on the enum read surface - just reading back on getNode is not enough.
  it("returns artifactId from listNodes as well as getNode", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.putNode({
      runId: "r1",
      siteId: "artifact#1",
      ordinal: 1,
      kind: "artifact",
      inputHash: "a1",
      status: "completed",
      result: { id: "book", kind: "file", version: 1 } satisfies ArtifactVersionRecord,
      artifactId: "book",
    });
    store.putNode({
      runId: "r1",
      siteId: "report#1",
      ordinal: 1,
      kind: "report",
      inputHash: "r1h",
      status: "completed",
      result: { round: 1 },
      artifactId: "perf",
    });
    store.putNode({
      runId: "r1",
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      inputHash: "k1",
      status: "completed",
      result: "plain",
    });

    const nodes = store.listNodes("r1", { kinds: "all", withResult: true });
    expect(nodes.map((n) => n.artifactId)).toEqual(["book", "perf", undefined]);
    expect("artifactId" in nodes[2]!).toBe(false);
  });
}
