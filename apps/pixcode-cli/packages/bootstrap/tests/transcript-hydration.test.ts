// M4 transcript→event synthesizes golden (13 §9 subset of reduce(transcript) ≡ reduce(events)).
import { describe, expect, it } from "vitest";
import {
  CompactTimelineStatus,
  CompactTrigger,
  ModelErrorCode,
  SessionEventType,
  STREAM_RECOVERY_DISCARDED_ERROR_NAME,
  STREAM_RECOVERY_DISCARDED_FINISH,
  type MessagePart,
  type MessageWithParts,
  type SessionEvent,
} from "@pixcode/contracts";
import {
  toolCallGetWorkflowRunDisplaySchema,
  type CommandEnvelope,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";
import { inputIntentMetadata } from "../src/pixcode-protocol-v4/commands/input-intent.js";
import {
  eventsCoverTranscript,
  synthesizeEventsFromMessages,
} from "../src/pixcode-protocol-v4/transcript-hydration.js";

function userMessage(id: string, text: string, created: number): MessageWithParts {
  return {
    info: {
      id: id as never,
      sessionID: "s1" as never,
      role: "user",
      time: { created },
      agent: "default",
      modelSelection: { providerId: "p" as never, modelId: "m" as never },
    },
    parts: [
      {
        id: `${id}-t` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "text",
        text,
      },
    ],
  };
}

function syntheticUserMessage(
  id: string,
  text: string,
  created: number,
  options: {
    metadata?: Record<string, unknown>;
    semantics?: MessageWithParts["info"]["semantics"];
    source?: string;
    visibility?: string;
  } = {},
): MessageWithParts {
  return {
    info: {
      id: id as never,
      sessionID: "s1" as never,
      role: "user",
      time: { created },
      agent: "default",
      modelSelection: { providerId: "p" as never, modelId: "m" as never },
      metadata: options.metadata,
      semantics: options.semantics,
      source: options.source as never,
      synthetic: true,
      visibility: options.visibility as never,
    },
    parts: [
      {
        id: `${id}-t` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "text",
        text,
        metadata: options.metadata,
        synthetic: true,
      },
    ],
  };
}

function assistantMessage(
  id: string,
  parentId: string,
  text: string,
  created: number,
  completed = created + 1,
): MessageWithParts {
  return {
    info: {
      id: id as never,
      sessionID: "s1" as never,
      role: "assistant",
      time: { created, completed },
      parentID: parentId as never,
      modelId: "m" as never,
      providerId: "p" as never,
      mode: "default",
      agent: "default",
      path: { cwd: "/", root: "/" },
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    parts: [
      {
        id: `${id}-t` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "text",
        text,
      },
    ],
  };
}

function assistantMessageWithParts(
  id: string,
  parentId: string,
  parts: MessagePart[],
  created: number,
): MessageWithParts {
  return {
    ...assistantMessage(id, parentId, "", created),
    parts,
  };
}

function reduce(messages: MessageWithParts[]) {
  const events = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
  const projection = new ProductProjection("s1", "epoch");
  for (const event of events) projection.applyEvent(event);
  return { events, projection };
}

describe("transcript→event synthesis", () => {
  it.each([
    { output: "task complete", expectedType: "frontend-demo" },
    { output: JSON.stringify({ agentType: "Explore" }), expectedType: "Explore" },
  ])(
    "cold resume keeps the name from subagent_type, and an explicit output name takes precedence: $expectedType",
    ({ output, expectedType }) => {
      const { projection } = reduce([
        userMessage("u-agent-name", "run the task", 1000),
        assistantMessageWithParts(
          "a-agent-name",
          "u-agent-name",
          [
            {
              id: "part-agent-name" as never,
              sessionID: "s1" as never,
              messageID: "a-agent-name" as never,
              type: "tool",
              callID: "call-agent-name",
              tool: "Agent",
              metadata: {},
              state: {
                status: "completed",
                input: { subagent_type: "frontend-demo", description: "create a sample project" },
                output,
                title: "create a sample project",
                metadata: {},
                time: { start: 1001, end: 1002 },
              },
            },
          ],
          1001,
        ),
      ]);
      expect(
        projection.getSnapshot().rows.window.find((row) => row.kind === "subagent"),
      ).toMatchObject({
        parentToolCallId: "call-agent-name",
        subagentType: expectedType,
        status: "success",
      });
    },
  );

  it("Cold recovery closes the orphan assistant with missing completion time as completedInterrupted", () => {
    const user = userMessage("u-orphan", "run the task", 1000);
    const orphan = assistantMessage("a-orphan", "u-orphan", "unfinished partial result", 1001);
    delete orphan.info.time.completed;

    const { events, projection } = reduce([user, orphan]);

    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnComplete,
        payload: expect.objectContaining({ resultType: "cancelled" }),
      }),
    );
    expect(projection.getSnapshot().control.phase).toBe("completedInterrupted");
    expect(projection.getSnapshot().rows.window).toContainEqual(
      expect.objectContaining({ kind: "turnHeader", state: "completedInterrupted" }),
    );
  });

  it("Cold recovery restores query history rounds from the final assistant anchor", () => {
    const user = userMessage("u-round", "question", 1000);
    user.info.anchor = { sourceCommandId: "query-round" };
    const assistant = assistantMessage("a-round", "u-round", "answer", 1001);
    assistant.info.anchor = { historyRoundCount: 3 };

    const { projection } = reduce([user, assistant]);
    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");

    expect(header).toMatchObject({
      kind: "turnHeader",
      sourceCommandId: "query-round",
      historyRoundCount: 3,
      state: "completedSuccess",
    });
  });

  // There was no Continue in the session library before the change; now there is a hidden Continue line after each truncated assistant.
  // Both shapes must be restored to an assistantText, and Continue does not appear as a user bubble and does not cut off the current round.
  it.each([
    { label: "no Continue in the store", withContinue: false },
    { label: "Continue persisted as a hidden row", withContinue: true },
  ])(
    "OTC08 cold: consecutive body persisted with finish=length is restored as one assistantText ($label)",
    ({ withContinue }) => {
      const user = userMessage("u-output-continue", "write a long reply", 1000);
      const first = assistantMessage("a-output-p1", user.info.id, "even though the underlying ", 1001);
      first.info.finish = "length";
      const second = assistantMessage("a-output-p2", user.info.id, "request has already been sent and stopped at ", 1003);
      second.info.finish = "length";
      const final = assistantMessage("a-output-p3", user.info.id, "an unfinished position.", 1005);
      final.info.finish = "end_turn";
      const continueRow = (id: string, created: number) =>
        syntheticUserMessage(id, "Output token limit hit. Resume directly.", created, {
          metadata: {
            runtimeMessage: { source: "output_token_continuation" },
            source: "output_token_continuation",
            visibility: "model-only",
          },
          semantics: {
            origin: "agent_runtime",
            kind: "system_reminder",
            source: "output_token_continuation",
            uiVisibility: "hidden",
            providerVisibility: "visible",
            transcriptVisibility: "hidden",
          },
          visibility: "model-only",
        });
      const messages = withContinue
        ? [
            user,
            first,
            continueRow("m-continue-1", 1002),
            second,
            continueRow("m-continue-2", 1004),
            final,
          ]
        : [user, first, second, final];

      const { projection } = reduce(messages);
      const snapshot = projection.getSnapshot();
      expect(snapshot.rows.window.filter((row) => row.kind === "userInput")).toHaveLength(1);
      const assistantRows = snapshot.rows.window.filter((row) => row.kind === "assistantText");
      expect(assistantRows).toHaveLength(1);
      expect(assistantRows[0]).toMatchObject({
        text: "even though the underlying request has already been sent and stopped at an unfinished position.",
        assistantResponseId: "a-output-p3",
        entityId: "a-output-p3",
        state: "complete",
      });
      expect(projection.getMessageIdForRow(assistantRows[0]!.rowId)).toBe("a-output-p3");
      const header = snapshot.rows.window.find((row) => row.kind === "turnHeader");
      expect(projection.getMessageIdsForTurnRow(header!.rowId)).toEqual(
        expect.arrayContaining(["u-output-continue", "a-output-p1", "a-output-p2", "a-output-p3"]),
      );
    },
  );

  it("Cold recovery uses the current model context window injected by the caller", () => {
    const events = synthesizeEventsFromMessages(
      [
        userMessage("u-context-window", "question", 1000),
        assistantMessage("a-context-window", "u-context-window", "answer", 1001),
      ],
      { sessionId: "s1", contextWindow: 1_000_000 },
    );

    expect(events.find((event) => event.type === SessionEventType.SessionCreated)?.payload).toEqual(
      {
        mode: "default",
        contextWindow: 1_000_000,
      },
    );
    expect(
      events.find((event) => event.type === SessionEventType.ModelComplete)?.payload,
    ).toMatchObject({ contextWindow: 1_000_000 });
  });

  it("assistant feedback reverts from transcript metadata to authoritative row field", () => {
    const assistant = assistantMessage("a-feedback", "u-feedback", "reply", 1001);
    assistant.info.metadata = { assistantFeedback: "like" };
    const { events, projection } = reduce([userMessage("u-feedback", "question", 1000), assistant]);

    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.AssistantFeedbackUpdated,
        payload: { entityId: "a-feedback", feedback: "like" },
      }),
    );
    expect(
      projection
        .getSnapshot()
        .rows.window.find((row) => row.kind === "assistantText" && row.entityId === "a-feedback"),
    ).toMatchObject({ feedback: "like" });
    projection.applyEvent({
      id: "feedback-clear" as never,
      sessionId: "s1" as never,
      turnId: events.find((event) => event.type === SessionEventType.TurnStarted)?.turnId,
      type: SessionEventType.AssistantFeedbackUpdated,
      timestamp: new Date(2000),
      traceId: "trace-feedback" as never,
      sequenceNumber: (events.at(-1)?.sequenceNumber ?? 0) + 1,
      payload: { entityId: "a-feedback", feedback: null },
    });
    expect(
      projection
        .getSnapshot()
        .rows.window.find((row) => row.kind === "assistantText" && row.entityId === "a-feedback"),
    ).not.toHaveProperty("feedback");
  });

  it("Multiple text parts are cold restored into multiple lines, and the feedback falls on the last text line", () => {
    const assistant = assistantMessage("a-blocks", "u-blocks", "first segment", 1001);
    const firstPart = assistant.parts.find((part) => part.type === "text")!;
    assistant.parts = [
      ...assistant.parts,
      { ...firstPart, id: "a-blocks-second" as never, text: "second segment" },
    ];
    assistant.info.metadata = { assistantFeedback: "like" };
    const { projection } = reduce([userMessage("u-blocks", "question", 1000), assistant]);

    const rows = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText" && row.entityId === "a-blocks");
    expect(rows.map((row) => (row as { text: string }).text)).toEqual(["first segment", "second segment"]);
    expect(rows[0]).not.toHaveProperty("feedback");
    expect(rows[1]).toMatchObject({ feedback: "like" });
  });

  it("Assistant text is still restored from real persistence semantics when the first subscription is later than completed", () => {
    const persistedAssistant = assistantMessage("a1", "u1", "quick first-turn reply", 1001);
    const messages = [
      userMessage("u1", "start", 1000),
      {
        ...persistedAssistant,
        info: {
          ...persistedAssistant.info,
          semantics: {
            origin: "agent_runtime",
            kind: "assistant_response",
            uiVisibility: "visible",
            providerVisibility: "visible",
            transcriptVisibility: "visible",
          },
        } as MessageWithParts["info"],
      },
    ];

    const { events, projection } = reduce(messages);
    const visibleTexts = projection
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "userInput" || row.kind === "assistantText")
      .map((row) => row.text);

    expect(visibleTexts).toEqual(["start", "quick first-turn reply"]);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
  });

  it("user+assistant text wheel → userInput + assistantText rows", () => {
    const messages = [
      userMessage("u1", "question one", 1000),
      assistantMessage("a1", "u1", "answer one", 1001),
      userMessage("u2", "question two", 2000),
      assistantMessage("a2", "u2", "answer two", 2001),
    ];
    const { events, projection } = reduce(messages);
    const rows = projection.getSnapshot().rows.window;
    const texts = rows
      .filter((r) => r.kind === "userInput" || r.kind === "assistantText")
      .map((r) => (r.kind === "userInput" || r.kind === "assistantText" ? r.text : ""));
    expect(texts).toEqual(["question one", "answer one", "question two", "answer two"]);
    // Both rounds completedSuccess.
    const turnHeaders = rows.filter((r) => r.kind === "turnHeader");
    expect(turnHeaders).toHaveLength(2);
    expect(
      turnHeaders.every((r) => r.kind === "turnHeader" && r.state === "completedSuccess"),
    ).toBe(true);
    const starts = events.filter((event) => event.type === SessionEventType.TurnStarted);
    expect(starts.map((event) => (event.payload as { messageId?: string }).messageId)).toEqual([
      "u1",
      "u2",
    ]);
    const userRows = rows.filter((row) => row.kind === "userInput");
    const assistantRows = rows.filter((row) => row.kind === "assistantText");
    // Bugfix regression: cold synthesis must retain the real creation time of each assistant message, not all
    // Degenerate into the synthesis sequence number near the time of the first transcript.
    expect(assistantRows.map((row) => row.createdAt)).toEqual([1001, 2001]);
    expect(userRows[0]?.actions?.canEdit).not.toBe(true);
    expect(userRows[1]?.actions?.canEdit).toBe(true);
    expect(projection.getMessageIdForRow(userRows[1]!.rowId)).toBe("u2");
    expect(projection.getTurnRewindAnchor(userRows[1]!.rowId)).toBe("u2");
  });

  it("canonical assistant and interrupted ExitPlanMode still retain visible rows after cold recovery", () => {
    const assistant = assistantMessageWithParts(
      "a-plan",
      "u-plan",
      [
        {
          id: "a-plan-text" as never,
          sessionID: "s1" as never,
          messageID: "a-plan" as never,
          type: "text",
          text: "the plan is as follows",
        },
        {
          id: "a-plan-tool" as never,
          sessionID: "s1" as never,
          messageID: "a-plan" as never,
          type: "tool",
          callID: "call-plan",
          tool: "ExitPlanMode",
          state: {
            status: "running",
            input: { plan: "# Implementation plan\n\nStep one\nStep two" },
            title: "ExitPlanMode",
            time: { start: 1001 },
          },
        },
      ],
      1001,
    );
    assistant.info.semantics = {
      kind: "assistant_response",
      origin: "agent_runtime",
      providerVisibility: "visible",
      transcriptVisibility: "visible",
      uiVisibility: "visible",
    };

    const { projection } = reduce([userMessage("u-plan", "write the plan", 1000), assistant]);
    const rows = projection.getSnapshot().rows.window;

    expect(rows.find((row) => row.kind === "assistantText")).toMatchObject({
      text: "the plan is as follows",
      state: "complete",
    });
    expect(rows.find((row) => row.kind === "toolCall")).toMatchObject({
      input: { plan: "# Implementation plan\n\nStep one\nStep two" },
      status: "cancelled",
      toolCallId: "call-plan",
      toolName: "ExitPlanMode",
    });
  });

  it("Cold recovery is the projection association ID of reasoning, text and CUA tool of the same assistant response.", () => {
    const assistant = assistantMessageWithParts(
      "a-cua",
      "u-cua",
      [
        {
          id: "a-cua-reasoning" as never,
          sessionID: "s1" as never,
          messageID: "a-cua" as never,
          type: "reasoning",
          text: "Confirm computer operation permissions first.",
          time: { start: 1001, end: 1002 },
        },
        {
          id: "a-cua-text" as never,
          sessionID: "s1" as never,
          messageID: "a-cua" as never,
          type: "text",
          text: "I will first check computer operation permissions and the app list.",
        },
        {
          id: "a-cua-tool" as never,
          sessionID: "s1" as never,
          messageID: "a-cua" as never,
          type: "tool",
          callID: "call-cua",
          tool: "mcp__computer-use__request_access",
          state: {
            status: "running",
            input: {},
            title: "request_access",
            time: { start: 1001 },
          },
        },
      ],
      1001,
    );
    const rows = reduce([
      userMessage("u-cua", "check permissions", 1000),
      assistant,
    ]).projection.getSnapshot().rows.window;

    expect(rows.find((row) => row.kind === "reasoning")?.assistantResponseId).toBe("a-cua");
    expect(rows.find((row) => row.kind === "assistantText")?.assistantResponseId).toBe("a-cua");
    expect(rows.find((row) => row.kind === "toolCall")?.assistantResponseId).toBe("a-cua");
  });

  it("When legacy /compact lacks visibility, it is normalized by CLI hydration and no visible user row is issued.", () => {
    const compactHost = assistantMessageWithParts(
      "a-compact-legacy",
      "u-compact-legacy",
      [
        {
          id: "a-compact-legacy-part" as never,
          sessionID: "s1" as never,
          messageID: "a-compact-legacy" as never,
          type: "timeline",
          timelineType: "context_compaction",
          display: "separator",
          status: CompactTimelineStatus.Completed,
          operationId: "cmp-legacy",
          trigger: CompactTrigger.Manual,
        },
      ],
      1001,
    );
    const { projection } = reduce([
      userMessage("u-compact-legacy", "/compact keep recent files", 1000),
      compactHost,
    ]);
    const rows = projection.getSnapshot().rows.window;

    expect(rows.some((row) => row.kind === "userInput")).toBe(false);
    expect(rows.some((row) => row.kind === "timelineMarker" && row.marker.type === "compact")).toBe(
      true,
    );
  });

  it.each([
    {
      name: "tool-only",
      assistant: assistantMessageWithParts(
        "a-tool",
        "u-latest",
        [
          {
            id: "a-tool-part" as never,
            sessionID: "s1" as never,
            messageID: "a-tool" as never,
            type: "tool" as const,
            callID: "call-read",
            tool: "Read",
            state: {
              status: "completed" as const,
              input: { file_path: "README.md" },
              output: "ok",
              title: "Read README.md",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    },
    {
      name: "empty assistant",
      assistant: assistantMessage("a-empty", "u-latest", "", 1001),
    },
    {
      name: "failed before first token",
      assistant: {
        ...assistantMessage("a-failed", "u-latest", "", 1001),
        info: {
          ...assistantMessage("a-failed", "u-latest", "", 1001).info,
          error: { name: "ProviderError" },
        },
      } satisfies MessageWithParts,
    },
  ])("cold $name: latest real user remains editable and target resolvable", ({ assistant }) => {
    const { projection } = reduce([userMessage("u-latest", "continue", 1000), assistant]);
    const rows = projection.getSnapshot().rows.window;
    const userRow = rows.find((row) => row.kind === "userInput");
    expect(userRow?.actions?.canEdit).toBe(true);
    expect(projection.isLatestEditableUserRow(userRow!.rowId)).toBe(true);
    expect(projection.getMessageIdForRow(userRow!.rowId)).toBe("u-latest");
    expect(projection.getTurnRewindAnchor(userRow!.rowId)).toBe("u-latest");
    expect(rows.some((row) => row.actions?.canRetry === true)).toBe(false);
  });

  it.each([true, false])(
    "cold first-token failure restores retryable=%s from the structured runtime error",
    (retryable) => {
      const failed = assistantMessage("a-failed-structured", "u-failed", "", 1001);
      const { projection } = reduce([
        userMessage("u-failed", "trigger failure", 1000),
        {
          ...failed,
          info: {
            ...failed.info,
            error: {
              name: "ProviderError",
              data: { message: "rate limited before first token", retryable },
            },
          },
        } satisfies MessageWithParts,
      ]);

      expect(projection.getSnapshot().control.lastError).toMatchObject({
        code: "ProviderError",
        message: "rate limited before first token",
        recoverable: retryable,
        source: "runtime",
      });
    },
  );

  it("cold first-token failure restores the same structured attribution as live TurnError", () => {
    const failed = assistantMessage("a-failed-attribution", "u-failed-attribution", "", 1001);
    const { events, projection } = reduce([
      userMessage("u-failed-attribution", "trigger network failure", 1000),
      {
        ...failed,
        info: {
          ...failed.info,
          error: {
            name: "AiSdkModelAdapterError",
            data: {
              message: "Provider stream failed",
              attribution: {
                source: "network",
                reason: "network_error",
                errorPhase: "stream",
                exceptionKind: "transport",
                providerId: "default-deepseek",
                modelId: "deepseek-v4-flash",
                providerKind: "anthropic",
                transport: "sse",
                statusCode: 503,
                retryable: true,
              },
            },
          },
        },
      } satisfies MessageWithParts,
    ]);

    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnError,
        payload: expect.objectContaining({
          error: expect.objectContaining({
            attribution: expect.objectContaining({
              source: "network",
              reason: "network_error",
              errorPhase: "stream",
              exceptionKind: "transport",
              transport: "sse",
            }),
          }),
        }),
      }),
    );
    expect(projection.getSnapshot().control.lastError).toMatchObject({
      source: "network",
      attribution: {
        source: "network",
        reason: "network_error",
        errorPhase: "stream",
        exceptionKind: "transport",
        providerId: "default-deepseek",
        modelId: "deepseek-v4-flash",
        providerKind: "anthropic",
        transport: "sse",
        statusCode: 503,
        retryable: true,
      },
    });
  });

  it("cold empty output-limit exhaustion restores only its error state", () => {
    const failed = assistantMessage("a-output-limit", "u-output-limit", "", 1001);
    const { events, projection } = reduce([
      userMessage("u-output-limit", "exhaust output continuation", 1000),
      {
        ...failed,
        info: {
          ...failed.info,
          error: {
            name: "model_output_limit_exceeded",
            data: {
              code: "model_output_limit_exceeded",
              message: "The model's response exceeded the output token maximum.",
              retryable: true,
              attribution: {
                source: "provider",
                reason: "model_output_limit_exceeded",
                providerErrorCode: "model_output_limit_exceeded",
              },
            },
          },
        },
      } satisfies MessageWithParts,
    ]);

    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnError,
        payload: expect.objectContaining({
          error: expect.objectContaining({
            type: "model_output_limit_exceeded",
            message: "The model's response exceeded the output token maximum.",
            retryable: true,
            attribution: expect.objectContaining({ source: "provider" }),
          }),
        }),
      }),
    );
    const snapshot = projection.getSnapshot();
    expect(snapshot.rows.window.some((row) => row.kind === "assistantText")).toBe(false);
    expect(snapshot.control.lastError).toMatchObject({
      code: "model_output_limit_exceeded",
      message: "The model's response exceeded the output token maximum.",
      recoverable: true,
      source: "provider",
    });
  });

  it.each([
    {
      name: "typed cancellation",
      error: {
        name: "AiSdkModelAdapterError",
        data: {
          code: ModelErrorCode.ModelRequestCancelled,
          message: "Model request was cancelled.",
          turnResult: "cancelled",
        },
      },
    },
    {
      name: "legacy canonical cancellation",
      error: {
        name: "AiSdkModelAdapterError",
        data: { message: "Model request was cancelled." },
      },
    },
    {
      name: "legacy protocol session stop",
      error: {
        name: "Error",
        data: { message: "PixCode Protocol session stopped" },
      },
    },
  ])("cold $name restores interrupted completion instead of TurnError", ({ error }) => {
    const cancelled = assistantMessage("a-cancelled", "u-cancelled", "partial", 1001);
    const { events, projection } = reduce([
      userMessage("u-cancelled", "stop this turn", 1000),
      {
        ...cancelled,
        info: { ...cancelled.info, error },
      } satisfies MessageWithParts,
    ]);

    expect(events.some((event) => event.type === SessionEventType.TurnError)).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnComplete,
        payload: expect.objectContaining({ resultType: "cancelled", historyRoundCount: 1 }),
      }),
    );
    expect(projection.getSnapshot().control).toMatchObject({
      phase: "completedInterrupted",
      lastError: null,
    });
    expect(projection.getSnapshot().rows.window).toContainEqual(
      expect.objectContaining({ kind: "turnHeader", state: "completedInterrupted" }),
    );
  });

  it("cold restores a stop after the final text as cancelled when the interrupt marker follows", () => {
    // Stop after the final text has been completely output: assistant is finish=stop, there is no error, and only the interrupt mark records the stop fact.
    const answer = assistantMessage("a-final", "u-final", "complete final answer", 1001);
    const runtimeMessage = { source: "interrupt_marker" };
    const { events, projection } = reduce([
      userMessage("u-final", "question", 1000),
      { ...answer, info: { ...answer.info, finish: "stop" } } satisfies MessageWithParts,
      syntheticUserMessage("m-interrupt", "[Request interrupted by user]", 1003, {
        metadata: { runtimeMessage, source: "interrupt_marker", visibility: "model-only" },
        semantics: {
          origin: "agent_runtime",
          kind: "system_reminder",
          source: "interrupt_marker",
          uiVisibility: "hidden",
          providerVisibility: "visible",
          transcriptVisibility: "hidden",
        },
        visibility: "model-only",
      }),
    ]);

    expect(events.some((event) => event.type === SessionEventType.TurnError)).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnComplete,
        payload: expect.objectContaining({ resultType: "cancelled" }),
      }),
    );
    expect(projection.getSnapshot().control.phase).toBe("completedInterrupted");
  });

  function streamRecoveryDiscardedMessage(id: string, parentId: string, created: number) {
    const discarded = assistantMessage(id, parentId, "partial output", created);
    return {
      ...discarded,
      info: {
        ...discarded.info,
        finish: STREAM_RECOVERY_DISCARDED_FINISH,
        error: {
          name: STREAM_RECOVERY_DISCARDED_ERROR_NAME,
          data: {
            message: "Partial assistant output was discarded before a streaming retry.",
            retryNumber: 1,
          },
        },
      },
    } satisfies MessageWithParts;
  }

  it("cold stream recovery discard followed by a recovered answer restores success, not TurnError", () => {
    const { events, projection } = reduce([
      userMessage("u-recover", "keep going", 1000),
      streamRecoveryDiscardedMessage("a-discarded", "u-recover", 1001),
      assistantMessage("a-recovered", "u-recover", "final answer", 1003),
    ]);

    expect(events.some((event) => event.type === SessionEventType.TurnError)).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnComplete,
        payload: expect.objectContaining({ resultType: "success", historyRoundCount: 2 }),
      }),
    );
    const control = projection.getSnapshot().control;
    expect(control.lastError).toBeNull();
    expect(control.phase).not.toBe("error");
    expect(projection.getSnapshot().rows.window).toContainEqual(
      expect.objectContaining({ kind: "assistantText", text: "final answer" }),
    );
  });

  it("cold stream recovery discard without a recovered answer restores interrupted completion", () => {
    const { events, projection } = reduce([
      userMessage("u-recover-lost", "keep going", 1000),
      streamRecoveryDiscardedMessage("a-discarded-last", "u-recover-lost", 1001),
    ]);

    expect(events.some((event) => event.type === SessionEventType.TurnError)).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: SessionEventType.TurnComplete,
        payload: expect.objectContaining({ resultType: "cancelled" }),
      }),
    );
    expect(projection.getSnapshot().control).toMatchObject({
      phase: "completedInterrupted",
      lastError: null,
    });
  });

  it("does not suppress a typed provider failure that reuses the cancellation message", () => {
    const failed = assistantMessage("a-failed-cancel-text", "u-failed-cancel-text", "", 1001);
    const { events, projection } = reduce([
      userMessage("u-failed-cancel-text", "trigger provider failure", 1000),
      {
        ...failed,
        info: {
          ...failed.info,
          error: {
            name: "AiSdkModelAdapterError",
            data: {
              code: ModelErrorCode.ModelRequestFailed,
              message: "Model request was cancelled.",
            },
          },
        },
      } satisfies MessageWithParts,
    ]);

    expect(events.some((event) => event.type === SessionEventType.TurnError)).toBe(true);
    expect(projection.getSnapshot().control).toMatchObject({
      phase: "error",
      lastError: {
        code: "AiSdkModelAdapterError",
        message: "Model request was cancelled.",
      },
    });
  });

  it("live/cold goal use persisted canonical intent text instead of visible command text", () => {
    const goalInput = userMessage("u-goal", "/GoAl replace X", 1000);
    goalInput.info.anchor = { sourceCommandId: "command-goal" };
    goalInput.info.metadata = {
      conversationInputIntent: {
        sourceCommandId: "command-goal",
        queueItemId: "queue_command-goal",
        clientId: "desktop-goal",
        kind: "sendGoalCommand",
        text: "X",
        attachments: [],
        delivery: { requested: "startNow", admitted: "startNow" },
        order: { admissionSeq: 3 },
        steer: { state: "notRequested" },
        dispatch: { state: "drained" },
        admittedAt: 999,
      },
    };
    const { projection: cold } = reduce([
      goalInput,
      assistantMessage("a-goal", "u-goal", "working on it", 1001),
    ]);
    const row = cold.getSnapshot().rows.window.find((candidate) => candidate.kind === "userInput");
    const envelope = {
      type: "sendGoalCommand",
      payload: { text: "X", displayText: "/GoAl replace X" },
      sessionId: "s1",
      commandId: "command-goal",
      clientId: "desktop-goal",
      baseRevision: 0,
      __v4Admission: {
        admissionSeq: 3,
        admittedAt: 999,
        queueItemId: "queue_command-goal",
      },
    } as unknown as CommandEnvelope;
    const liveIntent = inputIntentMetadata(envelope, {
      requestedDelivery: "startNow",
      text: "X",
    });
    const live = new ProductProjection("s1", "epoch-live");
    live.applyEvent({
      id: "live-goal" as never,
      sessionId: "s1" as never,
      turnId: "runtime-goal" as never,
      type: SessionEventType.TurnStarted,
      timestamp: new Date(1000),
      traceId: "live-goal-trace" as never,
      sequenceNumber: 1,
      payload: {
        turnNumber: 1,
        input: "/GoAl replace X",
        messageId: "u-goal",
        inputId: "command-goal",
        intent: liveIntent,
      },
    });

    expect(row).toMatchObject({
      entityId: "u-goal",
      productTurnId: "u-goal",
      sourceCommandId: "command-goal",
      actions: { canEdit: true },
    });
    const coldTarget = cold.resolveEditTargetByEntityId("u-goal");
    const liveTarget = live.resolveEditTargetByEntityId("u-goal");
    expect(liveTarget).toEqual(coldTarget);
    expect(liveTarget).toMatchObject({
      coveredByStableCompact: false,
      entityId: "u-goal",
      productTurnId: "u-goal",
      transcriptMessageId: "u-goal",
      intent: {
        clientId: "desktop-goal",
        kind: "sendGoalCommand",
        sourceCommandId: "command-goal",
        text: "X",
      },
    });
  });

  it("cold hydration preserves the canonical sending session source without parsing message text", () => {
    const input = userMessage("u-session-source", "ordinary body without a source hint", 1000);
    const source = { kind: "session", sessionId: "source-session", title: "source session" } as const;
    input.info.metadata = {
      conversationInputIntent: {
        sourceCommandId: "command-session-source",
        queueItemId: "queue-session-source",
        clientId: "host-caller",
        kind: "sendText",
        text: input.parts[0]!.type === "text" ? input.parts[0]!.text : "",
        attachments: [],
        delivery: { requested: "queue", admitted: "startNow" },
        order: { admissionSeq: 1 },
        steer: { state: "notRequested" },
        dispatch: { state: "drained" },
        admittedAt: 999,
        source,
      },
    };
    const { projection } = reduce([
      input,
      assistantMessage("a-session-source", "u-session-source", "received", 1001),
    ]);
    expect(projection.getSnapshot().rows.window).toContainEqual(
      expect.objectContaining({ kind: "userInput", text: "ordinary body without a source hint", source }),
    );
  });

  it("cold hydration projects persisted highspeed metadata onto the user input row", () => {
    const input = userMessage("u-highspeed", "accelerated prompt", 1000);
    input.info.metadata = {
      conversationInputIntent: {
        sourceCommandId: "command-highspeed",
        queueItemId: "queue-highspeed",
        clientId: "desktop-highspeed",
        kind: "sendText",
        text: "accelerated prompt",
        attachments: [],
        delivery: { requested: "startNow", admitted: "startNow" },
        order: { admissionSeq: 5 },
        steer: { state: "notRequested" },
        dispatch: { state: "drained" },
        admittedAt: 1000,
        highspeed: {
          schemaVersion: 1,
          ownerKey: `v1:${"a".repeat(64)}`,
          cardId: "hsc-persisted",
          taskId: "s1",
          provider: "zai",
          model: "glm-5",
          issuedAt: 900,
          expiresAt: 1900,
          regularTps: 73,
          outputTokens: 120_000,
          durationMs: 881_000,
          savedDurationMs: 762_836,
          // CR-02: fallbackAt is the authoritative metadata field, cold hydration must be restored unchanged.
          fallbackAt: 1500,
        },
      },
    };

    const { projection } = reduce([
      input,
      assistantMessage("a-highspeed", "u-highspeed", "accelerated answer", 1001),
    ]);

    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "userInput"),
    ).toMatchObject({
      sourceCommandId: "command-highspeed",
      highspeed: {
        schemaVersion: 1,
        ownerKey: `v1:${"a".repeat(64)}`,
        cardId: "hsc-persisted",
        taskId: "s1",
        provider: "zai",
        model: "glm-5",
        issuedAt: 900,
        expiresAt: 1900,
        regularTps: 73,
        outputTokens: 120_000,
        durationMs: 881_000,
        savedDurationMs: 762_836,
        fallbackAt: 1500,
      },
    });

    const turnId = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "turnHeader")?.turnId;
    projection.applyEvent({
      id: "highspeed-metrics-update" as never,
      sessionId: "s1" as never,
      turnId,
      type: SessionEventType.HighspeedMetricsUpdated,
      timestamp: new Date(2000),
      traceId: "trace-highspeed" as never,
      sequenceNumber: 99,
      payload: {
        entityId: "u-highspeed",
        highspeed: {
          schemaVersion: 1,
          cardId: "hsc-persisted",
          taskId: "s1",
          provider: "zai",
          model: "glm-5",
          issuedAt: 900,
          expiresAt: 1900,
          regularTps: 73,
          outputTokens: 130_000,
          durationMs: 900_000,
          savedDurationMs: 880_822,
        },
      },
    });
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "userInput"),
    ).toMatchObject({
      // CR-02: The final state indicator update is a field-level merge, and the payload without fallbackAt must not clear the persisted fallbackAt.
      highspeed: { outputTokens: 130_000, savedDurationMs: 880_822, fallbackAt: 1500 },
    });
  });

  it("cold retry intent preserves original cause provenance", () => {
    const retried = userMessage("u-retry", "original text", 1000);
    retried.info.metadata = {
      conversationInputIntent: {
        sourceCommandId: "command-retry",
        queueItemId: "queue-retry",
        clientId: "desktop-new",
        kind: "sendText",
        text: "original text",
        attachments: [],
        delivery: { requested: "guide", admitted: "queue" },
        order: { admissionSeq: 4 },
        steer: {
          state: "fellBack",
          reasonCode: "guide.attachmentsUnsupported",
        },
        dispatch: { state: "drained" },
        admittedAt: 1000,
        provenance: {
          sourceCommandId: "command-original",
          queueItemId: "queue-original",
          clientId: "desktop-original",
        },
      },
    };
    const { projection } = reduce([
      retried,
      assistantMessage("a-retry", "u-retry", "answer", 1001),
    ]);

    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "userInput"),
    ).toMatchObject({
      sourceCommandId: "command-retry",
      rootSourceCommandId: "command-original",
    });
    expect(projection.resolveEditTargetByEntityId("u-retry")).toMatchObject({
      intent: {
        sourceCommandId: "command-retry",
        provenance: {
          sourceCommandId: "command-original",
          queueItemId: "queue-original",
          clientId: "desktop-original",
        },
      },
    });
  });

  it("cold compact boundary marks only its stable message coverage in the edit target", () => {
    const compactHost = assistantMessageWithParts(
      "a-compact",
      "u-compact",
      [
        {
          id: "compact-boundary-part" as never,
          sessionID: "s1" as never,
          messageID: "a-compact" as never,
          type: "compaction",
          auto: false,
          operationId: "compact-operation",
          timelineStatus: CompactTimelineStatus.Completed,
          tail_start_id: "u-compact" as never,
        },
      ],
      1001,
    );
    const { projection } = reduce([userMessage("u-compact", "covered input", 1000), compactHost]);
    const row = projection
      .getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "userInput");

    expect(projection.resolveEditTarget(row!.rowId)).toMatchObject({
      transcriptMessageId: "u-compact",
      coveredByStableCompact: true,
    });
  });

  it("cold compact prefers the durable coverage boundary over an earlier timeline part", () => {
    const compactHost = assistantMessageWithParts(
      "a-compact-durable",
      "u-compact-durable",
      [
        {
          id: "compact-timeline-first" as never,
          sessionID: "s1" as never,
          messageID: "a-compact-durable" as never,
          type: "timeline",
          timelineType: "context_compaction",
          display: "separator",
          status: CompactTimelineStatus.Completed,
          operationId: "compact-operation-durable",
          trigger: CompactTrigger.Manual,
        },
        {
          id: "compact-durable-second" as never,
          sessionID: "s1" as never,
          messageID: "a-compact-durable" as never,
          type: "compaction",
          auto: false,
          operationId: "compact-operation-durable",
          tail_start_id: "u-compact-durable" as never,
        },
      ],
      1001,
    );

    const { events } = reduce([
      userMessage("u-compact-durable", "covered input", 1000),
      compactHost,
    ]);
    const completed = events.find((event) => event.type === SessionEventType.CompactCompleted);

    expect(completed?.payload).toMatchObject({
      operationId: "compact-operation-durable",
      tailStartMessageId: "u-compact-durable",
    });
  });

  it("The edit/retry action of live/cold is equivalent to the command target line by line.", () => {
    const messages = [
      userMessage("u-live-cold", "question", 1000),
      assistantMessage("a-live-cold", "u-live-cold", "answer", 1001),
    ];
    const cold = reduce(messages).projection;
    const live = new ProductProjection("s1", "epoch");
    const liveEvents = [
      {
        type: SessionEventType.SessionCreated,
        payload: { mode: "default", contextWindow: 200_000 },
      },
      {
        type: SessionEventType.TurnStarted,
        payload: { turnNumber: 1, input: "question", messageId: "u-live-cold" },
        turnId: "hydrate-turn-1",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: "a-live-cold",
        },
        turnId: "hydrate-turn-1",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: { kind: "text_delta", delta: "answer", done: false },
        turnId: "hydrate-turn-1",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: { kind: "text_end", delta: "", done: false },
        turnId: "hydrate-turn-1",
      },
      {
        type: SessionEventType.TurnComplete,
        payload: {
          response: "answer",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        turnId: "hydrate-turn-1",
      },
    ].map(
      (event, index) =>
        ({
          id: `live-${index + 1}`,
          sessionId: "s1",
          timestamp: new Date(1000 + index),
          traceId: "live-trace",
          sequenceNumber: index + 1,
          ...event,
        }) as unknown as SessionEvent,
    );
    for (const event of liveEvents) live.applyEvent(event);

    const coldEntityResolver = cold.resolveEditTargetByEntityId;
    const liveEntityResolver = live.resolveEditTargetByEntityId;

    const commandFacts = (
      projection: ProductProjection,
      resolveByEntityId: (entityId: string) => unknown,
    ) =>
      projection
        .getSnapshot()
        .rows.window.filter((row) => row.kind === "userInput" || row.kind === "assistantText")
        .map((row) => {
          const entityId = projection.getEntityIdForRow(row.rowId);
          return {
            actions: row.actions,
            entityId,
            kind: row.kind,
            messageId: projection.getMessageIdForRow(row.rowId),
            rewindAnchor: projection.getTurnRewindAnchor(row.rowId),
            target: entityId ? resolveByEntityId.call(projection, entityId) : null,
            text: row.text,
          };
        });

    expect(commandFacts(cold, coldEntityResolver)).toEqual(commandFacts(live, liveEntityResolver));
    expect(commandFacts(cold, coldEntityResolver)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityId: "u-live-cold",
          target: {
            coveredByStableCompact: false,
            entityId: "u-live-cold",
            intent: { kind: "sendText", text: "question" },
            productTurnId: "u-live-cold",
            transcriptMessageId: "u-live-cold",
          },
        }),
      ]),
    );
    for (const row of cold.getSnapshot().rows.window) {
      if (row.actions?.canEdit) {
        expect(cold.getMessageIdForRow(row.rowId)).not.toBeNull();
        expect(cold.getTurnRewindAnchor(row.rowId)).not.toBeNull();
      }
      if (row.actions?.canRetry) expect(cold.getMessageIdForRow(row.rowId)).not.toBeNull();
    }
  });

  it("Cold recovery uses the same round of historical message span to synthesize turnHeader activeMs", () => {
    const messages = [
      userMessage("u1", "investigate a slow task", 1000),
      assistantMessage("a1", "u1", "read the file first", 1200, 3400),
      assistantMessage("a2", "u1", "run the command next", 5000, 61_000),
    ];
    const { events, projection } = reduce(messages);

    const turnComplete = events.find((event) => event.type === SessionEventType.TurnComplete);
    expect(turnComplete?.payload).toMatchObject({ duration: 60_000 });
    const turnHeader = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "turnHeader");
    expect(turnHeader).toMatchObject({
      activeMs: 60_000,
      state: "completedSuccess",
    });
  });

  it("assistant line carries assistantMessageId → fork-of-fork parsable", () => {
    const messages = [userMessage("u1", "hi", 1000), assistantMessage("a1", "u1", "yo", 1001)];
    const { projection } = reduce(messages);
    const assistantRow = projection
      .getSnapshot()
      .rows.window.find((r) => r.kind === "assistantText");
    // messageId is the assistant message id when the side table is synthesized.
    expect(projection.getMessageIdForRow(assistantRow!.rowId)).toBe("a1");
  });

  it("eventsCoverTranscript: The event log is missing user turn → false (synthesis should be used instead)", () => {
    const messages = [userMessage("u1", "a", 1000), assistantMessage("a1", "u1", "b", 1001)];
    // Empty event log vs has 1 user message → not overwritten.
    expect(eventsCoverTranscript([], messages)).toBe(false);
    // Synthesized event → override.
    const { events } = reduce(messages);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
  });

  it("Model-only wake-up (goal continuation) opens an independent model-only wheel without visible bubbles (S11/BG-wake-cold)", () => {
    // 16-plan P2 semantic change (2026-07-08): synthetic user triggered by wake/continuation
    // Open the model-only round in line with live (the old cold path merges the subsequent assistant into the previous round - the pre-trial F2 bifurcation).
    const messages = [
      userMessage("u1", "a", 1000),
      assistantMessage("a1", "u1", "b", 1002),
      syntheticUserMessage("u_goal", "continue goal", 2000, {
        metadata: { source: "goal-continuation", visibility: "model-only" },
        source: "goal-continuation",
        visibility: "model-only",
      }),
      assistantMessage("a2", "u_goal", "continuation output", 2001),
    ];
    const { events, projection } = reduce(messages);

    const turnStarts = events.filter((event) => event.type === SessionEventType.TurnStarted);
    expect(turnStarts).toHaveLength(2);
    expect(turnStarts[1]?.payload).toMatchObject({
      inputVisibility: "model-only",
      inputSource: "goal-continuation",
      messageId: "u_goal",
    });
    expect(eventsCoverTranscript(events, messages)).toBe(true);
    const rows = projection.getSnapshot().rows.window;
    // There is no visible user bubble in the wake-up wheel; both assistant wheels have content and each belongs to its own wheel.
    const userRows = rows.filter((row) => row.kind === "userInput");
    expect(userRows).toHaveLength(1);
    expect(userRows[0]?.kind === "userInput" ? userRows[0].text : "").toBe("a");
    const assistantRows = rows.filter((row) => row.kind === "assistantText");
    expect(assistantRows.map((row) => row.turnId)).toEqual(["u1", "u_goal"]);
    expect(rows.filter((row) => row.kind === "turnHeader")).toHaveLength(2);
  });

  it("H17 cold: After cutting the model, the controlOnly goal query and continuation maintain independent execution semantics", () => {
    const previousUser = userMessageWithModel("u-before-goal", "previous turn", 1000, {
      providerId: "p1",
      modelId: "m1",
    });
    const previousAssistant = assistantMessage("a-before-goal", "u-before-goal", "done", 1001);
    previousAssistant.info.providerId = "p1" as never;
    previousAssistant.info.modelId = "m1" as never;

    const goalInput = userMessageWithModel("u-goal", "/Goal build a bidding system", 2000, {
      providerId: "p2",
      modelId: "m2",
    });
    goalInput.info.metadata = { executionKind: "controlOnly" };
    const continuation = syntheticUserMessage("u-goal-continuation", "continue the goal", 2001, {
      metadata: { source: "goal-continuation", visibility: "model-only" },
      source: "goal-continuation",
      visibility: "model-only",
    });
    continuation.info.modelSelection = { providerId: "p2" as never, modelId: "m2" as never };
    const continuationAssistant = assistantMessage(
      "a-goal-continuation",
      "u-goal-continuation",
      "in progress",
      2002,
    );
    continuationAssistant.info.providerId = "p2" as never;
    continuationAssistant.info.modelId = "m2" as never;

    const messages = [
      previousUser,
      previousAssistant,
      goalInput,
      continuation,
      continuationAssistant,
    ];
    const events = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
    const goalStart = events.find(
      (event) =>
        event.type === SessionEventType.TurnStarted &&
        (event.payload as { messageId?: string }).messageId === "u-goal",
    );
    expect(goalStart?.payload).toMatchObject({ executionKind: "controlOnly" });

    const projection = new ProductProjection("s1", "epoch");
    let activeMessageId: string | undefined;
    for (const event of events) {
      if (event.type === SessionEventType.TurnStarted) {
        activeMessageId = (event.payload as { messageId?: string }).messageId;
      }
      projection.applyEvent(event);
      if (event.type === SessionEventType.TurnComplete && activeMessageId === "u-goal") {
        expect(projection.getSnapshot().control).toMatchObject({
          phase: "completedSuccess",
          activeWorks: [],
        });
      }
    }

    const rows = projection.getSnapshot().rows.window;
    const headers = rows.filter((row) => row.kind === "turnHeader");
    expect(headers.find((row) => row.turnId === "u-goal")).toMatchObject({
      executionKind: "controlOnly",
      state: "completedSuccess",
    });
    expect(headers.find((row) => row.turnId === "u-goal")).not.toHaveProperty("activeMs");
    expect(headers.find((row) => row.turnId === "u-goal-continuation")).toMatchObject({
      executionKind: "agent",
      state: "completedSuccess",
    });
    expect(
      rows.filter((row) => row.kind === "timelineMarker" && row.marker.type === "modelChange"),
    ).toHaveLength(1);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
  });

  it("cold hydration strips the withdrawn refined names from a persisted CreateWorkflow display", () => {
    // docs/dynamic-workflow/presentation.md: The display of the old part still contains
    // `refinedName` / `refinedLabel`, and the rendering side verifies each frame according to strict schema. Three carrying display
    // The events must all get the same copy after stripping, otherwise the whole frame of the old session will be rejected when subscribing.
    const plainGraph = {
      steps: [{ id: "ask#1", kind: "ask", label: "planner", lane: "actor#1", phase: "phase#1" }],
      lanes: [{ id: "actor#1", name: "planner" }],
      participants: [
        { id: "phase#1:actor#1", phase: "phase#1", lane: "actor#1", steps: ["ask#1"] },
      ],
      handoffs: [],
      phases: [{ id: "phase#1", name: "plan" }],
    };
    const refinedGraph = {
      ...plainGraph,
      steps: [{ ...plainGraph.steps[0], refinedLabel: "draft the plan" }],
      lanes: [{ ...plainGraph.lanes[0], refinedName: "Planner" }],
      phases: [{ ...plainGraph.phases[0], refinedName: "Planning" }],
    };
    const displayOf = (causalityGraph: unknown) => ({
      kind: "create_workflow",
      ok: true,
      errorCount: 0,
      diagnostics: [],
      causalityGraph,
    });
    const messages = [
      userMessage("u1", "run the workflow", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool-create-workflow" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-create-workflow",
            tool: "CreateWorkflow",
            state: {
              status: "completed",
              input: { script: "phase('plan'); return await agent('planner').ask('plan');" },
              output: "started",
              title: "CreateWorkflow",
              metadata: { schemaVersion: 1, display: displayOf(refinedGraph) },
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];

    const { events } = reduce(messages);
    const displays = events
      .filter(
        (event) =>
          event.type === SessionEventType.ToolCallScheduled ||
          event.type === SessionEventType.ToolCallStarted ||
          event.type === SessionEventType.ToolCallResult,
      )
      .map((event) => {
        const payload = event.payload as { display?: unknown; result?: { display?: unknown } };
        return payload.display ?? payload.result?.display;
      });
    expect(displays).toHaveLength(3);
    for (const display of displays) expect(display).toEqual(displayOf(plainGraph));
  });

  it("cold hydration strips providerStop from a persisted GetWorkflowRun display", () => {
    // docs/dynamic-workflow/launch.md "Their cards": The display of the old part still has tool output
    // That `error.providerStop`, and the rendering side verifies each frame according to the image schema. three carry display
    // All events must get the same stripped copy, otherwise the entire frame will be rejected as soon as the session is subscribed.
    const plainDisplay = {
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
    };
    const persistedDisplay = {
      ...plainDisplay,
      error: {
        ...plainDisplay.error,
        providerStop: { kind: "quota", reason: "rate_limited", providerCode: "1308" },
      },
    };
    const messages = [
      userMessage("u1", "how is the run doing", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool-get-workflow-run" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-get-workflow-run",
            tool: "GetWorkflowRun",
            state: {
              status: "completed",
              input: { run_id: "dwfrun_stopped" },
              output: "stopped",
              title: "GetWorkflowRun",
              metadata: { schemaVersion: 1, display: persistedDisplay },
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];

    const { events } = reduce(messages);
    const displays = events
      .filter(
        (event) =>
          event.type === SessionEventType.ToolCallScheduled ||
          event.type === SessionEventType.ToolCallStarted ||
          event.type === SessionEventType.ToolCallResult,
      )
      .map((event) => {
        const payload = event.payload as { display?: unknown; result?: { display?: unknown } };
        return payload.display ?? payload.result?.display;
      });
    expect(displays).toHaveLength(3);
    for (const display of displays) {
      expect(display).toEqual(plainDisplay);
      // Every frame that comes out of hydration must pass the ruler on the rendering side.
      const mirrored = toolCallGetWorkflowRunDisplaySchema.strict().safeParse(display);
      expect(mirrored.success ? [] : mirrored.error.issues).toEqual([]);
    }
  });

  it("BG26: cold hydration retains the original background notification text and restores the Agent failure final state", () => {
    const toolCallId = "call-agent-rate-limit";
    const error = "Requests are too frequent. Request id: bg26-cold";
    const result = `Agent general-purpose task \"analyze the World Cup\" failed. ${error}`;
    const launchOutput = [
      "Async agent launched successfully.",
      "agentId: agent-bg26 (internal ID - do not mention to user.)",
      "The agent is working in the background.",
    ].join("\n");
    const messages = [
      userMessage("u1", "launch agent", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool-agent-bg26" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: toolCallId,
            tool: "Agent",
            state: {
              status: "completed",
              input: {
                description: "analyze the World Cup",
                run_in_background: true,
                subagent_type: "general-purpose",
              },
              output: launchOutput,
              title: "Agent analyze the World Cup",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
      syntheticUserMessage(
        "u-agent-notification",
        [
          "<task-notification>",
          `<tool-use-id>${toolCallId}</tool-use-id>`,
          "<status>failed</status>",
          `<result>${result}</result>`,
          `<error>${error}</error>`,
          "</task-notification>",
        ].join("\n"),
        2000,
        {
          metadata: { source: "background_task", visibility: "model-only" },
          source: "background_task",
          visibility: "model-only",
        },
      ),
      assistantMessage("a2", "u-agent-notification", "parent session handled the failure", 2001),
    ];

    const { events, projection } = reduce(messages);
    const notificationStart = events
      .filter((event) => event.type === SessionEventType.TurnStarted)
      .find(
        (event) => (event.payload as { messageId?: string }).messageId === "u-agent-notification",
      );
    expect(notificationStart?.payload).toMatchObject({
      inputVisibility: "model-only",
      inputSource: "background_task",
      input: expect.stringContaining(`<tool-use-id>${toolCallId}</tool-use-id>`),
    });
    expect(
      projection.getSnapshot().rows.window.filter((row) => row.kind === "userInput"),
    ).toHaveLength(1);
    expect(
      projection
        .getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      error: {
        code: "fault.runtime.backgroundTaskFailed",
        message: error,
      },
      output: { text: result },
      status: "error",
    });
    expect(
      projection
        .getSnapshot()
        .rows.window.find((row) => row.kind === "subagent" && row.parentToolCallId === toolCallId),
    ).toMatchObject({
      childSessionId: "sess_subagent_agent-bg26",
    });
  });

  it("BG26: The reason why cold hydration failed to restore the structure from the originMeta of the notification message metadata", () => {
    const toolCallId = "call-agent-rate-limit";
    const error = "Requests are too frequent. Request id: bg26-cold";
    const summary = `Agent "analyze the World Cup" failed: ${error}`;
    const messages = [
      userMessage("u1", "launch agent", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool-agent-bg26" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: toolCallId,
            tool: "Agent",
            state: {
              status: "completed",
              input: { description: "analyze the World Cup", run_in_background: true },
              output: "Async agent launched successfully.",
              title: "Agent analyze the World Cup",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
      syntheticUserMessage(
        "u-agent-notification",
        [
          "<task-notification>",
          "<task-id>agent-bg26</task-id>",
          `<tool-use-id>${toolCallId}</tool-use-id>`,
          "<status>failed</status>",
          `<summary>${summary}</summary>`,
          "</task-notification>",
        ].join("\n"),
        2000,
        {
          metadata: {
            source: "background_task",
            visibility: "model-only",
            originMeta: {
              backgroundSource: "subagent",
              workId: "agent-bg26",
              title: "analyze the World Cup",
              subagentResult: { status: "failed", error },
            },
          },
          source: "background_task",
          visibility: "model-only",
        },
      ),
      assistantMessage("a2", "u-agent-notification", "parent session handled the failure", 2001),
    ];

    const { projection } = reduce(messages);
    expect(
      projection
        .getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId),
    ).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: error },
      output: { text: summary },
      status: "error",
    });
  });

  it("BG26: cold hydration restores merge notifications in blocks, and the failed task does not read the results of the next notification", () => {
    const failedSummary = 'Agent "A" failed: Permission denied';
    const agentTool = (callID: string) => ({
      id: `a1-${callID}` as never,
      sessionID: "s1" as never,
      messageID: "a1" as never,
      type: "tool" as const,
      callID,
      tool: "Agent",
      state: {
        status: "completed" as const,
        input: { description: callID, run_in_background: true },
        output: "Async agent launched successfully.",
        title: `Agent ${callID}`,
        metadata: {},
        time: { start: 1001, end: 1002 },
      },
    });
    const messages = [
      userMessage("u1", "launch agents", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [agentTool("call-agent-a"), agentTool("call-agent-b")],
        1001,
      ),
      syntheticUserMessage(
        "u-merged-notification",
        [
          [
            "<task-notification>",
            "<tool-use-id>call-agent-a</tool-use-id>",
            "<status>failed</status>",
            `<summary>${failedSummary}</summary>`,
            "</task-notification>",
          ].join("\n"),
          [
            "<task-notification>",
            "<tool-use-id>call-agent-b</tool-use-id>",
            "<status>completed</status>",
            '<summary>Agent "B" finished</summary>',
            "<result>Tests passed</result>",
            "</task-notification>",
          ].join("\n"),
        ].join("\n\n"),
        2000,
        {
          metadata: {
            source: "background_task",
            visibility: "model-only",
            originMeta: { backgroundSource: "subagent", workId: "agent-a", title: "A · B" },
          },
          source: "background_task",
          visibility: "model-only",
        },
      ),
      assistantMessage("a2", "u-merged-notification", "parent session handled it", 2001),
    ];

    const rows = reduce(messages).projection.getSnapshot().rows.window;
    const toolRow = (toolCallId: string) =>
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId);
    expect(toolRow("call-agent-a")).toMatchObject({
      error: { code: "fault.runtime.backgroundTaskFailed", message: failedSummary },
      output: { text: failedSummary },
      status: "error",
    });
    expect(toolRow("call-agent-b")).toMatchObject({
      output: { text: "Tests passed" },
      status: "success",
    });
  });

  it("The inheritance history of selection side chat only goes into the provider context, and the cold recovery timeline starts from the new issue.", () => {
    const inheritedUser = userMessage("u_selection_parent", "parent task question", 1000);
    const inheritedAssistant = assistantMessage(
      "a_selection_parent",
      inheritedUser.info.id,
      "parent task answer",
      1001,
    );
    const hideInheritedMessage = (message: MessageWithParts): MessageWithParts => ({
      ...message,
      info: {
        ...message.info,
        visibility: "model-only",
        semantics: {
          kind: "system_reminder",
          origin: "migration",
          providerVisibility: "visible",
          transcriptVisibility: "hidden",
          uiVisibility: "hidden",
        },
      },
    });
    const boundary = syntheticUserMessage("u_selection_boundary", "side chat boundary", 1002, {
      source: "selection_side_chat",
      visibility: "model-only",
      semantics: {
        kind: "system_reminder",
        origin: "system",
        providerVisibility: "visible",
        source: "selection_side_chat",
        transcriptVisibility: "hidden",
        uiVisibility: "hidden",
      },
    });
    const sideUser = userMessage("u_selection_visible", "explain this snippet", 2000);
    const sideAssistant = assistantMessage(
      "a_selection_visible",
      sideUser.info.id,
      "this is the side-screen answer",
      2001,
    );
    const messages = [
      hideInheritedMessage(inheritedUser),
      hideInheritedMessage(inheritedAssistant),
      boundary,
      sideUser,
      sideAssistant,
    ];

    const { events, projection } = reduce(messages);
    const snapshot = projection.getSnapshot();
    const visibleTexts = snapshot.rows.window
      .filter((row) => row.kind === "userInput" || row.kind === "assistantText")
      .map((row) => row.text);

    expect(eventsCoverTranscript(events, messages)).toBe(true);
    expect(visibleTexts).toEqual(["explain this snippet", "this is the side-screen answer"]);
    expect(JSON.stringify(snapshot.rows.window)).not.toContain("parent task");
    expect(snapshot.rows.totalCount).toBe(snapshot.rows.window.length);
  });

  it("The live/cold identity of subagent_message idle carrier is exactly the same as that of fork target.", () => {
    const carrierId = "u-subagent-message-idle";
    const assistantId = "a-subagent-message-idle";
    const carrier = syntheticUserMessage(carrierId, "internal coordinator response", 1000, {
      metadata: { source: "subagent_message", visibility: "model-only" },
      source: "subagent_message",
      visibility: "model-only",
    });
    const cold = reduce([
      carrier,
      assistantMessage(assistantId, carrierId, "subagent follow-up", 1001),
    ]).projection;
    const live = new ProductProjection("s1", "epoch-live-subagent-message");
    const liveEvents = [
      {
        type: SessionEventType.SessionCreated,
        payload: { mode: "default", contextWindow: 200_000 },
      },
      {
        type: SessionEventType.TurnStarted,
        payload: {
          turnNumber: 1,
          input: "",
          inputVisibility: "model-only",
          inputSource: "subagent_message",
          messageId: carrierId,
        },
        turnId: "runtime-subagent-message-turn",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: assistantId,
        },
        turnId: "runtime-subagent-message-turn",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: { kind: "text_delta", delta: "subagent follow-up", done: false },
        turnId: "runtime-subagent-message-turn",
      },
      {
        type: SessionEventType.ModelStreaming,
        payload: { kind: "text_end", delta: "", done: false },
        turnId: "runtime-subagent-message-turn",
      },
      {
        type: SessionEventType.TurnComplete,
        payload: {
          response: "subagent follow-up",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 1,
          resultType: "success",
        },
        turnId: "runtime-subagent-message-turn",
      },
    ].map(
      (event, index) =>
        ({
          id: `live-subagent-message-${index + 1}`,
          sessionId: "s1",
          timestamp: new Date(1000 + index),
          traceId: "live-subagent-message-trace",
          sequenceNumber: index + 1,
          ...event,
        }) as unknown as SessionEvent,
    );
    for (const event of liveEvents) live.applyEvent(event);

    const identity = (projection: ProductProjection) => {
      const row = projection
        .getSnapshot()
        .rows.window.find((candidate) => candidate.kind === "assistantText");
      expect(row).toBeDefined();
      if (!row) return null;
      const entityId = projection.getEntityIdForRow(row.rowId);
      expect(entityId).toBeTruthy();
      const target = projection.resolveRowActionTarget(
        { rowId: row.rowId, entityId: entityId! },
        "forkAssistant",
      );
      return {
        actionTarget:
          target.ok && target.action === "forkAssistant"
            ? {
                entityId: target.row.entityId,
                messageId: target.messageId,
                productTurnId: target.row.productTurnId,
              }
            : target,
        actions: row.actions,
        entityId,
        messageId: projection.getMessageIdForRow(row.rowId),
        productTurnId: row.productTurnId,
        turnId: row.turnId,
      };
    };

    expect(identity(cold)).toEqual(identity(live));
    expect(identity(cold)).toMatchObject({
      actionTarget: {
        entityId: assistantId,
        messageId: assistantId,
        productTurnId: carrierId,
      },
      entityId: assistantId,
      messageId: assistantId,
      productTurnId: carrierId,
      turnId: carrierId,
    });
  });

  // In the new version, each notification is saved as a text part; in the old version, each notification is saved as a "\n\n" connected part. The round input for both cold recoveries is the same as for live.
  it.each([
    ["one part per notification", true],
    ["one joined part", false],
  ])("BG36: Multi-notification batch cold recovery only generates one background result turn (%s)", (_, split) => {
    const originMeta = {
      backgroundSource: "subagent" as const,
      title: "Inspect renderer state · Inspect service state",
      workId: "batch-agent-1",
    };
    const notifications = [
      "<task-notification><task-id>batch-agent-1</task-id><status>completed</status></task-notification>",
      "<task-notification><task-id>batch-agent-2</task-id><status>completed</status></task-notification>",
    ];
    const batchText = notifications.join("\n\n");
    const batch = syntheticUserMessage("wake-batch", split ? notifications[0]! : batchText, 2000, {
      metadata: { originMeta, source: "background_task", visibility: "model-only" },
      source: "background_task",
      visibility: "model-only",
    });
    if (split) {
      batch.parts.push({
        ...batch.parts[0]!,
        id: "wake-batch-t2" as never,
        text: notifications[1]!,
      });
    }
    const { events, projection } = reduce([
      batch,
      assistantMessage("a-wake-batch", "wake-batch", "processed batch", 2001),
    ]);
    const turnStarts = events.filter((event) => event.type === SessionEventType.TurnStarted);
    const rows = projection.getSnapshot().rows.window;

    expect(turnStarts).toHaveLength(1);
    expect(turnStarts[0]?.payload).toMatchObject({
      input: batchText,
      inputSource: "background_task",
      inputVisibility: "model-only",
      messageId: "wake-batch",
      originMeta,
    });
    expect(rows.filter((row) => row.kind === "userInput")).toHaveLength(0);
    const turnHeaders = rows.filter((row) => row.kind === "turnHeader");
    expect(turnHeaders).toHaveLength(1);
    expect(turnHeaders[0]).toMatchObject({
      origin: "backgroundResult",
      originMeta,
    });
    const assistantRows = rows.filter((row) => row.kind === "assistantText");
    expect(assistantRows).toHaveLength(1);
    expect(assistantRows[0]).toMatchObject({
      productTurnId: "wake-batch",
      turnId: "wake-batch",
    });
  });

  it("multiple background wakes each keep an independent stable productTurnId", () => {
    const background = (id: string, created: number) =>
      syntheticUserMessage(id, "background result", created, {
        metadata: { source: "background_task", visibility: "model-only" },
        source: "background_task",
        visibility: "model-only",
      });
    const { projection } = reduce([
      userMessage("u1", "start", 1000),
      assistantMessage("a1", "u1", "initial", 1001),
      background("wake-1", 2000),
      assistantMessage("a-wake-1", "wake-1", "wake answer 1", 2001),
      background("wake-2", 3000),
      assistantMessage("a-wake-2", "wake-2", "wake answer 2", 3001),
    ]);
    const rows = projection.getSnapshot().rows.window;
    const answers = rows.filter((row) => row.kind === "assistantText");

    expect(answers.map((row) => row.turnId)).toEqual(["u1", "wake-1", "wake-2"]);
    expect(new Set(answers.map((row) => row.productTurnId)).size).toBe(3);
    expect(rows.filter((row) => row.kind === "userInput")).toHaveLength(1);
    expect(answers.map((row) => row.actions?.canRetry === true)).toEqual([false, false, false]);
    expect(answers[2]!.actions?.canFork).toBe(true);

    const withNextRealUserTurn = reduce([
      userMessage("u1", "start", 1000),
      assistantMessage("a1", "u1", "initial", 1001),
      background("wake-1", 2000),
      assistantMessage("a-wake-1", "wake-1", "wake answer 1", 2001),
      background("wake-2", 3000),
      assistantMessage("a-wake-2", "wake-2", "wake answer 2", 3001),
      userMessage("u2", "continue", 4000),
      assistantMessage("a2", "u2", "latest real-user answer", 4001),
    ]).projection;
    const hydratedAnswers = withNextRealUserTurn
      .getSnapshot()
      .rows.window.filter((row) => row.kind === "assistantText");
    expect(hydratedAnswers.map((row) => row.actions?.canRetry === true)).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it("BG27/BG28: cold hydration only restores background result titles from structured metadata", () => {
    const background = syntheticUserMessage("wake-title", "background result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "bash",
          title: "pnpm typecheck",
          workId: "bash-typecheck",
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-title", "wake-title", "typecheck complete", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: {
        backgroundSource: "bash",
        title: "pnpm typecheck",
        workId: "bash-typecheck",
      },
    });
  });

  // The completion notification of dwf run goes through the same background pipeline, and backgroundSource is the third value "workflow".
  // The originMeta filter of cold recovery previously only allowed bash|subagent. Missing it will cause the background results of the workflow to rotate.
  // Silently degenerates into an untitled model-only message (the associated key workId of the tool card → details page is lost together).
  it("cold hydration restores the originMeta of workflow background results", () => {
    const background = syntheticUserMessage("wake-workflow", "workflow result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "review the diff",
          workId: "dwfrun-abc",
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-workflow", "wake-workflow", "workflow done", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: {
        backgroundSource: "workflow",
        title: "review the diff",
        workId: "dwfrun-abc",
      },
    });
  });

  // The manifest payload (workflowNotification) also needs to be restored after cooling: the reader previously only read back the three base fields.
  // The payload will be lost silently after cold recovery, and the manifest entry will be returned to the bare header row (the most hidden pitfall of this feature).
  it("cold hydration restores the manifest payload (terminal) of workflow originMeta", () => {
    const workflowNotification = {
      kind: "terminal",
      status: "completed",
      summary: "review the diff",
      result: "final artifact",
      resultForm: "prose",
      reports: { count: 3, shown: 1, preview: ["first step"] },
      durationMs: 4200,
    };
    const background = syntheticUserMessage("wake-workflow-meta", "workflow result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "review the diff",
          workId: "dwfrun-meta",
          workflowNotification,
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-meta", "wake-workflow-meta", "workflow done", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: { backgroundSource: "workflow", workId: "dwfrun-meta", workflowNotification },
    });
  });

  // The reminder that "the main agent is idle and the run still needs to be decided" goes to the same reader and is loaded on its own key `workflowBlocked`
  // (docs/dynamic-workflow/transcript-and-notifications.md "The payload"): The same line is still there after cold recovery.
  // Instead of returning the bare header row.
  it("cold hydration restores the reminder payload of workflow originMeta (workflowBlocked)", () => {
    const workflowBlocked = { questions: 2, holes: 1, sinceMs: 1_020_000 };
    const background = syntheticUserMessage("wake-workflow-blocked", "workflow reminder", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "review the diff",
          workId: "dwfrun-blocked",
          workflowBlocked,
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-blocked", "wake-workflow-blocked", "answered", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: { backgroundSource: "workflow", workId: "dwfrun-blocked", workflowBlocked },
    });
    expect(header).not.toHaveProperty("originMeta.workflowNotification");
  });

  // Reminders were briefly dropped as a kind of `workflowNotification` (one more member of the closed set would have caused older clients to reject the entire frame).
  // In this way, only the load will be lost during cold recovery: kind outside the closed set will never be sent online again.
  it("cold hydration does not send workflowNotification kind outside the closed set online", () => {
    const background = syntheticUserMessage("wake-workflow-legacy", "workflow reminder", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "review the diff",
          workId: "dwfrun-legacy",
          workflowNotification: { kind: "blocked", questions: 2, holes: 1, sinceMs: 1_020_000 },
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-legacy", "wake-workflow-legacy", "answered", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: { backgroundSource: "workflow", workId: "dwfrun-legacy" },
    });
    expect(header).not.toHaveProperty("originMeta.workflowNotification");
    expect(header).not.toHaveProperty("originMeta.workflowBlocked");
  });

  // Defensive reading: Malformed payloads (status is not included in the enumeration) only lose the payload and keep the three base fields, and never interrupt the entire cold recovery.
  it("cold hydration discards the malformed manifest payload but retains the three base fields", () => {
    const background = syntheticUserMessage("wake-workflow-bad", "workflow result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "review the diff",
          workId: "dwfrun-bad",
          // status is illegal (not in completed/failed/cancelled) → zod rejects → only the payload is lost.
          workflowNotification: { kind: "terminal", status: "running", summary: "x" },
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-bad", "wake-workflow-bad", "workflow done", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      origin: "backgroundResult",
      originMeta: { backgroundSource: "workflow", title: "review the diff", workId: "dwfrun-bad" },
    });
    // The payload is discarded and not carried into the projection.
    expect(
      (header as { originMeta?: { workflowNotification?: unknown } }).originMeta
        ?.workflowNotification,
    ).toBeUndefined();
  });

  // The chips payload of user-side products (docs/dynamic-workflow/authoring.md "How the user sees them") goes through the same reader.
  // The reader itself is a direct pass of `workflowNotificationMetaSchema.safeParse` and that zod **stripped** is not declared
  // key - so the symptom of "no artifacts added to the schema" is not an error, but the silent disappearance of chips after cold recovery.
  // This positive assertion is the nail in the hole.
  it("cold hydration restores artifacts and artifactsTruncated in the manifest payload", () => {
    const workflowNotification = {
      kind: "terminal",
      status: "completed",
      summary: "nightly audit",
      artifacts: [
        {
          id: "audit",
          kind: "file",
          title: "audit report",
          version: 2,
          contentType: "application/pdf",
        },
        { id: "perf", kind: "chart", version: 1 },
      ],
      artifactsTruncated: true,
    };
    const background = syntheticUserMessage("wake-workflow-art", "workflow result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "nightly audit",
          workId: "dwfrun-art",
          workflowNotification,
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-art", "wake-workflow-art", "workflow done", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    const restored = (header as { originMeta?: { workflowNotification?: Record<string, unknown> } })
      .originMeta?.workflowNotification;
    expect(restored?.artifacts).toEqual(workflowNotification.artifacts);
    expect(restored?.artifactsTruncated).toBe(true);
  });

  // Malformed product entries (unknown kind) cause the entire payload to be rejected by zod → only discard the payload and keep the three base fields. The transmitting side must therefore
  // Filter out unknown kind before construction instead of counting on the read-side to come to the rescue.
  it("cold hydration discards payloads with unknown artifact kind but retains three base fields", () => {
    const background = syntheticUserMessage("wake-workflow-art-bad", "workflow result", 2000, {
      metadata: {
        originMeta: {
          backgroundSource: "workflow",
          title: "nightly audit",
          workId: "dwfrun-art-bad",
          workflowNotification: {
            kind: "terminal",
            status: "completed",
            summary: "nightly audit",
            artifacts: [{ id: "future", kind: "hologram", version: 1 }],
          },
        },
        source: "background_task",
        visibility: "model-only",
      },
      source: "background_task",
      visibility: "model-only",
    });
    const { projection } = reduce([
      background,
      assistantMessage("a-wake-art-bad", "wake-workflow-art-bad", "workflow done", 2001),
    ]);

    const header = projection.getSnapshot().rows.window.find((row) => row.kind === "turnHeader");
    expect(header).toMatchObject({
      originMeta: {
        backgroundSource: "workflow",
        title: "nightly audit",
        workId: "dwfrun-art-bad",
      },
    });
    expect(
      (header as { originMeta?: { workflowNotification?: unknown } }).originMeta
        ?.workflowNotification,
    ).toBeUndefined();
  });

  it("legacy fork synthetic user is synthesized into fork timeline, not into userInput", () => {
    const forkMetadata = {
      forkContext: {
        kind: "session_fork",
        parentSessionId: "sess_parent",
        restoredFileCount: 0,
        targetMessageId: "msg_parent_assistant",
      },
      source: "fork",
      visibility: "user-visible",
    };
    const messages = [
      syntheticUserMessage(
        "u_fork",
        "This session was forked from a previous session message.",
        1000,
        {
          metadata: forkMetadata,
          source: "fork",
          visibility: "user-visible",
        },
      ),
    ];
    const { events, projection } = reduce(messages);

    expect(events.some((event) => event.type === SessionEventType.TurnStarted)).toBe(false);
    expect(events.some((event) => event.type === SessionEventType.SessionForked)).toBe(true);
    expect(eventsCoverTranscript([], messages)).toBe(false);
    const rows = projection.getSnapshot().rows.window;
    expect(rows.some((row) => row.kind === "userInput")).toBe(false);
    expect(rows).toContainEqual(
      expect.objectContaining({
        kind: "timelineMarker",
        marker: expect.objectContaining({
          parentSessionId: "sess_parent",
          type: "forkNotice",
        }),
      }),
    );
  });

  it("model-only fork raw notice does not repeat the synthesis of fork timeline", () => {
    const forkMetadata = {
      forkContext: {
        kind: "session_fork",
        parentSessionId: "sess_parent",
        restoredFileCount: 0,
        targetMessageId: "msg_parent_assistant",
      },
      source: "fork",
      visibility: "model-only",
    };
    const messages = [
      assistantMessageWithParts(
        "a_fork_timeline",
        "u1",
        [
          {
            id: "a_fork_timeline_part" as never,
            sessionID: "s1" as never,
            messageID: "a_fork_timeline" as never,
            type: "timeline",
            timelineType: "session_fork",
            display: "separator",
            status: "completed",
            parentSessionId: "sess_parent" as never,
            targetMessageId: "msg_parent_assistant" as never,
            restoredFileCount: 0,
          },
        ],
        1000,
      ),
      syntheticUserMessage(
        "u_fork_raw",
        "This session was forked from a previous session message.",
        1001,
        {
          metadata: forkMetadata,
          semantics: {
            kind: "fork_notice",
            origin: "agent_runtime",
            providerVisibility: "visible",
            source: "fork",
            transcriptVisibility: "hidden",
            uiVisibility: "hidden",
          },
          source: "fork",
          visibility: "model-only",
        },
      ),
    ];
    const { events, projection } = reduce(messages);

    expect(events.filter((event) => event.type === SessionEventType.TurnStarted)).toHaveLength(0);
    expect(events.filter((event) => event.type === SessionEventType.SessionForked)).toHaveLength(1);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) =>
            row.kind === "timelineMarker" &&
            (row.marker.type === "forkNotice" || row.marker.type === "forkCreated"),
        ),
    ).toHaveLength(1);
  });

  it("assistant reasoning/tool/compact/Agent part → corresponds to v4 rows, Agent tool also retains subagent row", () => {
    const agentOutput = JSON.stringify({
      agentId: "agent-1",
      agentType: "Explore",
      childSessionId: "sess_child_1",
      description: "explore the project",
      content: [{ type: "text", text: "subagent summary" }],
      status: "completed",
    });
    const messages = [
      userMessage("u1", "analyze it", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-r" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "reasoning",
            text: "think first",
            time: { start: 1001, end: 1002 },
          },
          {
            id: "a1-tool-read" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-read",
            tool: "Read",
            state: {
              status: "completed",
              input: { file_path: "README.md" },
              output: "README content",
              title: "Read README.md",
              metadata: {},
              time: { start: 1002, end: 1003 },
            },
          },
          {
            id: "a1-compact" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "timeline",
            timelineType: "context_compaction",
            display: "separator",
            status: CompactTimelineStatus.Completed,
            operationId: "cmp-1",
            trigger: CompactTrigger.Manual,
            sourceCommandId: "command-compact-cold",
            preCompactTokenCount: 900,
            postCompactTokenCount: 300,
          },
          {
            id: "a1-browser-shot" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-browser-shot",
            tool: "mcp__node_repl__js",
            state: {
              status: "completed",
              input: { source: "browser_turn_end" },
              output: "",
              title: "mcp__node_repl__js",
              metadata: {
                schemaVersion: 1,
                display: {
                  kind: "node_repl_images",
                  source: "browser_turn_end",
                  images: [{ base64: "AAAA", mimeType: "image/png" }],
                },
              },
              time: { start: 1003, end: 1003 },
            },
          },
          {
            id: "a1-mcp-tool" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-mcp-tool",
            tool: "custom-provider-visible-name",
            state: {
              status: "completed",
              input: { query: "is:open" },
              output: "12 issues",
              title: "custom-provider-visible-name",
              metadata: {
                schemaVersion: 1,
                display: {
                  kind: "mcp_tool",
                  serverName: "s".repeat(256),
                  toolName: "t".repeat(256),
                  description: "d".repeat(4 * 1024),
                },
              },
              time: { start: 1003, end: 1004 },
            },
          },
          {
            id: "a1-tool-agent" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-agent",
            tool: "Agent",
            state: {
              status: "completed",
              input: { description: "explore the project", prompt: "please explore the project" },
              output: agentOutput,
              title: "Agent explore the project",
              metadata: {},
              time: { start: 1004, end: 1010 },
            },
          },
          {
            id: "a1-cua-shot" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-cua-shot",
            tool: "mcp__computer-use__computer-use",
            state: {
              status: "completed",
              input: { action: "screenshot" },
              output: "[Attached image/jpeg: MCP image]",
              title: "computer-use screenshot",
              metadata: {
                schemaVersion: 1,
                display: {
                  kind: "cua",
                  schemaVersion: 1,
                  toolName: "computer-use",
                  status: "success",
                  input: '{"action":"screenshot"}',
                  media: [{ mimeType: "image/jpeg", data: "AAAA" }],
                },
              },
              time: { start: 1003, end: 1004 },
            },
          },
          {
            id: "a1-t" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "text",
            text: "done",
          },
        ],
        1001,
      ),
    ];
    const { events, projection } = reduce(messages);
    const rows = projection.getSnapshot().rows.window;

    expect(eventsCoverTranscript([], messages)).toBe(false);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
    expect(rows.find((row) => row.kind === "reasoning")).toMatchObject({
      text: "think first",
      state: "complete",
    });
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === "call-read"),
    ).toMatchObject({
      status: "success",
      output: { text: "README content" },
    });
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === "call-agent"),
    ).toMatchObject({
      status: "success",
    });
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === "call-browser-shot"),
    ).toMatchObject({
      status: "success",
      display: { kind: "node_repl_images", source: "browser_turn_end" },
    });
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === "call-mcp-tool"),
    ).toMatchObject({
      status: "success",
      display: {
        kind: "mcp_tool",
        serverName: "s".repeat(256),
        toolName: "t".repeat(256),
        description: "d".repeat(4 * 1024),
      },
    });
    expect(
      rows.find((row) => row.kind === "toolCall" && row.toolCallId === "call-cua-shot"),
    ).toMatchObject({
      status: "success",
      output: {
        text: "[Attached image/jpeg: MCP image]",
        display: {
          kind: "cua",
          media: [{ mimeType: "image/jpeg", data: "AAAA" }],
        },
      },
    });
    expect(rows.find((row) => row.kind === "subagent")).toMatchObject({
      childSessionId: "sess_child_1",
      parentToolCallId: "call-agent",
      status: "success",
      subagentType: "Explore",
      summaryText: "subagent summary",
    });
    expect(rows.find((row) => row.kind === "timelineMarker")).toMatchObject({
      lane: "assistantWork",
      sourceCommandId: "command-compact-cold",
      marker: {
        status: "success",
        tokensAfter: 300,
        tokensBefore: 900,
        type: "compact",
      },
    });
  });

  it("The Agent part that failed to synchronize is cold loaded according to the structured identity: the row identity is agentId and has a sub-session entry.", () => {
    // Read the contract (2026-11-10, for the regression of the writer, see core subagent-tool-part-identity and SAT32): The part in the error state has no output, and the agentId line is only in the modelContent visible to the model;
    // The identity can only come from the fields written into part.metadata in settlement. If the row identity cannot be read, the tool call id will be returned and there is no sub-session entry.
    // After cold recovery, the SubagentSpawned continued by SendMessage cannot match, so start a new line.
    const { events, projection } = reduce([
      userMessage("u-agent-failed", "dispatch a subagent", 1000),
      assistantMessageWithParts(
        "a-agent-failed",
        "u-agent-failed",
        [
          {
            id: "part-agent-failed" as never,
            sessionID: "s1" as never,
            messageID: "a-agent-failed" as never,
            type: "tool",
            callID: "call-agent-failed",
            tool: "Agent",
            metadata: {
              agentId: "agent_failed_1",
              childSessionId: "sess_subagent_agent_failed_1",
              outputFile: "/tmp/agents/s1/agent_failed_1/output.txt",
            },
            state: {
              status: "error",
              input: { subagent_type: "general-purpose", description: "review the module" },
              error: "Provider rejected the model request.",
              metadata: { modelContent: "Provider rejected the model request." },
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ]);

    expect(
      events.find((event) => event.type === SessionEventType.SubagentSpawned)?.payload,
    ).toMatchObject({
      agentId: "agent_failed_1",
      childSessionId: "sess_subagent_agent_failed_1",
      parentToolCallId: "call-agent-failed",
    });
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "subagent"),
    ).toMatchObject({
      childSessionId: "sess_subagent_agent_failed_1",
      parentToolCallId: "call-agent-failed",
      status: "failed",
    });
  });

  it("New Agent part with structured identities does not read the agentId line in the result text", () => {
    // The identity written into part.metadata is sorted before the text: the old format report top box was written before the agentId line,
    // The row with your own agentId in the report is ranked first. Reading by text will get the id in the report.
    const { events } = reduce([
      userMessage("u-agent-real", "dispatch a subagent", 1000),
      assistantMessageWithParts(
        "a-agent-real",
        "u-agent-real",
        [
          {
            id: "part-agent-real" as never,
            sessionID: "s1" as never,
            messageID: "a-agent-real" as never,
            type: "tool",
            callID: "call-agent-real",
            tool: "Agent",
            metadata: {
              agentId: "agent_real",
              childSessionId: "sess_subagent_agent_real",
              outputFile: "/tmp/agents/s1/agent_real/output.txt",
            },
            state: {
              status: "completed",
              input: { subagent_type: "general-purpose", description: "review the module" },
              output: [
                "Report: the module calls an earlier helper.",
                "agentId: agent_in_report",
                "agentId: agent_real (use SendMessage with to: 'agent_real' to continue this agent)",
              ].join("\n"),
              title: "review the module",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ]);

    expect(
      events.find((event) => event.type === SessionEventType.SubagentSpawned)?.payload,
    ).toMatchObject({
      agentId: "agent_real",
      childSessionId: "sess_subagent_agent_real",
      parentToolCallId: "call-agent-real",
    });
  });

  it("Failed MCP tool's string modelContent without losing cold recovery display information", () => {
    const display = {
      kind: "mcp_tool",
      serverName: "Document Service",
      toolName: "get_page",
      description: "Fetch page contents",
    } as const;
    const messages = [
      userMessage("u1", "read the page", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-mcp",
            tool: "mcp__Document_Service__get_page",
            state: {
              status: "error",
              input: {},
              error: "Permission denied",
              metadata: {
                schemaVersion: 1,
                modelContent: "MCP request failed: permission denied",
                display,
              },
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];
    const { projection } = reduce(messages);

    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({
      status: "error",
      display,
    });
  });

  it("Historical pending/running tool does not revive active work, and cold recovery is closed as canceled", () => {
    const messages = [
      userMessage("u1", "run a long task", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-bash",
            tool: "Bash",
            state: {
              status: "running",
              input: { command: "sleep 100" },
              title: "sleep 100",
              metadata: {
                schemaVersion: 1,
                display: {
                  kind: "mcp_tool",
                  serverName: "firebase",
                  toolName: "read_resources",
                },
              },
              time: { start: 1001 },
            },
          },
        ],
        1001,
      ),
    ];
    const { projection } = reduce(messages);
    const snapshot = projection.getSnapshot();

    expect(snapshot.control.phase).toBe("completedInterrupted");
    expect(snapshot.control.activeWorks).toEqual([]);
    expect(snapshot.control.canStop).toBe(false);
    expect(snapshot.rows.window.find((row) => row.kind === "toolCall")).toMatchObject({
      status: "cancelled",
      display: { kind: "mcp_tool", serverName: "firebase", toolName: "read_resources" },
    });
  });

  it("eventsCoverTranscript: event has turn but lacks tool footprint → false", () => {
    const messages = [
      userMessage("u1", "read the file", 1000),
      assistantMessageWithParts(
        "a1",
        "u1",
        [
          {
            id: "a1-tool" as never,
            sessionID: "s1" as never,
            messageID: "a1" as never,
            type: "tool",
            callID: "call-read",
            tool: "Read",
            state: {
              status: "completed",
              input: { file_path: "README.md" },
              output: "README",
              title: "Read README.md",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];
    const textOnlyEvents = synthesizeEventsFromMessages(
      [userMessage("u1", "read the file", 1000), assistantMessage("a1", "u1", "", 1001)],
      { sessionId: "s1" },
    );

    expect(eventsCoverTranscript(textOnlyEvents, messages)).toBe(false);
  });

  it.each(["", " \t "])(
    "empty-name restored tool part (%j) produces no cold-resume tool row and does not enter the visible footprint",
    (toolName) => {
      const messages = [
        userMessage("u-empty-tool", "continue", 1000),
        assistantMessageWithParts(
          "a-empty-tool",
          "u-empty-tool",
          [
            {
              id: "a-empty-tool-part" as never,
              sessionID: "s1" as never,
              messageID: "a-empty-tool" as never,
              type: "tool",
              callID: "call-empty-tool",
              tool: toolName,
              state: {
                status: "error",
                input: {},
                error: "Model returned an invalid tool call: tool name is empty.",
                time: { start: 1001, end: 1002 },
              },
            },
          ],
          1001,
        ),
      ];

      const { events, projection } = reduce(messages);
      expect(projection.getSnapshot().rows.window.filter((row) => row.kind === "toolCall")).toEqual(
        [],
      );
      expect(eventsCoverTranscript(events, messages)).toBe(true);
    },
  );

  it("Storage placeholders with original empty name metadata do not generate cold recovery tool lines", () => {
    const messages = [
      userMessage("u-empty-tool", "continue", 1000),
      assistantMessageWithParts(
        "a-empty-tool",
        "u-empty-tool",
        [
          {
            id: "a-empty-tool-part" as never,
            sessionID: "s1" as never,
            messageID: "a-empty-tool" as never,
            type: "tool",
            callID: "call-empty-tool",
            tool: "empty_tool_name",
            metadata: { providerToolName: "" },
            state: {
              status: "error",
              input: {},
              error: "Model returned an invalid tool call: tool name is empty.",
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];

    const { events, projection } = reduce(messages);
    expect(projection.getSnapshot().rows.window.filter((row) => row.kind === "toolCall")).toEqual(
      [],
    );
    expect(eventsCoverTranscript(events, messages)).toBe(true);
  });

  it("Bare empty_tool_name generates cold recovery tool rows and visible footprint by legitimate tool", () => {
    const messages = [
      userMessage("u-legitimate-tool", "run a tool", 1000),
      assistantMessageWithParts(
        "a-legitimate-tool",
        "u-legitimate-tool",
        [
          {
            id: "a-legitimate-tool-part" as never,
            sessionID: "s1" as never,
            messageID: "a-legitimate-tool" as never,
            type: "tool",
            callID: "call-legitimate-tool",
            tool: "empty_tool_name",
            state: {
              status: "completed",
              input: { value: 1 },
              output: "ok",
              title: "empty_tool_name",
              metadata: {},
              time: { start: 1001, end: 1002 },
            },
          },
        ],
        1001,
      ),
    ];

    const { events, projection } = reduce(messages);
    expect(
      projection.getSnapshot().rows.window.find((row) => row.kind === "toolCall"),
    ).toMatchObject({
      status: "success",
      toolCallId: "call-legitimate-tool",
      toolName: "empty_tool_name",
    });
    expect(eventsCoverTranscript(events, messages)).toBe(true);
  });

  it("Transcripts without user messages → are considered overwritten (do not trigger synthesis)", () => {
    expect(eventsCoverTranscript([], [])).toBe(true);
  });

  it("Deterministic: The same transcript synthesized twice is equal byte by byte.", () => {
    const messages = [userMessage("u1", "x", 1000), assistantMessage("a1", "u1", "y", 1001)];
    const a = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
    const b = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

// ── M5④ Attachment rendering: FilePart → Composition TurnStarted.attachments → row.attachments ──
describe("transcript attachment synthesis (M5④)", () => {
  function userMessageWithFile(id: string, text: string, created: number): MessageWithParts {
    const base = userMessage(id, text, created);
    return {
      ...base,
      info: {
        ...base.info,
        anchor: { sourceCommandId: "command-cold" },
        metadata: {
          conversationInputIntent: {
            sourceCommandId: "command-cold",
            queueItemId: "queue_command-cold",
            clientId: "mobile-cold",
            kind: "sendText",
            text,
            attachments: [],
            delivery: { requested: "startNow", admitted: "startNow" },
            order: { admissionSeq: 8 },
            steer: { state: "notRequested" },
            dispatch: { state: "drained" },
            admittedAt: 999,
          },
        },
      },
      parts: [
        ...base.parts,
        {
          id: `${id}-f1` as never,
          sessionID: "s1" as never,
          messageID: id as never,
          type: "file",
          mime: "image/png",
          filename: "diagram.png",
          url: "/workspace/diagram.png",
          metadata: { sizeBytes: 2048 },
        },
        // data URL: no stable reference → ref default; filename default → sequence number placeholder.
        {
          id: `${id}-f2` as never,
          sessionID: "s1" as never,
          messageID: id as never,
          type: "file",
          mime: "text/plain",
          url: "data:text/plain;base64,aGk=",
        },
      ],
    };
  }

  it("file parts enter userInput row.attachments (the cold path is the same projection entrance as live)", () => {
    const { projection } = reduce([
      userMessageWithFile("u1", "look at the image", 1000),
      assistantMessage("a1", "u1", "okay", 2000),
    ]);
    const userInput = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    const attachments = userInput?.kind === "userInput" ? userInput.attachments : undefined;
    expect(userInput).toMatchObject({
      sourceCommandId: "command-cold",
      clientId: "mobile-cold",
    });
    expect(attachments).toHaveLength(2);
    expect(attachments?.[0]).toEqual({
      ref: "/workspace/diagram.png",
      fileName: "diagram.png",
      mime: "image/png",
      bytes: 2048,
    });
    expect(attachments?.[1]).toMatchObject({
      fileName: "attachment-2",
      mime: "text/plain",
      bytes: 0,
    });
  });

  it("Messages without file part have no attachments (synthesis maintains minimum sequence)", () => {
    const { projection } = reduce([
      userMessage("u1", "plain text", 1000),
      assistantMessage("a1", "u1", "okay", 2000),
    ]);
    const userInput = projection.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(userInput?.kind === "userInput" ? "attachments" in userInput : null).toBe(false);
  });

  // ── 16-timeline-authority-plan P1 golden ──

  it("GV-cold: goal_verification timeline part marker is still there after cold recovery (including identity/conclusion/no goal status will not be lost)", () => {
    const messages = [
      userMessage("u1", "fix lint", 1000),
      assistantMessage("a1", "u1", "fixed", 1001),
      goalVerificationHostMessage("gv1", "a1", 2000, {
        status: "completed",
        goalIteration: 1,
        verification: { passed: true, reason: "all passed" },
      }),
    ];
    // Empty event logs are no longer mistakenly considered as covered for transcripts containing goal verify (the conservation criterion was completely blind to this).
    const turnOnlyEvents = synthesizeEventsFromMessages(
      [userMessage("u1", "fix lint", 1000), assistantMessage("a1", "u1", "fixed", 1001)],
      { sessionId: "s1" },
    );
    expect(eventsCoverTranscript(turnOnlyEvents, messages)).toBe(false);

    const { events, projection } = reduce(messages);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
    const marker = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify");
    expect(marker?.kind === "timelineMarker" ? marker.marker : null).toMatchObject({
      type: "goalVerify",
      iteration: 1,
      outcome: "pass",
    });
    // Synthetic event streams without TargetChanged → goal state remain null, but boundary is no longer discarded entirely.
    expect(projection.getSnapshot().goal).toBeNull();
  });

  it("GV-cold: The cold recovery interface of the verifier remaining in the started state is failed (cancelled) and will not be resurrected.", () => {
    const { projection } = reduce([
      userMessage("u1", "fix lint", 1000),
      assistantMessage("a1", "u1", "fixed", 1001),
      goalVerificationHostMessage("gv1", "a1", 2000, { status: "started", goalIteration: 2 }),
    ]);
    const marker = projection
      .getSnapshot()
      .rows.window.find((row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify");
    expect(marker?.kind === "timelineMarker" ? marker.marker : null).toMatchObject({
      iteration: 2,
      outcome: "failed",
      detail: "cancelled",
    });
    // Cold recovery must not resurrect the active work / stop entry.
    expect(projection.getSnapshot().control.activeWorks).toEqual([]);
  });

  it("MC-cold: Different persistence selections in adjacent rounds → modelChange marker reconstruction; no marker is produced in the first round", () => {
    const messages = [
      userMessageWithModel("u1", "use A first", 1000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a1", "u1", "okay", 1001),
      userMessageWithModel("u2", "switch to B and retry", 2000, { providerId: "p2", modelId: "m2" }),
      assistantMessage("a2", "u2", "switched", 2001),
    ];
    const { events, projection } = reduce(messages);
    expect(eventsCoverTranscript(events, messages)).toBe(true);
    const markers = projection
      .getSnapshot()
      .rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      );
    expect(markers).toHaveLength(1);
    expect(markers[0]?.kind === "timelineMarker" ? markers[0].marker : null).toMatchObject({
      type: "modelChange",
      fromProvider: "p1",
      fromModel: "m1",
      toProvider: "p2",
      toModel: "m2",
    });
    // The marker is located before the second turnHeader (same as turnId, append first).
    const rows = projection.getSnapshot().rows.window;
    const markerIndex = rows.findIndex(
      (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
    );
    const secondHeaderIndex = rows.findIndex(
      (row, index) =>
        row.kind === "turnHeader" && index > 0 && rows[index]!.turnId === rows[markerIndex]!.turnId,
    );
    expect(markerIndex).toBeGreaterThan(-1);
    expect(secondHeaderIndex).toBe(markerIndex + 1);
  });

  it("MC-cold: Highspeed single-round execution model does not participate in ordinary model switching baseline", () => {
    const messages = [
      userMessageWithModel("u1", "ordinary model execution", 1000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a1", "u1", "done", 1001),
      // The persistent Selection of the accelerator wheel points to the hidden accelerator card built-in Provider. Cold recovery must be based on the Family predicate.
      // Identified and skipped, cannot participate in modelChange baseline.
      userMessageWithModel("u2", "accelerated execution", 2000, {
        providerId: "account:pixcode-highspeed-card",
        modelId: "GLM-5.3",
      }),
      assistantMessage("a2", "u2", "acceleration complete", 2001),
      userMessageWithModel("u3", "keep using the ordinary model", 3000, {
        providerId: "p1",
        modelId: "m1",
      }),
      assistantMessage("a3", "u3", "done", 3001),
    ];
    const { events, projection } = reduce(messages);

    expect(eventsCoverTranscript(events, messages)).toBe(true);
    expect(
      projection
        .getSnapshot()
        .rows.window.filter(
          (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
        ),
    ).toHaveLength(0);
  });

  it("MC-cold: After Highspeed, the normal model is actually switched and the original normal model is still reconstructed to the marker of the new model.", () => {
    const messages = [
      userMessageWithModel("u1", "ordinary model A", 1000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a1", "u1", "done", 1001),
      userMessageWithModel("u2", "accelerated execution", 2000, {
        providerId: "account:pixcode-highspeed-card",
        modelId: "GLM-5.3",
      }),
      assistantMessage("a2", "u2", "acceleration complete", 2001),
      userMessageWithModel("u3", "switch to ordinary model B", 3000, {
        providerId: "p2",
        modelId: "m2",
      }),
      assistantMessage("a3", "u3", "done", 3001),
    ];
    const { events, projection } = reduce(messages);
    const markers = projection
      .getSnapshot()
      .rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      );

    expect(eventsCoverTranscript(events, messages)).toBe(true);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({
      marker: {
        type: "modelChange",
        fromProvider: "p1",
        fromModel: "m1",
        toProvider: "p2",
        toModel: "m2",
      },
    });
  });

  it("MC-cold: source-less model_change restores the Subagent initial model marker and appears only once", () => {
    const messages = [
      initialModelHostMessage("mc-initial", 900),
      userMessageWithModel("u1", "child prompt", 1000, {
        providerId: "child-provider",
        modelId: "child-model",
      }),
      assistantMessage("a1", "u1", "done", 1001),
    ];
    const { events, projection } = reduce(messages);
    const markers = projection
      .getSnapshot()
      .rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      );

    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({
      marker: {
        type: "modelChange",
        toProvider: "child-provider",
        toModel: "child-model",
      },
    });
    expect(markers[0]?.kind === "timelineMarker" ? markers[0].marker : {}).not.toHaveProperty(
      "fromModel",
    );
    expect(events.filter((event) => event.type === SessionEventType.ModelSelected)).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ previousModelSelection: null }),
      }),
    ]);
  });

  it("assistant-head-skip: The assistant reply before the first real user message no longer disappears in its entirety", () => {
    // The session header is compact summary (providerContextOnly, not a real user) → assistant after it
    // Restore the old implementation and skip the entire section: the cold path vector of "the last round of reply is gone" after refreshing.
    const messages = [
      syntheticUserMessage("u_sum", "compact summary", 900, {
        semantics: { kind: "compact_summary" } as never,
      }),
      assistantMessage("a0", "u_sum", "reply continuing from the summary", 901),
      userMessage("u1", "next question", 2000),
      assistantMessage("a1", "u1", "answer", 2001),
    ];
    const { projection } = reduce(messages);
    const rows = projection.getSnapshot().rows.window;
    const assistantTexts = rows
      .filter((row) => row.kind === "assistantText")
      .map((row) => (row.kind === "assistantText" ? row.text : ""));
    expect(assistantTexts).toEqual(["reply continuing from the summary", "answer"]);
    // The preface round is model-only: no visible user bubbles are generated, and the number of visible user rounds is not affected.
    const userRows = rows.filter((row) => row.kind === "userInput");
    expect(userRows).toHaveLength(1);
    expect(rows.filter((row) => row.kind === "turnHeader")).toHaveLength(2);
  });

  it("GV-cold-session_entry: goal verify can be reconstructed by cold recovery when only legacy session_entry exists (including life cycle merging/anchoring)", () => {
    const messages = [
      userMessage("u1", "fix lint", 1000),
      assistantMessage("a1", "u1", "fixed", 1001),
      userMessage("u2", "check the tests again", 2000),
      assistantMessage("a2", "u2", "the tests passed too", 2001),
    ];
    // Legacy form: There is one entry each for started/terminal of the same verification, without timeline part.
    const goalVerificationEntries = [
      {
        payload: {
          targetId: "target-1",
          status: "started",
          verificationId: "v1",
          goalIteration: 1,
          anchorAssistantMessageId: "a1",
        },
        sequenceNumber: 5,
        timeCreated: 1500,
      },
      {
        payload: {
          targetId: "target-1",
          status: "completed",
          verificationId: "v1",
          goalIteration: 1,
          anchorAssistantMessageId: "a1",
          verification: { passed: true, reason: "ok" },
        },
        sequenceNumber: 9,
        timeCreated: 1600,
      },
    ];
    // The overwriting criterion must see the entry source: Empty event logs are no longer misjudged as overwritten.
    const turnOnlyEvents = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
    expect(eventsCoverTranscript(turnOnlyEvents, messages, { goalVerificationEntries })).toBe(
      false,
    );

    const events = synthesizeEventsFromMessages(messages, {
      sessionId: "s1",
      goalVerificationEntries,
    });
    expect(eventsCoverTranscript(events, messages, { goalVerificationEntries })).toBe(true);
    const projection = new ProductProjection("s1", "epoch");
    for (const event of events) projection.applyEvent(event);
    const rows = projection.getSnapshot().rows.window;
    const markers = rows.filter(
      (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
    );
    // The two entries in the life cycle are merged into a single marker, and the final state covers started.
    expect(markers).toHaveLength(1);
    expect(markers[0]?.kind === "timelineMarker" ? markers[0].marker : null).toMatchObject({
      iteration: 1,
      outcome: "pass",
    });
    // Anchor placement: The marker belongs to the first round (turn tail) where a1 is located, and does not drift beyond the second round.
    const markerIndex = rows.findIndex(
      (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
    );
    const secondTurnFirstIndex = rows.findIndex(
      (row) => row.kind === "userInput" && row.text === "check the tests again",
    );
    expect(markerIndex).toBeGreaterThan(-1);
    expect(markerIndex).toBeLessThan(secondTurnFirstIndex);
  });

  it("GV cross-source deduplication: timeline part and session_entry express the same fact → single marker; entries without anchors are not lost.", () => {
    const messages = [
      userMessage("u1", "fix lint", 1000),
      assistantMessage("a1", "u1", "fixed", 1001),
      goalVerificationHostMessage("gv1", "a1", 1500, {
        status: "completed",
        goalIteration: 1,
        verification: { passed: true, reason: "ok" },
      }),
    ];
    const goalVerificationEntries = [
      // Same key as part (target-1_1): deduplication, no second marker is generated.
      {
        payload: {
          targetId: "target-1",
          status: "completed",
          verificationId: "verify-gv1",
          goalIteration: 1,
          anchorAssistantMessageId: "a1",
          verification: { passed: true, reason: "ok" },
        },
        timeCreated: 1500,
      },
      // Orphan entry without anchor (iteration 2): falls to the end of the known timeline and is not lost silently.
      {
        payload: {
          targetId: "target-1",
          status: "completed",
          verificationId: "v-orphan",
          goalIteration: 2,
          verification: { passed: false, reason: "not quite there yet" },
        },
        timeCreated: 1700,
      },
    ];
    const events = synthesizeEventsFromMessages(messages, {
      sessionId: "s1",
      goalVerificationEntries,
    });
    const projection = new ProductProjection("s1", "epoch");
    for (const event of events) projection.applyEvent(event);
    const markers = projection
      .getSnapshot()
      .rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalVerify",
      );
    expect(markers.map((row) => (row.kind === "timelineMarker" ? row.marker : null))).toEqual([
      expect.objectContaining({ iteration: 1, outcome: "pass" }),
      expect.objectContaining({ iteration: 2, outcome: "notSatisfied" }),
    ]);
  });

  it("S1 cold: guide steer persistently marks the current round inline; queue marks the independent round (consistent with live segmentation)", () => {
    const withDelivery = (
      message: MessageWithParts,
      delivery: "guide" | "queue",
    ): MessageWithParts => ({
      ...message,
      info: {
        ...message.info,
        metadata: { turnSteerDelivery: delivery },
      } as MessageWithParts["info"],
    });
    const messages = [
      userMessage("u1", "question one", 1000),
      assistantMessage("a1", "u1", "answer one", 1001),
      withDelivery(userMessage("u_steer", "supplementary note", 1500), "guide"),
      assistantMessage("a2", "u1", "answer two", 1600),
      withDelivery(userMessage("u_q2", "queued question", 2000), "queue"),
      assistantMessage("a3", "u_q2", "queued answer", 2001),
    ];
    const { projection } = reduce(messages);
    const rows = projection.getSnapshot().rows.window;
    // guide steer inline: u_steer and a1/a2 are in the same turn; queue items are in independent turns.
    const visible = rows
      .filter((row) => row.kind === "userInput" || row.kind === "assistantText")
      .map((row) => [
        row.turnId,
        row.kind === "userInput" || row.kind === "assistantText" ? row.text : "",
      ]);
    expect(visible).toEqual([
      ["u1", "question one"],
      ["u1", "answer one"],
      ["u1", "supplementary note"],
      ["u1", "answer two"],
      ["u_q2", "queued question"],
      ["u_q2", "queued answer"],
    ]);
    expect(rows.filter((row) => row.kind === "turnHeader")).toHaveLength(2);
    // The inline steer line registers the persistent messageId (entityId derived).
    const steerRow = rows.find((row) => row.kind === "userInput" && row.text === "supplementary note");
    expect(projection.getMessageIdForRow(steerRow!.rowId)).toBe("u_steer");
    const guideHeader = rows.find((row) => row.kind === "turnHeader" && row.turnId === "u1");
    expect(guideHeader).toMatchObject({
      workSegments: [
        { segmentId: "u1:initial", startedAt: 1000, endedAt: 1500, activeMs: 500 },
        {
          segmentId: "u_steer",
          triggerEntityId: "u_steer",
          startedAt: 1500,
          endedAt: 1601,
          activeMs: 101,
        },
      ],
    });
  });

  it.each([
    ["no assistant in between: taken in one pass, sharing one segment", false, ["u1:initial", "u_g1"]],
    [
      "one assistant with no visible content in between: taken in two passes, each opening a segment",
      true,
      ["u1:initial", "u_g1", "u_g2"],
    ],
  ])("M06f cold: two adjacent guides, %s", (_label, hiddenStepBetween, segmentIds) => {
    const guide = (id: string, text: string, created: number): MessageWithParts => {
      const message = userMessage(id, text, created);
      return {
        ...message,
        info: {
          ...message.info,
          metadata: { turnSteerDelivery: "guide" },
        } as MessageWithParts["info"],
      };
    };
    const messages = [
      userMessage("u1", "question one", 1000),
      assistantMessage("a1", "u1", "answer one", 1001),
      guide("u_g1", "guidance one", 1500),
      ...(hiddenStepBetween ? [assistantMessage("a_hidden", "u1", "", 1550)] : []),
      guide("u_g2", "guidance two", 1600),
      assistantMessage("a2", "u1", "answer two", 1700),
    ];
    const rows = reduce(messages).projection.getSnapshot().rows.window;
    const header = rows.find((row) => row.kind === "turnHeader");
    expect(
      header?.kind === "turnHeader"
        ? header.workSegments?.map((segment) => segment.segmentId)
        : undefined,
    ).toEqual(segmentIds);
  });

  it("S1 cold: guide steer restores complete intent, row and live field fidelity from persistent metadata", () => {
    const guide = userMessage("u_guide", "attachment supplement", 1500);
    const attachment = {
      ref: "attachment://guide-1",
      fileName: "guide.png",
      mime: "image/png",
      bytes: 2048,
      previewRef: "preview://guide-1",
    };
    const messages: MessageWithParts[] = [
      userMessage("u1", "question one", 1000),
      assistantMessage("a1", "u1", "answer one", 1001),
      {
        ...guide,
        info: {
          ...guide.info,
          anchor: { sourceCommandId: "command-guide-1" },
          metadata: {
            turnSteerDelivery: "guide",
            conversationInputIntent: {
              sourceCommandId: "command-guide-1",
              queueItemId: "queue_command-guide-1",
              clientId: "mobile-guide",
              kind: "sendGoalCommand",
              text: "attachment supplement",
              attachments: [attachment],
              delivery: {
                requested: "guide",
                admitted: "guide",
                fallbackReasonCode: "guide_fallback_test",
              },
              order: { admissionSeq: 19, queuePosition: 2 },
              steer: { state: "guided" },
              dispatch: { state: "drained" },
              admittedAt: 1499,
            },
          },
        } as MessageWithParts["info"],
      },
      assistantMessage("a2", "u1", "answer two", 1600),
    ];

    const events = synthesizeEventsFromMessages(messages, { sessionId: "s1" });
    const drained = events.find((event) => event.type === SessionEventType.TurnSteerDrained);
    expect(drained?.payload).toMatchObject({
      pendingInputIds: ["queue_command-guide-1"],
      drainedInputs: [
        {
          pendingInputId: "queue_command-guide-1",
          messageId: "u_guide",
          text: "attachment supplement",
          delivery: "guide",
          intent: {
            sourceCommandId: "command-guide-1",
            queueItemId: "queue_command-guide-1",
            clientId: "mobile-guide",
            kind: "sendGoalCommand",
            admissionSeq: 19,
            queuePosition: 2,
            admittedAt: 1499,
            requestedDelivery: "guide",
            admittedDelivery: "guide",
            fallbackReasonCode: "guide_fallback_test",
            attachmentRefs: [attachment],
          },
        },
      ],
    });

    const projection = new ProductProjection("s1", "epoch");
    for (const event of events) projection.applyEvent(event);
    const row = projection
      .getSnapshot()
      .rows.window.find((candidate) => candidate.kind === "userInput" && candidate.guided);
    expect(row).toMatchObject({
      turnId: "u1",
      text: "attachment supplement",
      guided: true,
      sourceCommandId: "command-guide-1",
      clientId: "mobile-guide",
      attachments: [attachment],
    });
  });

  it("timeline host message (model_change) does not open preface empty wheel", () => {
    const messages = [
      userMessageWithModel("u1", "use A first", 1000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a1", "u1", "okay", 1001),
      modelChangeHostMessage("mc1", "a1", 1500),
      userMessageWithModel("u2", "switch to B", 2000, { providerId: "p2", modelId: "m2" }),
      assistantMessage("a2", "u2", "switched", 2001),
    ];
    const { projection } = reduce(messages);
    const rows = projection.getSnapshot().rows.window;
    // The host message itself has no rendering content: no third turnHeader is generated, and no empty "worked" shell is generated.
    expect(rows.filter((row) => row.kind === "turnHeader")).toHaveLength(2);
    // The marker is still reconstructed from the selection facts (the host's defaultModelSelection placeholder does not participate in the selection source).
    expect(
      rows.filter((row) => row.kind === "timelineMarker" && row.marker.type === "modelChange"),
    ).toHaveLength(1);
  });

  it("MC-cold: model_change timeline part remains boundary authoritative when subsequent user model snapshots lag", () => {
    const messages = [
      userMessageWithModel("u1", "use A first", 1000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a1", "u1", "okay", 1001),
      modelChangeHostMessage("mc1", "a1", 1500),
      syntheticUserMessage("legacy-context", "internal context", 1600, {
        source: "rewind",
        visibility: "model-only",
      }),
      // Simulate old data: the user message still carries a round of snapshots, but the timeline part has been persisted to p2/m2.
      userMessageWithModel("u2", "switch to B", 2000, { providerId: "p1", modelId: "m1" }),
      assistantMessage("a2", "u2", "switched", 2001),
    ];
    const { events, projection } = reduce(messages);
    const marker = projection
      .getSnapshot()
      .rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "modelChange",
      );

    expect(marker).toEqual(
      expect.objectContaining({
        marker: expect.objectContaining({
          fromProvider: "p1",
          fromModel: "m1",
          toProvider: "p2",
          toModel: "m2",
        }),
      }),
    );
    expect(
      eventsCoverTranscript(
        events.filter((event) => event.type !== SessionEventType.ModelSelected),
        messages,
      ),
    ).toBe(false);
  });
});

function userMessageWithModel(
  id: string,
  text: string,
  created: number,
  model: { providerId: string; modelId: string; reasoningLevel?: string },
): MessageWithParts {
  const base = userMessage(id, text, created);
  return {
    ...base,
    info: {
      ...base.info,
      modelSelection: {
        providerId: model.providerId as never,
        modelId: model.modelId as never,
        ...(model.reasoningLevel ? { options: { reasoningLevel: model.reasoningLevel } } : {}),
      },
    } as MessageWithParts["info"],
  };
}

const TIMELINE_HOST_SEMANTICS = {
  origin: "system",
  kind: "timeline_event",
  uiVisibility: "visible",
  providerVisibility: "hidden",
  transcriptVisibility: "visible",
} as never;

function goalVerificationHostMessage(
  id: string,
  parentId: string,
  created: number,
  overrides: {
    status: string;
    goalIteration?: number;
    verification?: { passed: boolean; reason: string };
  },
): MessageWithParts {
  const base = assistantMessage(id, parentId, "", created);
  return {
    ...base,
    info: { ...base.info, semantics: TIMELINE_HOST_SEMANTICS } as MessageWithParts["info"],
    parts: [
      {
        id: `${id}-timeline` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "timeline",
        timelineType: "goal_verification",
        display: "separator",
        status: overrides.status,
        targetId: "target-1",
        verificationId: `verify-${id}`,
        ...(overrides.goalIteration !== undefined
          ? { goalIteration: overrides.goalIteration }
          : {}),
        anchorMessageId: parentId as never,
        ...(overrides.verification ? { verification: overrides.verification } : {}),
      } as MessagePart,
    ],
  };
}

function modelChangeHostMessage(id: string, parentId: string, created: number): MessageWithParts {
  const base = assistantMessage(id, parentId, "", created);
  return {
    ...base,
    info: { ...base.info, semantics: TIMELINE_HOST_SEMANTICS } as MessageWithParts["info"],
    parts: [
      {
        id: `${id}-timeline` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "timeline",
        timelineType: "model_change",
        display: "separator",
        status: "completed",
        anchorMessageId: parentId as never,
        fromModel: { providerId: "p1" as never, modelId: "m1" as never, label: "A" },
        toModel: { providerId: "p2" as never, modelId: "m2" as never, label: "B" },
      } as MessagePart,
    ],
  };
}

function initialModelHostMessage(id: string, created: number): MessageWithParts {
  // In fact, the first timeline does not have a previous conversation message, and the parentID will be changed during runtime.
  // Fixed to itself. Tests must maintain this true persistence configuration to prevent cold recovery from passing only under ideal fixtures.
  const base = assistantMessage(id, id, "", created);
  return {
    ...base,
    info: { ...base.info, semantics: TIMELINE_HOST_SEMANTICS } as MessageWithParts["info"],
    parts: [
      {
        id: `${id}-timeline` as never,
        sessionID: "s1" as never,
        messageID: id as never,
        type: "timeline",
        timelineType: "model_change",
        display: "separator",
        status: "completed",
        toModel: {
          providerId: "child-provider" as never,
          modelId: "child-model" as never,
          label: "Child Model",
        },
      } as MessagePart,
    ],
  };
}

// Hub launches the launch wheel of a saved workflow directly (docs/dynamic-workflow/launch.md): cold recovery by source
// "workflow_launch" + metadata.workflowLaunch rebuilds the visible controlOnly launch wheel. This message is synthetic
// But semantically it belongs to the user's real action, and the shared policy will classify it as hiddenSynthetic; if there is no dedicated branch, it will be skipped.
// Assert: The turnHeader/userInput line produced by the cold path is literally equal to the live projection on the relevant field (origin/executionKind/
// text/workflowLaunch), and there is no helper line.
describe("workflow-direct-launch launches cold recovery", () => {
  const workflowLaunch = {
    runId: "dwfrun-9",
    toolCallId: "launch-abc",
    name: "deep-research",
    scope: "global" as const,
    path: "/home/u/.pixcode/workflows/deep-research.ts",
    args: { topic: "adaptive concurrency" },
    description: "Deep-dive a topic",
  };
  const launchText = 'Started the saved workflow "deep-research" (global) as run dwfrun-9.';
  // The settings turn of GUI "Configuration" (docs/dynamic-workflow/launch.md "The settings turn"): the same cold path, metadata
  // No scope / path, just one more amend.
  const settingsLaunch = {
    runId: "dwfrun-10",
    toolCallId: "settings-abc",
    name: "deep-research",
    amend: {
      predecessorRunId: "dwfrun-9",
      maxConcurrency: { from: 13, to: 4 },
      ceiling: 13,
    },
  };

  function launchMessage(meta: object = workflowLaunch): MessageWithParts {
    return syntheticUserMessage("message-launch-1", launchText, 1_700_000_000_000, {
      source: "workflow_launch",
      visibility: "user-visible",
      metadata: { workflowLaunch: meta },
      semantics: {
        origin: "real_user",
        kind: "user_prompt",
        source: "workflow_launch",
        uiVisibility: "visible",
        providerVisibility: "visible",
        transcriptVisibility: "visible",
      } as MessageWithParts["info"]["semantics"],
    });
  }

  // Related field projection: stable across live/cold (excluding rowId / turnId / createdAt identity difference fields).
  function relevantRow(row: Record<string, unknown>): Record<string, unknown> {
    return {
      kind: row.kind,
      origin: row.origin,
      ...(row.executionKind !== undefined ? { executionKind: row.executionKind } : {}),
      ...(row.state !== undefined ? { state: row.state } : {}),
      ...(row.text !== undefined ? { text: row.text } : {}),
      ...(row.workflowLaunch !== undefined ? { workflowLaunch: row.workflowLaunch } : {}),
    };
  }

  function liveRows(meta: object = workflowLaunch): Record<string, unknown>[] {
    const projection = new ProductProjection("s1", "epoch");
    const base = (seq: number) => ({
      id: `event-${seq}` as never,
      sessionId: "s1" as never,
      traceId: "trace-live" as never,
      sequenceNumber: seq,
      timestamp: new Date(1_700_000_000_000 + seq),
    });
    const events: SessionEvent[] = [
      {
        ...base(1),
        type: SessionEventType.SessionCreated,
        payload: { mode: "default", contextWindow: 200_000 },
      } as unknown as SessionEvent,
      {
        ...base(2),
        turnId: "turn-launch" as never,
        type: SessionEventType.TurnStarted,
        payload: {
          turnNumber: 1,
          input: launchText,
          messageId: "message-launch-1",
          executionKind: "controlOnly",
          inputSource: "workflow_launch",
          workflowLaunch: meta,
        },
      } as unknown as SessionEvent,
      {
        ...base(3),
        turnId: "turn-launch" as never,
        type: SessionEventType.TurnComplete,
        payload: {
          response: "",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 0,
          resultType: "success",
        },
      } as unknown as SessionEvent,
    ];
    for (const event of events) projection.applyEvent(event);
    return projection
      .getSnapshot()
      .rows.window.map((row) => relevantRow(row as Record<string, unknown>));
  }

  it("Cold recovery rebuilds double rows (origin=workflowLaunch + metadata) and is verbatim equal to live projection related fields, no helper rows", () => {
    const { projection } = reduce([launchMessage()]);
    const coldRows = projection
      .getSnapshot()
      .rows.window.map((row) => relevantRow(row as Record<string, unknown>));

    expect(coldRows).toEqual([
      {
        kind: "turnHeader",
        origin: "workflowLaunch",
        executionKind: "controlOnly",
        state: "completedSuccess",
        workflowLaunch,
      },
      {
        kind: "userInput",
        origin: "workflowLaunch",
        text: launchText,
        workflowLaunch,
      },
    ]);
    // Hot and cold are the same: related fields are equal verbatim (except for identity fields such as rowId/turnId).
    expect(coldRows).toEqual(liveRows());
  });

  it("Set the wheel (without scope / path, with amend block) to take the same cold path, hot and cold are the same shape", () => {
    const { projection } = reduce([launchMessage(settingsLaunch)]);
    const coldRows = projection
      .getSnapshot()
      .rows.window.map((row) => relevantRow(row as Record<string, unknown>));

    expect(coldRows).toEqual([
      {
        kind: "turnHeader",
        origin: "workflowLaunch",
        executionKind: "controlOnly",
        state: "completedSuccess",
        workflowLaunch: settingsLaunch,
      },
      {
        kind: "userInput",
        origin: "workflowLaunch",
        text: launchText,
        workflowLaunch: settingsLaunch,
      },
    ]);
    expect(coldRows).toEqual(liveRows(settingsLaunch));
  });
});

// docs/dynamic-workflow/transcript-and-notifications.md: cold path reads back boundaries from user message metadata,
// Falls on the same TurnStarted field as the hot path; non-non-negative integers are treated as absent.
describe("epilogueStart cold recovery", () => {
  function turnStartedOf(events: SessionEvent[], messageId: string) {
    return events.find(
      (event) =>
        event.type === SessionEventType.TurnStarted &&
        (event.payload as { messageId?: string }).messageId === messageId,
    );
  }

  it("metadata.epilogueStart → TurnStarted.epilogueStart → userInput line", () => {
    const ask = userMessage("u-ask", "Summarize\n\n---\nStandard", 1000);
    ask.info.metadata = { epilogueStart: 9 };
    const nudge = userMessage("u-nudge", "You ended your turn without submitting a result.", 2000);
    nudge.info.metadata = { epilogueStart: 0 };
    const plain = userMessage("u-plain", "plain", 3000);
    const bogus = userMessage("u-bogus", "bogus", 4000);
    bogus.info.metadata = { epilogueStart: -3 };
    const events = synthesizeEventsFromMessages([ask, nudge, plain, bogus], { sessionId: "s1" });
    expect(turnStartedOf(events, "u-ask")?.payload).toMatchObject({ epilogueStart: 9 });
    expect(turnStartedOf(events, "u-nudge")?.payload).toMatchObject({ epilogueStart: 0 });
    expect(turnStartedOf(events, "u-plain")?.payload).not.toHaveProperty("epilogueStart");
    expect(turnStartedOf(events, "u-bogus")?.payload).not.toHaveProperty("epilogueStart");

    const projection = new ProductProjection("s1", "epoch");
    for (const event of events) projection.applyEvent(event);
    const rows = projection.getSnapshot().rows.window.filter((row) => row.kind === "userInput");
    expect(rows.map((row) => (row.kind === "userInput" ? row.epilogueStart : null))).toEqual([
      9,
      0,
      undefined,
      undefined,
    ]);
  });
});

it("cold canonical input retains Gen UI context for edit/retry while rows expose only text", () => {
  const message = userMessage("gen-ui-input", "Question", 1000);
  const genUiContext = [{ path: "/project/page.html", state: "FROZEN_CONTEXT" }];
  message.info.metadata = {
    conversationInputIntent: {
      sourceCommandId: "gen-ui-command",
      queueItemId: "gen-ui-queue",
      clientId: "desktop",
      kind: "sendText",
      text: "Question",
      genUiContext,
      attachments: [],
      delivery: { requested: "startNow", admitted: "startNow" },
      order: { admissionSeq: 1 },
      steer: { state: "notRequested" },
      dispatch: { state: "drained" },
      admittedAt: 999,
    },
  };
  const { projection } = reduce([
    message,
    assistantMessage("gen-ui-reply", "gen-ui-input", "Done", 1001),
  ]);
  expect(projection.resolveEditTargetByEntityId("gen-ui-input")?.intent).toMatchObject({
    text: "Question",
    genUiContext,
  });
  expect(JSON.stringify(projection.getSnapshot().rows)).not.toContain("FROZEN_CONTEXT");
});
