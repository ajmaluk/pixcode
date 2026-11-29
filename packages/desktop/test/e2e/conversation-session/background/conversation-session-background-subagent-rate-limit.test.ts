import { TID_V4_SUBAGENT_OPEN_SIDE_PANE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  expandAssistantHistoriesWithContent,
  waitForToolCallBlockByToolCallId,
} from "#e2e/helpers/conversation-session-tool";
import { getToolCallDiagnostics } from "#e2e/helpers/conversation-session-tool-diagnostics";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  beginConversationTelemetryCapture,
  readConversationReportRequests,
  waitForConversationReportInventory,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

const BG26_TIMEOUT_MS = 240000;
const PARENT_MARKER = "E2E_BACKGROUND_SUBAGENT_RATE_LIMIT_PARENT";
const PARENT_DONE = "E2E_BACKGROUND_SUBAGENT_RATE_LIMIT_PARENT_DONE";
const CHILD_MARKER = "E2E_BACKGROUND_SUBAGENT_RATE_LIMIT_CHILD";
const TOOL_CALL_ID = "toolu_e2e_background_subagent_rate_limit_agent";
const RATE_LIMIT_ERROR_PREFIX =
  "Requests are too frequent. Please reduce your request frequency, wait a short moment, and retry your request. Request id: ";
const PROVIDER_ERROR = `${RATE_LIMIT_ERROR_PREFIX}e2e-background-subagent-rate-limit`;
const MERGED_PARENT_MARKER = "E2E_BG26_MERGED_PARENT";
const MERGED_PARENT_DONE = "E2E_BG26_MERGED_PARENT_DONE";
const MERGED_COMPLETED_RESULT = "E2E_BG26_MERGED_COMPLETED_RESULT";
const MERGED_COMPLETED_TOOL_CALL_ID = "toolu_e2e_bg26_merged_completing_agent";
const MERGED_FIRST_FAILED_AGENT = {
  toolCallId: "toolu_e2e_bg26_merged_first_failing_agent",
  providerError: `${RATE_LIMIT_ERROR_PREFIX}e2e-bg26-merged-first-failure`,
};
const MERGED_LAST_FAILED_AGENT = {
  toolCallId: "toolu_e2e_bg26_merged_last_failing_agent",
  providerError: `${RATE_LIMIT_ERROR_PREFIX}e2e-bg26-merged-last-failure`,
};
/** The text written by the first failed child before 429, the failure notification puts it into `<result>` as a partial report. */
const MERGED_FIRST_PARTIAL_REPORT = "E2E_BG26_MERGED_FIRST_PARTIAL_REPORT";

interface FailedAgentExpectation {
  toolCallId: string;
  providerError: string;
  /** Text that cannot appear in the failed hover of this card: the results or reasons of other notifications in the same batch, and the partial report of this task that is only given to the model. */
  foreignTexts?: readonly string[];
  /** The round of a single notification: hover only displays the original text of the provider without the `Agent "…" failed:` prefix. */
  exactTooltip?: boolean;
}

