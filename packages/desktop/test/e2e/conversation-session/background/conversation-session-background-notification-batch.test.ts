import {
  INCOMING_MESSAGE_MODES,
  prepareIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import {
  readBackgroundContextUsage,
  assertBackgroundUsageInV4,
} from "#e2e/helpers/background-notification-usage";
import { assertIncomingMessage } from "#e2e/helpers/incoming-message-evidence";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_CHAT_BACKGROUND_RESULT_TITLE, TID_V4_TIMELINE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequests,
  findFirstUpstreamRequestIndex,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";
import { respondToToolCrossProductBlockers } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4QueueCount,
} from "#e2e/helpers/v4-conversation";

const BACKGROUND_NOTIFICATION_BATCH_TIMEOUT_MS = 180000;
const CASE_MARKER = "E2E_BACKGROUND_NOTIFICATION_BATCH";
const CHILD_ONE_RESULT = "E2E_BG_BATCH_CHILD_ONE_DONE";
const CHILD_TWO_RESULT = "E2E_BG_BATCH_CHILD_TWO_DONE";
const CHILD_THREE_RESULT = "E2E_BG_BATCH_CHILD_THREE_DONE";
const BACKGROUND_AGENT_LAUNCHES = [
  {
    promptMarker: "E2E_BG_BATCH_CHILD_ONE",
    toolCallId: "toolu_e2e_bg_batch_agent_one",
  },
  {
    promptMarker: "E2E_BG_BATCH_CHILD_TWO",
    toolCallId: "toolu_e2e_bg_batch_agent_two",
  },
  {
    promptMarker: "E2E_BG_BATCH_CHILD_THREE",
    toolCallId: "toolu_e2e_bg_batch_agent_three",
  },
] as const;

