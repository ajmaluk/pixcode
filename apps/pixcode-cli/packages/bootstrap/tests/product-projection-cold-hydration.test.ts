import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  type EventId,
  type SessionEvent,
  type SessionEventType as SessionEventTypeUnion,
  type SessionId,
  type TraceId,
  type TurnId,
} from "@pixcode/contracts";
import type {
  ConversationDelta,
  ConversationRow,
  SubagentRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

interface ProductProjectionInternals {
  subagentRowIdByAgentId: Map<string, number>;
  materializeSubagentProjection(reduced: readonly ConversationDelta[]): ConversationDelta[];
  pruneRemovedSubagentIndexes(): void;
  prospectiveSubagentRow(
    row: ConversationRow,
    reduced: readonly ConversationDelta[],
    startIndex: number,
  ): SubagentRow | null;
}

function sessionEvent(
  sequenceNumber: number,
  type: SessionEventTypeUnion,
  payload: unknown,
  turnId?: string,
): SessionEvent {
  return {
    id: `cold-hydration-event-${sequenceNumber}` as EventId,
    sessionId: "cold-hydration-session" as SessionId,
    ...(turnId ? { turnId: turnId as TurnId } : {}),
    type,
    timestamp: new Date(1_700_000_000_000 + sequenceNumber),
    traceId: "cold-hydration-trace" as TraceId,
    sequenceNumber,
    payload,
  };
}

function spyOnSubagentMaterialization(projection: ProductProjection) {
  return vi.spyOn(
    projection as unknown as ProductProjectionInternals,
    "materializeSubagentProjection",
  );
}

describe("ProductProjection cold hydration subagent materialization", () => {
  it("exposes live stopControl only for runtime-owned spawn, then strips it on cold replay", () => {
    const spawn = sessionEvent(1, SessionEventType.SubagentSpawned, {
      agentId: "agent-live-stop",
      agentType: "Explore",
      childSessionId: "child-live-stop",
      description: "Inspect stop",
      status: "running",
      taskId: "agent-live-stop",
      executionId: "execution-live-stop",
    });
    const live = new ProductProjection("cold-hydration-session", "epoch-live");
    live.applyEvent(spawn);
    expect(live.getSnapshot().subagents?.running[0]).toMatchObject({
      stopControl: { taskId: "agent-live-stop", executionId: "execution-live-stop" },
    });

    const cold = new ProductProjection("cold-hydration-session", "epoch-cold");
    cold.beginHydrationReplay();
    cold.applyHydrationEvent(spawn);
    cold.completeHydrationReplay();
    expect(cold.getSnapshot().subagents?.running[0]).not.toHaveProperty("stopControl");
  });

  it("ignores a late terminal event from an execution replaced by resume", () => {
    const projection = new ProductProjection("cold-hydration-session", "epoch-live");
    const identity = {
      agentId: "agent-resumed",
      agentType: "Explore",
      childSessionId: "child-resumed",
      taskId: "agent-resumed",
      description: "Resume child",
    };
    projection.applyEvent(
      sessionEvent(1, SessionEventType.SubagentSpawned, {
        ...identity,
        executionId: "execution-old",
      }),
    );
    projection.applyEvent(
      sessionEvent(2, SessionEventType.SubagentSpawned, {
        ...identity,
        executionId: "execution-new",
        resumed: true,
        background: true,
      }),
    );
    projection.applyEvent(
      sessionEvent(3, SessionEventType.SubagentStopped, {
        ...identity,
        executionId: "execution-old",
        status: "stopped",
      }),
    );
    expect(projection.getSnapshot().subagents?.running).toEqual([
      expect.objectContaining({
        childSessionId: identity.childSessionId,
        stopControl: { taskId: identity.taskId, executionId: "execution-new" },
      }),
    ]);
    projection.applyEvent(
      sessionEvent(4, SessionEventType.SubagentStopped, {
        ...identity,
        executionId: "execution-new",
        status: "stopped",
      }),
    );
    expect(projection.getSnapshot().subagents?.running).toEqual([]);
  });

  it("Cold batch and live only advance seq for irrelevant checkpoints.", () => {
    const checkpoint = sessionEvent(1, SessionEventType.CheckpointCreated, {
      checkpointId: "checkpoint-1",
      messageId: "message-1",
      scope: "workspace",
      snapshotRef: "artifact://checkpoint-1",
    });
    const coldProjection = new ProductProjection("cold-hydration-session", "epoch-cold");
    const coldMaterialize = spyOnSubagentMaterialization(coldProjection);

    coldProjection.beginHydrationReplay();
    expect(coldProjection.applyHydrationEvent(checkpoint)).toEqual([]);
    expect(coldMaterialize).not.toHaveBeenCalled();
    expect(coldProjection.getSnapshot().seq).toBe(1);
    coldProjection.completeHydrationReplay();

    const liveProjection = new ProductProjection("cold-hydration-session", "epoch-live");
    const liveMaterialize = spyOnSubagentMaterialization(liveProjection);
    expect(liveProjection.applyEvent(checkpoint)).toEqual([]);
    expect(liveMaterialize).not.toHaveBeenCalled();
    expect(liveProjection.getSnapshot().seq).toBe(1);
  });

  it("cold batch only rematerializes when the subagent derived input changes", () => {
    const turnId = "turn-subagent";
    const projection = new ProductProjection("cold-hydration-session", "epoch-cold");
    const materialize = spyOnSubagentMaterialization(projection);
    projection.beginHydrationReplay();

    projection.applyHydrationEvent(
      sessionEvent(
        1,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-1",
          agentType: "Explore",
          childSessionId: "child-session-1",
          description: "check the code",
          status: "running",
        },
        turnId,
      ),
    );
    expect(materialize).toHaveBeenCalledOnce();
    expect(projection.getSnapshot().subagents).toMatchObject({
      childSessionIds: ["child-session-1"],
      running: [{ childSessionId: "child-session-1", status: "running" }],
    });

    materialize.mockClear();
    projection.applyHydrationEvent(
      sessionEvent(
        2,
        SessionEventType.BackgroundTaskStarted,
        {
          taskId: "agent-1",
          taskKind: "subagent",
          childSessionId: "child-session-1",
          description: "check the code",
          status: "running",
          blocked: true,
        },
        turnId,
      ),
    );
    expect(materialize).toHaveBeenCalledOnce();
    expect(projection.getSnapshot().subagents?.running).toEqual([
      expect.objectContaining({ childSessionId: "child-session-1", status: "blocked" }),
    ]);

    materialize.mockClear();
    projection.applyHydrationEvent(
      sessionEvent(3, SessionEventType.CheckpointCreated, {
        checkpointId: "checkpoint-2",
        messageId: "message-1",
        scope: "workspace",
        snapshotRef: "artifact://checkpoint-2",
      }),
    );
    expect(materialize).not.toHaveBeenCalled();
    expect(projection.getSnapshot().subagents?.running).toEqual([
      expect.objectContaining({ childSessionId: "child-session-1", status: "blocked" }),
    ]);
    expect(projection.getSnapshot().seq).toBe(3);
    projection.completeHydrationReplay();
  });

  it("cold batch and strict replay get the same snapshot after subagent update, wait and rewind", () => {
    const firstTurnId = "turn-subagent-first";
    const secondTurnId = "turn-subagent-rewind";
    const thirdTurnId = "turn-subagent-rewind-again";
    const events = [
      sessionEvent(1, SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
      sessionEvent(
        2,
        SessionEventType.TurnStarted,
        { turnNumber: 1, input: "check two subagents", messageId: "user-first" },
        firstTurnId,
      ),
      sessionEvent(
        3,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-ended",
          agentType: "Explore",
          childSessionId: "child-ended",
          description: "check history first",
          status: "running",
        },
        firstTurnId,
      ),
      sessionEvent(
        4,
        SessionEventType.SubagentMessage,
        {
          agentId: "agent-ended",
          childSessionId: "child-ended",
          summaryText: "scan complete",
        },
        firstTurnId,
      ),
      sessionEvent(
        5,
        SessionEventType.SubagentStopped,
        {
          agentId: "agent-ended",
          agentType: "Explore",
          childSessionId: "child-ended",
          status: "completed",
          summaryText: "history check complete",
        },
        firstTurnId,
      ),
      sessionEvent(
        6,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-waiting",
          agentType: "general-purpose",
          childSessionId: "child-waiting",
          description: "waiting for user authorization",
          status: "running",
        },
        firstTurnId,
      ),
      sessionEvent(
        7,
        SessionEventType.PermissionRequested,
        {
          requestId: "permission-waiting",
          toolCallId: "tool-waiting",
          toolName: "Bash",
          riskLevel: "medium",
          reason: "needs to run a command",
          input: { command: "pwd" },
          origin: {
            kind: "subagent",
            agentId: "agent-waiting",
            agentType: "general-purpose",
            childSessionId: "child-waiting",
            description: "waiting for user authorization",
            parentSessionId: "cold-hydration-session",
            parentTurnId: firstTurnId,
          },
        },
        firstTurnId,
      ),
      sessionEvent(
        8,
        SessionEventType.TurnComplete,
        {
          response: "done",
          tokenCount: 1,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        firstTurnId,
      ),
      sessionEvent(
        9,
        SessionEventType.TurnStarted,
        { turnNumber: 2, input: "this turn will be rewound", messageId: "user-rewind" },
        secondTurnId,
      ),
      sessionEvent(
        10,
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "assistant-rewind",
        },
        secondTurnId,
      ),
      sessionEvent(
        11,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-rewind",
          agentType: "Explore",
          childSessionId: "child-rewind",
          description: "will be rolled back",
          status: "running",
        },
        secondTurnId,
      ),
      sessionEvent(12, SessionEventType.RewindTriggered, {
        targetMessageId: "assistant-rewind",
        scope: "conversation",
        createdMessageId: "rewind-notice",
      }),
      sessionEvent(
        13,
        SessionEventType.TurnStarted,
        { turnNumber: 3, input: "rewind again", messageId: "user-rewind-again" },
        thirdTurnId,
      ),
      sessionEvent(
        14,
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "assistant-rewind-again",
        },
        thirdTurnId,
      ),
      sessionEvent(
        15,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-rewind-again",
          agentType: "Explore",
          childSessionId: "child-rewind-again",
          description: "will also be rolled back",
          status: "running",
        },
        thirdTurnId,
      ),
      sessionEvent(16, SessionEventType.RewindTriggered, {
        targetMessageId: "assistant-rewind-again",
        scope: "conversation",
        createdMessageId: "rewind-notice-again",
      }),
    ];
    const strictProjection = new ProductProjection("cold-hydration-session", "epoch-equivalent");
    const coldProjection = new ProductProjection("cold-hydration-session", "epoch-equivalent");
    const coldMaterialize = spyOnSubagentMaterialization(coldProjection);
    const strictPrune = vi.spyOn(
      strictProjection as unknown as ProductProjectionInternals,
      "pruneRemovedSubagentIndexes",
    );
    const coldPrune = vi.spyOn(
      coldProjection as unknown as ProductProjectionInternals,
      "pruneRemovedSubagentIndexes",
    );
    const materializingEventTypes = new Set<SessionEventTypeUnion>([
      SessionEventType.SubagentSpawned,
      SessionEventType.SubagentMessage,
      SessionEventType.SubagentStopped,
      SessionEventType.PermissionRequested,
      SessionEventType.RewindTriggered,
    ]);

    coldProjection.beginHydrationReplay();
    for (const event of events) {
      coldMaterialize.mockClear();
      strictProjection.applyEvent(event);
      coldProjection.applyHydrationEvent(event);
      if (materializingEventTypes.has(event.type)) {
        expect(coldMaterialize, event.type).toHaveBeenCalledOnce();
      }
      expect(coldProjection.getSnapshot().subagents, event.type).toEqual(
        strictProjection.getSnapshot().subagents,
      );
    }
    coldProjection.completeHydrationReplay();

    expect(coldProjection.getSnapshot()).toEqual(strictProjection.getSnapshot());
    expect(strictPrune).toHaveBeenCalledTimes(2);
    expect(coldPrune).toHaveBeenCalledTimes(2);
    expect(
      [
        ...(coldProjection as unknown as ProductProjectionInternals).subagentRowIdByAgentId.keys(),
      ].sort(),
    ).toEqual(["agent-ended", "agent-waiting"]);
    expect(coldProjection.getSnapshot().subagents).toMatchObject({
      childSessionIds: ["child-ended", "child-waiting"],
      running: [{ childSessionId: "child-waiting", status: "waiting" }],
      endedTotal: 1,
    });
    expect(
      coldProjection
        .getSnapshot()
        .rows.window.some(
          (row) => row.kind === "subagent" && row.childSessionId === "child-rewind",
        ),
    ).toBe(false);
  });

  it("Repeating the child's latest row and blocked state remain equivalent in cold batch and strict replay", () => {
    const turnId = "turn-subagent-duplicates";
    const events = [
      sessionEvent(
        1,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-old",
          agentType: "Explore",
          childSessionId: "child-shared",
          description: "old row",
          status: "running",
        },
        turnId,
      ),
      sessionEvent(
        2,
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-new",
          agentType: "Explore",
          childSessionId: "child-shared",
          description: "new row",
          status: "running",
        },
        turnId,
      ),
      sessionEvent(
        3,
        SessionEventType.BackgroundTaskStarted,
        {
          taskId: "agent-new",
          taskKind: "subagent",
          childSessionId: "child-shared",
          description: "new row",
          status: "running",
          blocked: true,
        },
        turnId,
      ),
    ];
    const strictProjection = new ProductProjection("cold-hydration-session", "epoch-duplicate");
    const coldProjection = new ProductProjection("cold-hydration-session", "epoch-duplicate");

    coldProjection.beginHydrationReplay();
    for (const event of events) {
      strictProjection.applyEvent(event);
      coldProjection.applyHydrationEvent(event);
      expect(coldProjection.getSnapshot().subagents, event.type).toEqual(
        strictProjection.getSnapshot().subagents,
      );
    }
    coldProjection.completeHydrationReplay();

    expect(coldProjection.getSnapshot().subagents).toMatchObject({
      childSessionIds: ["child-shared"],
      running: [
        expect.objectContaining({
          childSessionId: "child-shared",
          agentId: "agent-new",
          status: "blocked",
        }),
      ],
      endedTotal: 0,
    });
    expect(coldProjection.getSnapshot()).toEqual(strictProjection.getSnapshot());
  });

  it("subagent materialization does not traverse ordinary conversation rows", () => {
    const projection = new ProductProjection("cold-hydration-session", "epoch-indexed");
    const prospectiveRow = vi.spyOn(
      projection as unknown as ProductProjectionInternals,
      "prospectiveSubagentRow",
    );
    let sequenceNumber = 0;
    projection.beginHydrationReplay();
    for (let turn = 1; turn <= 20; turn += 1) {
      projection.applyHydrationEvent(
        sessionEvent(
          (sequenceNumber += 1),
          SessionEventType.TurnStarted,
          { turnNumber: turn, input: `question ${turn}`, messageId: `user-indexed-${turn}` },
          `turn-indexed-${turn}`,
        ),
      );
    }
    expect(projection.getSnapshot().rows.window).toHaveLength(40);

    prospectiveRow.mockClear();
    projection.applyHydrationEvent(
      sessionEvent(
        (sequenceNumber += 1),
        SessionEventType.SubagentSpawned,
        {
          agentId: "agent-indexed",
          agentType: "Explore",
          childSessionId: "child-indexed",
          description: "check only subagent rows",
          status: "running",
        },
        "turn-indexed-20",
      ),
    );

    expect(prospectiveRow).toHaveBeenCalledOnce();
    projection.completeHydrationReplay();
  });
});

