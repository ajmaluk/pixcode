import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  CreateWorkflowCausalityGraph,
  CreateWorkflowEdge,
  CreateWorkflowOutput,
} from "@pixcode/contracts";
import type { ControlFlowGraph, HandoffGraph } from "@pixcode/dynamic-workflow";
import { createWorkflowToolEntry } from "../src/tool/handlers/create-workflow.js";
import { boundCausalityGraph } from "../src/tool/handlers/create-workflow-graph-bounds.js";
import {
  normalizeWorkflowMaxConcurrency,
  resolveCreateWorkflowInput,
} from "../src/tool/handlers/create-workflow-source.js";
import { saveSavedWorkflow } from "../src/tool/handlers/saved-workflows/index.js";
import { registerBuiltInTools } from "../src/tool/handlers/index.js";
import { analyzeScript } from "../src/tool/handlers/workflow-script-analysis.js";
import type { ModelCatalogEntry, ModelCatalogPort } from "@pixcode/contracts";
import type { ToolExecutionContext, ToolHandlerFailure } from "../src/tool/types.js";
import { createToolRegistry } from "../src/tool/registry.js";

// Handler ignores context (pure typecheck, no I/O), so a bare stub is enough.
const stubContext = {} as ToolExecutionContext;

async function run(input: unknown): Promise<CreateWorkflowOutput> {
  return (await createWorkflowToolEntry.handler(input, stubContext)) as CreateWorkflowOutput;
}

/**
 * A script in the parser corpus (docs/dynamic-workflow/presentation.md and
 * Acceptance sample for docs/dynamic-workflow/presentation.md).
 */
function fixture(name: string): string {
  return readFileSync(
    new URL(`../../dynamic-workflow/tests/graphs/${name}`, import.meta.url),
    "utf8",
  );
}

/** Analyzer full image → clipping layer, with the same signature as the two call points of the handler. */
function bound(script: string): CreateWorkflowCausalityGraph {
  const { causality, flow, handoff } = analyzeScript(script);
  expect(causality).toBeDefined();
  return boundCausalityGraph(causality!, flow, handoff);
}

type Edge = CreateWorkflowEdge;

