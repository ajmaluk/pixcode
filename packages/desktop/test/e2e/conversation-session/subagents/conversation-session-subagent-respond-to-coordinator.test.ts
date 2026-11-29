import { registerIncomingMessageActiveCases } from "#e2e/helpers/incoming-message-active-cases";
import {
  INCOMING_MESSAGE_MODES,
  prepareIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import { assertIncomingMessage } from "#e2e/helpers/incoming-message-evidence";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_TOOL_SUMMARY_TRIGGER, TID_V4_SUBAGENT_OPEN_SIDE_PANE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import type { E2ENetworkCaptureArtifact } from "#e2e/helpers/network-capture-proxy";
import {
  findFirstUpstreamRequestIndex,
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  getToolCallBlockByToolCallId,
  waitForToolCallBlockByToolCallId,
} from "#e2e/helpers/conversation-session-tool";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  getV4ConfigProjection,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  switchV4Mode,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const E2E_TIMEOUT_MS = 240_000;
const E2E_ROOT = resolveE2ERuntimePath("conversation-session-subagent-respond-to-coordinator");
const RELEASE_FILE = join(E2E_ROOT, "release-child-bash");
const FINAL_RELEASE_FILE = join(E2E_ROOT, "release-child-final");
const ERROR_CHILD_RELEASE_FILE = join(E2E_ROOT, "release-error-child");
const CONTINUED_WORK_FILE = join(E2E_ROOT, "continued-work.txt");
const PARENT_AGENT_TOOL_CALL_ID = "toolu_e2e_subagent_response_agent";
const RESPOND_TO_COORDINATOR_TOOL_CALL_ID = "toolu_e2e_subagent_respond_to_coordinator";
const TASK_OUTPUT_TOOL_CALL_ID = "toolu_e2e_task_output_card";
const ERROR_AGENT_TOOL_CALL_ID = "toolu_e2e_error_agent";
const ERROR_RESPOND_TO_COORDINATOR_TOOL_CALL_ID = "toolu_e2e_error_respond_to_coordinator";
const ERROR_TASK_OUTPUT_TOOL_CALL_ID = "toolu_e2e_error_task_output";
const MISSING_TASK_ID = "task_e2e_missing";
// Bug reason: Tool execution failure has been unified using the universal life cycle copy; old assertions still expect TaskOutput / RespondToCoordinator
// The exclusive failure copy causes E2E false alarms when the product correctly displays "Execution Failed". Both Chinese and English are verified according to the shared status copy.
// The CJK labels and matchers below match the zh-CN locale resource; keep them byte-identical.
const TOOL_EXECUTION_FAILURE_LABELS = ["执行失败", "Failed"] as const;

describe("Conversation area BG25/O18/O19 coordinator and TaskOutput exclusive card E2E", () => {
  before(async function () {
    this.timeout(E2E_TIMEOUT_MS);
    await prepareV4ConversationE2E();
  });

  beforeEach(async function () {
    this.timeout(E2E_TIMEOUT_MS);
    await mkdir(E2E_ROOT, { recursive: true });
    await rm(RELEASE_FILE, { force: true });
    await rm(FINAL_RELEASE_FILE, { force: true });
    await rm(ERROR_CHILD_RELEASE_FILE, { force: true });
    await writeFile(CONTINUED_WORK_FILE, "E2E_SUBAGENT_CONTINUED_WORK\n", "utf-8");
    await startNewV4Draft();
    // Bug reason: legacy helper will traverse all workspaces as long as any old workspace is yolo
    // It was misjudged that the current v4 draft has been switched, but the actual session is still started with build, and the child Bash has permanent permissions.
    // Draft mode must be explicitly written through the current v4 composer, and then the session of this case can be started.
    await selectCurrentV4FullAccessMode();
  });

  afterEach(async () => {
    await writeFile(RELEASE_FILE, "release\n", "utf-8").catch(() => undefined);
    await writeFile(FINAL_RELEASE_FILE, "release\n", "utf-8").catch(() => undefined);
    await writeFile(ERROR_CHILD_RELEASE_FILE, "release\n", "utf-8").catch(() => undefined);
    await stopIfBusy();
    await rm(E2E_ROOT, { recursive: true, force: true }).catch(() => undefined);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`${label} renders the child coordinator reply and completed TaskOutput while keeping the parent-child visibility boundary`, async function () {
      this.timeout(E2E_TIMEOUT_MS);

      await prepareIncomingMessageCapability(mcs);
      await selectCurrentV4FullAccessMode();
      const prompt =
        "E2E_SUBAGENT_RESPOND_TO_COORDINATOR: Launch a background agent, ask it E2E_SUBAGENT_COORDINATOR_QUESTION while it is running, consume its response, and wait for E2E_SUBAGENT_FINAL_RESULT.";
      const requestCountBefore = await getUpstreamRequestRecordCount();
      // Bug reason: legacy chat-input/chat-view has been deleted in v4; old BG25 is in before hook
      // Ended, the main link of RespondToCoordinator is not actually running. Here the unified reading is v4 pane/timeline.
      await sendV4Prompt(prompt);
      await waitForV4TimelineContaining("E2E_SUBAGENT_RESPOND_TO_COORDINATOR", 60000);
      await waitForToolCallBlockByToolCallId(PARENT_AGENT_TOOL_CALL_ID, 60_000);

      const sendMessageResultIndex = await waitForFirstRequestIndex(
        {
          includes: [
            "E2E_SUBAGENT_RESPOND_TO_COORDINATOR",
            "E2E_SUBAGENT_COORDINATOR_QUESTION",
            "sent to its active turn",
          ],
        },
        requestCountBefore,
        "SendMessage delivery result did not enter the parent provider request",
      );
      await waitForV4Pane(
        (snapshot) => !snapshot.canStop,
        "parent SendMessage ack did not complete",
        30000,
      );
      await writeFile(RELEASE_FILE, "release\n", "utf-8");

      const childResponseToolsIndex = await waitForFirstRequestIndex(
        {
          includes: [
            "E2E_SUBAGENT_CHILD_BASH_RELEASED",
            "The coordinator sent a message while you were working:",
            "E2E_SUBAGENT_COORDINATOR_QUESTION",
            "E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD",
          ],
        },
        sendMessageResultIndex,
        "child did not receive the coordinator question after the Bash tool result",
      );
      const childContinuedWorkIndex = await waitForFirstRequestIndex(
        {
          includes: [
            "E2E_SUBAGENT_RESPONSE_QUEUED",
            "was queued for the coordinator",
            "E2E_SUBAGENT_CONTINUED_WORK",
          ],
        },
        childResponseToolsIndex,
        "RespondToCoordinator and Read tool results did not both enter the child follow-up request",
      );

      const parentResponseIndex = await waitForFirstRequestIndex(
        {
          includes: [
            "<subagent-message>",
            "E2E_SUBAGENT_RESPONSE_QUEUED",
            "E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD",
          ],
        },
        sendMessageResultIndex,
        "parent provider request did not consume the model-only subagent response",
      );
      await waitForV4TimelineContaining("E2E_SUBAGENT_COORDINATOR_CONSUMED", 90000);
      await waitForV4Pane(
        (snapshot) => !snapshot.canStop,
        "parent did not return to idle after consuming the coordinator response",
        90_000,
      );
      // Reason for the bug: The child's sleep was originally fixed to end after 1 second, and the completion notification was completed on a slow machine.
      // The parent response turn will be incorporated first, so that strict replay cannot verify the provider request twice.
      // Only after the parent has consumed the response and returned to idle, the child's final state is released, fixing the order required by the product.
      await writeFile(FINAL_RELEASE_FILE, "release\n", "utf-8");
      const childFinalIndex = await waitForFirstRequestIndex(
        { includes: ["E2E_SUBAGENT_CONTINUED_WORK_TOOL_DONE"] },
        childContinuedWorkIndex,
        "child did not continue running ordinary work tools after replying to the coordinator",
      );
      const notificationIndex = await waitForFirstRequestIndex(
        {
          includes: ["<task-notification>", "E2E_SUBAGENT_FINAL_RESULT"],
          lastUserMessageIncludes: ["<task-notification>"],
        },
        Math.min(parentResponseIndex, childFinalIndex),
        "child final completion notification did not enter the parent provider request",
      );

      const childEvidence = await getUpstreamRequestEvidence(
        {
          includes: [
            "The coordinator sent a message while you were working:",
            "E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD",
          ],
        },
        { afterIndex: childResponseToolsIndex - 1, beforeIndex: childResponseToolsIndex + 1 },
      );
      await assertIncomingMessage(childEvidence[0]!.requestJson, {
        presentation: "coordinator_steer",
        marker: "E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD",
        role: mcs ? "system" : "user",
        evidenceLabel: label,
        // summary is only used for UI preview, child only receives message.
        body: "E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD",
      });
      const peerEvidence = await getUpstreamRequestEvidence(
        { includes: ["<subagent-message>"] },
        { afterIndex: parentResponseIndex - 1, beforeIndex: parentResponseIndex + 1 },
      );
      await assertIncomingMessage(peerEvidence[0]!.requestJson, {
        presentation: "subagent_reply",
        evidenceLabel: label,
        marker: "E2E_SUBAGENT_RESPONSE_QUEUED",
        role: "user",
      });
      const notificationEvidence = await getUpstreamRequestEvidence(
        { includes: ["<task-notification>", "E2E_SUBAGENT_FINAL_RESULT"] },
        { afterIndex: notificationIndex - 1, beforeIndex: notificationIndex + 1 },
      );
      await assertIncomingMessage(notificationEvidence[0]!.requestJson, {
        presentation: "task_notification",
        evidenceLabel: label,
        marker: "E2E_SUBAGENT_FINAL_RESULT",
        role: "user",
      });

      const responsePosition = await getRequestMarkerPosition(
        parentResponseIndex,
        "<subagent-message>",
      );
      const notificationPosition = await getRequestMarkerPosition(
        notificationIndex,
        "<task-notification>",
      );
      expect(compareRequestPositions(responsePosition, notificationPosition)).toBeLessThan(0);

      // v4 P9 only retains the Agent/subagent summary in the parent timeline, and the child tool rows belong to the child
      // conversation, no longer embedded in the parent Agent card. The product semantics of BG25 are two-way message chain and child
      // Continuing execution, the previous provider request sequence has been overwritten; the old renderer-store image assertion should be removed.
      const timeline = await getV4PaneSnapshot();
      expect(timeline.timelineText).not.toContain("E2E_SUBAGENT_RESPONSE_QUEUED");
      expect(timeline.timelineText).not.toContain("<subagent-message>");
      expect(await getToolCallBlockByToolCallId(RESPOND_TO_COORDINATOR_TOOL_CALL_ID)).toBeNull();
      await waitForV4Pane(
        (snapshot) => !snapshot.canStop,
        "parent session did not return to idle after the RespondToCoordinator completion",
        90_000,
      );

      await assertTaskOutputCard();
      await assertRespondToCoordinatorCard();

      // Reason for repair: BG25 does not cover compact; if the spec returns manual-review by mistake, the small window configuration will insert an irrelevant divider.
      const compactMarkerCount = await browser.execute(
        () =>
          document.querySelectorAll('[data-row-kind="timelineMarker"][data-marker-type="compact"]')
            .length,
      );
      expect(compactMarkerCount).toBe(0);
    });
  }

  it("Combined rendering TaskOutput unknown ID with child RespondToCoordinator input error", async function () {
    this.timeout(E2E_TIMEOUT_MS);

    // Bug reason: beforeEach's global new creation will determine cwd based on the current navigation. When run alone it allocates a separate directory,
    // The child Bash waits for the release file according to the relative path, but the test is written under PixCodeProject, and the child will never wait;
    // Passed after O18 because the previous use case stayed in the fixture project. This explicitly returns to the fixture project draft.
    await prepareV4ConversationE2E();
    await selectCurrentV4FullAccessMode();
    const requestCountBefore = await getUpstreamRequestRecordCount();
    await sendV4Prompt(
      "E2E_TOOL_RENDERER_ERROR_CARDS: Launch the controlled background child and wait for E2E_ERROR_AGENT_COMPLETED.",
    );
    await waitForV4TimelineContaining("E2E_TOOL_RENDERER_ERROR_CARDS", 60_000);
    await waitForToolCallBlockByToolCallId(ERROR_AGENT_TOOL_CALL_ID, 60_000);

    const agentLaunchResultIndex = await waitForFirstRequestIndex(
      {
        includes: [
          "E2E_TOOL_RENDERER_ERROR_CARDS",
          "E2E_RESPOND_ERROR_CHILD",
          "Async agent launched successfully",
        ],
      },
      requestCountBefore,
      "error card case background Agent launch result did not enter the parent provider request",
    );
    await waitForV4TimelineContaining("E2E_ERROR_AGENT_STARTED", 60_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "error card case Agent launch turn did not return to idle",
      60_000,
    );

    await writeFile(ERROR_CHILD_RELEASE_FILE, "release\n", "utf-8");
    const childValidationErrorIndex = await waitForFirstRequestIndex(
      {
        includes: [
          ERROR_RESPOND_TO_COORDINATOR_TOOL_CALL_ID,
          "InputValidationError: RespondToCoordinator failed due to the following issue:",
          "The required parameter `message` is missing",
        ],
        lastUserMessageIncludes: [
          "InputValidationError: RespondToCoordinator failed due to the following issue:",
        ],
      },
      agentLaunchResultIndex,
      "RespondToCoordinator input validation error did not enter the child provider continuation",
    );
    await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_RESPOND_ERROR_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>", "E2E_RESPOND_ERROR_CHILD_DONE"],
      },
      childValidationErrorIndex,
      "error child completion notification did not enter the parent provider request",
    );
    await waitForV4TimelineContaining("E2E_ERROR_AGENT_COMPLETED", 60_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "parent did not return to idle after the error child completed",
      60_000,
    );

    expect(
      await getToolCallBlockByToolCallId(ERROR_RESPOND_TO_COORDINATOR_TOOL_CALL_ID),
    ).toBeNull();
    await assertTaskOutputErrorCard();
    await assertRespondToCoordinatorErrorCard();
  });
  registerIncomingMessageActiveCases();
});