describe("ProductProjection cold hydration ask preview", () => {
  // The pop-up window for cold recovery must still have an image: the display must survive applyHydrationEvent and be consistent with the live path.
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

  function permissionEvents(): SessionEvent[] {
    const turnId = "turn-workflow";
    return [
      sessionEvent(1, SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 }),
      sessionEvent(2, SessionEventType.TurnStarted, { turnNumber: 1, input: "run it" }, turnId),
      sessionEvent(
        3,
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: "tc-1",
          toolName: "CreateWorkflow",
          input: { script: "return 1;" },
          schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
        },
        turnId,
      ),
      sessionEvent(
        4,
        SessionEventType.PermissionRequested,
        {
          requestId: "req-1",
          toolCallId: "tc-1",
          toolName: "CreateWorkflow",
          riskLevel: "low",
          reason: "createWorkflow.runConfirmation",
          input: { script: "return 1;" },
          display,
          optionsPolicy: "session-always-allow",
        },
        turnId,
      ),
    ];
  }

  it("The display and option list survive cold recovery and are consistent with the live projection.", () => {
    const events = permissionEvents();
    const live = new ProductProjection("cold-hydration-session", "epoch-equivalent");
    const cold = new ProductProjection("cold-hydration-session", "epoch-equivalent");

    for (const event of events) live.applyEvent(event);
    cold.beginHydrationReplay();
    for (const event of events) cold.applyHydrationEvent(event);
    cold.completeHydrationReplay();

    const payload = cold.getSnapshot().pendingInteractions[0]?.payload;
    expect(payload).toMatchObject({ kind: "permission", display });
    // Round 4: CreateWorkflow’s v4 option includes Refine; Round 7 includes session confirmation-free; cold recovery uses the same method
    // Synthetic functions are naturally consistent.
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "allowSession", "deny", "workflowRefine"]);
    expect(cold.getSnapshot().pendingInteractions).toEqual(live.getSnapshot().pendingInteractions);
  });
});

