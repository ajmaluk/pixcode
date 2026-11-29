import { describe, expect, it } from "vitest";
import {
  CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES,
  CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS,
  CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS,
  CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES,
  CREATE_WORKFLOW_GRAPH_MAX_PHASES,
  CREATE_WORKFLOW_GRAPH_MAX_STEPS,
  CreateWorkflowCausalityGraphSchema,
  CreateWorkflowHandoffSchema,
  CreateWorkflowParticipantSchema,
  CreateWorkflowInputJsonSchema,
  CreateWorkflowInputSchema,
  CreateWorkflowOutputJsonSchema,
  CreateWorkflowOutputSchema,
  createWorkflowPhaseAlongside,
  createWorkflowPhaseNames,
  type CreateWorkflowOutput,
} from "../src/tools/create-workflow.js";

const DIAGNOSTICS_ONLY: CreateWorkflowOutput = {
  diagnostics: [{ code: 2322, column: 7, line: 1, message: "Type error" }],
  ok: false,
  response: "The script does not typecheck.",
};

describe("CreateWorkflowOutputSchema — backgrounded run", () => {
  it("keeps accepting the diagnostics-only result unchanged", () => {
    // The bad script path remains completely unchanged: the handler returns directly to diagnosis without starting or building the run, so the two new fields are absent.
    const parsed = CreateWorkflowOutputSchema.parse(DIAGNOSTICS_ONLY);
    expect(parsed).toEqual(DIAGNOSTICS_ONLY);
    expect("status" in parsed).toBe(false);
    expect("backgroundTaskId" in parsed).toBe(false);
  });

  it("accepts status + backgroundTaskId when a run was started", () => {
    const output = {
      diagnostics: [],
      ok: true,
      response: "Workflow started.",
      status: "backgrounded" as const,
      backgroundTaskId: "dwf_run_01H",
    };
    expect(CreateWorkflowOutputSchema.parse(output)).toEqual(output);
  });

  it("admits only the backgrounded literal as a status", () => {
    // status is the only signal that "this call started a background run", not a general status field:
    // Values ​​such as running/completed must be rejected, otherwise dispatch on the executor side is guesswork.
    for (const status of ["running", "completed", "failed", ""]) {
      expect(CreateWorkflowOutputSchema.safeParse({ ...DIAGNOSTICS_ONLY, status }).success).toBe(
        false,
      );
    }
  });

  it("requires backgroundTaskId to be a non-empty string", () => {
    for (const backgroundTaskId of ["", 42, null]) {
      expect(
        CreateWorkflowOutputSchema.safeParse({ ...DIAGNOSTICS_ONLY, backgroundTaskId }).success,
      ).toBe(false);
    }
  });

  it("stays strict about unknown keys", () => {
    // The meaning of .strict() is that the shape change must be an explicit schema submission and not entrained by raw.
    expect(
      CreateWorkflowOutputSchema.safeParse({ ...DIAGNOSTICS_ONLY, runId: "smuggled" }).success,
    ).toBe(false);
  });

  it("carries both new fields into the model-facing JSON schema", () => {
    const properties = (CreateWorkflowOutputJsonSchema as { properties?: Record<string, unknown> })
      .properties;
    expect(Object.keys(properties ?? {})).toEqual(
      expect.arrayContaining(["diagnostics", "ok", "response", "status", "backgroundTaskId"]),
    );
    // Both fields are optional: required only keeps the three for today.
    const required = (CreateWorkflowOutputJsonSchema as { required?: string[] }).required ?? [];
    expect(required).not.toContain("status");
    expect(required).not.toContain("backgroundTaskId");
  });
});