async function assertTaskOutputCard(): Promise<void> {
  const requestCountBefore = await getUpstreamRequestRecordCount();
  await sendV4Prompt(
    "E2E_TASK_OUTPUT_TOOL_CARD: Call TaskOutput with block=false and timeout=0 for the completed background agent, then report E2E_TASK_OUTPUT_TOOL_CARD_DONE.",
  );

  await waitForFirstRequestIndex(
    {
      includes: [
        "toolu_e2e_task_output_card",
        "<retrieval_status>success</retrieval_status>",
        "<task_id>agent_",
        "<status>completed</status>",
        "E2E_SUBAGENT_FINAL_RESULT",
      ],
    },
    requestCountBefore,
    "TaskOutput completed result did not enter the parent provider request",
  );
  await waitForV4TimelineContaining("E2E_TASK_OUTPUT_TOOL_CARD_DONE", 60_000);
  await waitForV4Pane(
    (snapshot) => !snapshot.canStop,
    "TaskOutput tool turn did not return to idle",
    60_000,
  );

  const collapsed = await waitForToolCallBlockByToolCallId(TASK_OUTPUT_TOOL_CALL_ID, 30_000);
  expect(collapsed.status).toBe("completed");
  expect(collapsed.text).toMatch(/agent_[A-Za-z0-9_-]+/u);
  expect(["已获取", "Output retrieved"].some((label) => collapsed.text.includes(label))).toBe(true);
  expect(collapsed.text).not.toContain("E2E_SUBAGENT_FINAL_RESULT");
  assertTaskOutputProviderFieldsHidden(collapsed.text);

  const collapsedState = await readToolCardState(collapsed.testId);
  expect(collapsedState.ariaExpanded).toBe("false");
  expect(collapsedState.hasCollapsibleContent).toBe(true);
  await browser.execute(
    (blockTestId, summaryTriggerPrefix) => {
      const block = document.querySelector<HTMLElement>(`[data-testid="${blockTestId}"]`);
      block?.querySelector<HTMLElement>(`[data-testid^="${summaryTriggerPrefix}-"]`)?.click();
    },
    collapsed.testId,
    TID_TOOL_SUMMARY_TRIGGER,
  );

  await browser.waitUntil(
    async () => {
      const state = await readToolCardState(collapsed.testId);
      return state.ariaExpanded === "true" && state.text.includes("E2E_SUBAGENT_FINAL_RESULT");
    },
    {
      timeout: 10_000,
      timeoutMsg: "TaskOutput card did not show the task output after expanding",
    },
  );
  const expandedState = await readToolCardState(collapsed.testId);
  assertTaskOutputProviderFieldsHidden(expandedState.text);
}