describe("Session area background subagent 429 error display E2E", () => {
  before(async function () {
    this.timeout(BG26_TIMEOUT_MS);
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BG26: 429 original error entering subagent result, failed hover and restore snapshot", async function () {
    this.timeout(BG26_TIMEOUT_MS);

    const telemetryCapture = await beginConversationTelemetryCapture();
    const prompt = `${PARENT_MARKER}: launch one background Agent and finish after its failed task notification with ${PARENT_DONE}.`;
    // Bug reason: v4 has deleted chat-input/chat-view, the old formal case is waiting in before hook
    // legacy composer, the real scenario was never executed. Sending, timeline, and session switching all use the v4 contract.
    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(PARENT_MARKER, 60000);
    await waitForToolCallBlockByToolCallId(TOOL_CALL_ID, 60000);

    // Bug root cause: old assertion directly waits for parent notification; cannot determine child physical request when it fails
    // Whether to reach the replay server. First establish the child request barrier so that the shard log can clearly distinguish the network
    // Sending is stuck with 429 terminal/notification projection stuck.
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [CHILD_MARKER] },
      "background subagent child request did not reach the replay server",
      60000,
    );
    await waitForUpstreamRequest(
      {
        includes: [
          `<tool-use-id>${TOOL_CALL_ID}</tool-use-id>`,
          "<status>failed</status>",
          // The reason for failure is only after "failed: " in summary, and there is no <error> anymore.
          `failed: ${PROVIDER_ERROR}</summary>`,
        ],
      },
      "background subagent failed notification did not pass through the original provider error",
      90000,
    );
    // The notification block of this task no longer contains <error>; requesting tags with the same name in other locations does not affect the judgment.
    const [notificationRequest] = await getUpstreamRequestEvidence({
      includes: [`<tool-use-id>${TOOL_CALL_ID}</tool-use-id>`, "<status>failed</status>"],
    });
    const notificationBlock = taskNotificationBlocks(notificationRequest!.requestJson).find(
      (block) => block.includes(`<tool-use-id>${TOOL_CALL_ID}</tool-use-id>`),
    );
    expect(notificationBlock).toContain(`failed: ${PROVIDER_ERROR}</summary>`);
    // The CJK label below matches the zh-CN locale resource; keep it byte-identical.
    expect(notificationBlock).not.toContain("<error>");
    await waitForV4TimelineContaining(PARENT_DONE, 90000);
    await waitForConversationReportInventory(telemetryCapture, {
      message_completion: 2,
    });
    const reports = await readConversationReportRequests(telemetryCapture);
    // There is no background step for early staging assertions; subsequent first- and final-state settlements are required to fail and report zero-usage Agent summaries.
    // The request returns 429 without usage, and the failed call cannot be counted as confirmed billing usage.
    expect(
      reports.filter(
        (report) =>
          report.element_name === "agent_step" &&
          (report.event_extra_detail as Record<string, unknown> | undefined)?.agent_role ===
            "background subagent",
      ),
    ).toEqual([
      expect.objectContaining({
        event_extra_detail: expect.objectContaining({
          agent_role: "background subagent",
          tool_name: "Agent",
          status: "fail",
          // The reported error text is removed according to the privacy contract; the UI/restore below still verifies the same provider original text.
          error_msg: "[redacted]",
          error_type: "TOOL_EXEC_ERROR",
          model_request_count: "0",
          token_usage_scope: "",
          total_tokens: "0",
        }),
      }),
    ]);
    expect(
      reports.filter(
        (report) =>
          report.element_name === "message_completion" &&
          ["child_session_id", "parent_tool_call_id"].some((key) =>
            Object.hasOwn(
              (report.event_extra_detail as Record<string, unknown> | undefined) ?? {},
              key,
            ),
          ),
      ),
    ).toHaveLength(0);
    const idleSnapshot = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
      "parent session did not return to idle after the background subagent 429 notification",
      60000,
    );
    if (!idleSnapshot.sessionId || idleSnapshot.sessionId === "draft") {
      throw new Error(
        `background subagent 429 case is missing taskId: ${JSON.stringify(idleSnapshot)}`,
      );
    }

    const sourceTaskId = idleSnapshot.sessionId;
    const failedAgent = {
      toolCallId: TOOL_CALL_ID,
      providerError: PROVIDER_ERROR,
      exactTooltip: true,
    };
    await assertFailedAgentSurface("live", failedAgent);

    await switchAwayAndBack(sourceTaskId, PARENT_DONE);

    await assertFailedAgentSurface("restored", failedAgent);
  });

  it("BG26 merge notification: three notifications of failure, completion, and failure are sent back in the same batch, and each card displays its own final state.", async function () {
    this.timeout(BG26_TIMEOUT_MS);

    await startNewV4Draft();
    await sendV4Prompt(
      `${MERGED_PARENT_MARKER}: launch three background Agents and finish after their task notifications with ${MERGED_PARENT_DONE}.`,
    );
    await waitForV4TimelineContaining(MERGED_PARENT_MARKER, 60000);
    for (const toolCallId of [
      MERGED_FIRST_FAILED_AGENT.toolCallId,
      MERGED_COMPLETED_TOOL_CALL_ID,
      MERGED_LAST_FAILED_AGENT.toolCallId,
    ]) {
      await waitForToolCallBlockByToolCallId(toolCallId, 60000);
    }
    // The three notifications must enter the same provider request, otherwise the projection of the merged notification will not be detected.
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [
          `failed: ${MERGED_FIRST_FAILED_AGENT.providerError}</summary>`,
          MERGED_COMPLETED_RESULT,
          `failed: ${MERGED_LAST_FAILED_AGENT.providerError}</summary>`,
        ],
      },
      "three background Agent notifications were not merged into the same provider request",
      90000,
    );
    // The first failure child wrote the text before 429: its failure notification comes with a partial report, and the parent model can continue based on this;
    // The last failure, child, has not written any text and does not include <result>.
    const [mergedNotificationRequest] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: [
        `<tool-use-id>${MERGED_FIRST_FAILED_AGENT.toolCallId}</tool-use-id>`,
        `<tool-use-id>${MERGED_LAST_FAILED_AGENT.toolCallId}</tool-use-id>`,
      ],
    });
    const mergedBlocks = taskNotificationBlocks(mergedNotificationRequest!.requestJson);
    const firstFailedBlock = mergedBlocks.find((block) =>
      block.includes(`<tool-use-id>${MERGED_FIRST_FAILED_AGENT.toolCallId}</tool-use-id>`),
    );
    const lastFailedBlock = mergedBlocks.find((block) =>
      block.includes(`<tool-use-id>${MERGED_LAST_FAILED_AGENT.toolCallId}</tool-use-id>`),
    );
    expect(firstFailedBlock).toContain(`<result>${MERGED_FIRST_PARTIAL_REPORT}</result>`);
    expect(lastFailedBlock).not.toContain("<result>");
    await waitForV4TimelineContaining(MERGED_PARENT_DONE, 90000);
    const idleSnapshot = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
      "parent session did not return to idle after the merged notification was consumed",
      60000,
    );
    if (!idleSnapshot.sessionId || idleSnapshot.sessionId === "draft") {
      throw new Error(
        `merged notification case is missing taskId: ${JSON.stringify(idleSnapshot)}`,
      );
    }

    const sourceTaskId = idleSnapshot.sessionId;
    await assertMergedAgentSurfaces("merged live");

    await switchAwayAndBack(sourceTaskId, MERGED_PARENT_DONE);

    await assertMergedAgentSurfaces("merged restored");
  });
});