// docs/dynamic-workflow/launch.md "The `CreateWorkflow` tool": Revision is the work of AmendWorkflow, CreateWorkflow
// No predecessor field - `.strict()` makes the old `resume_from` a visible schema error instead of being silently ignored and becomes
// A full price rerun.
describe("CreateWorkflowInputSchema — no predecessor field", () => {
  const SCRIPT = 'return await agent("a").ask<string>("go");';

  it("rejects resume_from in every spelling", () => {
    for (const key of ["resume_from", "resumeFrom", "run_id"]) {
      expect(
        CreateWorkflowInputSchema.safeParse({ script: SCRIPT, [key]: "dwfrun-prev" }).success,
      ).toBe(false);
    }
  });

  // Subagent selection (docs/dynamic-workflow/launch.md): The model face accepts a loose string, and the standardization is left to
  // resolveInput. A blank string is wrong - it makes "set but not specified" and "not set" look the same on the confirmation window.
  it("takes subagent_model as an optional trimmed non-empty string", () => {
    expect(CreateWorkflowInputSchema.parse({ script: SCRIPT })).toEqual({ script: SCRIPT });
    expect(
      CreateWorkflowInputSchema.parse({ script: SCRIPT, subagent_model: "  glm-5.3-flash  " }),
    ).toEqual({ script: SCRIPT, subagent_model: "glm-5.3-flash" });
    expect(
      CreateWorkflowInputSchema.safeParse({ script: SCRIPT, subagent_model: "   " }).success,
    ).toBe(false);
    expect(
      CreateWorkflowInputSchema.safeParse({ script: SCRIPT, subagent_model: null }).success,
    ).toBe(false);
  });
});

// docs/dynamic-workflow/launch.md "Script files": the third source `path` and the top-level `args` that just follow it,
// Plus two backfill facts. XOR and "args only follow path" both live in validateInput - after normalization `script` and
// The simultaneous presence of `path` / `saved` is a legal execution state, and the schema must accommodate it.
describe("CreateWorkflowInputSchema — the file sources", () => {
  const SCRIPT = 'return await agent("a").ask<string>("go");';

  it("lists `path` and `args` for the model and hides the resolved facts", () => {
    const properties = (CreateWorkflowInputJsonSchema as { properties?: Record<string, unknown> })
      .properties;
    expect(Object.keys(properties ?? {}).sort()).toEqual([
      "args",
      "max_concurrency",
      "name",
      "path",
      "saved",
      "script",
      "subagent_model",
    ]);
    // saved.draft also only exists in the normalized runtime input parameters.
    const saved = (properties?.saved as { properties?: Record<string, unknown> } | undefined)
      ?.properties;
    expect(saved).not.toHaveProperty("draft");
  });

  it("accepts the normalized shape a `path` call resolves to", () => {
    const resolved = {
      script: SCRIPT,
      path: "/repo/.pixcode/workflow-drafts/x.dwf.ts",
      args: { depth: 3 },
      script_line_offset: 5,
    };
    expect(CreateWorkflowInputSchema.parse(resolved)).toEqual(resolved);
    expect(CreateWorkflowInputSchema.safeParse({ path: "" }).success).toBe(false);
    expect(CreateWorkflowInputSchema.safeParse({ path: "a", script_line_offset: -1 }).success).toBe(
      false,
    );
  });

  it("accepts the normalized shape a `saved` call resolves to, draft included", () => {
    const resolved = {
      name: "nightly",
      script: SCRIPT,
      saved: {
        name: "nightly",
        args: { depth: 3 },
        path: "/repo/.pixcode/workflows/nightly.dwf.ts",
        scope: "project" as const,
        draft: "/repo/.pixcode/workflow-drafts/nightly.dwf.ts",
      },
      script_line_offset: 3,
    };
    expect(CreateWorkflowInputSchema.parse(resolved)).toEqual(resolved);
  });
});