async function assertRespondToCoordinatorCard(): Promise<void> {
  await openSubagentSidePane(PARENT_AGENT_TOOL_CALL_ID);
  const responseCard = await waitForToolCallBlockByToolCallId(
    RESPOND_TO_COORDINATOR_TOOL_CALL_ID,
    30_000,
  );
  expect(responseCard.status).toBe("completed");
  expect(responseCard.text).toContain("E2E_SUBAGENT_RESPONSE_QUEUED");
  expect(["回复已排队", "Reply queued"].some((label) => responseCard.text.includes(label))).toBe(
    true,
  );
  expect(responseCard.text).not.toContain("E2E_SUBAGENT_COORDINATOR_QUESTION_PAYLOAD");
  expect(responseCard.text).not.toContain("was queued for the coordinator");
  expect(responseCard.text).not.toMatch(/response_[A-Za-z0-9_-]+/u);

  const responseCardState = await readToolCardState(responseCard.testId);
  expect(responseCardState.ariaExpanded).toBeNull();
  expect(responseCardState.hasCollapsibleContent).toBe(false);
}

async function assertTaskOutputErrorCard(): Promise<void> {
  const requestCountBefore = await getUpstreamRequestRecordCount();
  await sendV4Prompt(
    `E2E_TASK_OUTPUT_ERROR_CARD: Call TaskOutput for ${MISSING_TASK_ID}, then report E2E_TASK_OUTPUT_ERROR_DONE.`,
  );
  await waitForFirstRequestIndex(
    {
      includes: [
        ERROR_TASK_OUTPUT_TOOL_CALL_ID,
        `<tool_use_error>No task found with ID: ${MISSING_TASK_ID}</tool_use_error>`,
      ],
      lastUserMessageIncludes: [`No task found with ID: ${MISSING_TASK_ID}`],
    },
    requestCountBefore,
    "TaskOutput unknown ID error did not enter the parent provider continuation",
  );
  await waitForV4TimelineContaining("E2E_TASK_OUTPUT_ERROR_DONE", 60_000);
  await waitForV4Pane(
    (snapshot) => !snapshot.canStop,
    "TaskOutput error turn did not return to idle",
    60_000,
  );

  const card = await waitForToolCallBlockByToolCallId(ERROR_TASK_OUTPUT_TOOL_CALL_ID, 30_000);
  expect(card.status).toBe("failed");
  expect(card.text).toContain(MISSING_TASK_ID);
  expect(TOOL_EXECUTION_FAILURE_LABELS.some((label) => card.text.includes(label))).toBe(true);
  expect(card.text).not.toContain("No task found with ID");
  expect(card.text).not.toContain("<tool_use_error>");
  const state = await readToolCardState(card.testId);
  expect(state.ariaExpanded).toBeNull();
  expect(state.hasCollapsibleContent).toBe(false);
}

