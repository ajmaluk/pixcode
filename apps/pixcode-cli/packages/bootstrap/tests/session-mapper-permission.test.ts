// Legacy v3 boundary: The new ask preview field cannot leak into strict schema.
import { describe, expect, it } from "vitest";
import {
  EventReducer,
  SessionEventType,
  createSessionEvent,
  type EventId,
  type SessionEvent,
  type SessionId,
  type ToolCallId,
  type TraceId,
} from "@pixcode/contracts";
import { pixcodeSessionEventSchema, pixcodeSessionProjectionSchema } from "@pixcode/shared";
import {
  mapSessionEvent,
  mapSessionProjection,
  shouldExposeSessionEventToProtocol,
} from "../src/pixcode-protocol/session-mapper.js";

function permissionRequestedEvent(payload: Record<string, unknown>): SessionEvent {
  return {
    id: "legacy-permission-event" as EventId,
    sessionId: "legacy-session" as SessionId,
    type: SessionEventType.PermissionRequested,
    timestamp: new Date(1_700_000_000_000),
    traceId: "legacy-trace" as TraceId,
    sequenceNumber: 1,
    payload,
  };
}

describe("legacy permission.requested mapping", () => {
  const basePayload = {
    requestId: "req-1",
    toolCallId: "tc-1" as ToolCallId,
    toolName: "CreateWorkflow",
    riskLevel: "low",
    reason: "createWorkflow.runConfirmation",
    input: { script: "return 1;" },
  };

  /**
   * The normalized input parameters of reusable workflows hold true on legacy v3 (spec's "version skew boundary").
   *
   * This nail is the entire "parameter entry channel" decision: the script of saved run uses `input`, while the legacy side
   * `input` is `z.unknown()` (pixcode-protocol/index.ts) - so old clients get the full script
   * **It is not compatible, it is structurally established**. In contrast, putting scripts into display will be stripped by legacy mapper
   * The entire section of logic is erased, and the saved run will be approved on a window that does not display any code.
   */
  it("The normalized input parameters of saved run pass the strict schema, and the script will not be stripped.", () => {
    const normalizedInput = {
      name: "nightly",
      script:
        'interface R { done: boolean }\nconst r = await agent("w").ask<R>("do");\nreturn r.done;',
      saved: {
        name: "nightly",
        args: { depth: 3, target: "packages/core" },
        path: "/repo/.pixcode/workflows/nightly.dwf.ts",
        scope: "project",
      },
    };

    const mapped = mapSessionEvent(
      permissionRequestedEvent({
        ...basePayload,
        input: normalizedInput,
        display: { kind: "create_workflow", ok: true, errorCount: 0, diagnostics: [] },
        optionsPolicy: "no-always-allow",
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    // The display is still stripped off (legacy cannot get the picture), but not a single field is missing for the input parameters - the old desktop
    // readWorkflowScript(raw.script) / readWorkflowName(raw.name) thus hits.
    expect(mapped.payload).not.toHaveProperty("display");
    expect((mapped.payload as { input: unknown }).input).toEqual(normalizedInput);
  });

  /**
   * The same argument for SaveWorkflow on legacy v3: v1 deliberately does not add `save_workflow` display kind,
   * So what the old client gets is a general permission prompt + **complete** input parameter JSON (complete with placement point, coverage determination, and script).
   */
  it("SaveWorkflow's normalized input parameters also pass strict schema", () => {
    const normalizedInput = {
      name: "pr-review",
      description: "Review a pull request",
      script: "return 1;",
      path: "/repo/.pixcode/workflows/pr-review.dwf.ts",
      overwrite: true,
      scope: "project",
    };

    const mapped = mapSessionEvent(
      permissionRequestedEvent({
        ...basePayload,
        toolName: "SaveWorkflow",
        reason: "saveWorkflow.confirmation",
        input: normalizedInput,
        optionsPolicy: "no-always-allow",
      }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    expect((mapped.payload as { input: unknown }).input).toEqual(normalizedInput);
  });

  it("Still according to the policy, the options are narrowed to allow once + deny", () => {
    const mapped = mapSessionEvent(
      permissionRequestedEvent({ ...basePayload, optionsPolicy: "no-always-allow" }),
    );

    const options = (mapped.payload as { options: { optionId: string }[] }).options;
    expect(options.map((option) => option.optionId)).toEqual(["allow_once", "deny"]);
  });

  // Round 7: Confirmation-free sessions are only available in v4. The old desktop returns the original text of the response and cannot recognize the conversational semantics.
  // Running it will only get a false "once permission" - legacy downgrades the policy to no-always-allow.
  it("session-always-allow is reduced to allow once + deny on legacy, and passes strict schema", () => {
    const mapped = mapSessionEvent(
      permissionRequestedEvent({ ...basePayload, optionsPolicy: "session-always-allow" }),
    );

    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    expect(mapped.payload).not.toHaveProperty("optionsPolicy");
    const options = (mapped.payload as { options: { optionId: string; kind: string }[] }).options;
    expect(options.map((option) => option.optionId)).toEqual(["allow_once", "deny"]);
    expect(options.some((option) => option.kind === "allow_session")).toBe(false);
  });

  it("Tools that do not declare a policy retain the default three options", () => {
    const mapped = mapSessionEvent(
      permissionRequestedEvent({ ...basePayload, toolName: "Bash", input: { command: "ls" } }),
    );

    const options = (mapped.payload as { options: { optionId: string }[] }).options;
    expect(options.map((option) => option.optionId)).toEqual([
      "allow_once",
      "allow_project",
      "deny",
    ]);
  });

  // This is the tripwire for "the next person adds fields to the spread": permission_requested with display completed
  // After reducer pick → PendingPermission → mapPendingPermission, the products must pass at the same time
  // pixcodePermissionRequestedEventPayloadSchema and pixcodePendingPermissionSchema two
  // strict schema. If there is any leakage, the area will be red.
  it("Requests with display pass through two legacy mappers and two strict schemas at the same time.", () => {
    const sessionId = "legacy-session" as SessionId;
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
            label: "a",
            line: 2,
            column: 11,
            lane: "actor#1",
          },
        ],
        lanes: [{ id: "actor#1", name: "a" }],
        // The second layer is subagent-oriented: one participant card + handover edge per stage (docs/dynamic-workflow/presentation.md).
        participants: [
          { id: "unphased:actor#1", phase: "unphased", lane: "actor#1", steps: ["ask#1"] },
        ],
        handoffs: [],
        sink: ["ask#1"],
      },
    };
    const askPayload = { ...basePayload, display, optionsPolicy: "no-always-allow" };

    // event channel.
    const mappedEvent = mapSessionEvent(permissionRequestedEvent(askPayload));
    expect(pixcodeSessionEventSchema.safeParse(mappedEvent).success).toBe(true);

    // Snapshot channel: First let the reducer actually include display into PendingPermission, and then pass legacy mapping.
    const projection = new EventReducer().reduce([
      createSessionEvent(SessionEventType.SessionCreated, sessionId, {
        mode: "build",
        contextWindow: 200_000,
      }),
      createSessionEvent(SessionEventType.PermissionRequested, sessionId, askPayload),
    ]);
    expect(projection.pendingPermissions[0]?.display).toEqual(display);

    const mappedProjection = mapSessionProjection(projection);
    const parsedProjection = pixcodeSessionProjectionSchema.safeParse(mappedProjection);
    expect(parsedProjection.success).toBe(true);
    const pending = mappedProjection.pendingPermissions[0]!;
    expect(pending).not.toHaveProperty("display");
    expect(pending).not.toHaveProperty("optionsPolicy");
    // The effect of the policy is still implemented: what has been agreed is the two-item list with allow_always cut off.
    expect(pending.options.map((option) => option.optionId)).toEqual(["allow_once", "deny"]);
  });

  /**
   * **Snapshot channel** of normalized input parameters: The above two assertions of saved / SaveWorkflow use the event channel
   * (mapSessionEvent), while the cold-started old client reads pendingPermissions from the projection.
   * Each of the two channels has a strict schema, which narrows the input into a structured shape at any point and the script disappears on that side.
   */
  it("The normalized input parameters of the two tools are also fully preserved on the snapshot channel.", () => {
    const sessionId = "legacy-session" as SessionId;
    const savedRunInput = {
      name: "release-check",
      script: 'return await agent("Inspector").ask<string>("inspect it");',
      saved: {
        name: "release-check",
        args: { target: "packages/core", depth: 3, skipTests: false },
        path: "/repo/.pixcode/workflows/release-check.dwf.ts",
        scope: "project",
      },
    };
    const saveInput = {
      name: "release-check",
      description: "run a pre-release check on this repository",
      script: "return 1;",
      path: "/repo/.pixcode/workflows/release-check.dwf.ts",
      overwrite: true,
      scope: "project",
    };

    const projection = new EventReducer().reduce([
      createSessionEvent(SessionEventType.SessionCreated, sessionId, {
        mode: "build",
        contextWindow: 200_000,
      }),
      createSessionEvent(SessionEventType.PermissionRequested, sessionId, {
        ...basePayload,
        input: savedRunInput,
        display: { kind: "create_workflow", ok: true, errorCount: 0, diagnostics: [] },
        optionsPolicy: "no-always-allow",
      }),
      createSessionEvent(SessionEventType.PermissionRequested, sessionId, {
        ...basePayload,
        requestId: "req-2",
        toolCallId: "tc-2" as ToolCallId,
        toolName: "SaveWorkflow",
        reason: "saveWorkflow.confirmation",
        input: saveInput,
        optionsPolicy: "no-always-allow",
      }),
    ]);

    const mapped = mapSessionProjection(projection);
    expect(pixcodeSessionProjectionSchema.safeParse(mapped).success).toBe(true);
    expect(mapped.pendingPermissions.map((pending) => pending.input)).toEqual([
      savedRunInput,
      saveInput,
    ]);
    for (const pending of mapped.pendingPermissions) {
      expect(pending).not.toHaveProperty("display");
      expect(pending.options.map((option) => option.optionId)).toEqual(["allow_once", "deny"]);
    }
  });
});

// Legacy v3 boundaries: dwf run progress events are stripped at protocol boundaries (same seam as StreamingToolLedgerUpdated,
// for the same reason). See docs/dynamic-workflow/presentation.md "The run state the pane draws".
describe("legacy v3 strips dwf run progress events", () => {
  function runProgressEvent(): SessionEvent {
    return {
      id: "dwf-progress-event" as EventId,
      sessionId: "legacy-session" as SessionId,
      type: SessionEventType.DynamicWorkflowRunProgress,
      timestamp: new Date(1_700_000_000_000),
      traceId: "legacy-trace" as TraceId,
      sequenceNumber: 3,
      payload: {
        runId: "dwfrun-1",
        toolCallId: "tc-1" as ToolCallId,
        sequence: 5,
        eventType: "node-settled",
        payload: { instance: { siteId: "ask#1", ordinal: 1 }, outcome: "ok" },
      },
    };
  }

  it("No exposure to v3 protocol flow", () => {
    // Stripping is not to prevent missing events: the default of mapSessionEventType will fall to session.updated,
    // The payload of that envelope is a loose jsonObjectSchema, so the old desktop can also accommodate it.
    // The reason for the separation is bandwidth and clean semantics - the v4 side already has authoritative projections (workflowRuns), and the v3 mapper does not consume it.
    expect(shouldExposeSessionEventToProtocol(runProgressEvent())).toBe(false);
  });

  it("The same decision as StreamingToolLedgerUpdated and does not affect other events", () => {
    expect(
      shouldExposeSessionEventToProtocol({
        ...runProgressEvent(),
        type: SessionEventType.StreamingToolLedgerUpdated,
      }),
    ).toBe(false);
    expect(
      shouldExposeSessionEventToProtocol({
        ...runProgressEvent(),
        type: SessionEventType.BackgroundTaskStarted,
      }),
    ).toBe(true);
  });

  it("In case of leakage, the mapping result still passes strict schema (there is no state key to strip on the v3 side)", () => {
    // This is the "next person takes the strip off" tripwire: even if the strip is gone, the mapping product won't let the old desktop throw away the entire event.
    const mapped = mapSessionEvent(runProgressEvent());
    expect(pixcodeSessionEventSchema.safeParse(mapped).success).toBe(true);
    // v3's pixcodeSessionProjectionSchema is .strict() and there is no such state surface as subagents at all.
    // So there is no counterpart to "stripping off workflowRuns in legacy mappings".
    expect(
      pixcodeSessionProjectionSchema.safeParse(
        mapSessionProjection(
          new EventReducer().reduce([
            createSessionEvent(SessionEventType.SessionCreated, "legacy-session" as SessionId, {
              mode: "build",
              contextWindow: 200_000,
            }),
            runProgressEvent(),
          ]),
        ),
      ).success,
    ).toBe(true);
  });
});