describe("CreateWorkflowCausalityGraphSchema — withdrawn refined display names", () => {
  // docs/dynamic-workflow/presentation.md: model refining and retraction,
  // `refinedLabel` / `refinedName` are removed from the fourth-level schema. With their old persistence payloads entering strict
  // They are stripped by tool-result-metadata before parsing; the schema itself knows nothing about them and .strict() directly rejects them.
  const graph = {
    steps: [
      {
        id: "ask#1",
        kind: "ask" as const,
        label: "ask",
        labelPattern: { head: "Researcher" },
        lane: "actor#1",
      },
    ],
    lanes: [{ id: "actor#1", name: "planner" }],
    participants: [
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
    ],
    handoffs: [],
  };

  it("keeps accepting plain graphs byte-for-byte", () => {
    expect(CreateWorkflowCausalityGraphSchema.parse(graph)).toEqual(graph);
  });

  it("rejects refinedLabel on steps and refinedName on lanes", () => {
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        steps: [{ ...graph.steps[0], refinedLabel: "research market conditions" }],
      }).success,
    ).toBe(false);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        lanes: [{ ...graph.lanes[0], refinedName: "Planner" }],
      }).success,
    ).toBe(false);
  });
});

describe("CreateWorkflowCausalityGraphSchema — phase vocabulary", () => {
  // docs/dynamic-workflow/presentation.md: phases/phaseEdges/exits/Step.phase Yes
  // An **all-or-none** set of vocabulary, all additive optional - payloads of zero-tagged scripts pass .strict() as usual.
  const unphasedGraph = {
    steps: [
      {
        id: "world-read#1",
        kind: "world-read" as const,
        label: "glob *.ts",
        lane: "workspace",
        phase: "unphased",
      },
      {
        id: "ask#1",
        kind: "ask" as const,
        label: "planner",
        lane: "actor#1",
        phase: "phase#1",
      },
    ],
    lanes: [{ id: "workspace" }, { id: "actor#1", name: "planner" }],
    // The second layer: one participant card in each stage, and the handover edges are between the cards (docs/dynamic-workflow/presentation.md).
    participants: [
      { id: "unphased:workspace", phase: "unphased", lane: "workspace", steps: ["world-read#1"] },
      { id: "phase#1:actor#1", phase: "phase#1", lane: "actor#1", steps: ["ask#1"] },
    ],
    handoffs: [{ from: "unphased:workspace", to: "phase#1:actor#1" }],
    // `unphased` comes first and has no name (UI localization); the author's phase has a name and the position of the first tag.
    phases: [{ id: "unphased" }, { id: "phase#1", name: "preflight", line: 3, column: 1 }],
    phaseEdges: [{ from: "unphased", to: "phase#1" }],
    // A stage after which control flow can complete normally (stage view's "stage → return" arrow).
    exits: ["phase#1"],
  };

  it("round-trips the four fields together", () => {
    expect(CreateWorkflowCausalityGraphSchema.parse(unphasedGraph)).toEqual(unphasedGraph);
  });

  it("keeps accepting a payload with no phase field at all", () => {
    // Zero-tagged script = payload in which the vocabulary is absent as a whole, passed byte by byte.
    const legacy = {
      steps: [{ ...unphasedGraph.steps[1]!, phase: undefined }],
      lanes: unphasedGraph.lanes,
      // When there is no phase word, the participant's phase is always `unphased` (in which case `phases` is absent).
      participants: [
        { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
      ],
      handoffs: [],
    };
    delete (legacy.steps[0] as { phase?: string }).phase;
    const parsed = CreateWorkflowCausalityGraphSchema.parse(legacy);
    expect(parsed).toEqual(legacy);
    expect("phases" in parsed).toBe(false);
    expect("phaseEdges" in parsed).toBe(false);
    expect("exits" in parsed).toBe(false);
    expect("phase" in parsed.steps[0]!).toBe(false);
  });

  it("represents an empty-but-present vocabulary", () => {
    // A script with markers but zero steps will produce three arrays that are present but empty. The view switching of the UI is "present and not empty".
    // So the empty vocabulary must be **representable** - the array only has a .max() upper bound and must not add .min(1), otherwise
    // handler That honest through path will be beaten back on the contract boundary. `exits` can also be an empty array within a group
    // (The script does not have a normal completion path, such as an unconditional throw).
    const empty = {
      steps: [],
      lanes: [],
      participants: [],
      handoffs: [],
      phases: [],
      phaseEdges: [],
      exits: [],
    };
    const parsed = CreateWorkflowCausalityGraphSchema.parse(empty);
    expect(parsed).toEqual(empty);
  });

  it("round-trips exits and bounds them at 32 phase ids", () => {
    // exits has the same upper bound as the stage table: it is a subset of stage ids and is at most as long as the stage table.
    const exits = Array.from(
      { length: CREATE_WORKFLOW_GRAPH_MAX_PHASES },
      (_, i) => `phase#${i + 1}`,
    );
    const parsed = CreateWorkflowCausalityGraphSchema.parse({ ...unphasedGraph, exits });
    expect(parsed.exits).toEqual(exits);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        exits: [...exits, "phase#33"],
      }).success,
    ).toBe(false);
    // Elements go to the upper bound of the same set of ids.
    for (const bad of [[""], ["p".repeat(65)], [42]]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({ ...unphasedGraph, exits: bad }).success,
      ).toBe(false);
    }
  });

  it("rejects the withdrawn refinedName on phases", () => {
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        phases: [
          unphasedGraph.phases[0]!,
          { ...unphasedGraph.phases[1]!, refinedName: "pre-flight check" },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects every field of the pre-single-arrow shape", () => {
    // docs/dynamic-workflow/presentation.md "The display contract": hard break, leaving no optional transition.
    // Analyzer's edge type/certainty/exact witness bit, step's region/certainty, lane's families
    // and the top-level regions table are no longer part of the payload - .strict() blocks each one back to prevent the production side from sneaking
    // Add it back (the old payload is on the UI side and there is an existing backlog for safeParse failure: the entire display is considered absent).
    // docs/dynamic-workflow/presentation.md Another chop: step-level `edges` and `Lane.nesting`
    // There are no readers anymore, so it’s the same hard decision.
    const [step0, step1] = unphasedGraph.steps;
    const [lane0, lane1] = unphasedGraph.lanes;
    const handoff = unphasedGraph.handoffs[0]!;
    const phaseEdge = { from: "unphased", to: "phase#1" };
    const rejected: unknown[] = [
      // The entire field on the step edge is gone - the empty array is also an extra key.
      { ...unphasedGraph, edges: [] },
      // Old field on handover edge.
      { ...unphasedGraph, handoffs: [{ ...handoff, kind: "data" }] },
      { ...unphasedGraph, handoffs: [{ ...handoff, certainty: "always" }] },
      { ...unphasedGraph, handoffs: [{ ...handoff, exact: true }] },
      { ...unphasedGraph, handoffs: [{ ...handoff, count: 2 }] },
      // The old field next to the stage.
      { ...unphasedGraph, phaseEdges: [{ ...phaseEdge, kind: "seq" }] },
      { ...unphasedGraph, phaseEdges: [{ ...phaseEdge, certainty: "maybe" }] },
      { ...unphasedGraph, phaseEdges: [{ ...phaseEdge, exact: true }] },
      // The old field on step.
      { ...unphasedGraph, steps: [{ ...step0, region: "seq#1" }, step1] },
      { ...unphasedGraph, steps: [{ ...step0, certainty: "always" }, step1] },
      // Old fields on the lane: families (before the single arrow) vs. nesting (before the handover stack).
      { ...unphasedGraph, lanes: [lane0, { ...lane1, families: ["loop#1"] }] },
      { ...unphasedGraph, lanes: [lane0, { ...lane1, nesting: 1 }] },
      // The top-level regions table - the empty table also has extra keys.
      { ...unphasedGraph, regions: [] },
    ];
    for (const graph of rejected) {
      expect(CreateWorkflowCausalityGraphSchema.safeParse(graph).success).toBe(false);
    }
  });

  it("accepts only the literal true for `back` on either edge layer", () => {
    // `back` is a back edge mark, not a Boolean state: false / "yes" are not another spelling of "no back edge mark".
    // The absence is the forward edge; the edges on both layers have the same shape, so both layers must be nailed.
    const edge = { from: "phase#1:actor#1", to: "unphased:workspace" };
    const phaseEdge = { from: "phase#1", to: "unphased" };
    expect(
      CreateWorkflowCausalityGraphSchema.parse({
        ...unphasedGraph,
        handoffs: [{ ...edge, back: true }],
      }).handoffs,
    ).toEqual([{ ...edge, back: true }]);
    expect(
      CreateWorkflowCausalityGraphSchema.parse({
        ...unphasedGraph,
        phaseEdges: [{ ...phaseEdge, back: true }],
      }).phaseEdges,
    ).toEqual([{ ...phaseEdge, back: true }]);
    for (const back of [false, "yes", 1, null]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...unphasedGraph,
          handoffs: [{ ...edge, back }],
        }).success,
      ).toBe(false);
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...unphasedGraph,
          phaseEdges: [{ ...phaseEdge, back }],
        }).success,
      ).toBe(false);
    }
  });

  it("bounds the vocabulary at 32 phases and 128 phase edges", () => {
    const phase = { id: "phase#1", name: "p" };
    const edge = { from: "phase#1", to: "phase#2", back: true as const };
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        phases: Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASES }, (_, i) => ({
          ...phase,
          id: `phase#${i + 1}`,
        })),
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        phases: Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASES + 1 }, (_, i) => ({
          ...phase,
          id: `phase#${i + 1}`,
        })),
      }).success,
    ).toBe(false);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        phaseEdges: Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES + 1 }, () => edge),
      }).success,
    ).toBe(false);
  });

  it("round-trips phase streams and keeps them to {from, to}, at most 128", () => {
    // docs/dynamic-workflow/presentation.md "Streams": The two future stages of the channel strung together are one
    // Stage flow - not runs after, so no `back` and no analyzer edge types.
    const streams = [
      { from: "phase#1", to: "phase#2" },
      { from: "phase#2", to: "phase#3" },
    ];
    const parsed = CreateWorkflowCausalityGraphSchema.parse({
      ...unphasedGraph,
      phaseStreams: streams,
    });
    expect(parsed.phaseStreams).toEqual(streams);
    for (const phaseStreams of [
      [{ from: "phase#1", to: "phase#2", back: true }],
      [{ from: "phase#1", to: "phase#2", kind: "data" }],
      [{ from: "", to: "phase#2" }],
      [{ from: "phase#1", to: "p".repeat(65) }],
      Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES + 1 }, () => streams[0]),
    ]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({ ...unphasedGraph, phaseStreams }).success,
      ).toBe(false);
    }
  });

  it("bounds phase ids and names like every other graph string", () => {
    for (const phases of [
      [{ id: "" }],
      [{ id: "p".repeat(65) }],
      [{ id: "phase#1", name: "" }],
      [{ id: "phase#1", name: "L".repeat(129) }],
      [{ id: "phase#1", line: 0 }],
      [{ id: "phase#1", label: "smuggled" }],
    ]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({ ...unphasedGraph, phases }).success,
      ).toBe(false);
    }
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...unphasedGraph,
        steps: [{ ...unphasedGraph.steps[0]!, phase: "p".repeat(65) }],
      }).success,
    ).toBe(false);
  });
});

