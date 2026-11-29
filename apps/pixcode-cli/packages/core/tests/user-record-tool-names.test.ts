// List of tools for user role recording (docs/design/v2/session-persistence.md `MessageInfo.User.tools`):
// Only user input records are written in tools; hidden reminders, synthetic notifications and compact summaries are not written.
import { describe, expect, it } from "vitest";
import type { MessageInfo, TraceContext } from "@pixcode/contracts";
import { createMessageId, createTraceId, createTurnId } from "@pixcode/contracts";
import { systemReminderAttachmentEntry } from "../src/agent/message-history.js";
import { persistCompactSummary } from "../src/runtime/methods/compact-persistence.js";
import {
  persistSyntheticUserNoticeForSession,
  persistUserPrompt,
} from "../src/runtime/methods/message-persistence.js";
import { buildRuntimeReminderMessage } from "../src/runtime/methods/runtime-reminder-persistence.js";

const SESSION_ID = "session-user-record-tools";

function createHarness() {
  const saved: MessageInfo[] = [];
  const runtime = {
    latestConversationMessageId: null as string | null,
    latestAssistantMessageId: null as string | null,
    latestAssistantTurnId: null as string | null,
    sessionId: SESSION_ID,
    sessionStore: {},
    workingDirectory: "/tmp/w",
    workspaceRoot: "/tmp/w",
    config: { agentName: "test-agent", systemPrompt: "sys", envInfo: undefined },
    getSessionModelSelection: () => ({ providerId: "prov", modelId: "model" }),
    getTools: () => [{ name: "Bash" }, { name: "Read" }],
    getPlanEnabled: () => false,
    async persistMessage(input: MessageInfo) {
      saved.push(input);
    },
    async persistPart() {},
    logger: undefined,
  };
  return { saved, runtime };
}

function trace(): TraceContext {
  return { traceId: createTraceId(), turnId: createTurnId() };
}

describe("List of tools recorded by user", () => {
  it("User input records to write the current tool list", async () => {
    const { saved, runtime } = createHarness();
    await persistUserPrompt.call(runtime as never, createMessageId(), "hello", undefined, trace());
    expect(saved[0]).toMatchObject({ role: "user", tools: { Bash: true, Read: true } });
  });

  it("The synthesis notification does not write the tool list", async () => {
    const { saved, runtime } = createHarness();
    await persistSyntheticUserNoticeForSession.call(runtime as never, {
      messageID: createMessageId(),
      sessionId: SESSION_ID as never,
      source: "todo_reminder",
      text: "todo",
      traceContext: trace(),
    });
    expect(saved[0]?.role).toBe("user");
    expect(saved[0]).not.toHaveProperty("tools");
  });

  it("Hide reminder and do not write tool list", () => {
    const { runtime } = createHarness();
    const record = buildRuntimeReminderMessage(
      runtime as never,
      systemReminderAttachmentEntry("todo_reminder", "<system-reminder>x</system-reminder>"),
    );
    expect(record?.info.role).toBe("user");
    expect(record?.info).not.toHaveProperty("tools");
    // Saving a custom system prompt for each hidden reminder will double the record size.
    expect(record?.info).not.toHaveProperty("system");
  });

  it("Neither the compact summary nor the accompanying reminder include a tool list.", async () => {
    const { saved, runtime } = createHarness();
    await persistCompactSummary.call(
      runtime as never,
      createMessageId(),
      "compact content",
      "compact summary",
      { trigger: "manual", phase: "post_response", compactReason: "manual" } as never,
      trace(),
      {
        postCompactReminderEntries: [
          systemReminderAttachmentEntry("todo_reminder", "<system-reminder>y</system-reminder>"),
        ],
      },
    );
    expect(saved.map((message) => message.role)).toEqual(["user", "user"]);
    for (const message of saved) expect(message).not.toHaveProperty("tools");
  });
});