describe("Session Area Background Notification Batch E2E", () => {
  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`BG36 ${label}: remaining Agents that complete while the first notification request is in flight should merge into one turn on the next available drain`, async function () {
      this.timeout(BACKGROUND_NOTIFICATION_BATCH_TIMEOUT_MS);

      await prepareIncomingMessageCapability(mcs);
      const runMarker = `${CASE_MARKER}_${Date.now()}`;
      const firstExistingRecordIndex = (await getUpstreamRequestRecordCount()) - 1;

      await sendV4Prompt(
        `${runMarker}: Launch exactly three background Agents and process every completion notification.`,
      );
      await waitForVisibleV4MessageContaining("user", runMarker);
      for (const { toolCallId } of BACKGROUND_AGENT_LAUNCHES) {
        await waitForToolCallBlockByToolCallId(toolCallId, 60000);
      }
      await respondToToolCrossProductBlockers();
      await waitForVisibleV4MessageContaining(
        "assistant",
        "background-notification-batch-agents-launched-ok",
      );

      const firstNotificationQuery = {
        includes: [CASE_MARKER, "<task-notification>", CHILD_ONE_RESULT],
        lastUserMessageExcludes: [CHILD_TWO_RESULT, CHILD_THREE_RESULT],
        lastUserMessageIncludes: ["<task-notification>", CHILD_ONE_RESULT],
      };
      const launchAckRequestIndex = await waitForRequestIndex(
        {
          includes: [
            CASE_MARKER,
            "Async agent launched successfully",
            ...BACKGROUND_AGENT_LAUNCHES.map(({ toolCallId }) => toolCallId),
          ],
          lastUserMessageExcludes: ["<task-notification>"],
        },
        firstExistingRecordIndex,
        "BG36 did not capture the launch ack requests for the three background Agents",
      );
      await assertBackgroundAgentLaunches(launchAckRequestIndex);
      await waitForChildAgentRequests(firstExistingRecordIndex);
      await waitForBackgroundOnlyMainIdle();
      const launchUsage = await readBackgroundContextUsage();
      expect(
        await findFirstUpstreamRequestIndex(firstNotificationQuery, {
          afterIndex: firstExistingRecordIndex,
        }),
      ).toBeNull();

      const firstNotificationIndex = await waitForRequestIndex(
        firstNotificationQuery,
        firstExistingRecordIndex,
        "BG36 first Agent completion notification did not start a provider request independently",
      );
      const batchNotificationIndex = await waitForRequestIndex(
        {
          includes: [CASE_MARKER, "<task-notification>", CHILD_TWO_RESULT, CHILD_THREE_RESULT],
          lastUserMessageIncludes: ["<task-notification>", CHILD_TWO_RESULT, CHILD_THREE_RESULT],
        },
        firstNotificationIndex,
        "BG36 second and third completion notifications were not consumed in the same provider request",
      );

      await assertIncomingMessage(await readRequestJsonAt(firstNotificationIndex), {
        presentation: "task_notification",
        evidenceLabel: label,
        marker: CHILD_ONE_RESULT,
        role: "user",
      });
      await assertIncomingMessage(await readRequestJsonAt(batchNotificationIndex), {
        presentation: "task_notification",
        evidenceLabel: label,
        marker: CHILD_TWO_RESULT,
        role: "user",
      });
      const batchInput = await readLatestUserMessageAt(batchNotificationIndex);
      // Each notification has its own title: two notifications totaling three paragraphs.
      expect(batchInput.split("[SYSTEM NOTIFICATION - NOT USER INPUT]")).toHaveLength(3);
      // The two notifications are two text blocks of the same user message.
      const batchBlocks = await readLatestUserTextBlocksAt(batchNotificationIndex);
      expect(batchBlocks).toHaveLength(2);
      // Reason for fix: The fixture delay difference of the two children is only 500ms (8000/8500), the child agent on Windows
      // When the startup cost difference exceeds this interval, the completion order is reversed (THREE comes first in both local modes). This use case proves that
      // "The remaining Agents will be combined into one round in the next drain, and each will occupy a text block." It has nothing to do with the order of the two, and is verified as a set.
      const blockResults = batchBlocks.map((block) =>
        [CHILD_TWO_RESULT, CHILD_THREE_RESULT].filter((result) => block.text.includes(result)),
      );
      expect(blockResults.map((results) => results.length)).toEqual([1, 1]);
      expect(blockResults.flat().sort()).toEqual([CHILD_THREE_RESULT, CHILD_TWO_RESULT].sort());

      await waitForVisibleV4MessageContaining(
        "assistant",
        "background-notification-batch-consumed-ok",
      );
      await waitForBackgroundResultTitle(
        "BG36 second background Agent · BG36 third background Agent",
      );
      await waitForV4Pane(
        (snapshot) =>
          snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
        "V4 main did not return to idle after the BG36 notification batch completed",
        90000,
      );
      await waitForV4QueueCount(0, 30000);
      const batchUsage = await readBackgroundContextUsage();
      const firstNotificationInput = await readLatestUserMessageAt(firstNotificationIndex);
      // Root cause: After the notification was added with a wrapper, it was skipped by Messages as a context included in sections.
      // Only two assistants and two notifications are added between the two requests, and the actual character increment counted by the CLI is directly reconciled.
      // Reason for repair: After the assistant reply is saved in blocks, content is an array of text blocks with block serial numbers; Messages
      // Estimated according to the state saved in the history, the block sequence number is not sent to the provider, but is included in the estimate, so the old string expectation is undercounted.
      const assistantBlocks = (text: string) => [{ type: "text", text, blockIndex: 0 }];
      const addedMessages = [
        {
          role: "assistant",
          content: assistantBlocks("background-notification-batch-agents-launched-ok"),
        },
        { role: "user", content: firstNotificationInput },
        {
          role: "assistant",
          content: assistantBlocks("background-notification-batch-first-consumed-ok"),
        },
        // Notifications are estimated based on historical patterns: a single message is a string, and the entire batch is a text block array.
        { role: "user", content: batchBlocks },
      ];
      const expectedIncrease = addedMessages.reduce(
        (sum, message) => sum + JSON.stringify(message).length,
        0,
      );
      if (process.env.PIXCODE_E2E_ARTIFACT_DIR) {
        await writeFile(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR, `task-notification-usage-${label}.json`),
          JSON.stringify({ launchUsage, batchUsage, expectedIncrease }, null, 2),
          "utf8",
        );
      }
      expect(
        batchUsage.find((item) => item.source === "messages")!.chars -
          launchUsage.find((item) => item.source === "messages")!.chars,
      ).toBe(expectedIncrease);
      // Reason for repair: After MCP is changed to asynchronous startup, the server may be connected later than the launch request, and its tools will not be counted until the next step.
      // mcp_tool_schemas (docs/mcp-async-tool-catalog-cache.md). Windows CI logs show launch snapshot when
      // Only 3 of the 6 servers are connected (16487 → 35372), which has nothing to do with notification statistics. Only notifications are checked here and will not be mixed with other fixed segments.
      const stableSections = (usage: typeof launchUsage) =>
        usage.filter((item) => item.source !== "messages" && item.source !== "mcp_tool_schemas");
      expect(stableSections(batchUsage)).toEqual(stableSections(launchUsage));
      await assertBackgroundUsageInV4(batchUsage);
      await browser.pause(1000);

      expect(
        await countUpstreamRequests(
          {
            excludes: ["CRITICAL: Respond with TEXT ONLY"],
            lastUserMessageIncludes: ["<task-notification>"],
          },
          { afterIndex: firstExistingRecordIndex },
        ),
      ).toBe(2);
      expect(
        await countUpstreamRequests(
          {
            lastUserMessageExcludes: [CHILD_THREE_RESULT],
            lastUserMessageIncludes: [CHILD_TWO_RESULT],
          },
          { afterIndex: firstNotificationIndex },
        ),
      ).toBe(0);
      expect(
        await countUpstreamRequests(
          {
            lastUserMessageExcludes: [CHILD_TWO_RESULT],
            lastUserMessageIncludes: [CHILD_THREE_RESULT],
          },
          { afterIndex: firstNotificationIndex },
        ),
      ).toBe(0);
      await assertVisibleV4UserRowsNotContaining("<task-notification>");
      await assertVisibleV4UserRowsNotContaining("<system-reminder>");
      await assertVisibleV4UserRowsNotContaining("[SYSTEM NOTIFICATION - NOT USER INPUT]");
      await assertVisibleV4UserRowsNotContaining(CHILD_ONE_RESULT);
      await assertVisibleV4UserRowsNotContaining(CHILD_TWO_RESULT);
      await assertVisibleV4UserRowsNotContaining(CHILD_THREE_RESULT);
    });
  }
});

