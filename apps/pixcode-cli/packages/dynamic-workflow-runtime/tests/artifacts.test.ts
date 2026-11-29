/**
 * User surface artifacts (docs/dynamic-workflow/authoring.md) pass through the entire pipeline: real script → lowering → sandbox
 * Child process → NDJSON wire protocol → engine core → driver. This document is focused on the section of the **Line Agreement**: Members of the two communities each
 * Which channel to take, whether the label can cross the boundary, and whether the rejection can be caught by the script.
 *
 * ⚠ Terminology: artifact here is the user-side artifact; `settlement.artifact` is the top-level return value of the script - the same
 * The presence of both meanings of a word in one file is the raison d'être of spec's "terminology" list.
 */

import { describe, expect, it } from "vitest";
import { WorkflowError, type ArtifactVersionRecord } from "@pixcode/dynamic-workflow";
import { runScript } from "./helpers.js";

const RUN = "run";
const CHART = '{ x: { field: "round" }, y: { field: "ms" } }';

describe("e2e — Pre-built products and tagged reports", () => {
  it("The statement arrives first through the event channel, and then each label report falls on that id", async () => {
    const script = [
      `artifact.chart("perf", ${CHART});`,
      "for (const round of [1, 2, 3]) {",
      "  report({ round, ms: round * 10 }, \"perf\");",
      "}",
      "return { rounds: 3 };",
    ].join("\n");

    const { settlement, journal, driver } = await runScript(script);
    expect(settlement.status).toBe("completed");

    // Declare the artifact node in one line, with artifact_id and spec.
    const declaration = journal.getNode(RUN, "artifact#1", 1);
    expect(declaration?.kind).toBe("artifact");
    expect(declaration?.artifactId).toBe("perf");
    expect((declaration?.result as ArtifactVersionRecord | undefined)?.kind).toBe("chart");

    // The three report lines all carry the same artifact_id - the placement point of "Kanban = projection of journal".
    const reports = journal
      .listNodes(RUN, { kinds: "all", withResult: true })
      .filter((node) => node.kind === "report");
    expect(reports.map((node) => node.artifactId)).toEqual(["perf", "perf", "perf"]);
    expect(driver.eventsOfType("report").map((event) => event.artifactId)).toEqual([
      "perf",
      "perf",
      "perf",
    ]);

    // Event order: artifact-published must be earlier than the first report (same FIFO event channel).
    const types = driver.events.map((event) => event.type);
    expect(types.indexOf("artifact-published")).toBeLessThan(types.indexOf("report"));
  });

  it("Repeated declarations in the same spec are idempotent no-op, and run is completed as usual.", async () => {
    const script = [
      `artifact.chart("perf", ${CHART});`,
      `artifact.chart("perf", ${CHART});`,
      "return 1;",
    ].join("\n");
    const { settlement, driver, journal } = await runScript(script);
    expect(settlement.status).toBe("completed");
    expect(driver.eventsOfType("artifact-published")).toHaveLength(1);
    expect(
      journal
        .listNodes(RUN, { kinds: "all", withResult: true })
        .filter((node) => node.kind === "artifact"),
    ).toHaveLength(1);
  });

  it("Tag pointing to undeclared id makes the whole run fail (void returns no reject channel)", async () => {
    const { settlement } = await runScript(`report({ a: 1 }, "perf");\nreturn 1;`);
    expect(settlement.status).toBe("errored");
    if (settlement.status !== "errored") return;
    expect(settlement.error.code).toBe("ArtifactUndeclared");
  });
});

describe("e2e — content product", () => {
  it("After request/response crosses the boundary, the actual parameters are transparently transmitted according to the position, and the ref returns to the script.", async () => {
    const script = [
      'const ref = await artifact.file("book", "out/book.pdf", { title: "Book" });',
      'const notes = await artifact.markdown("notes", "# hi");',
      "return { id: ref.id, version: ref.version, notes: notes.id };",
    ].join("\n");

    const { settlement, driver, journal } = await runScript(script);
    expect(settlement).toEqual({
      status: "completed",
      artifact: { id: "book", version: 1, notes: "notes" },
    });

    expect(driver.artifactPublishes.map((r) => [r.op, r.id, r.version, r.path, r.content])).toEqual([
      ["file", "book", 1, "out/book.pdf", undefined],
      ["markdown", "notes", 1, undefined, "# hi"],
    ]);
    expect(driver.artifactPublishes[0]?.opts).toEqual({ title: "Book" });
    expect(journal.getNode(RUN, "artifact#1", 1)?.status).toBe("completed");
    expect(driver.eventsOfType("artifact-published").map((e) => e.artifact.id)).toEqual([
      "book",
      "notes",
    ]);
  });

  it("Re-release with the same id is a new version", async () => {
    const script = [
      'const a = await artifact.markdown("notes", "one");',
      'const b = await artifact.markdown("notes", "two");',
      "return [a.version, b.version];",
    ].join("\n");
    const { settlement } = await runScript(script);
    expect(settlement).toEqual({ status: "completed", artifact: [1, 2] });
  });

  it("The driver's rejection is out of bounds with a structured error, the script can catch it and continue", async () => {
    const script = [
      "let code = \"none\";",
      "try {",
      '  await artifact.file("book", "out/missing.pdf");',
      "} catch (e) {",
      "  code = (e as { code?: string }).code ?? \"no-code\";",
      "}",
      "return code;",
    ].join("\n");

    const { settlement, journal, driver } = await runScript(script, {
      artifacts: () => {
        throw new WorkflowError("ArtifactSourceMissing", "out/missing.pdf does not exist");
      },
    });
    // Gating idiom run-through: The script gets the structured code and the run is completed normally.
    expect(settlement).toEqual({ status: "completed", artifact: "ArtifactSourceMissing" });
    expect(journal.getNode(RUN, "artifact#1", 1)?.status).toBe("failed");
    expect(journal.getNode(RUN, "artifact#1", 1)?.error?.code).toBe("ArtifactSourceMissing");
    // If it fails, go to artifact-failed and do not pretend to be a node for settlement (the product site has no nodes in the graph).
    expect(driver.eventsOfType("artifact-failed").map((e) => [e.id, e.op, e.error.code])).toEqual([
      ["book", "file", "ArtifactSourceMissing"],
    ]);
    expect(driver.eventsOfType("node-settled")).toEqual([]);
  });

  it("Mixed with ask: the path written by the subagent is handed over by the script", async () => {
    const script = [
      'const writer = agent("writer");',
      'const path = await writer.ask("write the book");',
      'const ref = await artifact.file("book", path, { title: "Book" });',
      "return ref.version;",
    ].join("\n");

    const { settlement, driver } = await runScript(script, {
      asks: { "ask#1": () => ({ type: "text", finalText: "out/book.pdf" }) },
    });
    expect(settlement).toEqual({ status: "completed", artifact: 1 });
    expect(driver.artifactPublishes[0]?.path).toBe("out/book.pdf");
  });
});
