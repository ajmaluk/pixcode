// The boundaries of the two confirmation windows of a reusable workflow on the v4 projection (docs/dynamic-workflow/launch.md).
//
// The entire document is nailed to the same decision: the script of saved run and the placement/coverage determination of SaveWorkflow are all normalized.
// Enter parameter **, and do not add any display field. The reason for choosing it instead of display is in the "version skew boundary" of spec: input parameters
// The channel is transparent transmission without schema for each client version (v4 side `detail: z.unknown()`, legacy v3 side
// `input: z.unknown()`), and the new fields on the display cannot be read by the old client - saved run will be displayed in a
// As soon as any code is approved on the window, invariant 1 "Save without trust" is broken on the spot.
import { describe, expect, it } from "vitest";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionEventType as SessionEventTypeUnion,
  type SessionId,
  type TraceId,
  type TurnId,
} from "@pixcode/contracts";
import { conversationSnapshotSchema } from "@pixcode/shared/pixcode-protocol-v4";
import { builtInTools } from "@pixcode/core";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

// ── Event sequence constructor (same form as product-projection.test.ts)──

class EventLog {
  private seq = 0;
  readonly events: SessionEvent[] = [];

  push(type: SessionEventTypeUnion, payload: unknown, turnId = "turn-1"): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: "session-1" as SessionId,
      turnId: turnId as TurnId,
      type,
      timestamp: new Date(1_700_000_000_000 + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }
}

function project(events: readonly SessionEvent[]): ProductProjection {
  const projection = new ProductProjection("session-1", "epoch-1");
  for (const event of events) projection.applyEvent(event);
  return projection;
}

/** The permission payload of pendingInteractions[0]; non-permission will directly fail to prevent the optional chain from swallowing the assertion. */
function permissionPayload(projection: ProductProjection) {
  const payload = projection.getSnapshot().pendingInteractions[0]?.payload;
  expect(payload?.kind).toBe("permission");
  if (payload?.kind !== "permission") throw new Error("unreachable");
  return payload;
}

function gateEvents(options: {
  toolName: string;
  input: unknown;
  reason: string;
  display?: unknown;
  optionsPolicy?: string;
}): SessionEvent[] {
  const log = new EventLog();
  log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
  log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run it" });
  log.push(SessionEventType.ToolCallScheduled, {
    toolCallId: "tc-1",
    toolName: options.toolName,
    input: options.input,
    schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
  });
  log.push(SessionEventType.PermissionRequested, {
    requestId: "req-1",
    toolCallId: "tc-1",
    toolName: options.toolName,
    riskLevel: "low",
    reason: options.reason,
    input: options.input,
    ...(options.optionsPolicy === undefined ? {} : { optionsPolicy: options.optionsPolicy }),
    ...(options.display === undefined ? {} : { display: options.display }),
  });
  return log.events;
}

// ── Fixture: the **normalized** input parameters of each of the two tools (the one output by the executor's resolveInput)──

const SCRIPT = 'const r = agent("Inspector");\nreturn await r.ask<string>("inspect it");';

/** CreateWorkflow saved source: `{name, script, saved:{name, args, path, scope}}`. */
const SAVED_RUN_INPUT = {
  name: "release-check",
  script: SCRIPT,
  saved: {
    name: "release-check",
    // All four declaration types are included: the entire parameter bag must be able to pass through the protocol, not just the string.
    args: {
      target: "packages/core",
      depth: 3,
      skipTests: false,
      matrix: { os: ["mac", "win"], strict: true },
    },
    path: "/repo/.pixcode/workflows/release-check.dwf.ts",
    scope: "project",
  },
};

/** Inline source: same script, `saved` is absent. The gates of the two paths must only differ by this key. */
const INLINE_RUN_INPUT = { name: "release-check", script: SCRIPT };