async function switchAwayAndBack(sourceTaskId: string, doneMarker: string) {
  await startNewV4Draft();
  await selectV4TaskById(sourceTaskId);
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sourceTaskId && !snapshot.canStop,
    "background subagent 429 case did not complete the original task snapshot restore after switching back",
    30000,
  );
  await waitForV4TimelineContaining(doneMarker, 60000);
}

async function assertMergedAgentSurfaces(stage: string) {
  // Bug reason: The merge notification read tags across blocks. The reason for the first failed card is obtained from the <result> of the completed task in the same batch;
  // The subsequent notification block does not update the card, and the last failed card stops at launch ACK completed.
  // The <result> of the failure notification is only a partial report to the model; the merge round has no structured reason and the App does not discard it
  // The failure reason will return to this text, and hover will no longer be the failure reason.
  await assertFailedAgentSurface(stage, {
    ...MERGED_FIRST_FAILED_AGENT,
    foreignTexts: [
      MERGED_COMPLETED_RESULT,
      MERGED_LAST_FAILED_AGENT.providerError,
      MERGED_FIRST_PARTIAL_REPORT,
    ],
  });
  await assertFailedAgentSurface(stage, {
    ...MERGED_LAST_FAILED_AGENT,
    foreignTexts: [MERGED_COMPLETED_RESULT, MERGED_FIRST_FAILED_AGENT.providerError],
  });
  await waitForAgentCardStatus(MERGED_COMPLETED_TOOL_CALL_ID, "completed", stage);
}

async function waitForAgentCardStatus(toolCallId: string, status: string, stage: string) {
  let latestDiagnostics: Awaited<ReturnType<typeof getToolCallDiagnostics>> | null = null;
  try {
    await browser.waitUntil(
      async () => {
        // Bug root cause: completed turn after recovery is collapsed by default, failed Agent line has not been mounted; old assertion
        // Check the block first and then expand the history, so the persisted 429 status is mistakenly reported as restored and lost.
        await expandAssistantHistoriesWithContent();
        latestDiagnostics = await getToolCallDiagnostics({
          type: "toolCallId",
          value: toolCallId,
        });
        return latestDiagnostics.matchedBlock?.status === status;
      },
      {
        timeout: 30000,
        timeoutMsg: `${stage} Agent card did not enter ${status}: ${toolCallId}`,
      },
    );
  } catch (error) {
    throw new Error(
      `${stage} Agent card did not enter ${status}: ${toolCallId}; latest=${JSON.stringify(latestDiagnostics)}`,
      { cause: error },
    );
  }
}

