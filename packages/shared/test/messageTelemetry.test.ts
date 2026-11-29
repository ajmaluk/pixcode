import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildConversationRewindTelemetryEvent,
  buildPermissionPromptResultTelemetryEvent,
  buildWorkflowRunResultTelemetryEvent,
  ConversationTelemetryEngine,
  createPermissionPromptShownClock,
  resolveConversationRewindTarget,
  resolveSendAckSettlement,
  WORKFLOW_RUN_RESULT_STATUSES,
  WORKFLOW_RUN_STOP_REASONS,
} from "@pixcode/shared/conversation-telemetry";
import { resetMessageTelemetryForTest } from "@pixcode/shared/conversation-telemetry/messageTelemetry";
import {
  normalizeToolErrorCode,
  sanitizeTelemetryEventDetail,
  sanitizeToolErrorCode,
} from "@pixcode/shared";
import type { ConversationTelemetryInput } from "@pixcode/shared/pixcode-protocol-v4";

describe("message first ring timing and independent notification", () => {
  const engines: ConversationTelemetryEngine[] = [];
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose();
    resetMessageTelemetryForTest();
  });
  function setup(start = true) {
    const reports: Array<{ elementName: string; eventExtraDetail: Record<string, string> }> = [];
    let seq = 0;
    const engine = new ConversationTelemetryEngine({
      workspaceScopeKey: "test",
      now: () => 100 + seq,
      platform: { reportTelemetryEvent: async () => {}, reportArmsCustomEvent: async () => {} },
      reportEvent: async (report) => {
        reports.push(report);
      },
    });
    engines.push(engine);
    engine.acceptPromptSeed({
      sessionId: "s",
      sourceCommandId: "c",
      sendTime: 100,
      extraDetail: {},
    });
    const fact = (fields: Record<string, unknown>) =>
      engine.handleFact({
        version: 1,
        sessionId: "s",
        sourceCommandId: "c",
        turnId: "t",
        eventId: `e${++seq}`,
        eventSeq: seq,
        occurredAt: 100 + seq,
        ...fields,
      } as ConversationTelemetryInput);
    if (start) fact({ kind: "turn.started" });
    const request = (requestId: string, querySource = "main_turn") =>
      fact({
        kind: "model.request.status",
        requestId,
        status: "model_request_started",
        providerId: "p",
        modelId: "m",
        querySource,
        transport: "http",
        attempt: 1,
        maxAttempts: 2,
      });
    const metrics = (
      requestId: string,
      inputTokens = 100,
      cacheReadTokens: number | undefined = 20,
      querySource = "main_turn",
    ) =>
      fact({
        kind: "model.request.metrics",
        requestId,
        providerId: "p",
        modelId: "m",
        querySource,
        durationMs: 5,
        inputTokens,
        cacheReadTokens,
      });
    const output = () =>
      fact({ kind: "stream.chunk", channel: "text", firstChunk: true, chunkLength: 4 });
    const finish = async () => {
      fact({ kind: "turn.terminal", status: "success" });
      await engine.flushReportsForTest();
      return reports.find((r) => r.elementName === "message_completion")!.eventExtraDetail;
    };
    return { fact, request, metrics, output, finish, engine, reports };
  }
  it("A retry B after no output, A's late metrics do not pollute B", async () => {
    const t = setup();
    t.request("A");
    t.request("B");
    t.output();
    t.metrics("A", 900);
    t.metrics("B", 100);
    expect(await t.finish()).toMatchObject({
      ttft_request_id: "B",
      ttft_input_tokens: "100",
      ttft_cached_input_tokens: "20",
    });
  });
  it("metrics precede tool_call, the first response of the tool remains the same as the request usage", async () => {
    const t = setup();
    t.request("A");
    t.metrics("A", 100, 0);
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "tool", toolName: "Read" });
    expect(await t.finish()).toMatchObject({
      ttft_request_id: "A",
      ttft_output_kind: "tool",
      ttft_input_tokens: "100",
      ttft_cached_input_tokens: "0",
    });
  });
  it("After the first freeze, B is completed first, A is completed later, and only A is still taken.", async () => {
    const t = setup();
    t.request("A");
    t.output();
    t.request("B");
    t.metrics("B", 900);
    t.metrics("A", 100);
    expect(await t.finish()).toMatchObject({ ttft_request_id: "A", ttft_input_tokens: "100" });
  });
  it("When there is no output, the received metrics are not regarded as the first response.", async () => {
    const t = setup();
    t.request("A");
    t.metrics("A");
    expect(await t.finish()).toMatchObject({
      time_to_first_token: "-1",
      ttft_output_kind: "none",
      ttft_request_id: "",
      ttft_input_tokens: "",
      ttft_cached_input_tokens: "",
    });
  });
  it.each(["compact", "session_title", "subagent"])(
    "%s request does not switch candidate, metrics do not pollute main turn",
    async (source) => {
      const t = setup();
      t.request("A");
      t.request("side", source);
      t.metrics("side", 900, 800, source);
      t.output();
      t.metrics("A");
      expect(await t.finish()).toMatchObject({ ttft_request_id: "A", ttft_input_tokens: "100" });
    },
  );
  it("The old CLI can still be completed when it only has usage.delta, and the first ring token does not guess the cumulative value.", async () => {
    const t = setup();
    t.request("A");
    t.output();
    t.fact({
      kind: "usage.delta",
      requestId: "A",
      inputTokens: 900,
      outputTokens: 2,
      totalTokens: 902,
      reasoningTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    expect(await t.finish()).toMatchObject({
      is_first_message: "unknown",
      send_mode: "unknown",
      input_tokens: "900",
      ttft_input_tokens: "",
      ttft_cached_input_tokens: "",
    });
  });
  it.each([true, false])(
    "admission before started=%s, sharing eventId does not deduplicate against each other",
    async (before) => {
      const t = setup(false);
      const admission = () =>
        t.fact({
          kind: "turn.admission",
          eventId: "start",
          isFirstMessage: false,
          sendMode: "queued",
        });
      if (before) admission();
      t.fact({ kind: "turn.started", eventId: "start" });
      if (!before) admission();
      t.request("A");
      t.output();
      t.fact({
        kind: "model.request.status",
        eventId: "complete",
        status: "model_request_completed",
        requestId: "A",
        providerId: "p",
        modelId: "m",
        transport: "http",
        durationMs: 5,
      });
      t.fact({
        kind: "model.request.metrics",
        eventId: "complete",
        requestId: "A",
        providerId: "p",
        modelId: "m",
        durationMs: 5,
        inputTokens: 100,
      });
      const detail = await t.finish();
      expect(detail).toMatchObject({
        is_first_message: "0",
        send_mode: "queued",
        ttft_input_tokens: "100",
        ttft_cached_input_tokens: "",
      });
      t.metrics("A", 900);
      await t.engine.flushReportsForTest();
      expect(t.reports.filter((r) => r.elementName === "message_completion")).toHaveLength(1);
      expect(detail.ttft_input_tokens).toBe("100");
      expect(
        t.reports.find((r) => r.elementName === "send_btn")!.eventExtraDetail,
      ).not.toHaveProperty("send_mode");
      for (const r of t.reports.filter((r) => r.elementName === "agent_step"))
        expect(r.eventExtraDetail).not.toHaveProperty("is_first_message");
    },
  );
  it("Even if the child request reuses the requestId, it cannot overwrite the parent's first round.", async () => {
    const t = setup();
    t.request("A");
    t.output();
    t.metrics("A", 100, 20);
    t.fact({
      kind: "subagent.lifecycle",
      phase: "spawned",
      agentId: "agent",
      childSessionId: "child",
      parentToolCallId: "tool",
      background: false,
    });
    t.fact({
      kind: "model.request.metrics",
      sessionId: "child",
      requestId: "A",
      providerId: "p",
      modelId: "m",
      querySource: "main_turn",
      durationMs: 5,
      inputTokens: 900,
      cacheReadTokens: 800,
    });
    t.fact({
      kind: "subagent.lifecycle",
      phase: "stopped",
      agentId: "agent",
      childSessionId: "child",
      parentToolCallId: "tool",
      background: false,
    });
    expect(await t.finish()).toMatchObject({
      ttft_request_id: "A",
      ttft_input_tokens: "100",
      ttft_cached_input_tokens: "20",
    });
  });
});