const WORKFLOW_DISPLAY = {
  kind: "create_workflow",
  ok: true,
  errorCount: 0,
  diagnostics: [],
  causalityGraph: {
    steps: [
      {
        id: "ask#1",
        kind: "ask",
        label: "Inspector",
        line: 2,
        column: 14,
        lane: "actor#1",
      },
    ],
    lanes: [{ id: "actor#1", name: "Inspector" }],
    // The second layer is subagent-oriented: one participant card + handover edge per stage (docs/dynamic-workflow/presentation.md).
    participants: [
      { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
    ],
    handoffs: [],
    sink: ["ask#1"],
  },
};

/** SaveWorkflow: `{name, description, whenToUse?, args?, script, path, overwrite, scope}`. */
const SAVE_INPUT = {
  name: "release-check",
  description: "run a pre-release check on this repository",
  whenToUse: "when the user says they want to release",
  args: { target: { type: "string", required: true, description: "package to check" } },
  script: SCRIPT,
  path: "/repo/.pixcode/workflows/release-check.dwf.ts",
  overwrite: true,
  scope: "project",
};

/**
 * SaveWorkflow's optionsPolicy is derived from the real core tool declaration, rather than hard-coded in the fixture.
 * The derivation is verbatim identical to approval-gate.ts (`askOptions.allowAlways === false` ⇒ no-always-allow):
 * When someone changes SaveWorkflow's allowAlways to true, the following "No always allow" will immediately become red.
 * Instead of continuing to assert a load that no longer occurs.
 */
const saveWorkflowEntry = builtInTools.find(
  (entry) => entry.metadata.name === SAVE_WORKFLOW_TOOL_NAME,
);
const saveWorkflowOptionsPolicy =
  saveWorkflowEntry?.permission?.askOptions?.allowAlways === false ? "no-always-allow" : undefined;

describe("saved source CreateWorkflow's confirmation window (v4 projection)", () => {
  function savedGate(): ProductProjection {
    return project(
      gateEvents({
        toolName: CREATE_WORKFLOW_TOOL_NAME,
        input: SAVED_RUN_INPUT,
        reason: "createWorkflow.runConfirmation",
        display: WORKFLOW_DISPLAY,
        optionsPolicy: "no-always-allow",
      }),
    );
  }

  it("Normalize input parameters and input the whole part into detail: The parsed script and the saved context are all in", () => {
    const payload = permissionPayload(savedGate());

    // Verbatim equality, not "contains": the confirmation window displays the fact to be executed, one more key and one less key are
    // The beginning of "A is approved and B is run" (invariant 5).
    expect(payload.detail).toEqual(SAVED_RUN_INPUT);
    expect(payload.toolName).toBe(CREATE_WORKFLOW_TOOL_NAME);
  });

  it("The four types of actual parameters pass through the v4 snapshot schema (detail is the transparent transmission of z.unknown())", () => {
    const snapshot = savedGate().getSnapshot();
    const parsed = conversationSnapshotSchema.safeParse(snapshot);
    expect(parsed.success).toBe(true);

    // Take it again from the parsing product: prove that the "survived" one is the one recognized by the schema, not just the objects in the memory.
    const roundTripped = parsed.success ? parsed.data.pendingInteractions[0]?.payload : undefined;
    expect(roundTripped?.kind === "permission" && roundTripped.detail).toEqual(SAVED_RUN_INPUT);
  });

  it("Refine options synthesized by toolName: saved are verbatim identical to the option list for inline two paths", () => {
    // This is the tripwire for "the next person changes Refine synthesis to judge by input parameter shape". Synthesis only recognizes
    // toolName === CreateWorkflow; Once someone changes it to "Refine only for inline scripts",
    // Users who save run will lose the only channel to comment back on modifications.
    const savedOptions = permissionPayload(savedGate()).options;
    const inlineOptions = permissionPayload(
      project(
        gateEvents({
          toolName: CREATE_WORKFLOW_TOOL_NAME,
          input: INLINE_RUN_INPUT,
          reason: "createWorkflow.runConfirmation",
          display: WORKFLOW_DISPLAY,
          optionsPolicy: "no-always-allow",
        }),
      ),
    ).options;

    expect(savedOptions.map((option) => option.optionId)).toEqual([
      "allowOnce",
      "deny",
      "workflowRefine",
    ]);
    expect(savedOptions).toEqual(inlineOptions);
    expect(savedOptions.find((option) => option.optionId === "workflowRefine")).toMatchObject({
      kind: "custom",
      label: "Refine",
      response: { decision: "deny" },
    });
  });

  it("The field set of display is not more than one (Invariant 8: This feature does not change any display load)", () => {
    const payload = permissionPayload(savedGate());
    // The projected side counterpart of the deflected tripwire: the ins and outs of saved are only allowed to live in detail. Go to create_workflow
    // Adding a field to display will make the old client's strict safeParse fail to verify the entire block (rather than losing a field).
    expect(Object.keys(payload.display ?? {}).sort()).toEqual([
      "causalityGraph",
      "diagnostics",
      "errorCount",
      "kind",
      "ok",
    ]);
    expect(JSON.stringify(payload.display)).not.toContain(SAVED_RUN_INPUT.saved.path);
  });
});

describe("Confirmation window of SaveWorkflow (v4 projection)", () => {
  function saveGate(input: unknown = SAVE_INPUT): ProductProjection {
    return project(
      gateEvents({
        toolName: SAVE_WORKFLOW_TOOL_NAME,
        input,
        reason: "saveWorkflow.confirmation",
        ...(saveWorkflowOptionsPolicy === undefined
          ? {}
          : { optionsPolicy: saveWorkflowOptionsPolicy }),
      }),
    );
  }

  it("The placement point, coverage determination, scope and complete script are all in detail.", () => {
    const payload = permissionPayload(saveGate());

    expect(payload.toolName).toBe(SAVE_WORKFLOW_TOOL_NAME);
    expect(payload.detail).toEqual(SAVE_INPUT);
    expect(conversationSnapshotSchema.safeParse(saveGate().getSnapshot()).success).toBe(true);
  });

  it("The only difference between the new state and the overwritten state is a Boolean on detail (the protocol does not split traffic for this)", () => {
    const created = permissionPayload(saveGate({ ...SAVE_INPUT, overwrite: false }));
    expect((created.detail as typeof SAVE_INPUT).overwrite).toBe(false);
    // The rest of the payload (including the options and absence of display ) is exactly the same as the overlay state: the distinction between old and new is a matter of the rendering layer.
    expect({ ...created, detail: undefined }).toEqual({
      ...permissionPayload(saveGate()),
      detail: undefined,
    });
  });

  it("Without display: v1 deliberately does not add save_workflow kind", () => {
    // Unknown display kind degrades cleanly on both sides, so future additions will be purely incremental (spec's Follow-up).
    // The lack of it now is precisely the source of the property of "complete content": everything is in the reference.
    const payload = permissionPayload(saveGate());
    expect("display" in payload).toBe(false);
  });

  it("Options = allow once + deny: no always allow, no Refine", () => {
    // optionsPolicy is derived from the real core declaration (see comments above the file): this is also pinned
    // askOptions.allowAlways=false This structural closure (invariant 3).
    expect(saveWorkflowOptionsPolicy).toBe("no-always-allow");

    const options = permissionPayload(saveGate()).options;
    expect(options.map((option) => option.optionId)).toEqual(["allowOnce", "deny"]);
    expect(options.some((option) => option.kind === "allowAlways")).toBe(false);
  });
});