// ── Equivalence of two windows of reusable workflow in cold recovery (docs/dynamic-workflow/launch.md)──
// Refreshing the page will lose the saved run script, which is equivalent to allowing the user to approve execution in an empty window;
// Cold recovery and live use the same synthesis function, so the key here is "no one opens a second branch for the cold path".
describe("ProductProjection cold hydration Confirmation window for reusable workflow", () => {
  const script = 'const r = agent("Inspector");\nreturn await r.ask<string>("inspect it");';

  /** The normalized input parameters output by the executor's resolveInput: the script has been parsed, and the ins and outs are on saved. */
  const savedRunInput = {
    name: "release-check",
    script,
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
    script,
    path: "/repo/.pixcode/workflows/release-check.dwf.ts",
    overwrite: true,
    scope: "project",
  };

  function gateEvents(toolName: string, input: unknown, reason: string): SessionEvent[] {
    const turnId = "turn-reusable-workflow";
    return [
      sessionEvent(1, SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 }),
      sessionEvent(2, SessionEventType.TurnStarted, { turnNumber: 1, input: "run it" }, turnId),
      sessionEvent(
        3,
        SessionEventType.ToolCallScheduled,
        {
          toolCallId: "tc-1",
          toolName,
          input,
          schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
        },
        turnId,
      ),
      sessionEvent(
        4,
        SessionEventType.PermissionRequested,
        {
          requestId: "req-1",
          toolCallId: "tc-1",
          toolName,
          riskLevel: "low",
          reason,
          input,
          optionsPolicy: "no-always-allow",
        },
        turnId,
      ),
    ];
  }

  function hydrate(events: readonly SessionEvent[]): {
    cold: ProductProjection;
    live: ProductProjection;
  } {
    const cold = new ProductProjection("cold-hydration-session", "epoch-equivalent");
    const live = new ProductProjection("cold-hydration-session", "epoch-equivalent");
    cold.beginHydrationReplay();
    for (const event of events) cold.applyHydrationEvent(event);
    cold.completeHydrationReplay();
    for (const event of events) live.applyEvent(event);
    return { cold, live };
  }

  it("The normalized input parameters of saved run survive cold recovery, and Refine is still there and consistent with live", () => {
    const { cold, live } = hydrate(
      gateEvents("CreateWorkflow", savedRunInput, "createWorkflow.runConfirmation"),
    );

    const payload = cold.getSnapshot().pendingInteractions[0]?.payload;
    expect(payload?.kind).toBe("permission");
    // The script and argument bag are still there: the window after cold recovery is the same window as the hot state.
    expect(payload?.kind === "permission" && payload.detail).toEqual(savedRunInput);
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "deny", "workflowRefine"]);
    expect(cold.getSnapshot().pendingInteractions).toEqual(live.getSnapshot().pendingInteractions);
  });

  it("SaveWorkflow's drop point and coverage judgment survive cold recovery, and still have no display", () => {
    const { cold, live } = hydrate(
      gateEvents("SaveWorkflow", saveInput, "saveWorkflow.confirmation"),
    );

    const payload = cold.getSnapshot().pendingInteractions[0]?.payload;
    expect(payload?.kind === "permission" && payload.detail).toEqual(saveInput);
    expect(payload && "display" in payload).toBe(false);
    expect(
      payload?.kind === "permission" && payload.options.map((option) => option.optionId),
    ).toEqual(["allowOnce", "deny"]);
    expect(cold.getSnapshot().pendingInteractions).toEqual(live.getSnapshot().pendingInteractions);
  });
});

