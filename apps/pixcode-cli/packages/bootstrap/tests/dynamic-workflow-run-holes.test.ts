/**
 * Leave blank host-side pure synthesis rules (dynamic-workflow-run-holes.ts; docs/execution-engine.md "Holes"):
 * The compile-time fact table, the index of `run-launched.holes`, the snapshot projection (`waiting` only listens to the engine) and the drop point mapping of completion diagnostics.
 * End-to-end (engine parking → completion → draft rewriting) is in the blank set of use cases in dynamic-workflow-run-service.test.ts.
 */

import { describe, expect, it } from "vitest";
import {
  collectSites,
  createWorkflowProgram,
  holeSiteId,
  spliceHoleBody,
  type StoredEvent,
} from "@pixcode/dynamic-workflow";
import {
  compiledHolesOf,
  mapFillDiagnostics,
  openHoleIndexes,
  phaseNamesFromEvents,
  projectRunHoles,
  type CompiledHole,
} from "../src/app/dynamic-workflow-run-holes.js";

const HOLE_SCRIPT = [
  'phase("Prepare");',
  'const a = await agent("worker").ask<{ text: string }>("do the thing");',
  'const v = await hole<string>("Verdict", `decide on ${a.text}`);',
  'phase("Wrap up");',
  'const b = await agent("closer").ask<{ text: string }>("close");',
  "return v + b.text;",
].join("\n");

// The blank id is the name key (docs/analysis.md "Sites"): taken by name, without writing the hash.
const VERDICT = holeSiteId("Verdict");

const HOLES: CompiledHole[] = [
  { siteId: VERDICT, name: "Verdict", type: "string", line: 3, open: true },
];

function stored(sequence: number, event: StoredEvent["event"], timeCreated?: number): StoredEvent {
  return { sequence, event, ...(timeCreated === undefined ? {} : { timeCreated }) };
}

describe("compiledHolesOf", () => {
  it("reads name, type argument text, call line and openness off the site table", () => {
    const table = collectSites(createWorkflowProgram(HOLE_SCRIPT));
    expect(compiledHolesOf(table)).toEqual(HOLES);
  });

  it("a filled hole is no longer open, and its body's sites carry the hole prefix", () => {
    const table = collectSites(createWorkflowProgram(HOLE_SCRIPT));
    const spliced = spliceHoleBody(HOLE_SCRIPT, table, VERDICT, 'return "ok";');
    const filled = collectSites(createWorkflowProgram(spliced!.text));
    expect(compiledHolesOf(filled)).toEqual([{ ...HOLES[0], open: false }]);
  });
});

describe("openHoleIndexes", () => {
  it("indexes the declared phase table by the names of the open holes", () => {
    expect(openHoleIndexes(["Prepare", "Verdict", "Wrap up"], HOLES)).toEqual([1]);
  });

  it("is absent without a phase table, without open holes, or when nothing matches", () => {
    expect(openHoleIndexes(undefined, HOLES)).toBeUndefined();
    expect(openHoleIndexes(["Prepare", "Verdict"], [{ ...HOLES[0]!, open: false }])).toBeUndefined();
    expect(openHoleIndexes(["Prepare", "Wrap up"], HOLES)).toBeUndefined();
  });
});

describe("phaseNamesFromEvents", () => {
  it("takes the declared table, then the effective table of the last fill", () => {
    const events = [
      stored(0, { type: "run-launched", inputId: "i", phaseNames: ["Prepare", "Verdict"], holes: [1] }),
      stored(1, {
        type: "hole-filled",
        siteId: VERDICT,
        filledAt: 5,
        phaseNames: ["Prepare", "Verdict", "Review"],
      }),
    ];
    expect(phaseNamesFromEvents(events)).toEqual(["Prepare", "Verdict", "Review"]);
    expect(phaseNamesFromEvents([events[0]!])).toEqual(["Prepare", "Verdict"]);
    expect(phaseNamesFromEvents([])).toBeUndefined();
  });
});