describe("Edit, resend and roll back buried points", () => {
  const engines: ConversationTelemetryEngine[] = [];
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose();
    resetMessageTelemetryForTest();
  });

  it("send_type is frozen with seed to send_btn, completion and each step", async () => {
    const reports: Array<{ elementName: string; eventExtraDetail: Record<string, string> }> = [];
    let seq = 0;
    const engine = new ConversationTelemetryEngine({
      workspaceScopeKey: "test",
      now: () => 100 + seq,
      platform: { reportTelemetryEvent: async () => {}, reportArmsCustomEvent: async () => {} },
      reportEvent: async (report) => {
        reports.push(report);
      },
    });
    engines.push(engine);
    engine.acceptPromptSeed({
      sessionId: "s",
      sourceCommandId: "edit-cmd",
      sendTime: 100,
      extraDetail: { message_source: "chat", send_type: "edit" },
    });
    const fact = (fields: Record<string, unknown>) =>
      engine.handleFact({
        version: 1,
        sessionId: "s",
        sourceCommandId: "edit-cmd",
        turnId: "t",
        eventId: `e${++seq}`,
        eventSeq: seq,
        occurredAt: 100 + seq,
        ...fields,
      } as ConversationTelemetryInput);
    fact({ kind: "turn.started" });
    fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "tool", toolName: "Read" });
    fact({ kind: "tool.lifecycle", phase: "completed", toolCallId: "tool", toolName: "Read" });
    fact({ kind: "turn.terminal", status: "success" });
    await engine.flushReportsForTest();
    const names = reports.map((r) => r.elementName);
    expect(names).toContain("send_btn");
    expect(names).toContain("message_completion");
    expect(names).toContain("agent_step");
    for (const r of reports) expect(r.eventExtraDetail.send_type).toBe("edit");
  });

  it("The editing ACK of file conflict is directly blocked and does not enter the waiting stage for rendering.", () => {
    expect(
      resolveSendAckSettlement({
        status: "accepted",
        result: { type: "editUserQuery", disposition: "blocked" },
      }),
    ).toEqual({ kind: "settle", status: "fail", ackStatus: "accepted", reasonCode: "blocked" });
    expect(
      resolveSendAckSettlement({
        status: "accepted",
        result: { type: "editUserQuery", disposition: "rewind" },
      }),
    ).toEqual({ kind: "awaitRender", ackStatus: "accepted" });
  });

  const rows = [
    {
      kind: "turnHeader",
      rowId: 1,
      turnId: "t1",
      sourceCommandId: "c1",
      state: "completedSuccess",
    },
    { kind: "userInput", rowId: 2, turnId: "t1" },
    {
      kind: "turnHeader",
      rowId: 10,
      turnId: "t2",
      sourceCommandId: "c2",
      state: "failed",
      fileChanges: { files: 3 },
    },
    { kind: "userInput", rowId: 11, turnId: "t2" },
    { kind: "assistant", rowId: 12, turnId: "t2" },
    { kind: "turnHeader", rowId: 20, turnId: "t3", sourceCommandId: "c3", state: "running" },
  ];

  it("The target round is taken from the turnHeader where the user row is located, and the number of discarded rounds includes all subsequent rounds.", () => {
    expect(resolveConversationRewindTarget(rows, 11)).toEqual({
      targetMessageId: "c2",
      targetTurnState: "failed",
      targetTurnFiles: "3",
      discardedTurns: 2,
    });
    expect(resolveConversationRewindTarget(rows, 99)).toEqual({
      targetMessageId: "",
      targetTurnState: "unknown",
      targetTurnFiles: "",
      discardedTurns: 0,
    });
  });

  it("Edited repost: accepted / blocked / rejected and reason whitelist", () => {
    const target = resolveConversationRewindTarget(rows, 11);
    const base = { action: "edit_resend" as const, sessionId: "s", commandId: "cmd", target };
    const accepted = buildConversationRewindTelemetryEvent({
      ...base,
      workspaceMode: "rewind",
      ack: { status: "accepted", result: { type: "editUserQuery", disposition: "rewind" } },
    });
    expect(accepted).toMatchObject({
      elementName: "conversation_rewind",
      eventRegion: "chat",
      eventType: "result",
      talkId: "s",
      messageId: "cmd",
    });
    expect(accepted.eventExtraDetail).toEqual({
      action: "edit_resend",
      workspace_mode: "rewind",
      result: "accepted",
      ack_status: "accepted",
      blocked_reason: "",
      target_message_id: "c2",
      target_turn_state: "failed",
      target_turn_files: "3",
      discarded_turns: "2",
      restored_files: "",
    });
    const blocked = (reasonCode: string) =>
      buildConversationRewindTelemetryEvent({
        ...base,
        workspaceMode: "rewind",
        ack: {
          status: "accepted",
          result: { type: "editUserQuery", disposition: "blocked", reasonCode },
        },
      }).eventExtraDetail;
    expect(blocked("guard.workspaceRewindUnsafeFiles")).toMatchObject({
      result: "blocked",
      blocked_reason: "unsafe_files",
    });
    // Unknown reasonCode is not transparently transmitted as is.
    expect(blocked("guard.somethingNew /secret/path")).toMatchObject({ blocked_reason: "other" });
    expect(
      buildConversationRewindTelemetryEvent({ ...base, ack: { status: "stale" } }).eventExtraDetail,
    ).toMatchObject({ result: "rejected", ack_status: "stale", workspace_mode: "preserve" });
    expect(
      buildConversationRewindTelemetryEvent({ ...base, ack: { status: "weird" } }).eventExtraDetail
        .ack_status,
    ).toBe("other");
  });

  it("Undo files only: only applied=true will be considered successful and the number of files will be included.", () => {
    const target = resolveConversationRewindTarget(rows, 10);
    const event = (applied: boolean) =>
      buildConversationRewindTelemetryEvent({
        action: "file_only",
        sessionId: "s",
        commandId: "cmd",
        target,
        ack: {
          status: "accepted",
          result: { type: "applyFileRewind", applied, preview: { safeFiles: [{}, {}] } },
        },
      }).eventExtraDetail;
    expect(event(true)).toMatchObject({
      action: "file_only",
      workspace_mode: "",
      result: "accepted",
      restored_files: "2",
      discarded_turns: "",
    });
    expect(event(false)).toMatchObject({
      result: "blocked",
      blocked_reason: "not_applied",
      restored_files: "",
    });
  });
});