describe("CreateWorkflowCausalityGraphSchema — participants and handoffs", () => {
  // docs/dynamic-workflow/presentation.md "The display contract": The second layer is sub-agent-oriented - one participant per stage
  // Card (`${phase}:${lane}`, family members then bring `[index]`) + the handover edge between cards. Two fields are **required**:
  // A graph with zero participants is an empty array, not an absence - this is how step-level `edges` quietly exits, and new fields are not absent.
  // A passable road.
  const step = (id: string, lane: string, phase: string) => ({
    id,
    kind: "ask" as const,
    label: lane,
    lane,
    phase,
  });
  const graph = {
    steps: [step("ask#1", "actor#1", "phase#1"), step("ask#2", "actor#2", "phase#1")],
    lanes: [
      { id: "actor#1", name: "planner" },
      { id: "actor#2", name: "worker" },
    ],
    participants: [
      { id: "phase#1:actor#1", phase: "phase#1", lane: "actor#1", steps: ["ask#1"] },
      { id: "phase#1:actor#2", phase: "phase#1", lane: "actor#2", steps: ["ask#2"] },
    ],
    handoffs: [{ from: "phase#1:actor#1", to: "phase#1:actor#2" }],
    phases: [{ id: "phase#1", name: "plan" }],
    phaseEdges: [],
    exits: ["phase#1"],
  };
  const [p0, p1] = graph.participants;
  const [h0] = graph.handoffs;

  it("exposes the bounds as constants the handler truncates against", () => {
    expect(CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS).toBe(64);
    expect(CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS).toBe(256);
    expect(CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES).toBe(8);
  });

  it("round-trips participants and handoffs and requires both fields", () => {
    expect(CreateWorkflowCausalityGraphSchema.parse(graph)).toEqual(graph);
    const noParticipants: Record<string, unknown> = { ...graph };
    delete noParticipants.participants;
    const noHandoffs: Record<string, unknown> = { ...graph };
    delete noHandoffs.handoffs;
    expect(CreateWorkflowCausalityGraphSchema.safeParse(noParticipants).success).toBe(false);
    expect(CreateWorkflowCausalityGraphSchema.safeParse(noHandoffs).success).toBe(false);
    // Empty map: Two arrays are present and empty.
    expect(
      CreateWorkflowCausalityGraphSchema.parse({
        steps: [],
        lanes: [],
        participants: [],
        handoffs: [],
      }),
    ).toEqual({ steps: [], lanes: [], participants: [], handoffs: [] });
  });

  it("requires at least one step per participant and bounds the list at 64", () => {
    // A card without a step does not represent any subagent - there is no way to aggregate run status, and there is no ask to list in the inspector.
    expect(CreateWorkflowParticipantSchema.safeParse({ ...p0, steps: [] }).success).toBe(false);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        participants: [{ ...p0, steps: [] }, p1],
      }).success,
    ).toBe(false);
    const manySteps = Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_STEPS }, (_, i) => `ask#${i}`);
    expect(CreateWorkflowParticipantSchema.safeParse({ ...p0, steps: manySteps }).success).toBe(
      true,
    );
    expect(
      CreateWorkflowParticipantSchema.safeParse({ ...p0, steps: [...manySteps, "ask#64"] }).success,
    ).toBe(false);
    // step id takes the upper bound of the same group of ids.
    for (const bad of [[""], ["s".repeat(65)], [42]]) {
      expect(CreateWorkflowParticipantSchema.safeParse({ ...p0, steps: bad }).success).toBe(false);
    }
  });

  it("requires id, phase and lane on every participant and rejects extra keys", () => {
    for (const key of ["id", "phase", "lane", "steps"]) {
      const partial: Record<string, unknown> = { ...p0 };
      delete partial[key];
      expect(CreateWorkflowParticipantSchema.safeParse(partial).success).toBe(false);
    }
    // The display name of the card is looked up from the lane table, not the participant; the same is true for the residual keys of step-level edges.
    for (const extra of [{ name: "planner" }, { edges: [] }, { nesting: 1 }, { region: "seq#1" }]) {
      expect(CreateWorkflowParticipantSchema.safeParse({ ...p0, ...extra }).success).toBe(false);
    }
    // Scripts for phaseless words: phase is always `unphased`, which is true simultaneously with the absence of `phases`.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        steps: [step("ask#1", "actor#1", "unphased")],
        lanes: [graph.lanes[0]],
        participants: [
          { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
        ],
        handoffs: [],
      }).success,
    ).toBe(true);
  });

  it("shapes fan-out members as `member: {index ≥ 0, of ≥ 1}` and `many: true`", () => {
    // Each member of the family with a literal base has one card (id with `[index]`); when the base is unknown, one `many` card represents all.
    const member = { ...p1, id: "phase#1:actor#2[0]", member: { index: 0, of: 3 } };
    expect(CreateWorkflowParticipantSchema.parse(member)).toEqual(member);
    const many = { ...p1, many: true as const };
    expect(CreateWorkflowParticipantSchema.parse(many)).toEqual(many);
    for (const bad of [
      { index: -1, of: 3 },
      { index: 0.5, of: 3 },
      { index: 0, of: 0 },
      { index: 0, of: -1 },
      { index: 0 },
      { of: 3 },
      { index: "0", of: 3 },
      { index: 0, of: 3, label: "smuggled" },
    ]) {
      expect(CreateWorkflowParticipantSchema.safeParse({ ...p1, member: bad }).success).toBe(false);
    }
    // `many` is a flag, not a boolean state: false is not another way of spelling "not many".
    for (const many of [false, "yes", 1, null]) {
      expect(CreateWorkflowParticipantSchema.safeParse({ ...p1, many }).success).toBe(false);
    }
  });

  it("bounds the participant list at 64 and the handoff list at 256", () => {
    const participants = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        ...p0,
        id: `phase#1:actor#1[${i}]`,
        member: { index: i, of: n },
      }));
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        participants: participants(CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS),
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        participants: participants(CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS + 1),
      }).success,
    ).toBe(false);
    const handoffs = (n: number) => Array.from({ length: n }, () => h0);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        handoffs: handoffs(CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS),
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        handoffs: handoffs(CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS + 1),
      }).success,
    ).toBe(false);
  });

  it("carries 1..8 artifact type names on a handoff, each within the name bound", () => {
    // `types` only enters the inspector and does not raise the arrow; there must be at least one present and a maximum of 8, each with the upper limit of its name.
    const withTypes = { ...h0, types: ["Plan", "Report"] };
    expect(CreateWorkflowHandoffSchema.parse(withTypes)).toEqual(withTypes);
    expect(CreateWorkflowHandoffSchema.parse({ ...h0, back: true })).toEqual({ ...h0, back: true });
    const max = Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES }, (_, i) => `T${i}`);
    expect(CreateWorkflowHandoffSchema.safeParse({ ...h0, types: max }).success).toBe(true);
    for (const bad of [[], [...max, "T8"], [""], ["L".repeat(129)], [42], "Plan"]) {
      expect(CreateWorkflowHandoffSchema.safeParse({ ...h0, types: bad }).success).toBe(false);
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...graph,
          handoffs: [{ ...h0, types: bad }],
        }).success,
      ).toBe(false);
    }
    // The stage edge has no types - it is a control flow quotient and does not carry products.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...graph,
        phaseEdges: [{ from: "phase#1", to: "phase#1", types: ["Plan"] }],
      }).success,
    ).toBe(false);
  });
});