async function waitForRequestIndex(
  query: Parameters<typeof waitForUpstreamRequest>[0],
  afterIndex: number,
  timeoutMsg: string,
) {
  await waitForUpstreamRequest(query, timeoutMsg, 60000, { afterIndex });
  const index = await findFirstUpstreamRequestIndex(query, { afterIndex });
  if (index === null) {
    throw new Error(`${timeoutMsg}; request disappeared after wait`);
  }
  return index;
}

async function readLatestUserMessageAt(recordIndex: number): Promise<string> {
  const requestJson = await readRequestJsonAt(recordIndex);
  const messages =
    requestJson && typeof requestJson === "object"
      ? (requestJson as { messages?: unknown }).messages
      : undefined;
  if (!Array.isArray(messages)) return "";
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || typeof message !== "object") continue;
    if ((message as { role?: unknown }).role !== "user") continue;
    return contentToText((message as { content?: unknown }).content);
  }
  return "";
}

async function readLatestUserTextBlocksAt(
  recordIndex: number,
): Promise<Array<{ type: "text"; text: string }>> {
  const requestJson = await readRequestJsonAt(recordIndex);
  const messages =
    requestJson && typeof requestJson === "object"
      ? (requestJson as { messages?: unknown }).messages
      : undefined;
  if (!Array.isArray(messages)) return [];
  const message = [...messages]
    .reverse()
    .find(
      (item) => !!item && typeof item === "object" && (item as { role?: unknown }).role === "user",
    ) as { content?: unknown } | undefined;
  if (!Array.isArray(message?.content)) return [];
  // Fields such as cache_control on the wire do not belong to the CLI message content, only type and text are retained.
  return message.content.flatMap((block: unknown) =>
    block &&
    typeof block === "object" &&
    (block as { type?: unknown }).type === "text" &&
    typeof (block as { text?: unknown }).text === "string"
      ? [{ type: "text" as const, text: (block as { text: string }).text }]
      : [],
  );
}

async function readRequestJsonAt(recordIndex: number): Promise<unknown> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) {
    throw new Error(
      "BG36 is missing E2E_PROVIDER_CAPTURE_PATH; cannot verify the batch admission order",
    );
  }
  const artifact = JSON.parse(await readFile(capturePath, "utf-8")) as {
    records?: Array<{ requestJson?: unknown }>;
  };
  return artifact.records?.[recordIndex]?.requestJson;
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(contentToText).join("\n");
  if (!content || typeof content !== "object") return "";
  if ("text" in content && typeof content.text === "string") return content.text;
  return Object.values(content).map(contentToText).join("\n");
}