async function assertRespondToCoordinatorErrorCard(): Promise<void> {
  await openSubagentSidePane(ERROR_AGENT_TOOL_CALL_ID);
  const card = await waitForToolCallBlockByToolCallId(
    ERROR_RESPOND_TO_COORDINATOR_TOOL_CALL_ID,
    30_000,
  );
  expect(card.status).toBe("failed");
  expect(card.text).toContain("E2E_RESPOND_ERROR_SUMMARY");
  expect(TOOL_EXECUTION_FAILURE_LABELS.some((label) => card.text.includes(label))).toBe(true);
  expect(card.text).not.toContain("InputValidationError");
  expect(card.text).not.toContain("The required parameter");
  expect(card.text).not.toContain("<tool_use_error>");
  const state = await readToolCardState(card.testId);
  expect(state.ariaExpanded).toBeNull();
  expect(state.hasCollapsibleContent).toBe(false);
}

async function openSubagentSidePane(parentAgentToolCallId: string): Promise<void> {
  const parentAgent = await waitForToolCallBlockByToolCallId(parentAgentToolCallId, 30_000);
  const parentAgentElement = await $(`[data-testid="${parentAgent.testId}"]`);
  const openChildAction = await parentAgentElement.$(
    `[data-testid^="${TID_V4_SUBAGENT_OPEN_SIDE_PANE}-"]`,
  );
  await openChildAction.waitForDisplayed({
    timeout: 10_000,
    timeoutMsg: "BG25 parent Agent card has no child conversation entry",
  });
  const actionTestId = await openChildAction.getAttribute("data-testid");
  const childSessionId = actionTestId?.slice(`${TID_V4_SUBAGENT_OPEN_SIDE_PANE}-`.length);
  if (!childSessionId) {
    throw new Error("BG25 parent Agent card child session entry is missing a session id");
  }

  // Reason for testing: The Agent summary in the production package may be remounted during completion projection, a single time
  // WebDriver element click will fall to the old node. Each round repositions and clicks from the current DOM,
  // Only the target child session pane is really visible as the success condition, and the production interaction is not changed.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await browser.execute(
      (blockTestId, actionId) => {
        document
          .querySelector<HTMLElement>(`[data-testid="${blockTestId}"] [data-testid="${actionId}"]`)
          ?.click();
      },
      parentAgent.testId,
      actionTestId,
    );
    try {
      await browser.waitUntil(
        () =>
          browser.execute(
            (expectedChildSessionId) =>
              Boolean(
                document.querySelector(
                  '[data-side-pane-tab-id^="subagent-session:"][data-state="active"]',
                ),
              ) &&
              Array.from(
                document.querySelectorAll<HTMLElement>(
                  `[data-session-id="${expectedChildSessionId}"]`,
                ),
              ).some((pane) => pane.offsetParent !== null),
            childSessionId,
          ),
        {
          timeout: 10_000,
          timeoutMsg: "BG25 child conversation did not open in the right-side panel",
        },
      );
      return;
    } catch {
      if (attempt === 2) {
        throw new Error("BG25 child conversation did not open in the right-side panel");
      }
    }
  }
}

