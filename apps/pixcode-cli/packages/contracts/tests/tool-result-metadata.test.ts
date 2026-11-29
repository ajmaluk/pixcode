import {
  createWorkflowToolResultDisplayPayloadSchema,
  parseCompletedToolPartMetadata,
  parseToolResultDisplayPayload,
  respondToCoordinatorToolResultDisplayPayloadSchema,
  taskOutputToolResultDisplayPayloadSchema,
  toolResultDisplayPayloadSchema,
} from "../src/tools/tool-result-metadata.js";
import { CreateWorkflowCausalityGraphSchema } from "../src/tools/create-workflow.js";
import {
  getWorkflowRunToolResultDisplayPayloadSchema,
  resumeWorkflowRunToolResultDisplayPayloadSchema,
} from "../src/tools/workflow-observation-display.js";
import { describe, expect, it } from "vitest";

describe("tool result display metadata", () => {
  it("accepts the bounded TaskOutput UI projection", () => {
    const display = {
      kind: "task_output",
      retrievalStatus: "not_ready",
      taskStatus: "running",
      output: "partial output",
      truncated: true,
    } as const;

    expect(taskOutputToolResultDisplayPayloadSchema.parse(display)).toEqual(display);
    expect(parseToolResultDisplayPayload(display)).toEqual(display);
  });

  it("rejects oversized or extra TaskOutput display fields", () => {
    expect(
      taskOutputToolResultDisplayPayloadSchema.safeParse({
        kind: "task_output",
        retrievalStatus: "success",
        taskStatus: "x".repeat(65),
      }).success,
    ).toBe(false);
    expect(
      taskOutputToolResultDisplayPayloadSchema.safeParse({
        kind: "task_output",
        retrievalStatus: "success",
        output: "x".repeat(2_001),
      }).success,
    ).toBe(false);
    expect(
      taskOutputToolResultDisplayPayloadSchema.safeParse({
        kind: "task_output",
        retrievalStatus: "success",
        description: "must not cross the UI display boundary",
      }).success,
    ).toBe(false);
  });

  it.each(["success", "failed"] as const)(
    "accepts RespondToCoordinator %s without response content",
    (status) => {
      const display = {
        kind: "respond_to_coordinator",
        status,
      } as const;

      expect(respondToCoordinatorToolResultDisplayPayloadSchema.parse(display)).toEqual(display);
      expect(parseToolResultDisplayPayload(display)).toEqual(display);
    },
  );

  it("rejects RespondToCoordinator delivery details", () => {
    expect(
      respondToCoordinatorToolResultDisplayPayloadSchema.safeParse({
        kind: "respond_to_coordinator",
        status: "success",
        responseId: "response-1",
      }).success,
    ).toBe(false);
  });

  it("accepts bounded authoritative CUA target-app display metadata", () => {
    const display = {
      kind: "cua",
      schemaVersion: 1,
      toolName: "key",
      status: "success",
      targetApp: {
        schemaVersion: 1,
        displayName: "Calculator",
        iconLocators: [{ kind: "darwin-bundle-id", value: "com.apple.calculator" }],
      },
    } as const;

    expect(parseToolResultDisplayPayload(display)).toEqual(display);
    expect(
      parseToolResultDisplayPayload({
        ...display,
        targetApp: {
          ...display.targetApp,
          iconLocators: [{ kind: "unsupported", value: "forged" }],
        },
      }),
    ).toBeUndefined();
  });

  it("accepts strict request_access permission status and rejects unknown fields", () => {
    const display = {
      kind: "cua",
      schemaVersion: 1,
      toolName: "request_access",
      status: "success",
      permissionStatus: {
        schemaVersion: 1,
        platform: "darwin",
        grantOwner: "dev.pixcode.cua-helper.dev",
        accessibility: "denied",
        screenRecording: "unknown",
      },
    } as const;

    expect(parseToolResultDisplayPayload(display)).toEqual(display);
    expect(
      parseToolResultDisplayPayload({
        ...display,
        permissionStatus: { ...display.permissionStatus, promptUser: true },
      }),
    ).toBeUndefined();
  });

  it("accepts a bounded CreateWorkflow display with a causality graph", () => {
    const display = {
      kind: "create_workflow",
      ok: true,
      errorCount: 0,
      diagnostics: [],
      causalityGraph: {
        steps: [
          {
            id: "ask#1",
            kind: "ask",
            label: "planner",
            line: 2,
            column: 24,
            lane: "actor#1",
          },
          {
            id: "ask#2",
            kind: "ask",
            label: "reviewer",
            line: 3,
            column: 24,
            lane: "actor#2",
            lanes: ["actor#2", "actor#3"],
            repeat: "stack",
          },
        ],
        lanes: [
          { id: "workspace" },
          { id: "actor#1", name: "planner", line: 2, column: 17 },
          { id: "actor#2", name: "reviewer", line: 3, column: 17 },
        ],
        // The second layer is sub-agent orientation (docs/dynamic-workflow/presentation.md): one participant per stage
        // Card, when there is no phase vocabulary, phase is always `unphased`; when the family cardinality is unknown, it is a `many` card.
        participants: [
          { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
          {
            id: "unphased:actor#2",
            phase: "unphased",
            lane: "actor#2",
            steps: ["ask#2"],
            many: true,
          },
        ],
        // A kind of arrow: runs after; `back: true` only marks the loop back edge; `types` is the product type that spans it (for the inspector).
        handoffs: [
          { from: "unphased:actor#1", to: "unphased:actor#2", types: ["Plan"] },
          { from: "unphased:actor#2", to: "unphased:actor#1", back: true },
        ],
        sink: ["ask#1", "ask#2"],
        truncated: true,
      },
    } as const;

    expect(createWorkflowToolResultDisplayPayloadSchema.parse(display)).toEqual(display);
    expect(parseToolResultDisplayPayload(display)).toEqual(display);
  });

  // docs/dynamic-workflow/presentation.md: After model refinement and withdrawal, the four-layer schema
  // There is no longer `refinedName` / `refinedLabel`, and the library still has the old part with them lying around. The two parsing entrances are at
  // Strip the fields in these three positions before strict parsing; the consequence of not stripping them is that the entire display (including the image) disappears from the old session.
  describe("withdrawn refined display names on persisted CreateWorkflow displays", () => {
    const plain = {
      kind: "create_workflow",
      ok: true,
      errorCount: 0,
      diagnostics: [],
      causalityGraph: {
        steps: [{ id: "ask#1", kind: "ask", label: "planner", lane: "actor#1", phase: "phase#1" }],
        lanes: [{ id: "actor#1", name: "planner" }],
        participants: [
          { id: "phase#1:actor#1", phase: "phase#1", lane: "actor#1", steps: ["ask#1"] },
        ],
        handoffs: [],
        phases: [{ id: "phase#1", name: "plan" }],
      },
    } as const;
    const refined = {
      ...plain,
      causalityGraph: {
        ...plain.causalityGraph,
        steps: [{ ...plain.causalityGraph.steps[0], refinedLabel: "draft the plan" }],
        lanes: [{ ...plain.causalityGraph.lanes[0], refinedName: "Planner" }],
        phases: [{ ...plain.causalityGraph.phases[0], refinedName: "Planning" }],
      },
    };

    it("the schema itself knows nothing about the withdrawn fields", () => {
      expect(createWorkflowToolResultDisplayPayloadSchema.parse(plain)).toEqual(plain);
      expect(createWorkflowToolResultDisplayPayloadSchema.safeParse(refined).success).toBe(false);
    });

    it("both parse entry points strip the fields before the strict parse", () => {
      expect(parseToolResultDisplayPayload(refined)).toEqual(plain);
      expect(
        parseCompletedToolPartMetadata({ schemaVersion: 1, display: refined })?.display,
      ).toEqual(plain);
    });

    it("leaves other display kinds alone", () => {
      // Strip and recognize only create_workflow: extra keys with the same name on other kinds are still unfamiliar fields and will be rejected as usual.
      expect(
        parseToolResultDisplayPayload({
          kind: "task_output",
          retrievalStatus: "success",
          refinedName: "x",
        }),
      ).toBeUndefined();
    });
  });

  // docs/dynamic-workflow/launch.md "Their cards": The tool card's error is only code/message.
  // The CLI starting from 2026-09-14 writes the `error.providerStop` output by the tool into display and drops it into the library.
  // The image schema on the rendering side always only recognizes {code, message}: those frames are always rejected, and a session stops at
  // fault.subscription.recoveryFailed. The structural side has been modified, and the batch lying in the library can only be peeled before analysis.
  describe("provider stop details on persisted GetWorkflowRun displays", () => {
    const plain = {
      kind: "get_workflow_run",
      runId: "dwfrun_stopped",
      label: "nightly-sync",
      status: "stopped",
      stopReason: "provider",
      usage: {
        spentTokens: 12_345,
        nodesObserved: 7,
        nodesRunning: 0,
        nodesCompleted: 4,
        nodesFailed: 1,
      },
      actors: [{ siteId: "agent#1", ordinal: 1, name: "scout" }],
      logTail: [{ sequence: 1, message: "started" }],
      error: { code: "ProviderStop", message: "The provider stopped the run: rate limited." },
    } as const;
    const persisted = {
      ...plain,
      error: {
        ...plain.error,
        providerStop: {
          kind: "quota",
          reason: "rate_limited",
          providerId: "account-provider",
          providerCode: "1308",
        },
      },
    };

    it("the display schema itself knows nothing about providerStop", () => {
      expect(getWorkflowRunToolResultDisplayPayloadSchema.parse(plain)).toEqual(plain);
      expect(getWorkflowRunToolResultDisplayPayloadSchema.safeParse(persisted).success).toBe(false);
    });

    it("both parse entry points strip it before the strict parse", () => {
      // code/message survives intact, only providerStop is missing.
      expect(parseToolResultDisplayPayload(persisted)).toEqual(plain);
      expect(
        parseCompletedToolPartMetadata({
          schemaVersion: 1,
          display: persisted,
          serialization: {
            truncated: false,
            originalBytes: 128,
            returnedBytes: 128,
            budgetStrategy: "inline",
          },
        })?.display,
      ).toEqual(plain);
    });

    it("leaves a card without an error untouched", () => {
      // Only present keys are changed: an absent error cannot be added to an undefined out of thin air.
      const { error: _error, ...withoutError } = plain;
      expect(parseToolResultDisplayPayload(withoutError)).toEqual(withoutError);
      expect(Object.keys(parseToolResultDisplayPayload(withoutError) ?? {})).not.toContain("error");
    });

    it("leaves other display kinds alone", () => {
      // Stripping and dispatching by kind: The extra providerStop on other cards is still an unfamiliar field.
      expect(
        parseToolResultDisplayPayload({
          kind: "list_workflow_runs",
          runs: [],
          error: { code: "ProviderStop", message: "x", providerStop: { kind: "quota" } },
        }),
      ).toBeUndefined();
    });
  });

  it("bounds the CreateWorkflow causality graph strictly", () => {
    const step = {
      id: "ask#1",
      kind: "ask",
      label: "a",
      lane: "actor#1",
    } as const;
    const participant = {
      id: "unphased:actor#1",
      phase: "unphased",
      lane: "actor#1",
      steps: ["ask#1"],
    };
    const base = {
      steps: [step],
      lanes: [{ id: "actor#1" }],
      participants: [participant],
      handoffs: [],
    };
    expect(CreateWorkflowCausalityGraphSchema.safeParse(base).success).toBe(true);

    // 65 steps exceed the 64-step bound.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        steps: Array.from({ length: 65 }, (_, index) => ({ ...step, id: `ask#${index}` })),
      }).success,
    ).toBe(false);
    // 33 lanes exceed the 32-lane bound.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        lanes: Array.from({ length: 33 }, (_, index) => ({ id: `actor#${index}` })),
      }).success,
    ).toBe(false);
    // Step label above the 128-char bound.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        steps: [{ ...step, label: "n".repeat(129) }],
      }).success,
    ).toBe(false);
    // The nested `loc` shape stays inside the analyzer: the payload is flat line/column.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        steps: [{ ...step, loc: { line: 1, column: 1 } }],
      }).success,
    ).toBe(false);
    // Every step needs a lane — the renderer has no default.
    const partial: Record<string, unknown> = { ...step };
    delete partial.lane;
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({ ...base, steps: [partial] }).success,
    ).toBe(false);
    // step-level edge and lane multiplicity have exited the load (docs/dynamic-workflow/presentation.md): `edges`
    // Even empty arrays are extra keys, the same is true for `Lane.nesting`.
    expect(CreateWorkflowCausalityGraphSchema.safeParse({ ...base, edges: [] }).success).toBe(
      false,
    );
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        lanes: [{ id: "actor#1", nesting: 1 }],
      }).success,
    ).toBe(false);
    // Participants and handoffs are both required - zero participants are empty arrays, not absent.
    const { participants: _p, ...noParticipants } = base;
    const { handoffs: _h, ...noHandoffs } = base;
    expect(CreateWorkflowCausalityGraphSchema.safeParse(noParticipants).success).toBe(false);
    expect(CreateWorkflowCausalityGraphSchema.safeParse(noHandoffs).success).toBe(false);
    // 65 participants exceed the 64-participant bound.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        participants: Array.from({ length: 65 }, (_, index) => ({
          ...participant,
          id: `unphased:actor#1[${index}]`,
          member: { index, of: 65 },
        })),
      }).success,
    ).toBe(false);
    // A participant with no step is not a card.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        participants: [{ ...participant, steps: [] }],
      }).success,
    ).toBe(false);
    // member = {index ≥ 0, of ≥ 1}, strict; many only accepts the literal true.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        participants: [{ ...participant, id: "unphased:actor#1[2]", member: { index: 2, of: 3 } }],
      }).success,
    ).toBe(true);
    for (const member of [{ index: -1, of: 3 }, { index: 0, of: 0 }, { index: 0 }, { of: 3 }]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...base,
          participants: [{ ...participant, member }],
        }).success,
      ).toBe(false);
    }
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        participants: [{ ...participant, many: false }],
      }).success,
    ).toBe(false);
    // A kind of arrow: the only connecting edges are {from, to, back?, types?}. Analyzer type/certainty and fold count
    // Without entering the display channel, strict schema must reject every additional key.
    const handoff = { from: "unphased:actor#1", to: "unphased:actor#1" };
    for (const extra of [
      { kind: "data" },
      { kind: "message" },
      { certainty: "always" },
      { exact: true },
      { count: 2 },
    ]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...base,
          handoffs: [{ ...handoff, ...extra }],
        }).success,
      ).toBe(false);
    }
    // 257 handoffs exceed the 256-handoff bound.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        handoffs: Array.from({ length: 257 }, () => handoff),
      }).success,
    ).toBe(false);
    // The `types` presence is 1..8 names, each ≤ 128 characters.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        handoffs: [{ ...handoff, types: ["Flaky"] }],
      }).success,
    ).toBe(true);
    for (const types of [
      [],
      Array.from({ length: 9 }, (_, i) => `T${i}`),
      [""],
      ["t".repeat(129)],
    ]) {
      expect(
        CreateWorkflowCausalityGraphSchema.safeParse({
          ...base,
          handoffs: [{ ...handoff, types }],
        }).success,
      ).toBe(false);
    }
    // `back` only accepts the literal true.
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        handoffs: [{ ...handoff, back: true }],
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowCausalityGraphSchema.safeParse({
        ...base,
        handoffs: [{ ...handoff, back: false }],
      }).success,
    ).toBe(false);
  });
});

