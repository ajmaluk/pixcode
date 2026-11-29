import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool-diagnostics";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { waitForFoldedToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";
import { getToolCallDiagnostics } from "#e2e/helpers/conversation-session-tool-diagnostics";

const PARENT_MARKER = "E2E_TOOL_ERROR_SURFACE_PARENT";
const STALE_CHILD_MARKER = "E2E_TOOL_ERROR_SURFACE_STALE_CHILD";
const HEALTHY_CHILD_MARKER = "E2E_TOOL_ERROR_SURFACE_HEALTHY_CHILD";
const HEALTHY_CHILD_DONE = "E2E_TOOL_ERROR_SURFACE_HEALTHY_OK";
const PARENT_DONE = "E2E_TOOL_ERROR_SURFACE_PARENT_DONE";
const STALE_AGENT_TYPE = "e2e-stale-error-reviewer";
const HEALTHY_AGENT_TYPE = "e2e-healthy-error-reviewer";
const STALE_PROVIDER_ID = "e2e-stale-provider";
const STALE_MODEL_ID = "e2e-stale-model";
const STALE_ERROR_TEXT = `reason=provider-not-found; selection=${STALE_PROVIDER_ID}/${STALE_MODEL_ID}`;
const GENERIC_TURN_ERROR_TEXT = "Turn execution failed";
const STALE_AGENT_TOOL_CALL_ID = "toolu_e2e_tool_error_surface_stale_agent";
const HEALTHY_AGENT_TOOL_CALL_ID = "toolu_e2e_tool_error_surface_healthy_agent";

describe("Session area toolcall error display E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Z01: Agent failure tool card displays the real provider root cause and does not block sibling Agents in the same round", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const marker = `${PARENT_MARKER}_${runId}`;
    const prompt = [
      `${marker}: launch two Agent tools in the same assistant response.`,
      `One must use subagent_type "${STALE_AGENT_TYPE}" for ${STALE_CHILD_MARKER}.`,
      `The other must use subagent_type "${HEALTHY_AGENT_TYPE}" for ${HEALTHY_CHILD_MARKER}.`,
      `After both tool results return, reply with exactly ${PARENT_DONE}.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the tool error surface first send",
    );
    await waitForV4UserMessageContaining(marker);

    // The final reply will close the tool history; first confirm that the round is completed, and then the public helper will expand the history to check the two cards.
    await waitForV4AssistantMessageContaining(PARENT_DONE);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "tool error surface case did not return to idle after completion",
      60000,
    );

    // Reason for repair: After the last round, the same component instance is maintained, and the tool card only collects the work record and rehangs after about 0.3 seconds;
    // The universal waiter may hit the old card before it is collapsed, and the hover then lands on the unloaded status text, and the tooltip does not appear.
    await waitForFoldedToolCallBlockByToolCallId(STALE_AGENT_TOOL_CALL_ID, 60000);
    await waitForFoldedToolCallBlockByToolCallId(HEALTHY_AGENT_TOOL_CALL_ID, 60000);

    await waitForToolBlockStatus(STALE_AGENT_TOOL_CALL_ID, "failed");
    await waitForToolBlockStatus(HEALTHY_AGENT_TOOL_CALL_ID, "completed");

    // V4 does not write the old taskMessagesByTaskId; read the hover of the real failed card to avoid emptying the old Store array.
    // Misjudgment becomes error loss. Registry rejects stale Provider before startup due to containing full model identity.
    // Reason for repair: After the round, the tool card will be folded into the "Worked" fold. When the fold is folded, the card will be unloaded from the DOM; first expand and then hover.
    await expandAssistantHistoriesWithContent();
    const failureStatus = $(`[data-tool-call-id="${STALE_AGENT_TOOL_CALL_ID}"] .cursor-help`);
    await failureStatus.waitForDisplayed({ timeout: 15000 });
    // Radix's role=tooltip is the screen reader copy; visible content is in tooltip-content.
    const tooltip = $('[data-slot="tooltip-content"]');
    await hoverUntilTooltipDisplayed(failureStatus, tooltip);
    const errorText = await tooltip.getText();
    expect(errorText).toContain(STALE_ERROR_TEXT);
    expect(errorText).not.toContain(GENERIC_TURN_ERROR_TEXT);

    await waitForUpstreamRequest(
      {
        excludes: [GENERIC_TURN_ERROR_TEXT],
        includes: [
          marker,
          STALE_AGENT_TOOL_CALL_ID,
          HEALTHY_AGENT_TOOL_CALL_ID,
          STALE_ERROR_TEXT,
          HEALTHY_CHILD_DONE,
        ],
      },
      "Parent continuation did not receive both the real failed tool_result and the sibling Agent success result",
      60000,
    );
  });
});

async function waitForToolBlockStatus(toolCallId: string, status: string, timeout = 60000) {
  let latestStatus: string | null = null;
  await browser.waitUntil(
    async () => {
      const diagnostics = await getToolCallDiagnostics({
        type: "toolCallId",
        value: toolCallId,
      });
      latestStatus = diagnostics.matchedBlock?.status ?? null;
      return latestStatus === status;
    },
    {
      timeout,
      timeoutMsg: `toolCallId=${toolCallId} did not enter ${status}; latestStatus=${latestStatus}`,
    },
  );
}

/**
 * Hover status text until tooltip is visible.
 * Reason for repair: After the tool card is included in the work record, the expanded work record content is still scrolling for about 250ms (scrollTop animation reaches 0);
 * Radix Tooltip closes on ancestor scroll (runtime logging: 60ms delayed-open, 72ms scroll, 77ms closed).
 * Opening will not be triggered when the pointer stops in place. Radix must first receive pointerleave before responding to pointermove again.
 * In each round, first move the pointer 3px to the left of the status text (the gap between it and the failure icon, not falling on other tooltip triggers),
 * Move back to the status text and wait for the hover to open the tooltip after the scrolling stops.
 */
async function hoverUntilTooltipDisplayed(
  trigger: ReturnType<typeof $>,
  tooltip: ReturnType<typeof $>,
  timeout = 15000,
) {
  await browser.waitUntil(
    async () => {
      const element = await trigger;
      const { width } = await element.getSize();
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: element, x: -(Math.floor(width / 2) + 3), y: 0 })
        .perform();
      await element.moveTo();
      return tooltip
        .waitForDisplayed({ timeout: 1000 })
        .then(() => true)
        .catch(() => false);
    },
    {
      timeout,
      interval: 0,
      timeoutMsg: "Tooltip did not appear after hovering the failure status text",
    },
  );
}