function assertTaskOutputProviderFieldsHidden(text: string): void {
  expect(text).not.toContain("<retrieval_status>");
  expect(text).not.toContain("<task_id>");
  expect(text).not.toContain("<task_type>");
  expect(text).not.toContain("<status>");
  expect(text).not.toContain("<exit_code>");
  expect(text).not.toContain("<output>");
  expect(text).not.toContain("<error>");
  expect(text).not.toContain("<persisted-output>");
  expect(text).not.toContain("E2E RespondToCoordinator background child");
}

function readToolCardState(blockTestId: string): Promise<{
  ariaExpanded: string | null;
  hasCollapsibleContent: boolean;
  text: string;
}> {
  return browser.execute(
    (toolBlockTestId, summaryTriggerPrefix) => {
      const block = document.querySelector<HTMLElement>(`[data-testid="${toolBlockTestId}"]`);
      const summary = block?.querySelector<HTMLElement>(
        `[data-testid^="${summaryTriggerPrefix}-"]`,
      );
      return {
        ariaExpanded: summary?.getAttribute("aria-expanded") ?? null,
        hasCollapsibleContent: Boolean(block?.querySelector('[data-slot="collapsible-content"]')),
        text: block?.innerText.replace(/\u00a0/g, " ").trim() ?? "",
      };
    },
    blockTestId,
    TID_TOOL_SUMMARY_TRIGGER,
  );
}