/** Transitive closure for forward (non-back) edges, `from -> Set<to>`. */
function closure(edges: readonly Edge[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const next = new Map<string, string[]>();
  const nodes = new Set<string>();
  for (const edge of edges) {
    if (edge.back === true) continue;
    nodes.add(edge.from);
    nodes.add(edge.to);
    next.set(edge.from, [...(next.get(edge.from) ?? []), edge.to]);
  }
  for (const start of nodes) {
    const reached = new Set<string>();
    const stack = [...(next.get(start) ?? [])];
    while (stack.length > 0) {
      const node = stack.pop() as string;
      if (reached.has(node)) continue;
      reached.add(node);
      stack.push(...(next.get(node) ?? []));
    }
    out.set(start, reached);
  }
  return out;
}

function closureEquals(a: Map<string, Set<string>>, b: Map<string, Set<string>>): boolean {
  const keys = new Set([...a.keys(), ...b.keys()]);
  for (const key of keys) {
    const x = a.get(key) ?? new Set();
    const y = b.get(key) ?? new Set();
    if (x.size !== y.size || [...x].some((id) => !y.has(id))) return false;
  }
  return true;
}

/** The forward edge set is irreducible: removing any one will change the closure. */
function isIrredundant(edges: readonly Edge[]): boolean {
  const forward = edges.filter((edge) => edge.back !== true);
  const full = closure(forward);
  return forward.every(
    (edge) => !closureEquals(full, closure(forward.filter((other) => other !== edge))),
  );
}

/**
 * Payload referential integrity (spec "contract"): Bridges between the three layers all fall into the listed set.
 * - lanes ∈ lanes for step; phase ∈ phases for step (vocabulary is present for each step).
 * - phase ∈ phases of participant, or all `unphased` when absent from the vocabulary; lane ∈ lanes;
 *   steps ⊆ steps; each step belongs to at most one card.
 * - handoff both ends ∈ participants, no self-loop; phaseEdges both ends ∈ phases; exits / sink are the same.
 * - alongside ∈ phases of phase, without itself (a phase is not parallel to itself).
 * - Both ends of phaseStreams are ∈ phases, there is no self-loop, and both ends are alongside each other (docs/dynamic-workflow/presentation.md "Streams").
 */
function expectReferentialIntegrity(graph: CreateWorkflowCausalityGraph): void {
  const laneIds = new Set(graph.lanes.map((lane) => lane.id));
  const stepIds = new Set(graph.steps.map((step) => step.id));
  const phaseIds = new Set((graph.phases ?? []).map((phase) => phase.id));
  const participantIds = new Set(graph.participants.map((participant) => participant.id));
  expect(participantIds.size).toBe(graph.participants.length);
  for (const step of graph.steps) {
    expect(laneIds.has(step.lane)).toBe(true);
    for (const lane of step.lanes ?? []) expect(laneIds.has(lane)).toBe(true);
    if (graph.phases === undefined) expect(Object.hasOwn(step, "phase")).toBe(false);
    else expect(phaseIds.has(step.phase!)).toBe(true);
  }
  const owner = new Map<string, string>();
  for (const participant of graph.participants) {
    if (graph.phases === undefined) expect(participant.phase).toBe("unphased");
    else expect(phaseIds.has(participant.phase)).toBe(true);
    expect(laneIds.has(participant.lane)).toBe(true);
    expect(participant.steps.length).toBeGreaterThan(0);
    for (const id of participant.steps) {
      expect(stepIds.has(id)).toBe(true);
      // Family member cards share the same site step: Sharing between members is legal, but cross-lane/cross-stage sharing is not.
      const seen = owner.get(id);
      if (seen !== undefined) {
        const other = graph.participants.find((candidate) => candidate.id === seen)!;
        expect([other.phase, other.lane]).toEqual([participant.phase, participant.lane]);
        expect(participant.member).toBeDefined();
      } else owner.set(id, participant.id);
    }
  }
  for (const edge of graph.handoffs) {
    expect(participantIds.has(edge.from)).toBe(true);
    expect(participantIds.has(edge.to)).toBe(true);
    expect(edge.from).not.toBe(edge.to);
  }
  for (const edge of graph.phaseEdges ?? []) {
    expect(phaseIds.has(edge.from)).toBe(true);
    expect(phaseIds.has(edge.to)).toBe(true);
    expect(edge.from).not.toBe(edge.to);
  }
  for (const phase of graph.phases ?? []) {
    for (const id of phase.alongside ?? []) {
      expect(phaseIds.has(id)).toBe(true);
      expect(id).not.toBe(phase.id);
    }
  }
  const alongsideOf = new Map(
    (graph.phases ?? []).map((phase) => [phase.id, phase.alongside ?? []]),
  );
  for (const stream of graph.phaseStreams ?? []) {
    expect(phaseIds.has(stream.from)).toBe(true);
    expect(phaseIds.has(stream.to)).toBe(true);
    expect(stream.from).not.toBe(stream.to);
    expect(
      alongsideOf.get(stream.from)!.includes(stream.to) ||
        alongsideOf.get(stream.to)!.includes(stream.from),
    ).toBe(true);
  }
  if (graph.phases === undefined) expect(Object.hasOwn(graph, "phaseStreams")).toBe(false);
  for (const id of graph.exits ?? []) expect(phaseIds.has(id)).toBe(true);
  for (const id of graph.sink ?? []) expect(stepIds.has(id)).toBe(true);
  // The four stages of fields advance and retreat at the same time.
  expect(Object.hasOwn(graph, "phaseEdges")).toBe(Object.hasOwn(graph, "phases"));
  expect(Object.hasOwn(graph, "exits")).toBe(Object.hasOwn(graph, "phases"));
  // Step-level edge and lane multiplicities have been handoff-stacked.
  expect(Object.hasOwn(graph, "edges")).toBe(false);
  for (const lane of graph.lanes) expect(Object.hasOwn(lane, "nesting")).toBe(false);
}

describe("CreateWorkflow tool", () => {
  it("is registered by default via registerBuiltInTools", () => {
    const registry = createToolRegistry();
    registerBuiltInTools(registry);
    expect(registry.has("CreateWorkflow")).toBe(true);
  });

  it("emits the bounded display graph for a clean script", async () => {
    const output = await run({
      script:
        'interface R { done: boolean }\nconst r = await agent("a").ask<R>("do");\nreturn r.done;',
    });
    expect(output.ok).toBe(true);
    expect(output.diagnostics).toEqual([]);
    expect(output.response).toContain("NOT executed");
    expect(output.causalityGraph).toBeDefined();
    const graph = output.causalityGraph!;
    // One step, standing in the actor's lane, at its author-script (prelude-stripped,
    // 1-based) location; the returned artifact is fed by that step.
    expect(graph.steps).toHaveLength(1);
    expect(graph.steps[0]).toMatchObject({ kind: "ask", label: "a", lane: "actor#1", line: 2 });
    expect(graph.lanes.map((lane) => lane.id)).toEqual(["actor#1"]);
    expect(graph.lanes[0]?.name).toBe("a");
    expect(graph.sink).toEqual(["ask#1"]);
    expect(graph.truncated).toBeUndefined();
    // Second level: A sub-agent card contains this step, without handover.
    expect(graph.participants).toEqual([
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
    ]);
    expect(graph.handoffs).toEqual([]);
    // The internal vocabulary of the analyzer (region / certainty / edge type) does not enter the load (single-arrow-contract);
    // Step-level edges with `nesting` are no longer forwarded (handoff-stack).
    expect(Object.hasOwn(graph, "regions")).toBe(false);
    expect(Object.hasOwn(graph, "edges")).toBe(false);
    for (const step of graph.steps) {
      expect(Object.hasOwn(step, "region")).toBe(false);
      expect(Object.hasOwn(step, "certainty")).toBe(false);
    }
    expect(Object.hasOwn(graph, "phases")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("keeps every reference resolvable inside the bounded payload", async () => {
    const output = await run({
      script: [
        'const a = await agent("a").ask<string>("x");',
        'phase("work");',
        "for (let i = 0; i < 2; i++) {",
        '  const b = await agent("b").ask<string>(`y ${a}`);',
        "  if (b.length > 0) {",
        '    phase("save");',
        '    await agent("c").ask<string>(`z ${b}`);',
        "  }",
        "}",
        "return a;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases).toHaveLength(3);
    expect(graph.participants.length).toBeGreaterThan(0);
    expectReferentialIntegrity(graph);
  });

  it("bounds the display graph at the output contract and flags truncation", async () => {
    // 70 asks exceed the 64-step bound; the head of the script survives, cards and
    // hand-offs pointing at dropped steps go with them, truncated is flagged.
    const asks = Array.from(
      { length: 70 },
      (_, index) => `const r${index} = await agent("a${index}").ask<string>("m");`,
    );
    const output = await run({
      script: [...asks, `return r0;`].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.truncated).toBe(true);
    // Lanes cap at 32 while steps cap at 64, so steps whose lane was dropped must go
    // too — otherwise the renderer gets a card with no row to sit in. Each surviving
    // actor is one card in the single implicit phase.
    expect(graph.lanes).toHaveLength(32);
    expect(graph.steps).toHaveLength(32);
    expect(graph.participants).toHaveLength(32);
    expect(graph.handoffs).toHaveLength(31);
    expectReferentialIntegrity(graph);
  });

  it("carries one hand-off shape: from, to, a back bit for loop back-edges, and types for the inspector", async () => {
    // Type tags, categories, and certainties do not enter the display channel: the analyzer still counts them (for text graph/mermaid/refining fork),
    // Edges only represent runs after; `back` is the only edge-level mark, which only marks loop back edges; `types` is the viewer material.
    // No up arrow.
    const output = await run({
      script: [
        "interface Flaky { findings: string[] }",
        'const f = await agent("a").ask<Flaky>("f");',
        "for (let i = 0; i < 2; i++) {",
        '  const u = await agent("b").ask<string>(`use ${f.findings[0]}`);',
        '  await agent("c").ask<string>(`check ${u}`);',
        "}",
        "return f;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.handoffs).toEqual([
      { from: "unphased:actor#1", to: "unphased:actor#2", types: ["Flaky"] },
      { from: "unphased:actor#2", to: "unphased:actor#3", types: ["string"] },
      { from: "unphased:actor#3", to: "unphased:actor#2", back: true },
    ]);
  });

  it("carries an interpolated actor name's static shape through the bounded payload", async () => {
    // Contract boundaries are where optional fields disappear: namePattern / labelPattern missing limited-length mappings will not be
    // If strict schema is caught, it will only make the lane head quietly retreat to the "unnamed agent".
    const output = await run({
      script: [
        "const topics = [1, 2, 3];",
        "const drafts = await Promise.all(",
        "  topics.map((i) => agent(`Researcher${i}`).ask<string>(`draft ${i}`)),",
        ");",
        'const editor = agent("Editor");',
        "const final = await editor.ask<string>(`merge ${drafts.join()}`);",
        "return final;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    const byId = new Map(graph.lanes.map((lane) => [lane.id, lane]));
    expect(byId.get("actor#1")?.namePattern).toEqual({ head: "Researcher" });
    // Shape **not written into name**: The contract for `name` is the word as written by the author.
    expect(Object.hasOwn(byId.get("actor#1")!, "name")).toBe(false);
    // Lanes in literal names are byte-for-byte unchanged - fields are absent, not undefined values.
    expect(byId.get("actor#2")?.name).toBe("Editor");
    expect(Object.hasOwn(byId.get("actor#2")!, "namePattern")).toBe(false);
    // Multiplicity no longer hangs in the driveway (it used to be families → nesting): the number of members in a family is expressed by participant cards.
    expect(Object.hasOwn(byId.get("actor#1")!, "nesting")).toBe(false);
    expect(Object.hasOwn(byId.get("actor#1")!, "families")).toBe(false);
    expect(graph.participants.filter((p) => p.lane === "actor#1").map((p) => p.member)).toEqual([
      { index: 0, of: 3 },
      { index: 1, of: 3 },
      { index: 2, of: 3 },
    ]);
    // Cards with inline receivers also get shapes; cards with identifier receivers have no shape at all.
    const steps = new Map(graph.steps.map((step) => [step.id, step]));
    expect(steps.get("ask#1")).toMatchObject({ label: "ask", labelPattern: { head: "Researcher" } });
    expect(Object.hasOwn(steps.get("ask#2")!, "labelPattern")).toBe(false);
  });

  it("carries the may-set copies' source through the bounded payload", async () => {
    // The copy of the may-set lane expansion must survive all the way to the tool output: `source` is an optional field and is omitted from the limited-length mapping.
    // It will not be caught by strict schema, it will just make the live overlay silently unable to be associated with any instance.
    const output = await run({
      script: [
        'const fast = agent("fast");',
        'const careful = agent("careful");',
        'const brief = await agent("triage").ask<string>("classify this request");',
        "const answer = await (brief.length > 8 ? careful : fast).ask<string>(`handle ${brief}`);",
        "return answer;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.steps.map((step) => [step.id, step.lane, step.source])).toEqual([
      ["ask#1", "actor#3", undefined],
      ["ask#2~actor#1", "actor#1", "ask#2"],
      ["ask#2~actor#2", "actor#2", "ask#2"],
    ]);
    // Unexpanded steps are unchanged byte-by-byte: fields are absent, not undefined values.
    expect(Object.hasOwn(graph.steps[0]!, "source")).toBe(false);
    // The copy retains all candidate lanes (hover cues) with ids within the 64-character limit.
    expect(graph.steps[1]).toMatchObject({ lanes: ["actor#1", "actor#2"] });
    for (const step of graph.steps) expect(step.id.length).toBeLessThanOrEqual(64);
    // The source points to the site that was replaced by the copy. There is no such node in the diagram - the sink and card only refer to the copy.
    const stepIds = new Set(graph.steps.map((step) => step.id));
    expect(stepIds.has("ask#2")).toBe(false);
    expect(graph.sink).toEqual(["ask#2~actor#1", "ask#2~actor#2"]);
    // The two copies belong to two cards (each in its own lane), with the triage being the first.
    expect(graph.participants.map((p) => [p.id, p.steps])).toEqual([
      ["unphased:actor#3", ["ask#1"]],
      ["unphased:actor#1", ["ask#2~actor#1"]],
      ["unphased:actor#2", ["ask#2~actor#2"]],
    ]);
    expect(graph.handoffs).toEqual([
      { from: "unphased:actor#3", to: "unphased:actor#1", types: ["string"] },
      { from: "unphased:actor#3", to: "unphased:actor#2", types: ["string"] },
    ]);
  });

  // ——The second level: participant card and handover (docs/dynamic-workflow/presentation.md "The display contract")————

  it("expands a literal fan-out into one member card each, all handing to the reviewer", async () => {
    const output = await run({ script: fixture("handoff-literal-members.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.participants).toEqual([
      {
        id: "phase#1:actor#1[0]",
        phase: "phase#1",
        lane: "actor#1",
        steps: ["ask#1"],
        member: { index: 0, of: 3 },
      },
      {
        id: "phase#1:actor#1[1]",
        phase: "phase#1",
        lane: "actor#1",
        steps: ["ask#1"],
        member: { index: 1, of: 3 },
      },
      {
        id: "phase#1:actor#1[2]",
        phase: "phase#1",
        lane: "actor#1",
        steps: ["ask#1"],
        member: { index: 2, of: 3 },
      },
      { id: "phase#1:actor#2", phase: "phase#1", lane: "actor#2", steps: ["ask#2"] },
    ]);
    expect(graph.handoffs).toEqual([
      { from: "phase#1:actor#1[0]", to: "phase#1:actor#2", types: ["Draft"] },
      { from: "phase#1:actor#1[1]", to: "phase#1:actor#2", types: ["Draft"] },
      { from: "phase#1:actor#1[2]", to: "phase#1:actor#2", types: ["Draft"] },
    ]);
    // The `member` / `many` of a single card is absent, not an undefined value.
    expect(Object.hasOwn(graph.participants[3]!, "member")).toBe(false);
    expect(Object.hasOwn(graph.participants[3]!, "many")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("collapses a family of unknown cardinality into one `many` card", async () => {
    // The pushed array is not of literal length; the result of iterating ask is equally unknowable - it is a `many` card.
    const output = await run({ script: fixture("handoff-pushed-array-many.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.participants).toEqual([
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"], many: true },
      { id: "unphased:actor#2", phase: "unphased", lane: "actor#2", steps: ["ask#2"] },
      { id: "unphased:actor#3", phase: "unphased", lane: "actor#3", steps: ["ask#3"], many: true },
    ]);
    expect(graph.handoffs).toEqual([
      { from: "unphased:actor#1", to: "unphased:actor#2", types: ["Draft"] },
      { from: "unphased:actor#2", to: "unphased:actor#3", types: ["string[]"] },
    ]);
    for (const participant of graph.participants)
      expect(Object.hasOwn(participant, "member")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("puts every card in `unphased` when the script has no phase vocabulary", async () => {
    // Phaseless vocabulary: `phases` is absent, and the phase of the card is always `unphased` (the UI is synthesized into a module with the same id).
    // A relay without data (editor's ask does not mention draft) is still a handover; the same lane disappears from the loop.
    const output = await run({ script: fixture("handoff-unphased-baton.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(Object.hasOwn(graph, "phases")).toBe(false);
    expect(graph.participants).toEqual([
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1", "ask#2"] },
      { id: "unphased:actor#2", phase: "unphased", lane: "actor#2", steps: ["ask#3"] },
    ]);
    expect(graph.handoffs).toEqual([{ from: "unphased:actor#1", to: "unphased:actor#2" }]);
    expect(Object.hasOwn(graph.handoffs[0]!, "types")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("matches the earth-v5 hand-off acceptance sample after bounding", () => {
    // earth-v5 acceptance of spec "testing and acceptance": five stages of participants and handover, byte by byte; P2 zero handover.
    const graph = bound(fixture("handoff-earth-v5.ts"));
    expect(graph.truncated).toBeUndefined();
    expect(graph.phases?.map((phase) => phase.id)).toEqual([
      "phase#1",
      "phase#2",
      "phase#3",
      "phase#4",
      "phase#5",
    ]);
    const byPhase = (phase: string): string[] =>
      graph.participants.filter((p) => p.phase === phase).map((p) => p.id);
    expect(byPhase("phase#1")).toEqual(["phase#1:actor#1"]);
    expect(byPhase("phase#2")).toEqual([
      "phase#2:actor#2",
      "phase#2:actor#3[0]",
      "phase#2:actor#3[1]",
      "phase#2:actor#3[2]",
      "phase#2:actor#3[3]",
      "phase#2:actor#3[4]",
    ]);
    expect(byPhase("phase#3")).toEqual(["phase#3:workspace", "phase#3:actor#4"]);
    expect(byPhase("phase#4")).toEqual([
      "phase#4:workspace",
      "phase#4:actor#4",
      "phase#4:actor#5",
      "phase#4:actor#6",
      "phase#4:actor#7",
      "phase#4:actor#8",
    ]);
    expect(byPhase("phase#5")).toEqual(["phase#5:workspace"]);
    // Participant array order = handover order within stage order (folded surface from top to bottom).
    expect(graph.participants.map((p) => p.id)).toEqual([
      ...byPhase("phase#1"),
      ...byPhase("phase#2"),
      ...byPhase("phase#3"),
      ...byPhase("phase#4"),
      ...byPhase("phase#5"),
    ]);
    const lanes = new Map(graph.lanes.map((lane) => [lane.id, lane.name]));
    expect(
      ["actor#1", "actor#2", "actor#4", "actor#5", "actor#6", "actor#7", "actor#8"].map((id) =>
        lanes.get(id),
      ),
    ).toEqual(["architect", "harness", "fixer", "jury-a", "jury-b", "jury-c", "polisher"]);
    const members = graph.participants.filter((p) => p.lane === "actor#3");
    expect(members.map((p) => p.member)).toEqual(
      Array.from({ length: 5 }, (_, index) => ({ index, of: 5 })),
    );
    expect(graph.handoffs).toEqual([
      { from: "phase#3:workspace", to: "phase#3:actor#4", types: ["WorldRunResult"] },
      { from: "phase#3:actor#4", to: "phase#3:workspace", back: true },
      { from: "phase#4:workspace", to: "phase#4:actor#4", types: ["WorldRunResult"] },
      { from: "phase#4:workspace", to: "phase#4:actor#5" },
      { from: "phase#4:workspace", to: "phase#4:actor#6" },
      { from: "phase#4:workspace", to: "phase#4:actor#7" },
      { from: "phase#4:actor#4", to: "phase#4:workspace" },
      { from: "phase#4:actor#4", to: "phase#4:actor#7", back: true },
      { from: "phase#4:actor#5", to: "phase#4:actor#8", types: ["JuryVerdict"] },
      { from: "phase#4:actor#6", to: "phase#4:actor#8", types: ["JuryVerdict"] },
      { from: "phase#4:actor#7", to: "phase#4:actor#8", types: ["JuryVerdict"] },
      { from: "phase#4:actor#8", to: "phase#4:workspace" },
    ]);
    expect(graph.handoffs.filter((edge) => edge.from.startsWith("phase#2:"))).toEqual([]);
    expectReferentialIntegrity(graph);
  });

  // ——Cutting of stage vocabulary (docs/dynamic-workflow/presentation.md "The display contract")————
  // The stage layer comes from the stage quotient of the control flow graph (where you can go between stages), and the step layer is the site table.

  it("carries the phase vocabulary through the bounded payload", async () => {
    const output = await run({
      script: [
        'phase("preflight");',
        'const found = await files.glob("*.ts");',
        'const plan = await agent("planner").ask<string>(`plan ${found.length}`);',
        'phase("work");',
        "for (let i = 0; i < 3; i++) {",
        '  const r = await agent("worker").ask<string>(`do ${plan}`);',
        "  if (r.length > 0) {",
        '    phase("checkpoint");',
        '    await agent("saver").ask<string>(`save ${r}`);',
        "  }",
        "}",
        "return plan;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.truncated).toBeUndefined();
    // The stages are numbered in the order of the token in which the name first appears, with the author's original word and the position of that token.
    expect(graph.phases).toEqual([
      { id: "phase#1", name: "preflight", line: 1, column: 1 },
      { id: "phase#2", name: "work", line: 4, column: 1 },
      { id: "phase#3", name: "checkpoint", line: 8, column: 5 },
    ]);
    // The partitioning is complete: there is exactly one stage for each step when the vocabulary is present.
    expect(graph.steps.map((step) => step.phase)).toEqual([
      "phase#1",
      "phase#1",
      "phase#2",
      "phase#3",
    ]);
    // The phase edge is the phase quotient of the control flow graph, and has the same shape as the handover edge: the looping back edge takes `back`, and the rest takes nothing.
    // Self-loops (loops in work) are not issued at the same stage.
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
      { from: "phase#3", to: "phase#2", back: true },
    ]);
    // The script completes normally after the loop exits: both potentially final stages lead to the return object.
    expect(graph.exits).toEqual(["phase#2", "phase#3"]);
    // The second layer is divided into stages: the cross-stage causal edge (plan → worker) is not a handover, and the handover only occurs within a stage.
    expect(graph.participants.map((p) => p.id)).toEqual([
      "phase#1:workspace",
      "phase#1:actor#1",
      "phase#2:actor#2",
      "phase#3:actor#3",
    ]);
    expect(graph.handoffs).toEqual([
      { from: "phase#1:workspace", to: "phase#1:actor#1", types: ["string[]"] },
    ]);
    expectReferentialIntegrity(graph);
  });

  it("carries the unphased fallback for steps before the first marker", async () => {
    const output = await run({
      script: [
        'const a = await agent("x").ask<string>("q");',
        'phase("later");',
        'const b = await agent("y").ask<string>(`use ${a}`);',
        "return b;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    // The bottom stage comes first (it contains the step before the first mark) and has no name: the display name is localized by the UI,
    // Same mode as workspace / unknown lane.
    expect(graph.phases?.[0]).toEqual({ id: "unphased" });
    expect(graph.phases?.[1]).toMatchObject({ id: "phase#1", name: "later" });
    expect(graph.steps.map((step) => step.phase)).toEqual(["unphased", "phase#1"]);
    // When the glossary is present, the bottom stage is a member of the table, and the card is assigned to it as usual.
    expect(graph.participants.map((p) => [p.id, p.phase])).toEqual([
      ["unphased:actor#1", "unphased"],
      ["phase#1:actor#2", "phase#1"],
    ]);
    expectReferentialIntegrity(graph);
  });

  it("lists a marker-only phase: control passes through it even with no step", async () => {
    // The causal quotient diagram only recognizes members and cannot see prepare; the control flow quotient is visible - it is a position between two steps.
    // There is no card for it on the second level: the card is "the lane with step in the phase".
    const output = await run({ script: fixture("phase-empty-phase.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases?.map((phase) => phase.name)).toEqual(["scan", "prepare", "act"]);
    expect(graph.steps.map((step) => step.phase)).toEqual(["phase#1", "phase#3"]);
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
    ]);
    expect(graph.exits).toEqual(["phase#3"]);
    expect(graph.participants.some((p) => p.phase === "phase#2")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("keeps a phase whose only member was truncated: it is still a control-flow position", async () => {
    // 71 asks cut off at 64 → the only member of the latter stage is cut off. The stage layer does not converge by member (stages are control flow
    // position, not a set of members), so it and the edges leading to it are left; only the early members are left in the step layer,
    // The late card disappears along with its step.
    const asks = Array.from(
      { length: 70 },
      (_, index) => `const r${index} = await a.ask<string>("m${index}");`,
    );
    const output = await run({
      script: [
        'const a = agent("a");',
        'phase("early");',
        ...asks,
        'phase("late");',
        'const last = await a.ask<string>("last");',
        "return last;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.truncated).toBe(true);
    expect(graph.steps).toHaveLength(64);
    expect(graph.phases).toEqual([
      { id: "phase#1", name: "early", line: 2, column: 1 },
      { id: "phase#2", name: "late", line: 73, column: 1 },
    ]);
    expect(graph.phaseEdges).toEqual([{ from: "phase#1", to: "phase#2" }]);
    expect(graph.exits).toEqual(["phase#2"]);
    for (const step of graph.steps) expect(step.phase).toBe("phase#1");
    expect(graph.participants.map((p) => [p.id, p.steps.length])).toEqual([
      ["phase#1:actor#1", 64],
    ]);
    expectReferentialIntegrity(graph);
  });

  it("degrades the whole vocabulary past 32 phases", async () => {
    // Overall downgrade of Super World: The half-cut stage map will lie (members in the cut-off stage have lost their homes), I would rather not tell - four fields
    // All absent + truncated, the UI naturally returns to the stageless screen.
    const marked = Array.from(
      { length: 33 },
      (_, index) => `phase("p${index}");\nconst r${index} = await a.ask<string>("m${index}");`,
    );
    const output = await run({
      script: ['const a = agent("a");', ...marked, "return r0;"].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.truncated).toBe(true);
    expect(Object.hasOwn(graph, "phases")).toBe(false);
    expect(Object.hasOwn(graph, "phaseEdges")).toBe(false);
    expect(Object.hasOwn(graph, "exits")).toBe(false);
    // The `phase` of step must disappear together: a card with a phase id that is not in phases is a dangling reference.
    expect(graph.steps).toHaveLength(33);
    for (const step of graph.steps) expect(Object.hasOwn(step, "phase")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("never lets a step, a card, an edge or an exit name a phase the payload does not list", async () => {
    // Referential integrity takes precedence over preserved quantity, and the same rule as lane/edge holds for every stage ending.
    const scripts = [
      // The vocabulary is present, including the bottom stage and the cross-stage return.
      [
        'const seed = await agent("seed").ask<string>("go");',
        'phase("loop");',
        "for (let i = 0; i < 2; i++) {",
        '  const r = await agent("worker").ask<string>(`step ${seed}`);',
        "  if (r.length > 0) {",
        '    phase("accept");',
        '    await agent("saver").ask<string>(`save ${r}`);',
        "  }",
        "}",
        "return seed;",
      ].join("\n"),
      // Zero mark: All four fields are absent.
      'const a = await agent("a").ask<string>("q");\nreturn a;',
      // In-stage loop + fan-out family + workspace card.
      fixture("handoff-earth-v5.ts"),
    ];
    for (const script of scripts) {
      const output = await run({ script });
      expect(output.ok).toBe(true);
      expectReferentialIntegrity(output.causalityGraph!);
    }
  });

  it("emits an empty exits list when the script has no normal completion", async () => {
    // The group can be empty: the script of unconditional throw has no stage leading to the return object, `exits` is present but empty, `abort` terminal
    // There is no node so that edge does not appear, `truncated` cannot therefore lie.
    const output = await run({
      script: 'phase("a");\nconst x = await agent("a").ask<string>("q");\nthrow new Error(x);',
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases).toHaveLength(1);
    expect(graph.phaseEdges).toEqual([]);
    expect(graph.exits).toEqual([]);
    expect(Object.hasOwn(graph, "truncated")).toBe(false);
  });

  it("ships an exception edge as an ordinary arrow and drops the abort terminal", async () => {
    // The step in the try body may-throw into the catch stage: that is the real "may-throw" successor, if it is not issued, it will only rely on exceptions.
    // The recovery phase entered will be left hanging. The throw in catch points to abort, there is no node to drop, so it is discarded.
    const output = await run({
      script: [
        'phase("attempt");',
        'const plan = await agent("planner").ask<string>("plan");',
        'let result = "";',
        "try {",
        '  result = await agent("worker").ask<string>(`do: ${plan}`);',
        "} catch {",
        '  phase("recover");',
        '  const salvage = await agent("salvage").ask<string>(`salvage: ${plan}`);',
        '  if (salvage === "") throw new Error("unrecoverable");',
        "  result = salvage;",
        "}",
        "return result;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseEdges).toEqual([{ from: "phase#1", to: "phase#2" }]);
    expect(graph.exits).toEqual(["phase#1", "phase#2"]);
    for (const edge of graph.phaseEdges ?? []) {
      for (const id of [edge.from, edge.to]) expect(["entry", "sink", "abort"]).not.toContain(id);
    }
  });

  // —— Transitive reduction of stage edges (spec Round 2: an arrow only promises reachable relations of runs-after) ————

  it("drops a phase skip edge the arm path already implies", async () => {
    // `if` None else: head → The successor skipped edge is entailed by head → arm → successor and disappears.
    const output = await run({
      script: [
        'phase("a");',
        'const s1 = await agent("a").ask<string>("1");',
        "if (s1.length > 0) {",
        '  phase("b");',
        '  await agent("b").ask<string>(`2 ${s1}`);',
        "}",
        'phase("c");',
        'return agent("c").ask<string>(`3 ${s1}`);',
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
    ]);
  });

  it("keeps both directions of interleaved phases (a; b; a): neither is a loop", async () => {
    const output = await run({
      script: [
        'phase("a");',
        'const s1 = await agent("a").ask<string>("1");',
        'phase("b");',
        'const s2 = await agent("b").ask<string>(`2 ${s1}`);',
        'phase("a");',
        'return agent("a2").ask<string>(`3 ${s2}`);',
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#1" },
    ]);
    expect(graph.exits).toEqual(["phase#1"]);
  });

  it("keeps one back edge for a loop body spanning three phases with a continue", async () => {
    // The `continue` in B returns to A and is witnessed by "B → C (forward) → A (a jump back to the side)"; the two witnesses witness each other.
    // The back edges don't disappear all together, so C → A remains and the loop remains closed.
    const output = await run({
      script: [
        "for (let i = 0; i < 3; i++) {",
        '  phase("A");',
        '  const a = await agent("a").ask<string>("a");',
        '  phase("B");',
        '  const b = await agent("b").ask<string>(`b ${a}`);',
        "  if (b.length > 0) continue;",
        '  phase("C");',
        '  await agent("c").ask<string>(`c ${b}`);',
        "}",
        "return 1;",
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
      { from: "phase#3", to: "phase#1", back: true },
    ]);
    expect(graph.exits).toEqual(["phase#3"]);
  });

  it("keeps every edge of two independent choices that reuse the same two phase names", async () => {
    // Bug (spec "Untyped reduction" in the same paragraph): two sets of unrelated if/else reuse the same pair of stage names, business diagram
    // Here left ↔ right becomes a pair of ordinary branch edges. The old implementation looks for witnesses on the **original image**, so `choose → left`
    // Deleted as redundant by `choose → right → left`, `left → next` deleted by `left → right → next`
    // Off - the picture becomes "Conditional branches always go to the right, and left is a fork in the right", which is a lie. The path back around the circle
    // There is no assertion on "whether the control can reach there", so the reduction runs on the contraction point, and no edge in the same component can be missing.
    const output = await run({
      script: [
        'phase("choose");',
        'const s = await agent("a").ask<string>("1");',
        "if (s.length > 0) {",
        '  phase("left");',
        '  await agent("l").ask<string>(`l ${s}`);',
        "} else {",
        '  phase("right");',
        '  await agent("r").ask<string>(`r ${s}`);',
        "}",
        "if (s.length > 1) {",
        '  phase("left");',
        '  await agent("l2").ask<string>(`l2 ${s}`);',
        "} else {",
        '  phase("right");',
        '  await agent("r2").ask<string>(`r2 ${s}`);',
        "}",
        'phase("next");',
        'return agent("n").ask<string>(`n ${s}`);',
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases?.map((phase) => phase.name)).toEqual(["choose", "left", "right", "next"]);
    // left and right are reachable to each other and are one component: both inverse edges are present, and neither of them is a return edge (this is not a cycle,
    // Two groups choose to take their own sides). The four sides entering and exiting the component are equally numerous.
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#1", to: "phase#3" },
      { from: "phase#2", to: "phase#3" },
      { from: "phase#2", to: "phase#4" },
      { from: "phase#3", to: "phase#2" },
      { from: "phase#3", to: "phase#4" },
    ]);
    for (const edge of graph.phaseEdges ?? []) expect(Object.hasOwn(edge, "back")).toBe(false);
    expect(graph.exits).toEqual(["phase#4"]);
    expectReferentialIntegrity(graph);
  });

  it("still drops a spawner's pass-through edge over a fork/join: nothing there is on a cycle", async () => {
    // The other half of point reduction: the edge deletion at the loop-free point cannot be relaxed at all. The two concurrent callbacks each open a stage, and the main line is in join
    // Then it comes to the end - `spawn → join` is contained by two strand paths and disappears as usual. The ingredients in each of the three stages are
    // So the testimony here still counts.
    const output = await run({
      script: [
        'phase("spawn");',
        'const seed = await agent("s").ask<string>("seed");',
        "const left = (async () => {",
        '  phase("left");',
        '  return agent("l").ask<string>(`l ${seed}`);',
        "})();",
        "const right = (async () => {",
        '  phase("right");',
        '  return agent("r").ask<string>(`r ${seed}`);',
        "})();",
        "const both = await Promise.all([left, right]);",
        'phase("join");',
        'return agent("j").ask<string>(`j ${both.join(",")}`);',
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases?.map((phase) => phase.name)).toEqual(["spawn", "left", "right", "join"]);
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#1", to: "phase#3" },
      { from: "phase#2", to: "phase#4" },
      { from: "phase#3", to: "phase#4" },
    ]);
    expectReferentialIntegrity(graph);
  });

  it("leaves a loop's back edge out of the components: the skip edge it spans still drops", async () => {
    // The weight only looks at the forward side. What I mentioned back here is "next round". Counting it into the component will shrink the entire loop body to a point. The loop body
    // The truly redundant edges inside can no longer be deleted - here `A → C` will stay together with `B → C`.
    const output = await run({
      script: [
        "for (let i = 0; i < 3; i++) {",
        '  phase("A");',
        '  const a = await agent("a").ask<string>("a");',
        "  if (a.length > 0) {",
        '    phase("B");',
        '    await agent("b").ask<string>(`b ${a}`);',
        "  }",
        "}",
        'phase("C");',
        'return agent("c").ask<string>("c");',
      ].join("\n"),
    });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#1", back: true },
      { from: "phase#2", to: "phase#3" },
    ]);
    expect(graph.exits).toEqual(["phase#3"]);
    expectReferentialIntegrity(graph);
  });

  it("carries `alongside` for a phase entered while another phase's strands still ran", async () => {
    // Corpus strand-fanout-two-phases-join.ts, golden `phase phase#2 "B" alongside=phase#1`:
    // A's fan-out is not awaited, so B's tag arrives while A's subagent is still running. Here are the **node facts**
    // - only hangs on B, and no edge can be conjured between the two (control does not transfer from A to somewhere other than B).
    const output = await run({ script: fixture("strand-fanout-two-phases-join.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases?.map((phase) => phase.name)).toEqual(["A", "B", "C"]);
    expect(graph.phases?.[1]).toMatchObject({ id: "phase#2", name: "B", alongside: ["phase#1"] });
    expect(Object.hasOwn(graph.phases![0]!, "alongside")).toBe(false);
    expect(Object.hasOwn(graph.phases![2]!, "alongside")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("streams the channel between two stage futures, but not the writer after the join", async () => {
    // Corpus stream-pipeline.ts (docs/dynamic-workflow/presentation.md "Streams"): Cause and effect diagram stage quotient
    // phase#1 →data→ phase#2 (facts channel), phase#1 →data→ phase#3, phase#2 →seq→ phase#3.
    // Only the first one connects two stages that are alongside each other - the writer controls the arrow after the join.
    const output = await run({ script: fixture("stream-pipeline.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phaseStreams).toEqual([{ from: "phase#1", to: "phase#2" }]);
    expectReferentialIntegrity(graph);
  });

  it("streams every hand-off of a five-stage pipeline, in order", () => {
    // The shape that triggers this design (the abbreviation of testfield "2077 Future Career Pipeline"): five stage future consists of four channels
    // Putting it all together, the five phases in the control flow view, alongside and phaseEdges, are empty - flow is the only relationship between them.
    const graph = bound(`
      const FIELDS = ["pets", "sleep", "food"];
      const s1 = channel<string>("s1");
      const s2 = channel<string>("s2");
      const s3 = channel<string>("s3");
      const s4 = channel<string>("s4");
      const a = future(async () => {
        phase("Invent");
        try {
          await Promise.all(FIELDS.map(async (field) => s1.send(await agent(\`inventor-\${field}\`).ask<string>(field))));
        } finally { s1.close(); }
      });
      const b = future(async () => {
        phase("Post");
        try { for await (const job of s1) s2.send(await agent(\`poster-\${job}\`).ask<string>(job)); }
        finally { s2.close(); }
      });
      const c = future(async () => {
        phase("Tell");
        try { for await (const job of s2) s3.send(await agent(\`teller-\${job}\`).ask<string>(job)); }
        finally { s3.close(); }
      });
      const d = future(async () => {
        phase("Roast");
        try { for await (const job of s3) s4.send(await agent(\`roaster-\${job}\`).ask<string>(job)); }
        finally { s4.close(); }
      });
      const done: string[] = [];
      const e = future(async () => {
        phase("Bind");
        for await (const job of s4) done.push(await agent(\`binder-\${job}\`).ask<string>(job));
      });
      await Promise.all([a, b, c, d, e]);
      return done;
    `);
    expect(graph.phases?.map((phase) => phase.name)).toEqual([
      "Invent",
      "Post",
      "Tell",
      "Roast",
      "Bind",
    ]);
    expect(graph.phaseStreams).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
      { from: "phase#3", to: "phase#4" },
      { from: "phase#4", to: "phase#5" },
    ]);
    expectReferentialIntegrity(graph);
  });

  it("leaves two futures with no channel between them without streams", () => {
    // Two unrelated futures are still alongside (a strip), but without the data edge, there is no flow: the field is completely absent.
    const graph = bound(`
      const web = future(async () => {
        phase("Read the web");
        return agent("web-reader").ask<string>("web");
      });
      const papers = future(async () => {
        phase("Read the papers");
        return agent("paper-reader").ask<string>("papers");
      });
      const [w, p] = await Promise.all([web, papers]);
      phase("Write");
      return agent("writer").ask<string>(\`\${w} \${p}\`);
    `);
    expect(graph.phases?.[1]?.alongside).toEqual(["phase#1"]);
    expect(Object.hasOwn(graph, "phaseStreams")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("leaves the sequential control free of `alongside`", async () => {
    // Control group strand-fanout-awaited-per-phase.ts: the same three fan-outs, but each phase is awaited first
    // Own work, nothing parked across the mark. The absence must be **Field Absence** - the UI draws a line based on the absence.
    const output = await run({ script: fixture("strand-fanout-awaited-per-phase.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    expect(graph.phases?.map((phase) => phase.name)).toEqual(["A", "B", "C"]);
    for (const phase of graph.phases!) expect(Object.hasOwn(phase, "alongside")).toBe(false);
    expectReferentialIntegrity(graph);
  });

  it("matches the control-flow phase quotient of phase-jsonl-db up to reduction", async () => {
    // End-to-end acceptance (spec "Testing and Acceptance"): forward closure of the load phase edge = `.phase-flow.mmd` remove the terminal,
    // The closure behind self-loop and pure loop edges; the load edge set is irreducible; the back edge is a subset of the loop edges in mmd, and each edge is
    // A loop with closed edges is still closed (both ends are reachable).
    const output = await run({ script: fixture("phase-jsonl-db.ts") });
    expect(output.ok).toBe(true);
    const graph = output.causalityGraph!;
    const mmd = fixture("expected/phase-jsonl-db.phase-flow.mmd");
    const terminals = new Set(["entry", "sink", "abort"]);
    const forward: Edge[] = [];
    const loops: Edge[] = [];
    const exits = new Set<string>();
    for (const line of mmd.split("\n")) {
      const match = /^\s*(\S+) -->(?:\|"([^"]*)"\|)? (\S+)$/.exec(line);
      if (match === null) continue;
      const [, rawFrom, labels, rawTo] = match;
      const from = (rawFrom as string).replace("phase_", "phase#");
      const to = (rawTo as string).replace("phase_", "phase#");
      if (to === "sink") {
        exits.add(from);
        continue;
      }
      if (terminals.has(from) || terminals.has(to) || from === to) continue;
      const kinds = (labels ?? "next").split(", ").map((label) => label.replace(/ \(.*\)$/, ""));
      if (kinds.every((kind) => kind === "loop")) loops.push({ back: true, from, to });
      else forward.push({ from, to });
    }
    expect(closureEquals(closure(graph.phaseEdges ?? []), closure(forward))).toBe(true);
    expect(isIrredundant(graph.phaseEdges ?? [])).toBe(true);
    const backs = (graph.phaseEdges ?? []).filter((edge) => edge.back === true);
    expect(backs.length).toBeGreaterThan(0);
    for (const edge of backs) {
      expect(loops.some((loop) => loop.from === edge.from && loop.to === edge.to)).toBe(true);
    }
    // Each closed loop with mmd back edge is still a loop in the load (forward ∪ back): both ends are reachable to each other.
    const all = (graph.phaseEdges ?? []).map((edge) => ({ from: edge.from, to: edge.to }));
    const reach = closure(all);
    for (const loop of loops) {
      expect(reach.get(loop.from)?.has(loop.to)).toBe(true);
      expect(reach.get(loop.to)?.has(loop.from)).toBe(true);
    }
    expect(graph.exits).toEqual([...exits]);
    // All six stages are present, and the division of members is complete.
    expect(graph.phases?.map((phase) => phase.name)).toEqual([
      "preflight",
      "attempt",
      "gate",
      "checkpoint",
      "recover",
      "wrap-up",
    ]);
    expectReferentialIntegrity(graph);
  });

  it("surfaces facade-misuse diagnostics with ok=false and no graph", async () => {
    const output = await run({ script: "const spawn = agent;\nreturn 1;" });
    expect(output.ok).toBe(false);
    expect(output.causalityGraph).toBeUndefined();
    expect(
      output.diagnostics.some((diagnostic) =>
        diagnostic.message.includes("may only be called directly"),
      ),
    ).toBe(true);
    expect(output.response).toContain("NOT executed");
  });

  it("reports diagnostics for a type error with script-relative line", async () => {
    const output = await run({ script: 'const x: number = "s";' });
    expect(output.ok).toBe(false);
    expect(output.causalityGraph).toBeUndefined();
    expect(output.diagnostics.some((diagnostic) => diagnostic.line === 1)).toBe(true);
    expect(output.response).toContain("L1:");
    expect(output.response).toContain("NOT executed");
  });

  /**
   * Realization of placeholder copy: NOTE of diagnostic path once stated that "the execution model is still under development" and
   * "only typechecks the script (placeholder for testing)"——The two sentences after the engine wiring are lies (clean script
   * will actually start a background run). The only thing that is true on this path is "not executed" + "recross after modification", and the model follows its own path accordingly.
   * Correct errors and retry the circuit instead of thinking that the entire tool is still a toy.
   */
  it("The NOTE of the diagnostic path only says that it has not been executed and reintersected after modification, and no longer states the readme placeholder.", async () => {
    const output = await run({ script: 'const x: number = "s";' });
    expect(output.ok).toBe(false);
    expect(output.response).toContain("NOT executed");
    expect(output.response).toContain("fix the errors above and resubmit");
    expect(output.response).not.toContain("under development");
    expect(output.response).not.toContain("placeholder");
    expect(output.response).not.toContain("only typechecks");
  });

  it("rejects Node globals to enforce script purity", async () => {
    const output = await run({ script: "process.exit(1);" });
    expect(output.ok).toBe(false);
    expect(
      output.diagnostics.some((diagnostic) => diagnostic.message.includes("Cannot find name")),
    ).toBe(true);
  });

  it("rejects input missing the script field", async () => {
    await expect(run({ name: "no-script" })).rejects.toThrow();
  });

  it("keeps the facade out of its description and points at the skill instead", () => {
    // 2026-09-21: Facade and writing rules are moved into dynamic-workflows skills (docs/dynamic-workflow/authoring.md
    // "The authoring surface"), the description only has a few hundred tokens left. Two things are nailed here: d.ts is no longer resent with every request,
    // The description names skills and skill tools. Routing signals are still in workflow-routing-hints.test.ts.
    const description = createWorkflowToolEntry.metadata.description ?? "";
    expect(description).not.toContain("declare ");
    expect(description).not.toContain("ask<T");
    expect(description).toContain("`dynamic-workflows` skill");
    expect(description).toContain("Skill tool");
    // The description used to claim the tool "does NOT run anything" — stale since
    // the engine got wired, and it pushed the model to Agent for explicit workflow
    // requests.
    expect(description).not.toContain("does NOT run anything");
  });
});

// The concurrency upper bound (docs/dynamic-workflow/concurrency.md "Two bounds on a run") is normalized in
// resolveInput instead of handler: the confirmation window must show the number that will take effect, and the window is before the handler.
// The default concurrency is the starting point, not the upper limit, so here it is only rounded down to at least 1, and values ​​higher than the default are allowed as is.
describe("CreateWorkflow resolveInput — max_concurrency", () => {
  /** The inline path does not touch the disk once, so it does not matter what cwd is; the saved use case creates the real directory by itself. */
  const UNREAD_CWD = "/workspace/never-read";

  async function resolved(input: unknown, cwd = UNREAD_CWD): Promise<Record<string, unknown>> {
    const resolution = await resolveCreateWorkflowInput(input, cwd);
    expect(resolution).toMatchObject({ result: true });
    return (resolution as { input: unknown }).input as Record<string, unknown>;
  }

  it("leaves a request above the default byte-identical: there is no upper limit", async () => {
    const input = { script: "return 1;", max_concurrency: 200 };
    expect(await resolved(input)).toBe(input);
  });

  it("never invents the key for a call that did not set one", async () => {
    expect(Object.hasOwn(await resolved({ script: "return 1;" }), "max_concurrency")).toBe(false);
  });

  it("carries the limit through the saved source, which rebuilds the input", async () => {
    // The saved branch builds new parameters from scratch, so "fields are quietly discarded" is a unique failure mode of this path.
    const cwd = mkdtempSync(join(tmpdir(), "dwf-maxconc-"));
    try {
      saveSavedWorkflow({ cwd, name: "nightly", meta: { description: "d" }, script: "return 1;" });
      const input = await resolved({ saved: { name: "nightly" }, max_concurrency: 32 }, cwd);
      expect(input.max_concurrency).toBe(32);
      expect(input.script).toBe("return 1;");
      // An unbounded saved call also does not create an empty shell key.
      expect(
        Object.hasOwn(await resolved({ saved: { name: "nightly" } }, cwd), "max_concurrency"),
      ).toBe(false);
    } finally {
      rmSync(cwd, { force: true, recursive: true });
    }
  });

  it("floors to a whole number of at least one, and nothing more", () => {
    // The helper is a common entry point for both tools: values ​​outside the schema (0, negative numbers, decimals) should not be passed through; large numbers are passed through as is.
    expect(normalizeWorkflowMaxConcurrency(0)).toBe(1);
    expect(normalizeWorkflowMaxConcurrency(-3)).toBe(1);
    expect(normalizeWorkflowMaxConcurrency(3.7)).toBe(3);
    expect(normalizeWorkflowMaxConcurrency(500)).toBe(500);
  });
});

// The subagent model (docs/dynamic-workflow/launch.md "From call to run") lives with the concurrency upper bound resolveInput,
// The reason is the same: the confirmation window must display the model that will take effect, and the window should not be opened at all for calls that cannot be solved.
describe("CreateWorkflow resolveInput — subagent_model", () => {
  const UNREAD_CWD = "/workspace/never-read";

  function catalogOf(...entries: ModelCatalogEntry[]): ModelCatalogPort {
    return { listModels: () => entries };
  }

  function entry(
    providerId: string,
    modelId: string,
    extra: Partial<ModelCatalogEntry> = {},
  ): ModelCatalogEntry {
    return { providerId, modelId, reasoningLevels: [], current: false, ...extra };
  }

  const CATALOG = catalogOf(
    entry("account-provider", "GLM-4.6", {
      reasoningLevels: ["low", "high"],
      defaultReasoningLevel: "high",
      current: true,
    }),
    entry("openai", "gpt-5"),
  );

  async function resolved(
    input: unknown,
    catalog?: ModelCatalogPort,
    cwd = UNREAD_CWD,
  ): Promise<Record<string, unknown>> {
    const resolution = await resolveCreateWorkflowInput(input, cwd, catalog);
    expect(resolution).toMatchObject({ result: true });
    return (resolution as { input: unknown }).input as Record<string, unknown>;
  }

  async function failed(input: unknown, catalog?: ModelCatalogPort): Promise<ToolHandlerFailure> {
    const resolution = await resolveCreateWorkflowInput(input, UNREAD_CWD, catalog);
    expect(resolution.result).toBe(false);
    return resolution as ToolHandlerFailure;
  }

  it("rewrites the model the user named into the canonical picker form", async () => {
    // What the user said is a naked name, and the case is different; the one seen on the window and handler must be the one in the registry.
    expect(
      (await resolved({ script: "return 1;", subagent_model: "glm-4.6" }, CATALOG)).subagent_model,
    ).toBe("account-provider/GLM-4.6$high");
  });

  it("leaves an already-canonical inline call byte-identical", async () => {
    const input = { script: "return 1;", subagent_model: "openai/gpt-5" };
    expect(await resolved(input, CATALOG)).toBe(input);
  });

  it("normalises a padded id rather than letting the window show the whitespace", async () => {
    // The schema has `.trim()`, so "equal to the canonical form after parsing" does not mean that the original input parameter is the canonical form.
    const input = { script: "return 1;", subagent_model: "  openai/gpt-5  " };
    const resolvedInput = await resolved(input, CATALOG);
    expect(resolvedInput).not.toBe(input);
    expect(resolvedInput.subagent_model).toBe("openai/gpt-5");
  });

  it("never invents the key for a call that did not choose a model", async () => {
    const input = { script: "return 1;" };
    expect(await resolved(input, CATALOG)).toBe(input);
    expect(Object.hasOwn(await resolved(input, CATALOG), "subagent_model")).toBe(false);
  });

  it("fails before the confirmation window and lists the ids the model could have used", async () => {
    // Naked names are only available under other providers: the border is blocked, the window cannot be opened, and the copywriter tells the model that "the full name must be written when the user names it".
    const crossing = await failed({ script: "return 1;", subagent_model: "gpt-5" }, CATALOG);
    expect(crossing.message).toContain("session's provider (account-provider)");
    expect(crossing.message).toContain("openai/gpt-5");
    expect(crossing.message).toContain("ask the user first");

    const failure = await failed({ script: "return 1;", subagent_model: "gemini-3" }, CATALOG);
    expect(failure.message).toContain("No configured model matches `gemini-3`");
    expect(failure.message).toContain("account-provider/GLM-4.6 [current]");
    expect(failure.message).toContain("openai/gpt-5");
    expect(failure.message).toContain("call ListModels");
  });

  it("refuses the field outright on a host with no model catalog", async () => {
    // Silent release will cause a string that the host cannot understand to be passed all the way until the subagent opens its mouth for the first time.
    const failure = await failed({ script: "return 1;", subagent_model: "gpt-5" }, undefined);
    expect(failure.message).toBe("This host cannot choose a subagent model; omit subagent_model.");
    // Calls without given fields pass normally on the same host.
    expect(
      Object.hasOwn(await resolved({ script: "return 1;" }, undefined), "subagent_model"),
    ).toBe(false);
  });

  it("carries the canonical model through the saved source, which rebuilds the input", async () => {
    // The saved branch builds a new parameter from scratch, so "fields are quietly discarded" is a unique failure mode of this path.
    const cwd = mkdtempSync(join(tmpdir(), "dwf-subagent-model-"));
    try {
      saveSavedWorkflow({ cwd, name: "nightly", meta: { description: "d" }, script: "return 1;" });
      // Full name: `gpt-5` If not under the session's provider (account-provider), the naked name will be blocked by the provider boundary.
      const input = await resolved(
        { saved: { name: "nightly" }, subagent_model: "openai/GPT-5" },
        CATALOG,
        cwd,
      );
      expect(input.subagent_model).toBe("openai/gpt-5");
      expect(input.script).toBe("return 1;");
      expect(
        Object.hasOwn(
          await resolved({ saved: { name: "nightly" } }, CATALOG, cwd),
          "subagent_model",
        ),
      ).toBe(false);
    } finally {
      rmSync(cwd, { force: true, recursive: true });
    }
  });

  it("fails a saved call without touching the disk: nothing runs and no window opens", async () => {
    // Parsing comes before disk reading, so a call that cannot even decipher the model name will not scan the disk first.
    const failure = await failed(
      { saved: { name: "nightly" }, subagent_model: "gemini-3" },
      CATALOG,
    );
    expect(failure.message).toContain("No configured model matches");
    expect(failure.message).not.toContain("saved workflow");
  });

  it("clamps the limit and canonicalises the model in the same rewrite", async () => {
    const input = await resolved(
      { script: "return 1;", max_concurrency: 3, subagent_model: "glm-4.6" },
      CATALOG,
    );
    expect(input.max_concurrency).toBe(3);
    expect(input.subagent_model).toBe("account-provider/GLM-4.6$high");
  });
});

// Clipping layers are **defensive** and not trusted to the producer: these graphs are fed directly to the boundCausalityGraph because the analyzer
// They are not produced by structure. "The claimed stages have been declared" is the nature of the upstream corpus, not the input contract of this layer - stage id
// It is a free string. Dangling references cannot be caught by .strict() and can only be blocked here.
describe("boundCausalityGraph — referential integrity for corrupted inputs", () => {
  const step = (id: string, phase: string) => ({
    id,
    kind: "ask" as const,
    label: id,
    loc: { line: 1, column: 1 },
    lane: "actor#1",
    region: "seq#1",
    certainty: "always" as const,
    phase,
  });
  const base = {
    lanes: [{ id: "actor#1", name: "a" }],
    regions: [{ id: "seq#1", kind: "seq" as const }],
    edges: [],
  };
  const flowWith = (phaseEdges: ControlFlowGraph["phaseEdges"]): ControlFlowGraph => ({
    edges: [],
    nodes: [],
    phaseEdges,
    phases: [{ id: "phase#1", name: "declared" }],
  });

  it("strips a phase the vocabulary does not list, keeping the listed ones", () => {
    const bounded = boundCausalityGraph(
      { ...base, steps: [step("ask#1", "phase#1"), step("ask#2", "phase#99")] },
      flowWith([]),
    );
    // Declared phases list and retain members as usual; the step claiming an undeclared phase only loses the `phase` field,
    // The card itself is still on the map (its lanes are all still good).
    expect(bounded.phases).toEqual([{ id: "phase#1", name: "declared" }]);
    expect(bounded.steps.map((s) => s.id)).toEqual(["ask#1", "ask#2"]);
    expect(bounded.steps[0]?.phase).toBe("phase#1");
    expect(Object.hasOwn(bounded.steps[1]!, "phase")).toBe(false);
  });

  it("keeps only listed ids in `alongside`, never itself and never twice", () => {
    const bounded = boundCausalityGraph(
      { ...base, steps: [step("ask#1", "phase#1"), step("ask#2", "phase#2")] },
      {
        edges: [],
        nodes: [],
        phaseEdges: [],
        phases: [
          { id: "phase#1", name: "A" },
          { id: "phase#2", name: "B", alongside: ["phase#2", "phase#99", "phase#1", "phase#1"] },
        ],
      },
    );
    // The same referential integrity rules apply to edges: self-references, unlisted phases, and duplicates are discarded, and if they are left empty, the entire field is absent.
    expect(bounded.phases).toEqual([
      { id: "phase#1", name: "A" },
      { id: "phase#2", name: "B", alongside: ["phase#1"] },
    ]);
    expect(Object.hasOwn(bounded.phases![0]!, "alongside")).toBe(false);
    // And it's not an edge: no phaseEdge should grow out of it.
    expect(bounded.phaseEdges).toEqual([]);
  });

  it("streams only data edges between listed phases that run alongside each other", () => {
    const bounded = boundCausalityGraph(
      {
        ...base,
        steps: [step("ask#1", "phase#1"), step("ask#2", "phase#2"), step("ask#3", "phase#3")],
        phases: [
          { id: "phase#1", name: "A" },
          { id: "phase#2", name: "B" },
          { id: "phase#3", name: "C" },
        ],
        phaseEdges: [
          { certainty: "maybe", from: "phase#1", kind: "data", to: "phase#2" },
          // Repeats, self-loops, non-data, unlisted stages, non-along pairs: none of them are streams.
          { certainty: "always", from: "phase#1", kind: "data", to: "phase#2" },
          { certainty: "maybe", from: "phase#2", kind: "data", to: "phase#2" },
          { certainty: "maybe", from: "phase#1", kind: "seq", to: "phase#2" },
          { certainty: "maybe", from: "phase#2", kind: "data", to: "phase#99" },
          { certainty: "maybe", from: "phase#2", kind: "data", to: "phase#3" },
        ],
      },
      {
        edges: [],
        nodes: [],
        phaseEdges: [],
        phases: [
          { id: "phase#1", name: "A" },
          { id: "phase#2", name: "B", alongside: ["phase#1"] },
          { id: "phase#3", name: "C" },
        ],
      },
    );
    expect(bounded.phaseStreams).toEqual([{ from: "phase#1", to: "phase#2" }]);
    // Flows are not edges: phaseEdges only come from control flow views.
    expect(bounded.phaseEdges).toEqual([]);
  });

  it("drops the whole vocabulary when the streams exceed their bound", () => {
    const ids = Array.from({ length: 17 }, (_, i) => `phase#${i + 1}`);
    const bounded = boundCausalityGraph(
      {
        ...base,
        steps: [step("ask#1", "phase#1")],
        phases: ids.map((id) => ({ id, name: id })),
        // 17 × 16 = 272 ordered pairs alongside each other, all data edges: more than 128.
        phaseEdges: ids.flatMap((from) =>
          ids
            .filter((to) => to !== from)
            .map((to) => ({ certainty: "maybe" as const, from, kind: "data" as const, to })),
        ),
      },
      {
        edges: [],
        nodes: [],
        phaseEdges: [],
        phases: ids.map((id) => ({ id, name: id, alongside: ids.filter((other) => other !== id) })),
      },
    );
    expect(Object.hasOwn(bounded, "phases")).toBe(false);
    expect(Object.hasOwn(bounded, "phaseStreams")).toBe(false);
    expect(bounded.truncated).toBe(true);
  });

  it("drops edges that touch an unlisted phase or a terminal, and folds sink edges into exits", () => {
    const bounded = boundCausalityGraph(
      { ...base, steps: [step("ask#1", "phase#1")] },
      flowWith([
        { from: "entry", kind: "next", to: "phase#1" },
        { from: "phase#1", kind: "next", to: "phase#99" },
        { from: "phase#99", kind: "next", to: "phase#1" },
        { from: "phase#1", kind: "loop", to: "phase#1" },
        { from: "phase#1", kind: "throw", to: "abort" },
        { from: "phase#1", kind: "jump", to: "sink", via: "return" },
      ]),
    );
    // Endpoint filtering is in ** stages listed by **; entry/abort has no nodes; self-loops are not sent; sink edges become exits.
    expect(bounded.phaseEdges).toEqual([]);
    expect(bounded.exits).toEqual(["phase#1"]);
  });

  it("emits no vocabulary at all without a control-flow projection", () => {
    // The only source of the phase layer is the control flow graph; the phases brought by the causal graph are no longer loaded. All or nothing.
    const bounded = boundCausalityGraph({
      ...base,
      steps: [step("ask#1", "phase#1")],
      phases: [{ id: "phase#1", name: "declared" }],
      phaseEdges: [],
    });
    expect(Object.hasOwn(bounded, "phases")).toBe(false);
    expect(Object.hasOwn(bounded, "phaseEdges")).toBe(false);
    expect(Object.hasOwn(bounded, "exits")).toBe(false);
    for (const s of bounded.steps) expect(Object.hasOwn(s, "phase")).toBe(false);
    expect(Object.hasOwn(bounded, "truncated")).toBe(false);
  });

  it("folds same-pair phase edges into one and marks back only when every fact was a back edge", () => {
    const bounded = boundCausalityGraph(
      { ...base, steps: [step("ask#1", "phase#1"), step("ask#2", "phase#2")] },
      {
        edges: [],
        nodes: [],
        phases: [
          { id: "phase#1", name: "a" },
          { id: "phase#2", name: "b" },
        ],
        phaseEdges: [
          { from: "phase#1", kind: "loop", to: "phase#2" },
          { from: "phase#1", kind: "next", to: "phase#2" },
          { from: "phase#2", kind: "loop", to: "phase#1" },
        ],
      },
    );
    // phase#1 → phase#2 has forward facts and backward facts at the same time: it is processed in the forward direction (one more constraint is needed for ranking);
    // phase#2 → phase#1 has only the back edge fact: back.
    expect(bounded.phaseEdges).toEqual([
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#1", back: true },
    ]);
  });

  it("emits no cards and no hand-offs without a hand-off projection", () => {
    // The only source of the second level is the parser's handover graph; in its absence the two required arrays are empty, not undefined.
    const bounded = boundCausalityGraph({ ...base, steps: [step("ask#1", "phase#1")] });
    expect(bounded.participants).toEqual([]);
    expect(bounded.handoffs).toEqual([]);
    expect(Object.hasOwn(bounded, "truncated")).toBe(false);
  });

  it("truncates participants in order to 64, dropping hand-offs that touch a cut card and types past 8", () => {
    // 70 member cards share the same site step (the analyzer's FANOUT_EXPAND_CAP cannot produce so many, so it is hand-made).
    // The starter survives and his tail is intercepted; handovers that touch intercepted cards disappear; `types' intercept 8 per side.
    const handoff: HandoffGraph = {
      participants: Array.from({ length: 70 }, (_, index) => ({
        id: `unphased:actor#1[${index}]`,
        phase: "unphased",
        lane: "actor#1",
        steps: ["ask#1"],
        member: { index, of: 70 },
      })),
      handoffs: [
        { from: "unphased:actor#1[0]", to: "unphased:actor#1[69]", types: ["Dropped"] },
        {
          from: "unphased:actor#1[0]",
          to: "unphased:actor#1[1]",
          types: Array.from({ length: 10 }, (_, index) => `T${index}`),
        },
        { from: "unphased:actor#1[65]", to: "unphased:actor#1[2]", back: true },
      ],
    };
    const bounded = boundCausalityGraph(
      { ...base, steps: [step("ask#1", "phase#1")] },
      undefined,
      handoff,
    );
    expect(bounded.truncated).toBe(true);
    expect(bounded.participants.map((p) => p.id)).toEqual(
      Array.from({ length: 64 }, (_, index) => `unphased:actor#1[${index}]`),
    );
    expect(bounded.participants[63]).toEqual({
      id: "unphased:actor#1[63]",
      phase: "unphased",
      lane: "actor#1",
      steps: ["ask#1"],
      member: { index: 63, of: 70 },
    });
    expect(bounded.handoffs).toEqual([
      {
        from: "unphased:actor#1[0]",
        to: "unphased:actor#1[1]",
        types: ["T0", "T1", "T2", "T3", "T4", "T5", "T6", "T7"],
      },
    ]);
  });

  it("drops a card whose lane or every step was cut, and its hand-offs with it", () => {
    // The card step converges to the surviving step, and all the cards left disappear; the cards that are not present in the lane disappear; the step where the card is intercepted disappears.
    // Remain in `steps` (running state is associated as usual). Either discard is truncated.
    const handoff: HandoffGraph = {
      participants: [
        {
          id: "unphased:actor#1",
          phase: "unphased",
          lane: "actor#1",
          steps: ["ask#1", "ask#ghost"],
        },
        { id: "unphased:actor#9", phase: "unphased", lane: "actor#9", steps: ["ask#1"] },
        { id: "unphased:workspace", phase: "unphased", lane: "workspace", steps: ["ask#ghost"] },
      ],
      handoffs: [
        { from: "unphased:actor#1", to: "unphased:actor#9" },
        { from: "unphased:workspace", to: "unphased:actor#1", types: ["X"] },
      ],
    };
    const bounded = boundCausalityGraph(
      { ...base, lanes: [...base.lanes, { id: "workspace" }], steps: [step("ask#1", "phase#1")] },
      undefined,
      handoff,
    );
    expect(bounded.participants).toEqual([
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
    ]);
    expect(bounded.handoffs).toEqual([]);
    expect(bounded.truncated).toBe(true);
  });
});