async function stopIfBusy() {
  const snapshot = await getV4PaneSnapshot().catch(() => null);
  if (!snapshot?.canStop) return;
  await clickV4Stop().catch(() => undefined);
  await waitForV4Pane(
    (candidate) => !candidate.canStop,
    "V4 main did not exit running during BG36 cleanup",
    30000,
  ).catch(() => undefined);
}

async function waitForBackgroundOnlyMainIdle(): Promise<void> {
  await waitForV4Pane(
    (snapshot) =>
      snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
    "V4 main did not return to idle first after the background Agent launch",
    45000,
  );

  // Bug reason: The old case only reads the legacy runtime store after all notifications are consumed.
  // V4 Composer passes even if the background-only window is never idle. A stable sampling window is retained here,
  // canStop=false to lock the real product; whether the Agent is actually running in the background has been determined by provider-visible
  // The run_in_background tool input and three outstanding child requests directly prove that asynchronous directory counting cannot be relied on.
  await browser.pause(500);
  const stablePane = await getV4PaneSnapshot();
  expect(stablePane.canStop).toBe(false);
}

async function waitForChildAgentRequests(afterIndex: number): Promise<void> {
  for (const { promptMarker } of BACKGROUND_AGENT_LAUNCHES) {
    await waitForRequestIndex(
      {
        lastUserMessageExcludes: [CASE_MARKER],
        lastUserMessageIncludes: [promptMarker],
      },
      afterIndex,
      `BG36 child provider request did not start: ${promptMarker}`,
    );
  }
}

async function assertBackgroundAgentLaunches(recordIndex: number): Promise<void> {
  const requestJson = await readRequestJsonAt(recordIndex);
  for (const { promptMarker, toolCallId } of BACKGROUND_AGENT_LAUNCHES) {
    const toolUse = findToolUse(requestJson, toolCallId);
    expect(toolUse?.name).toBe("Agent");
    expect(toolUse?.input?.prompt).toContain(promptMarker);
    expect(toolUse?.input?.run_in_background).toBe(true);
  }
}

function findToolUse(
  value: unknown,
  toolCallId: string,
): { input?: Record<string, unknown>; name?: unknown } | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const matched = findToolUse(item, toolCallId);
      if (matched) return matched;
    }
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.id === toolCallId && candidate.type === "tool_use") {
    const input =
      candidate.input && typeof candidate.input === "object"
        ? (candidate.input as Record<string, unknown>)
        : null;
    return {
      ...(input ? { input } : {}),
      name: candidate.name,
    };
  }
  for (const child of Object.values(candidate)) {
    const matched = findToolUse(child, toolCallId);
    if (matched) return matched;
  }
  return null;
}

async function waitForBackgroundResultTitle(expectedTitle: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (titleTestId, title) =>
          Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid^="${titleTestId}-"]`),
          ).some((node) => node.textContent?.trim() === title),
        TID_CHAT_BACKGROUND_RESULT_TITLE,
        expectedTitle,
      ),
    {
      timeout: 60000,
      timeoutMsg: `BG36 did not show the merged background result title: ${expectedTitle}`,
    },
  );
}

async function waitForVisibleV4MessageContaining(
  role: "assistant" | "user",
  text: string,
): Promise<void> {
  await browser.waitUntil(
    async () => (await getVisibleV4MessageTexts(role)).some((message) => message.includes(text)),
    {
      timeout: 90000,
      timeoutMsg: `BG36 ${role} message did not contain: ${text}`,
    },
  );
}

async function assertVisibleV4UserRowsNotContaining(text: string): Promise<void> {
  expect((await getVisibleV4MessageTexts("user")).join("\n")).not.toContain(text);
}

function getVisibleV4MessageTexts(role: "assistant" | "user"): Promise<string[]> {
  return browser.execute(
    (timelineTestId, selectedRole) => {
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      return Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
        .filter((element) => element.classList.contains(`group/${selectedRole}-row`))
        .map((element) => element.innerText.replace(/\u00a0/g, " ").trim());
    },
    TID_V4_TIMELINE,
    role,
  );
}