async function waitForFirstRequestIndex(
  query: Parameters<typeof waitForUpstreamRequest>[0],
  afterIndex: number,
  timeoutMsg: string,
) {
  await waitForUpstreamRequest(query, timeoutMsg, 60_000, { afterIndex });
  const index = await findFirstUpstreamRequestIndex(query, { afterIndex });
  if (index === null) {
    throw new Error(`${timeoutMsg}; request disappeared after wait`);
  }
  return index;
}

async function getRequestMarkerPosition(requestIndex: number, marker: string) {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) {
    throw new Error("E2E_PROVIDER_CAPTURE_PATH is required for request ordering assertions");
  }
  const artifact = JSON.parse(await readFile(capturePath, "utf-8")) as E2ENetworkCaptureArtifact;
  const body = JSON.stringify(artifact.records[requestIndex]?.requestJson ?? "");
  const contentIndex = body.indexOf(marker);
  if (contentIndex < 0) {
    throw new Error(`request ${requestIndex} does not contain marker ${marker}`);
  }
  return { requestIndex, contentIndex };
}

function compareRequestPositions(
  left: { requestIndex: number; contentIndex: number },
  right: { requestIndex: number; contentIndex: number },
) {
  return left.requestIndex === right.requestIndex
    ? left.contentIndex - right.contentIndex
    : left.requestIndex - right.requestIndex;
}

async function selectCurrentV4FullAccessMode() {
  // The root cause of the bug: the workspace configOptions of the legacy session store is no longer in V4 draft mode.
  // Authoritative projection, and DOM element.click() cannot reliably confirm Radix Select. Reuse V4 helper
  // The keyboard confirms the link and uses composer's data-mode projection to determine that the configuration command has been reflowed.
  await switchV4Mode("yolo");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
    timeout: 30_000,
    timeoutMsg: "BG25 current v4 composer did not settle to Full access mode",
  });
}

async function stopIfBusy() {
  const snapshot = await getV4PaneSnapshot();
  if (!snapshot.canStop) return;
  await clickV4Stop();
  await waitForV4Pane(
    (state) => !state.canStop,
    "did not return to idle after the RespondToCoordinator E2E teardown stop",
    60_000,
  );
}