describe("createWorkflowPhaseNames — the declared phase table for run-launched", () => {
  it("returns the named phases in declared order and skips the synthetic unnamed one", () => {
    expect(
      createWorkflowPhaseNames({
        steps: [],
        lanes: [],
        participants: [],
        handoffs: [],
        phases: [{ id: "p1", name: "Research" }, { id: "unphased" }, { id: "p2", name: "Write" }],
      }),
    ).toEqual(["Research", "Write"]);
  });

  it("returns undefined when the graph is absent or declares no phase vocabulary", () => {
    expect(createWorkflowPhaseNames(undefined)).toBeUndefined();
    expect(
      createWorkflowPhaseNames({ steps: [], lanes: [], participants: [], handoffs: [] }),
    ).toBeUndefined();
    expect(
      createWorkflowPhaseNames({
        steps: [],
        lanes: [],
        participants: [],
        handoffs: [],
        phases: [{ id: "unphased" }],
      }),
    ).toBeUndefined();
  });

  it("keeps at most CREATE_WORKFLOW_GRAPH_MAX_PHASES names", () => {
    const phases = Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASES + 3 }, (_, index) => ({
      id: `p${index}`,
      name: `Phase ${index}`,
    }));
    expect(
      createWorkflowPhaseNames({ steps: [], lanes: [], participants: [], handoffs: [], phases }),
    ).toHaveLength(CREATE_WORKFLOW_GRAPH_MAX_PHASES);
  });
});