describe("Authorization pop-up window results are buried", () => {
  const base = {
    sessionId: "s",
    messageId: "cmd-1",
    toolName: "Write",
    toolCallId: "toolu_1",
    fromSubagent: false,
    askMode: "build",
    shownAt: 1_000,
    respondedAt: 6_500,
    ackStatus: "accepted",
  };

  it("V4 optionId is mapped to a stable enumeration, and unknown optionId is classified by kind", () => {
    const option = (optionId: string, kind?: string) =>
      buildPermissionPromptResultTelemetryEvent({ ...base, option: { optionId, kind } })
        .eventExtraDetail.option;
    expect(option("allowOnce", "allowOnce")).toBe("allow_once");
    expect(option("allowAlways", "allowAlways")).toBe("allow_project");
    expect(option("allowSession", "allowAlways")).toBe("allow_session");
    expect(option("fullAccess", "custom")).toBe("allow_full_access");
    expect(option("allowAndSwitchGuarded")).toBe("allow_switch_guarded");
    expect(option("deny", "deny")).toBe("deny");
    expect(option("workflowRefine", "custom")).toBe("workflow_refine");
    expect(option("somethingNew", "allowAlways")).toBe("allow_always_other");
    expect(option("somethingNew", "custom")).toBe("other");
  });

  it("Complete fields: waiting time, whether to write reasons, sub-agent source", () => {
    const event = buildPermissionPromptResultTelemetryEvent({
      ...base,
      option: { optionId: "deny", kind: "deny" },
      feedback: "  do not write  ",
      fromSubagent: true,
      modeSwitch: "choose",
    });
    expect(event).toMatchObject({
      elementName: "permission_prompt_result",
      eventRegion: "chat",
      eventType: "result",
      talkId: "s",
      messageId: "cmd-1",
    });
    expect(event.eventExtraDetail).toEqual({
      option: "deny",
      has_feedback: "1",
      tool_name: "Write",
      tool_call_id: "toolu_1",
      from_subagent: "1",
      ask_mode: "build",
      mode_switch: "choose",
      wait_ms: "5500",
      ack: "accepted",
    });
    // The feedback text does not appear in any fields.
    expect(JSON.stringify(event)).not.toContain("do not write");
  });

  it("Blank feedback does not count as written reasons; non-compliant signs and unknown values ​​are not transparently transmitted", () => {
    const detail = buildPermissionPromptResultTelemetryEvent({
      ...base,
      messageId: "",
      option: { optionId: "deny", kind: "deny" },
      feedback: "   ",
      toolName: "Bash /etc/passwd",
      toolCallId: "x".repeat(200),
      askMode: undefined,
      modeSwitch: "weird",
      shownAt: undefined,
      ackStatus: "rejected",
    });
    expect(detail).not.toHaveProperty("messageId");
    expect(detail.eventExtraDetail).toMatchObject({
      has_feedback: "0",
      tool_name: "other",
      tool_call_id: "",
      ask_mode: "",
      mode_switch: "",
      wait_ms: "",
      ack: "failed",
    });
    // Feedback filled in during approval will be ignored and does not count as written reasons.
    expect(
      buildPermissionPromptResultTelemetryEvent({
        ...base,
        option: { optionId: "allowOnce" },
        feedback: "ignored",
      }).eventExtraDetail.has_feedback,
    ).toBe("0");
    // duplicate is considered to have taken effect; noop (the inbox/gateway determines that there is nothing to do) is single column; the rest is considered a failure.
    const ack = (ackStatus: string) =>
      buildPermissionPromptResultTelemetryEvent({
        ...base,
        option: { optionId: "deny" },
        ackStatus,
      }).eventExtraDetail.ack;
    expect([ack("duplicate"), ack("noop"), ack("failed"), ack("stale")]).toEqual([
      "accepted",
      "noop",
      "failed",
      "failed",
    ]);
    expect(
      buildPermissionPromptResultTelemetryEvent({
        ...base,
        toolName: "mcp__dbx__dbx_execute_query",
        option: { optionId: "allowOnce" },
      }).eventExtraDetail.tool_name,
    ).toBe("mcp__dbx__dbx_execute_query");
  });

  it("The first appearance time is recorded according to interaction: switching away and coming back will not reset, and the oldest one will be discarded if it exceeds the upper limit.", () => {
    const clock = createPermissionPromptShownClock(2);
    clock.markShown("p1", 1_000);
    // Switch to another session (p2 appears) and then return to p1: p1 still counts as the first appearance.
    clock.markShown("p2", 2_000);
    clock.markShown("p1", 9_000);
    expect(clock.claimReport("p1", "failed")).toEqual({ report: true, shownAt: 1_000 });
    clock.markShown("p3", 3_000);
    // Upper limit 2: The oldest p1 among p1, p2, and p3 is discarded.
    expect(clock.claimReport("p1", "failed")).toEqual({ report: true, shownAt: undefined });
    expect(clock.claimReport("p3", "failed")).toEqual({ report: true, shownAt: 3_000 });
  });

  it("claimReport: Accepted and then closed. Repeated responses will no longer be reported or timed; failed / noop will not be closed.", () => {
    const clock = createPermissionPromptShownClock();
    clock.markShown("dup", 1_000);
    expect(clock.claimReport("dup", "accepted")).toEqual({ report: true, shownAt: 1_000 });
    // Double-click/connect dots before the pop-up window disappears: CLI still returns accepted, but no longer reports it.
    clock.markShown("dup", 1_100);
    expect(clock.claimReport("dup", "accepted")).toEqual({ report: false });
    expect(clock.claimReport("dup", "failed")).toEqual({ report: false });

    // failed → accepted: Report both times, using the same starting point.
    clock.markShown("retry", 2_000);
    expect(clock.claimReport("retry", "failed")).toEqual({ report: true, shownAt: 2_000 });
    clock.markShown("retry", 2_500);
    expect(clock.claimReport("retry", "accepted")).toEqual({ report: true, shownAt: 2_000 });
    expect(clock.claimReport("retry", "duplicate")).toEqual({ report: false });

    // The noop cannot prove that the response was delivered: subsequent valid responses are reported as usual.
    clock.markShown("noop", 3_000);
    expect(clock.claimReport("noop", "noop")).toEqual({ report: true, shownAt: 3_000 });
    expect(clock.claimReport("noop", "accepted")).toEqual({ report: true, shownAt: 3_000 });
    expect(clock.claimReport("noop", "accepted")).toEqual({ report: false });
  });
});

