import { describe, expect, it } from "vitest";
import { CreateWorkflowCausalityGraphSchema } from "@pixcode/contracts";
import {
  MAIN_LANE,
  type CausalityGraph,
  type ControlFlowGraph,
  type FlowHole,
} from "@pixcode/dynamic-workflow/projections";
import { boundCausalityGraph } from "../src/tool/handlers/create-workflow-graph-bounds.js";

// docs/dynamic-workflow/presentation.md "The display contract": `holes` is a blank space that is still open (for control flow graphs)
// `flow.holes`, source sequence, ≤32), `fill` is marked on the stage and site where the completion is written; a blank space that is still open is also a site
// (kind `hole`, lane `main`). The clipping layer only does the upper limit and referential integrity, but does not change the semantics.

function step(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    kind: "ask" as const,
    label: id,
    loc: { line: 1, column: 1 },
    lane: "actor#1",
    region: "root",
    certainty: "always" as const,
    ...extra,
  };
}

function graphWith(holes: FlowHole[] | undefined, stepsExtra: Record<string, unknown> = {}) {
  const causality = {
    steps: [
      step("ask#1", { phase: "phase#1" }),
      step("hole#1/ask#1", { phase: "hole#1", ...stepsExtra }),
      // Still open is left blank: kind `hole`, main agent's lane.
      step("hole#2", { kind: "hole", label: "Wrap up", lane: MAIN_LANE, phase: "phase#1" }),
    ],
    regions: [],
    lanes: [{ id: "actor#1", name: "a" }, { id: MAIN_LANE }],
    edges: [],
    phases: [
      { id: "phase#1", name: "A" },
      { id: "hole#1", name: "Decide groups" },
    ],
  } as unknown as CausalityGraph;
  const flow = {
    nodes: [],
    edges: [],
    phases: [
      { id: "phase#1", name: "A" },
      { id: "hole#1", name: "Decide groups", fill: "hole#1" },
    ],
    ...(holes === undefined ? {} : { holes }),
  } as unknown as ControlFlowGraph;
  return { causality, flow };
}

describe("boundCausalityGraph — holes and fills", () => {
  it("copies the open holes from the flow graph in order and the fill marks on phases and steps", () => {
    const { causality, flow } = graphWith(
      [{ siteId: "hole#2", name: "Wrap up", type: "string[]", phase: "phase#1", tail: true }],
      { fill: "hole#1" },
    );
    const bound = boundCausalityGraph(causality, flow);
    expect(bound.holes).toEqual([
      { siteId: "hole#2", name: "Wrap up", type: "string[]", phase: "phase#1", tail: true },
    ]);
    expect(bound.steps.find((s) => s.id === "hole#1/ask#1")?.fill).toBe("hole#1");
    expect(bound.steps.find((s) => s.id === "ask#1")?.fill).toBeUndefined();
    expect(bound.phases?.find((p) => p.id === "hole#1")?.fill).toBe("hole#1");
    expect(bound.phases?.find((p) => p.id === "phase#1")?.fill).toBeUndefined();
    // The blank site and its `main` lane are both alive.
    expect(bound.steps.find((s) => s.id === "hole#2")).toMatchObject({
      kind: "hole",
      lane: MAIN_LANE,
    });
    expect(bound.lanes.map((lane) => lane.id)).toContain(MAIN_LANE);
    expect(bound.truncated).toBeUndefined();
    // The contract schema (.strict()) recognizes this payload.
    expect(CreateWorkflowCausalityGraphSchema.parse(bound)).toEqual(bound);
  });

  it("leaves holes absent when the script has none, and drops a phase reference the vocabulary lost", () => {
    const { causality, flow } = graphWith(undefined);
    expect("holes" in boundCausalityGraph(causality, flow)).toBe(false);

    const unlisted = graphWith([{ siteId: "hole#2", name: "Wrap up", type: "T", phase: "phase#9" }]);
    const bound = boundCausalityGraph(unlisted.causality, unlisted.flow);
    expect(bound.holes).toEqual([{ siteId: "hole#2", name: "Wrap up", type: "T" }]);
  });

  it("caps the holes at 32 and flags truncation", () => {
    const many: FlowHole[] = Array.from({ length: 40 }, (_, i) => ({
      siteId: `hole#${i + 2}`,
      name: `h${i}`,
      type: "T",
    }));
    const { causality, flow } = graphWith(many);
    const bound = boundCausalityGraph(causality, flow);
    expect(bound.holes).toHaveLength(32);
    expect(bound.holes?.[0]?.siteId).toBe("hole#2");
    expect(bound.truncated).toBe(true);
    expect(CreateWorkflowCausalityGraphSchema.safeParse(bound).success).toBe(true);
  });
});

// Recursive whitespace: Nested completion tags (`fill: "hole#1/hole#1"`) and nested open whitespace are passed through as is.
describe("boundCausalityGraph — nested holes", () => {
  it("keeps nested fill marks and nested open holes", () => {
    const { causality, flow } = graphWith(
      [{ siteId: "hole#1/hole#1/hole#2", name: "Deeper", type: "Deep", phase: "phase#1" }],
      { fill: "hole#1/hole#1" },
    );
    (flow.phases as { fill?: string }[])[1]!.fill = "hole#1/hole#1";
    const bound = boundCausalityGraph(causality, flow);
    expect(bound.steps.find((s) => s.id === "hole#1/ask#1")?.fill).toBe("hole#1/hole#1");
    expect(bound.phases?.find((p) => p.id === "hole#1")?.fill).toBe("hole#1/hole#1");
    expect(bound.holes).toEqual([
      { siteId: "hole#1/hole#1/hole#2", name: "Deeper", type: "Deep", phase: "phase#1" },
    ]);
    expect(CreateWorkflowCausalityGraphSchema.parse(bound)).toEqual(bound);
  });
});