/**
 * Version skew tripwire (docs/dynamic-workflow/launch.md "Other clients").
 *
 * The reader of this assertion is the person who wants to add fields to create_workflow display in the future. extra on the existing kind
 * The key is not "the old client reads one less field", but the entire display cannot be verified: `packages/ui`
 * create-workflow renderer uses safeParse, legacy v3 looks up the table by kind, both are strict.
 * The saved source of the reusable workflow thus puts all new content into the Tools Parameters channel - that side for all versions
 * They are all transparent transmission without schema. To add fields, first go back and read that section, and then add the two images of packages/shared
 * Change together.
 */
describe("create_workflow display field set (skew tripwire)", () => {
  it("carries exactly the frozen field set", () => {
    expect(Object.keys(createWorkflowToolResultDisplayPayloadSchema.shape).sort()).toEqual([
      "causalityGraph",
      "diagnostics",
      "errorCount",
      "kind",
      "ok",
      "truncated",
    ]);
  });

  it("rejects an extra key outright rather than dropping it", () => {
    const base = { kind: "create_workflow" as const, ok: true, errorCount: 0, diagnostics: [] };
    expect(createWorkflowToolResultDisplayPayloadSchema.safeParse(base).success).toBe(true);
    expect(
      createWorkflowToolResultDisplayPayloadSchema.safeParse({ ...base, script: "return 1;" })
        .success,
    ).toBe(false);
  });

  // v1 deliberately does not add save_workflow kind: save the confirmation block and read the normalized input parameters for rendering according to toolName.
  // (The unknown kind degrades cleanly on both sides, so future additions are purely incremental - see the spec's Follow-ups.)
  it("has no save_workflow member in the union", () => {
    expect(
      toolResultDisplayPayloadSchema.safeParse({ kind: "save_workflow", name: "x" }).success,
    ).toBe(false);
  });
});

// spec：docs/dynamic-workflow/presentation.md「The run card」——
// The load is deliberately minimal {runId}, and the field table is nailed (multiple fields = strict schema synchronization on both sides, see tripwire comment above).
describe("resume_workflow_run display payload", () => {
  it("parses the minimal payload and rejects extras", () => {
    expect(
      toolResultDisplayPayloadSchema.safeParse({ kind: "resume_workflow_run", runId: "dwfrun_x" })
        .success,
    ).toBe(true);
    expect(
      toolResultDisplayPayloadSchema.safeParse({
        kind: "resume_workflow_run",
        runId: "dwfrun_x",
        response: "extra",
      }).success,
    ).toBe(false);
  });

  it("carries exactly the frozen field set", () => {
    const schema = resumeWorkflowRunToolResultDisplayPayloadSchema;
    expect(Object.keys(schema.shape).sort()).toEqual(["kind", "runId"]);
  });
});