// ── Cold recovery of dwf running state (Tests in docs/dynamic-workflow/presentation.md: if one omission is missed, the running state will be lost silently)──
// Two conditions must be met at the same time. If either run is missing, it will disappear after refreshing/reconnecting, while the run itself is still flying:
//   1. The cold batch path and the live path pass through the same reducer (applyEventInternal) and produce the same status;
//   2. cold merge identifies this type of event as memory-only authoritative (it is not in durable transcript).
describe("ProductProjection cold hydration workflowRuns", () => {
  function runProgress(sequenceNumber: number, eventType: string, payload: unknown): SessionEvent {
    return sessionEvent(sequenceNumber, SessionEventType.DynamicWorkflowRunProgress, {
      runId: "dwfrun-cold",
      toolCallId: "tc-cold",
      sequence: sequenceNumber - 1,
      eventType,
      payload,
    });
  }

  const events = [
    runProgress(1, "run-started", {
      runId: "dwfrun-cold",
      caps: { maxConcurrency: 2 },
    }),
    runProgress(2, "actor-created", { actor: { siteId: "actor#1", ordinal: 1 }, name: "planner" }),
    runProgress(3, "node-queued", {
      instance: { siteId: "ask#1", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#1", ordinal: 1 },
    }),
    runProgress(4, "node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } }),
  ];

  it("cold batch and live output the same workflowRuns one by one (the same reducer path)", () => {
    const cold = new ProductProjection("cold-hydration-session", "epoch-cold");
    cold.beginHydrationReplay();
    for (const event of events) cold.applyHydrationEvent(event);
    cold.completeHydrationReplay();

    const live = new ProductProjection("cold-hydration-session", "epoch-live");
    for (const event of events) live.applyEvent(event);

    expect(cold.getSnapshot().workflowRuns).toEqual(live.getSnapshot().workflowRuns);
    expect(cold.getSnapshot().workflowRuns).toMatchObject({
      runs: [
        {
          runId: "dwfrun-cold",
          status: "running",
          // dispatched = session ready, request not yet admitted → actor is still waiting (decision 39).
          actors: [{ siteId: "actor#1", ordinal: 1, name: "planner", status: "waiting" }],
          nodes: [{ siteId: "ask#1", ordinal: 1, kind: "ask", phase: "dispatched" }],
          lastEventSequence: 3,
        },
      ],
    });
  });

  it("The running state of run on the fly survives cold recovery (cold merge treats it as memory-only authoritative)", async () => {
    const merge = await import("../src/pixcode-protocol-v4/cold-event-merge.js");
    const merged = merge.mergeColdConversationEvents({
      memoryEvents: events,
      messages: [],
      sessionId: "cold-hydration-session",
    });

    // The event is retained and is not entered into unclassified diagnostics - falling into that branch means that the classification table missed it,
    // Although the events are still retained, an "Unknown Old Fact" diagnosis will be flushed every time a cold recovery occurs.
    expect(
      merged.events.filter((event) => event.type === SessionEventType.DynamicWorkflowRunProgress),
    ).toHaveLength(events.length);
    expect(
      merged.diagnostics.find(
        (diagnostic) => diagnostic.code === "cold_merge.unclassified_event_preserved",
      ),
    ).toBeUndefined();

    const rebuilt = new ProductProjection("cold-hydration-session", "epoch-rebuilt");
    for (const event of merged.events) rebuilt.applyEvent(event);
    expect(rebuilt.getSnapshot().workflowRuns?.runs[0]).toMatchObject({
      runId: "dwfrun-cold",
      status: "running",
      nodes: [{ siteId: "ask#1", ordinal: 1, phase: "dispatched" }],
    });
  });
});