describe("createWorkflowPhaseAlongside — the phases a phase was entered beside", () => {
  const empty = { steps: [], lanes: [], participants: [], handoffs: [] };

  it("indexes into the named-phase table, dropping references to unnamed phases", () => {
    // The subscript space is for famous phases: the synthesized `unphased` is at the top of the list but does not take up space, so Research is 0,
    // Write is 1, and the reference to `unphased` has nowhere to go but to be dropped.
    const graph = {
      ...empty,
      phases: [
        { id: "unphased", alongside: ["p1"] },
        { id: "p1", name: "Research", alongside: ["unphased", "p2"] },
        { id: "p2", name: "Write", alongside: ["p1"] },
      ],
    };
    expect(createWorkflowPhaseNames(graph)).toEqual(["Research", "Write"]);
    expect(createWorkflowPhaseAlongside(graph)).toEqual([[1], [0]]);
  });

  it("drops references to unlisted phases and to itself, and dedupes", () => {
    expect(
      createWorkflowPhaseAlongside({
        ...empty,
        phases: [
          { id: "p1", name: "Research", alongside: ["p1", "p9", "p2", "p2"] },
          { id: "p2", name: "Write" },
        ],
      }),
    ).toEqual([[1], []]);
  });

  it("returns undefined when no phase was entered beside another", () => {
    // The absence is "this track is a straight line", so a string of empty arrays will collapse into undefined - including every reference being
    // The situation of losing light.
    expect(createWorkflowPhaseAlongside(undefined)).toBeUndefined();
    expect(createWorkflowPhaseAlongside(empty)).toBeUndefined();
    expect(
      createWorkflowPhaseAlongside({ ...empty, phases: [{ id: "unphased", alongside: ["p1"] }] }),
    ).toBeUndefined();
    expect(
      createWorkflowPhaseAlongside({
        ...empty,
        phases: [
          { id: "p1", name: "Research" },
          { id: "p2", name: "Write" },
        ],
      }),
    ).toBeUndefined();
    expect(
      createWorkflowPhaseAlongside({
        ...empty,
        phases: [{ id: "p1", name: "Research", alongside: ["unphased"] }, { id: "unphased" }],
      }),
    ).toBeUndefined();
  });

  it("stops at CREATE_WORKFLOW_GRAPH_MAX_PHASES, with it the references past the cut", () => {
    const phases = Array.from({ length: CREATE_WORKFLOW_GRAPH_MAX_PHASES + 3 }, (_, index) => ({
      id: `p${index}`,
      name: `Phase ${index}`,
      alongside: [`p${index + 1}`],
    }));
    const alongside = createWorkflowPhaseAlongside({ ...empty, phases });
    expect(alongside).toHaveLength(CREATE_WORKFLOW_GRAPH_MAX_PHASES);
    expect(createWorkflowPhaseNames({ ...empty, phases })).toHaveLength(alongside!.length);
    expect(alongside![0]).toEqual([1]);
    // The last station points to the truncated stage: the out-of-bounds subscript connects the sidebar to the station that doesn't exist, so it goes along with it.
    expect(alongside![CREATE_WORKFLOW_GRAPH_MAX_PHASES - 1]).toEqual([]);
  });
});