async function assertFailedAgentSurface(stage: string, agent: FailedAgentExpectation) {
  // Bug reason: child 429 and parent failed notification have been persisted successfully, but v4 Agent
  // Card projection remains completed. This directly restricts the user's visible state to avoid continuing to rely on deleted
  // The legacy renderer store shadows the real product return.
  await waitForAgentCardStatus(agent.toolCallId, "failed", stage);

  const blockSnapshot = await waitForToolCallBlockByToolCallId(agent.toolCallId, 30000);
  // Bug root cause: Agent card product contract has been changed to "parent conversation single line summary + right child session",
  // canToggle=false, the expandable tool-summary-trigger will no longer be rendered. Old E2E continues to expand
  // False failure; 429 The original error is constrained by two layers of evidence: provider request and failure status tooltip.
  const sidePaneAction = await $(`[data-testid="${blockSnapshot.testId}"]`).$(
    `[data-testid^="${TID_V4_SUBAGENT_OPEN_SIDE_PANE}-"]`,
  );
  await sidePaneAction.waitForDisplayed({
    timeout: 10000,
    timeoutMsg: `${stage} Agent card has no right-side child session entry`,
  });
  // The tooltip trigger may only render the icon without readable text; the visible copy is based on the entire Agent card.
  expect(["执行失败", "Failed"].some((label) => blockSnapshot.text.includes(label))).toBe(true);
  const block = await $(`[data-testid="${blockSnapshot.testId}"]`);
  const failedStatus = await block.$('[data-slot="tooltip-trigger"]');
  await failedStatus.waitForDisplayed({
    timeout: 10000,
    timeoutMsg: `${stage} Agent card has no failure tooltip trigger`,
  });
  // E2E's system language follows the runner; both supported languages ​​must retain existing failure text and interact with the same hover.
  await hoverFailedAgentStatus(blockSnapshot.testId, stage, agent);
  await $('[data-testid^="v4-session-pane-"]').moveTo({
    xOffset: 20,
    yOffset: 20,
  });

  const current = await getV4PaneSnapshot();
  expect(current.canStop).toBe(false);
}

async function hoverFailedAgentStatus(
  blockTestId: string,
  stage: string,
  agent: FailedAgentExpectation,
  attempt = 1,
): Promise<void> {
  // Bug root cause: card expansion and streaming closing will cause Radix trigger to be remounted; a single moveTo in a long batch
  // Maybe it landed on an old node, or the pointer is still at the same coordinates without a new pointerenter. each time from the current
  // DOM re-acquires the trigger, first removes the card and then performs real hover, and only accepts the currently visible tooltip.
  const pane = await $('[data-testid^="v4-session-pane-"]');
  await pane.moveTo({ xOffset: 20, yOffset: 20 });
  const currentBlock = await $(`[data-testid="${blockTestId}"]`);
  const currentTrigger = await currentBlock.$('[data-slot="tooltip-trigger"]');
  await currentTrigger.waitForDisplayed({ timeout: 3000 });
  await currentTrigger.moveTo();

  let latestTooltipText: string | null = null;
  const opened = await browser
    .waitUntil(
      async () => {
        latestTooltipText = await browser.execute(() => {
          const visibleTooltip = Array.from(
            document.querySelectorAll<HTMLElement>('[data-slot="tooltip-content"]'),
          ).find((element) => {
            const style = window.getComputedStyle(element);
            return (
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              Number(style.opacity || "1") > 0 &&
              element.getClientRects().length > 0
            );
          });
          return visibleTooltip?.innerText ?? null;
        });
        // Radix will maintain both display content and accessibility mirrors, and innerText will be used in some Chromium
        // Two copies of the same copy will be returned under timing; the product constraints are visible and the tooltip completely contains the original error.
        return normalizeText(latestTooltipText ?? "").includes(normalizeText(agent.providerError));
      },
      {
        interval: 100,
        timeout: 3000,
        timeoutMsg: `${stage} failure hover did not show a matching visible tooltip`,
      },
    )
    .then(() => true)
    .catch(() => false);
  if (opened) {
    for (const foreignText of agent.foreignTexts ?? []) {
      expect(normalizeText(latestTooltipText ?? "")).not.toContain(normalizeText(foreignText));
    }
    if (agent.exactTooltip) {
      expect(collapseMirroredText(normalizeText(latestTooltipText ?? ""))).toBe(
        normalizeText(agent.providerError),
      );
    }
    return;
  }
  if (attempt >= 3) {
    throw new Error(
      `${stage} failure hover did not show a visible tooltip; latest=${JSON.stringify(latestTooltipText)}`,
    );
  }
  await hoverFailedAgentStatus(blockTestId, stage, agent, attempt + 1);
}

// Radix's accessibility mirroring will cause innerText to return two copies of the same copy; merge them into one before comparing them exactly.
function collapseMirroredText(value: string) {
  const half = value.slice(0, Math.floor((value.length - 1) / 2));
  return value === `${half} ${half}` ? half : value;
}

// Press the <task-notification> block to remove the notification from the request and only see the text block.
function taskNotificationBlocks(requestJson: unknown): string[] {
  const messages = (requestJson as { messages?: Array<{ content?: unknown }> }).messages ?? [];
  const text = messages
    .flatMap((message) =>
      typeof message.content === "string"
        ? [message.content]
        : Array.isArray(message.content)
          ? message.content.flatMap((block) => {
              const item = block as { text?: unknown; content?: unknown };
              if (typeof item.text === "string") return [item.text];
              return typeof item.content === "string" ? [item.content] : [];
            })
          : [],
    )
    .join("\n");
  return text.match(/<task-notification>[\s\S]*?<\/task-notification>/g) ?? [];
}

function normalizeText(value: string) {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