describe("Tool failure reason code agent_step.error_code", () => {
  const engines: ConversationTelemetryEngine[] = [];
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose();
    resetMessageTelemetryForTest();
  });

  it("Whitelist normalization: the naming code is converted to lowercase, 1-4 digits are written as h<number>, the rest other, and unknown are missing", () => {
    expect(normalizeToolErrorCode("TOOL_TIMEOUT")).toBe("tool_timeout");
    expect(normalizeToolErrorCode("tool_timeout")).toBe("tool_timeout");
    expect(normalizeToolErrorCode(" INVALID_INPUT ")).toBe("invalid_input");
    expect(normalizeToolErrorCode("TOOL_EXECUTION_FAILED")).toBe("tool_execution_failed");
    expect(normalizeToolErrorCode("agent_child_runtime_failed")).toBe("agent_child_runtime_failed");
    expect(normalizeToolErrorCode("8")).toBe("h8");
    expect(normalizeToolErrorCode("1302")).toBe("h1302");
    expect(normalizeToolErrorCode("12345")).toBe("other");
    expect(normalizeToolErrorCode("-32001")).toBe("other");
    expect(normalizeToolErrorCode("webfetch_fetch_failed")).toBe("other");
    expect(normalizeToolErrorCode("Error")).toBe("other");
    expect(normalizeToolErrorCode("ENOENT: no such file '/home/u/secret.txt'")).toBe("other");
    expect(normalizeToolErrorCode("")).toBe("unknown");
    expect(normalizeToolErrorCode(undefined)).toBe("unknown");
  });

  it("The whitelist is synchronized with the code hard-coded in the CLI's CoreErrorType, AgentErrorCode and fact.", () => {
    const cliSource = (path: string) =>
      readFileSync(new URL(`../../../apps/pixcode-cli/packages/${path}`, import.meta.url), "utf8");
    const constValues = (source: string, name: string) => {
      const body = new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const;`, "u").exec(
        source,
      )?.[1];
      return [...(body ?? "").matchAll(/:\s*"([a-z_]+)"/gu)].map((m) => m[1]!);
    };
    const agentCodes = constValues(cliSource("contracts/src/tools/agent.ts"), "AgentErrorCode");
    expect(agentCodes).toHaveLength(4);
    for (const code of agentCodes) {
      expect(normalizeToolErrorCode(code)).toBe(code);
      expect(sanitizeToolErrorCode(code)).toBe(code);
    }
    // The hard-coded errorCode in the fact normalizer (such as USER_INTERRUPT for a turn stopped by the user) must also be recognized.
    const factCodes = [
      ...cliSource("bootstrap/src/pixcode-protocol-v4/conversation-telemetry-facts.ts").matchAll(
        /errorCode: "([A-Z_]+)"/gu,
      ),
    ].map((m) => m[1]!);
    expect(factCodes.length).toBeGreaterThan(0);
    for (const code of factCodes) {
      expect(normalizeToolErrorCode(code)).toBe(code.toLowerCase());
    }
    const source = cliSource("contracts/src/errors/index.ts");
    const block = /export const CoreErrorType = \{([\s\S]*?)\} as const;/u.exec(source)?.[1] ?? "";
    const types = [...block.matchAll(/:\s*"([a-z_]+)"/gu)].map((m) => m[1]!);
    expect(types).toHaveLength(27);
    for (const type of types) {
      expect(normalizeToolErrorCode(type.toUpperCase())).toBe(type);
      expect(sanitizeToolErrorCode(type)).toBe(type);
    }
  });

  it("Only the values ​​after normalization are allowed out of the net pocket, and they are idempotent.", () => {
    for (const raw of ["TOOL_TIMEOUT", "8", "x", undefined, "agent_unknown_type"]) {
      const normalized = normalizeToolErrorCode(raw);
      expect(sanitizeToolErrorCode(normalized)).toBe(normalized);
    }
    expect(sanitizeToolErrorCode("")).toBe("");
    expect(sanitizeToolErrorCode("TOOL_TIMEOUT")).toBe("other");
    expect(sanitizeToolErrorCode("8")).toBe("other");
    expect(sanitizeToolErrorCode("h12345")).toBe("other");
    expect(sanitizeToolErrorCode("/Users/me/.ssh/id_rsa")).toBe("other");
    expect(
      sanitizeTelemetryEventDetail("agent_step", {
        error_code: "ENOENT /home/u/a.txt",
        error_msg: "ENOENT /home/u/a.txt",
      }),
    ).toMatchObject({ error_code: "other", error_msg: "[redacted]" });
    expect(sanitizeTelemetryEventDetail("agent_step", { error_code: "h8" }).error_code).toBe("h8");
    // Fields with the same name in other events (automated creation results) are not affected.
    expect(
      sanitizeTelemetryEventDetail("automation_create_result", { error_code: "limit" }).error_code,
    ).toBe("limit");
  });

  function setup() {
    const reports: Array<{ elementName: string; eventExtraDetail: Record<string, string> }> = [];
    let seq = 0;
    const engine = new ConversationTelemetryEngine({
      workspaceScopeKey: "test",
      now: () => 100 + seq,
      platform: { reportTelemetryEvent: async () => {}, reportArmsCustomEvent: async () => {} },
      reportEvent: async (report) => {
        reports.push(report);
      },
    });
    engines.push(engine);
    engine.acceptPromptSeed({
      sessionId: "s",
      sourceCommandId: "c",
      sendTime: 100,
      extraDetail: {},
    });
    const fact = (fields: Record<string, unknown>) =>
      engine.handleFact({
        version: 1,
        sessionId: "s",
        sourceCommandId: "c",
        turnId: "t",
        eventId: `e${++seq}`,
        eventSeq: seq,
        occurredAt: 100 + seq,
        ...fields,
      } as ConversationTelemetryInput);
    const steps = async () => {
      await engine.flushReportsForTest();
      return reports.filter((r) => r.elementName === "agent_step").map((r) => r.eventExtraDetail);
    };
    fact({ kind: "turn.started" });
    return { fact, steps };
  }

  it("The errorCode of the CLI tool final state goes all the way to the failed tool step; the successful and non-tool steps are empty strings", async () => {
    const t = setup();
    t.fact({ kind: "stream.chunk", channel: "text", firstChunk: true, chunkLength: 4 });
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "edit", toolName: "Edit" });
    t.fact({
      kind: "tool.lifecycle",
      phase: "failed",
      toolCallId: "edit",
      toolName: "Edit",
      errorCode: "8",
      errorMessage: "String to replace not found in /home/u/a.ts",
    });
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "fetch", toolName: "WebFetch" });
    t.fact({
      kind: "tool.lifecycle",
      phase: "failed",
      toolCallId: "fetch",
      toolName: "WebFetch",
      errorCode: "TOOL_TIMEOUT",
      errorMessage: "timed out",
    });
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "bare", toolName: "Bash" });
    t.fact({ kind: "tool.lifecycle", phase: "failed", toolCallId: "bare", toolName: "Bash" });
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "read", toolName: "Read" });
    t.fact({ kind: "tool.lifecycle", phase: "completed", toolCallId: "read", toolName: "Read" });
    t.fact({ kind: "turn.terminal", status: "success" });
    const steps = await t.steps();
    const byTool = (name: string) => steps.find((s) => s.tool_name === name)!;
    expect(byTool("Edit")).toMatchObject({
      status: "fail",
      error_type: "TOOL_EXEC_ERROR",
      error_code: "h8",
    });
    expect(byTool("WebFetch")).toMatchObject({ status: "fail", error_code: "tool_timeout" });
    expect(byTool("Bash")).toMatchObject({ status: "fail", error_code: "unknown" });
    expect(byTool("Read")).toMatchObject({ status: "success", error_code: "" });
    const generation = steps.find((s) => s.step_type === "generation")!;
    expect(generation.error_code).toBe("");
    for (const step of steps) expect(Object.hasOwn(step, "error_code")).toBe(true);
  });

  it("The tool step that was closed when the entire round failed has no tool-level code and is recorded as unknown.", async () => {
    const t = setup();
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "bash", toolName: "Bash" });
    t.fact({ kind: "turn.terminal", status: "failed", errorCode: "MODEL_ERROR" });
    const steps = await t.steps();
    expect(steps.find((s) => s.tool_name === "Bash")).toMatchObject({
      status: "fail",
      error_code: "unknown",
    });
  });

  it("The Agent summary step of the background sub-agent takes the errorCode of the sub-session turn.terminal", async () => {
    const t = setup();
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "agent", toolName: "Agent" });
    t.fact({
      kind: "subagent.lifecycle",
      phase: "spawned",
      agentId: "a1",
      childSessionId: "child",
      parentToolCallId: "agent",
      background: true,
    });
    t.fact({ kind: "tool.lifecycle", phase: "completed", toolCallId: "agent", toolName: "Agent" });
    t.fact({
      sessionId: "child",
      kind: "turn.terminal",
      status: "failed",
      errorCode: "MODEL_RATE_LIMITED",
      errorMessage: "429 quota",
    });
    const steps = await t.steps();
    const summary = steps.find((s) => s.tool_name === "Agent" && s.status === "fail");
    expect(summary).toMatchObject({ error_code: "model_rate_limited" });
  });

  it("When the background sub-agent is stopped by the user, the Agent summary step is recorded as user_interrupt instead of other", async () => {
    const t = setup();
    t.fact({ kind: "tool.lifecycle", phase: "started", toolCallId: "agent", toolName: "Agent" });
    t.fact({
      kind: "subagent.lifecycle",
      phase: "spawned",
      agentId: "a1",
      childSessionId: "child",
      parentToolCallId: "agent",
      background: true,
    });
    t.fact({ kind: "tool.lifecycle", phase: "completed", toolCallId: "agent", toolName: "Agent" });
    t.fact({
      sessionId: "child",
      kind: "turn.terminal",
      status: "interrupted",
      errorCode: "USER_INTERRUPT",
    });
    const steps = await t.steps();
    const summary = steps.find((s) => s.tool_name === "Agent" && s.status === "fail");
    expect(summary).toMatchObject({ error_code: "user_interrupt" });
  });
});

describe("Workflow run results workflow_run_result", () => {
  const engines: ConversationTelemetryEngine[] = [];
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose();
    resetMessageTelemetryForTest();
  });

  const base = { sessionId: "s", sourceCommandId: "launch-1", runId: "dwfrun-1", actorCount: 2 };

  it("The final state and stop reason are normalized according to the white list; when it is not stopped, stop_reason is an empty string.", () => {
    const detail = (status?: string, stopReason?: string) =>
      buildWorkflowRunResultTelemetryEvent({ ...base, status, stopReason }).eventExtraDetail;
    expect(detail("completed")).toEqual({
      workflow_run_id: "dwfrun-1",
      status: "completed",
      stop_reason: "",
      actor_count: "2",
    });
    expect(detail("errored", "user")).toMatchObject({ status: "errored", stop_reason: "" });
    for (const reason of WORKFLOW_RUN_STOP_REASONS) {
      expect(detail("stopped", reason)).toMatchObject({ status: "stopped", stop_reason: reason });
    }
    // The reason for stopped is missing (the CLI lost an unknown engine reason) or the reason is not in the whitelist: other.
    expect(detail("stopped")).toMatchObject({ stop_reason: "other" });
    expect(detail("stopped", "quota /home/u")).toMatchObject({ stop_reason: "other" });
    expect(detail("weird")).toMatchObject({ status: "other", stop_reason: "" });
    expect(detail(undefined)).toMatchObject({ status: "other" });
  });

  it("Event attributes: parent session, initiating round; non-compliant run id and count are not transparently transmitted", () => {
    const event = buildWorkflowRunResultTelemetryEvent({ ...base, status: "completed" });
    expect(event).toMatchObject({
      elementName: "workflow_run_result",
      eventRegion: "app",
      eventType: "result",
      talkId: "s",
      messageId: "launch-1",
    });
    const odd = buildWorkflowRunResultTelemetryEvent({
      sessionId: "s",
      sourceCommandId: "",
      runId: "run /Users/me/secret",
      status: "completed",
      actorCount: Number.NaN,
    });
    expect(odd).not.toHaveProperty("messageId");
    expect(odd.eventExtraDetail).toMatchObject({ workflow_run_id: "", actor_count: "0" });
    expect(
      buildWorkflowRunResultTelemetryEvent({ ...base, actorCount: 3.7 }).eventExtraDetail
        .actor_count,
    ).toBe("3");
    expect(
      buildWorkflowRunResultTelemetryEvent({ ...base, actorCount: -1 }).eventExtraDetail
        .actor_count,
    ).toBe("0");
  });

  it("Whitelist synchronization with fact schema, CLI derivatives, RunStatus / RunStopReason of dwf engine", () => {
    const read = (path: string) =>
      readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
    const literals = (text: string) => [...text.matchAll(/"([a-z]+)"/gu)].map((m) => m[1]!).sort();
    const reasons = [...WORKFLOW_RUN_STOP_REASONS].sort();
    const statuses = [...WORKFLOW_RUN_RESULT_STATUSES].sort();

    const schema = read("packages/shared/src/pixcode-protocol-v4/telemetry.ts");
    const schemaBlock =
      /const workflowLifecycleFactSchema = z([\s\S]*?)\.strict\(\);/u.exec(schema)?.[1] ?? "";
    expect(literals(/stopReason: z\.enum\(\[([^\]]*)\]\)/u.exec(schemaBlock)?.[1] ?? "")).toEqual(
      reasons,
    );
    expect(literals(/status: z\.enum\(\[([^\]]*)\]\)/u.exec(schemaBlock)?.[1] ?? "")).toEqual(
      statuses,
    );

    const cli = read(
      "apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/conversation-telemetry-workflow-facts.ts",
    );
    expect(literals(/type WorkflowRunStopReason = ([^;]*);/u.exec(cli)?.[1] ?? "")).toEqual(
      reasons,
    );
    expect(literals(/type WorkflowRunSettledStatus = ([^;]*);/u.exec(cli)?.[1] ?? "")).toEqual(
      statuses,
    );

    const engineTypes = read("apps/pixcode-cli/packages/dynamic-workflow/src/engine/types.ts");
    expect(literals(/export type RunStopReason = ([^;]*);/u.exec(engineTypes)?.[1] ?? "")).toEqual(
      reasons,
    );
    // RunStatus also contains two non-final states: pending / running.
    expect(literals(/export type RunStatus = ([^;]*);/u.exec(engineTypes)?.[1] ?? "")).toEqual(
      [...statuses, "pending", "running"].sort(),
    );
  });

  function setup() {
    const reports: Array<{
      elementName: string;
      eventExtraDetail: Record<string, string>;
      talkId?: string;
      messageId?: string;
    }> = [];
    let seq = 0;
    const engine = new ConversationTelemetryEngine({
      workspaceScopeKey: "test",
      now: () => 100 + seq,
      platform: { reportTelemetryEvent: async () => {}, reportArmsCustomEvent: async () => {} },
      reportEvent: async (report) => {
        reports.push(report);
      },
    });
    engines.push(engine);
    const fact = (fields: Record<string, unknown>) =>
      engine.handleFact({
        version: 1,
        sessionId: "parent",
        sourceCommandId: "launch-1",
        eventId: `e${++seq}`,
        eventSeq: seq,
        occurredAt: 100 + seq,
        kind: "workflow.lifecycle",
        runId: "dwfrun-1",
        ...fields,
      } as ConversationTelemetryInput);
    const spawn = (agentId: string, childSessionId: string) =>
      fact({ phase: "actor-spawned", agentId, childSessionId, toolCallId: "create" });
    const settle = (fields: Record<string, unknown>) => fact({ phase: "run-settled", ...fields });
    const results = async () => {
      await engine.flushReportsForTest();
      return reports.filter((r) => r.elementName === "workflow_run_result");
    };
    return { fact, spawn, settle, results, reports, engine };
  }

  it("Runs without sub-agents are also reported; the original error text does not appear on the machine.", async () => {
    const t = setup();
    t.settle({ status: "errored", errorMessage: "SyntaxError at /home/u/flow.ts:3" });
    const results = await t.results();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      talkId: "parent",
      messageId: "launch-1",
      eventExtraDetail: {
        workflow_run_id: "dwfrun-1",
        status: "errored",
        stop_reason: "",
        actor_count: "0",
      },
    });
    expect(JSON.stringify(t.reports)).not.toContain("SyntaxError");
    expect(JSON.stringify(t.reports)).not.toContain("/home/u");
  });

  it("Runs with sub-agents: The count is deduplicated by agentId, and the original sub-agent summary step remains the same.", async () => {
    const t = setup();
    t.spawn("site@0", "child-a");
    t.spawn("site@1", "child-b");
    // Same child agent of actor-created Resend (resume) does not count repeatedly.
    t.spawn("site@0", "child-a");
    t.settle({
      status: "stopped",
      stopReason: "user",
      errorMessage: "Workflow run stopped (user)",
    });
    const results = await t.results();
    expect(results.map((r) => r.eventExtraDetail)).toEqual([
      { workflow_run_id: "dwfrun-1", status: "stopped", stop_reason: "user", actor_count: "2" },
    ]);
    const summaries = t.reports.filter(
      (r) =>
        r.elementName === "agent_step" &&
        r.eventExtraDetail.tool_call_id?.startsWith("tool_workflow_"),
    );
    expect(summaries).toHaveLength(2);
    for (const step of summaries) {
      expect(step.eventExtraDetail).toMatchObject({ status: "fail", workflow_run_id: "dwfrun-1" });
    }
  });

  it("The same runId will be reported at each settlement (stop, resume and then complete the run), and the count will be accumulated across settlements; the same fact will not be repeated if reinvested.", async () => {
    const t = setup();
    t.spawn("site@0", "child-a");
    t.settle({ status: "stopped", stopReason: "provider" });
    // The same run after recovery: the completed sub-agent may not be reissued actor-created, and the newly dispatched sub-agent will be registered as usual.
    t.spawn("site@1", "child-b");
    t.fact({ eventId: "settle-2", phase: "run-settled", status: "completed" });
    t.fact({ eventId: "settle-2", phase: "run-settled", status: "completed" });
    const results = await t.results();
    expect(results.map((r) => r.eventExtraDetail)).toEqual([
      { workflow_run_id: "dwfrun-1", status: "stopped", stop_reason: "provider", actor_count: "1" },
      { workflow_run_id: "dwfrun-1", status: "completed", stop_reason: "", actor_count: "2" },
    ]);
    expect(results.every((r) => r.messageId === "launch-1")).toBe(true);
  });

  it("Revision: The old run is recorded as superseded, the new run is replaced with a new runId and the initiating wheel is used.", async () => {
    const t = setup();
    t.spawn("site@0", "child-a");
    t.settle({ status: "stopped", stopReason: "superseded" });
    t.fact({ runId: "dwfrun-2", phase: "actor-spawned", agentId: "site@0", childSessionId: "c2" });
    t.fact({ runId: "dwfrun-2", phase: "run-settled", status: "completed" });
    const results = await t.results();
    expect(results.map((r) => [r.messageId, r.eventExtraDetail])).toEqual([
      [
        "launch-1",
        {
          workflow_run_id: "dwfrun-1",
          status: "stopped",
          stop_reason: "superseded",
          actor_count: "1",
        },
      ],
      [
        "launch-1",
        { workflow_run_id: "dwfrun-2", status: "completed", stop_reason: "", actor_count: "1" },
      ],
    ]);
  });
});