describe("projectRunHoles", () => {
  const reached = stored(
    3,
    { type: "hole-reached", instance: { siteId: VERDICT, ordinal: 1 }, name: "Verdict", prompt: "p" },
    1_000,
  );

  it("waiting only while the engine says the instance is parked, enriched with type, line and neighbours", () => {
    const holes = projectRunHoles({
      events: [reached],
      openHoles: [{ siteId: VERDICT, ordinal: 1, name: "Verdict", since: 1_000 }],
      holes: HOLES,
      phaseNames: ["Prepare", "Verdict", "Wrap up"],
    });
    expect(holes).toEqual([
      {
        siteId: VERDICT,
        ordinal: 1,
        name: "Verdict",
        type: "string",
        state: "waiting",
        since: 1_000,
        line: 3,
        before: "Prepare",
        after: "Wrap up",
      },
    ]);
  });

  it("a reached hole nobody is parked at (dead process) is not reported as waiting", () => {
    expect(
      projectRunHoles({
        events: [reached],
        openHoles: undefined,
        holes: HOLES,
        phaseNames: undefined,
      }),
    ).toEqual([]);
    expect(
      projectRunHoles({ events: [reached], openHoles: [], holes: HOLES, phaseNames: undefined }),
    ).toEqual([]);
  });

  it("filled comes from the hole-filled event, with the filler and the effective table's neighbours", () => {
    const filled = stored(4, {
      type: "hole-filled",
      siteId: VERDICT,
      filledAt: 2_000,
      filledBy: "sess_main",
      phaseNames: ["Prepare", "Verdict", "Review", "Wrap up"],
    });
    const holes = projectRunHoles({
      events: [reached, filled],
      openHoles: [],
      holes: [{ ...HOLES[0]!, open: false }],
      phaseNames: ["Prepare", "Verdict", "Review", "Wrap up"],
    });
    expect(holes).toEqual([
      {
        siteId: VERDICT,
        ordinal: 1,
        name: "Verdict",
        type: "string",
        state: "filled",
        filledAt: 2_000,
        filledBy: "sess_main",
        line: 3,
        before: "Prepare",
        after: "Review",
      },
    ]);
  });

  it("omits line / neighbours without a compile product or phase table, and falls back on the type", () => {
    const holes = projectRunHoles({
      events: [reached],
      openHoles: [{ siteId: VERDICT, ordinal: 1, name: "Verdict", since: 1 }],
      holes: undefined,
      phaseNames: undefined,
    });
    expect(holes).toEqual([
      {
        siteId: VERDICT,
        ordinal: 1,
        name: "Verdict",
        type: "unknown",
        state: "waiting",
        since: 1_000,
      },
    ]);
  });

  it("one row per reached ordinal (a hole under a loop), capped at 32", () => {
    const events = Array.from({ length: 40 }, (_, index) =>
      stored(index, {
        type: "hole-reached",
        instance: { siteId: VERDICT, ordinal: index + 1 },
        name: "Verdict",
      }),
    );
    const openHoles = events.map((_, index) => ({
      siteId: VERDICT,
      ordinal: index + 1,
      name: "Verdict",
      since: 0,
    }));
    const holes = projectRunHoles({ events, openHoles, holes: HOLES, phaseNames: undefined });
    expect(holes).toHaveLength(32);
    expect(holes.map((hole) => hole.ordinal)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
  });
});

describe("mapFillDiagnostics", () => {
  const table = collectSites(createWorkflowProgram(HOLE_SCRIPT));
  const body = ['const x: number = "no";', 'return "v";'].join("\n");
  const spliced = spliceHoleBody(HOLE_SCRIPT, table, VERDICT, body)!;

  it("a diagnostic inside the spliced body is reported in the body's own lines and columns", () => {
    // After splicing, line 1 of the function body is on line 4 of the script, with a 2-space indent in front (the call is in column 0).
    const [mapped] = mapFillDiagnostics({
      diagnostics: [{ line: 4, column: 21, message: "not a number", code: 2322 }],
      effectiveText: spliced.text,
      body,
      insertedAtLine: spliced.insertedAtLine,
      insertedLines: spliced.insertedLines,
    });
    expect(mapped).toEqual({
      inFill: true,
      line: 1,
      column: 19,
      message: "not a number",
      code: 2322,
    });
  });

  it("a diagnostic after the splice is shifted back onto the draft's lines", () => {
    // In the valid script `phase("Wrap up")` is on line 7 (3-line function body + closing brace); in the draft it is still on line 4.
    const [mapped] = mapFillDiagnostics({
      diagnostics: [{ line: 7, column: 1, message: "elsewhere", code: 9005 }],
      effectiveText: spliced.text,
      body,
      insertedAtLine: spliced.insertedAtLine,
      insertedLines: spliced.insertedLines,
    });
    expect(mapped).toEqual({ inFill: false, line: 4, column: 1, message: "elsewhere", code: 9005 });
  });

  it("the closing brace line and lines before the splice map to the draft unchanged", () => {
    const mapped = mapFillDiagnostics({
      diagnostics: [
        { line: 6, column: 1, message: "brace", code: 1 },
        { line: 2, column: 5, message: "before", code: 2 },
      ],
      effectiveText: spliced.text,
      body,
      insertedAtLine: spliced.insertedAtLine,
      insertedLines: spliced.insertedLines,
    });
    expect(mapped).toEqual([
      { inFill: false, line: 3, column: 1, message: "brace", code: 1 },
      { inFill: false, line: 2, column: 5, message: "before", code: 2 },
    ]);
  });
});
