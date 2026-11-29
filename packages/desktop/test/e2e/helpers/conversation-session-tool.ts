import {
  TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_ASSISTANT_MESSAGE,
  TID_CHAT_TOOL_CALL_BLOCK,
  testId,
} from "@pixcode/shared/test-ids";
import {
  getLatestUpstreamToolResultByToolCallId,
  type UpstreamToolResultSnapshot,
} from "./conversation-session-network.js";
import {
  expandAssistantHistoriesWithContent,
  expandVisibleSummaryGroups,
  getToolCallDiagnostics,
  type ToolCallBlockSnapshot,
  type ToolCallDiagnostics,
  type ToolCallMatcher,
} from "./conversation-session-tool-diagnostics.js";

export { expandAssistantHistoriesWithContent } from "./conversation-session-tool-diagnostics.js";

interface AssistantHistoryOpenSnapshot {
  assistantText: string;
  contentExists: boolean;
  contentOpen: string | null;
  expanded: boolean;
  reason: string | null;
  triggerTestId: string | null;
}

export async function waitForToolCallBlockContaining(
  text: string,
  timeout = 20000,
): Promise<ToolCallBlockSnapshot> {
  return waitForToolCallBlock({ type: "text", value: text }, timeout);
}

export async function waitForToolCallBlockByToolName(
  toolName: string,
  timeout = 20000,
): Promise<ToolCallBlockSnapshot> {
  return waitForToolCallBlock({ type: "toolName", value: toolName }, timeout);
}

export async function waitForToolCallBlockByToolCallId(
  toolCallId: string,
  timeout = 20000,
): Promise<ToolCallBlockSnapshot> {
  return waitForToolCallBlock({ type: "toolCallId", value: toolCallId }, timeout);
}

/**
 * Wait until the tool cards of the completed round are included in the "Work Record" before returning.
 * Root cause of the bug: About 0.3 seconds after the round ends (canStop=false), the card collects the work record from the expansion area and remounts it;
 * waitForToolCallBlockByToolCallId may hit the old node before closing, and the caller then presses testid to check the DOM again
 * will fail (runtime sampling: it is still there 213ms after the hit, disappears 319ms, and the card is restored and the copywriting is correct after expanding the work record).
 * Fix: Use "the card is located in the expanded work record content" as a signal that the folding is completed, and then hand it to the general waiter to take a snapshot.
 * Only used for turns ending with text (verified in TS11/TS14 runtime); in-progress or stopped cards inherit the generic waiter.
 */
export async function waitForFoldedToolCallBlockByToolCallId(
  toolCallId: string,
  timeout = 20000,
): Promise<ToolCallBlockSnapshot> {
  await browser.waitUntil(
    async () => {
      await expandAssistantHistoriesWithContent();
      await expandVisibleSummaryGroups();
      return browser.execute(
        (contentPrefix, blockTestId) =>
          document.querySelector(
            `[data-testid^="${contentPrefix}-"] [data-testid="${blockTestId}"]`,
          ) !== null,
        TID_CHAT_ASSISTANT_HISTORY_CONTENT,
        testId(TID_CHAT_TOOL_CALL_BLOCK, toolCallId),
      );
    },
    { timeout, timeoutMsg: `Tool card was not collected into the work log: ${toolCallId}` },
  );
  return waitForToolCallBlockByToolCallId(toolCallId, timeout);
}

/**
 * Expand the details of a tool card in a completed turn until the trigger is actually expanded.
 *
 * Reason for failure: After the round ends, the completed round will put the tool block into the folded assistant history, and the folded content will not be mounted.
 * The two-step writing method of first finding the block and then clicking on it may see the block just before it is closed, and then click on the uninstalled node.
 * And history remains collapsed afterwards. Here in each round, first expand the history and summary groups, and then click on the tool card.
 * Until `aria-expanded="true"`, does not depend on the moment when collapse occurs.
 */
export async function expandToolCallDetails(toolCallId: string, timeout = 30000): Promise<void> {
  const trigger = `[data-tool-call-id="${toolCallId}"] [role="button"][aria-expanded]`;
  await browser.waitUntil(
    async () => {
      await expandAssistantHistoriesWithContent();
      await expandVisibleSummaryGroups();
      return browser.execute((selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) return false;
        if (element.getAttribute("aria-expanded") === "true") return true;
        element.click();
        return false;
      }, trigger);
    },
    { timeout, interval: 250, timeoutMsg: `Tool card did not expand: ${toolCallId}` },
  );
}

export async function listToolCallBlocks(): Promise<ToolCallBlockSnapshot[]> {
  const diagnostics = await getToolCallDiagnostics(null);
  return diagnostics.blocks;
}

export interface SuccessfulToolCallSnapshot {
  output: string;
  status: "completed";
  toolCallId: string;
  toolName: string | null;
}

export async function assertToolCallNotFailedByToolCallId(toolCallId: string): Promise<void> {
  const diagnostics = await getToolCallDiagnostics({
    type: "toolCallId",
    value: toolCallId,
  });
  const toolCall = findRendererStoreToolCall(diagnostics, toolCallId);
  if (toolCall?.status === "failed" || diagnostics.matchedBlock?.status === "failed") {
    throw createToolCallFailure(toolCallId, toolCall, diagnostics.matchedBlock);
  }
  const providerResult = await getLatestUpstreamToolResultByToolCallId(toolCallId);
  if (providerResult?.isError) {
    // Bug root cause: V4 history projection may still display pending briefly after the tool has returned is_error.
    // Directly read the tool_result actually received by the model to avoid the error degenerating into guest/UI timeout again.
    throw createProviderToolResultFailure(providerResult);
  }
}

export async function waitForSuccessfulToolCallByToolCallId(
  toolCallId: string,
  expectedOutputIncludes: readonly string[] = [],
  timeout = 20000,
): Promise<SuccessfulToolCallSnapshot> {
  const deadline = Date.now() + timeout;
  let latest: ReturnType<typeof findRendererStoreToolCall> = null;
  while (Date.now() <= deadline) {
    const diagnostics = await getToolCallDiagnostics({
      type: "toolCallId",
      value: toolCallId,
    });
    latest = findRendererStoreToolCall(diagnostics, toolCallId);
    const block = diagnostics.matchedBlock;
    if (latest?.status === "failed" || block?.status === "failed") {
      // Root cause of the bug: After the Browser is made stateless, the cross-cell binding of the old fixture will directly cause the tool to fail.
      // But the old E2E continues to wait for guest/UI, and eventually only reports a focus timeout. Tool errors must be exposed immediately at the true boundary.
      throw createToolCallFailure(toolCallId, latest, block);
    }
    const providerResult = await getLatestUpstreamToolResultByToolCallId(toolCallId);
    if (providerResult?.isError) {
      throw createProviderToolResultFailure(providerResult);
    }
    if (latest?.status === "completed") {
      const output = latest.output ?? "";
      assertToolResultContains(toolCallId, output, expectedOutputIncludes);
      return {
        output,
        status: "completed",
        toolCallId: latest.toolId ?? toolCallId,
        toolName: latest.toolName,
      };
    }
    if (providerResult) {
      assertToolResultContains(toolCallId, providerResult.content, expectedOutputIncludes);
      return {
        output: providerResult.content,
        status: "completed",
        toolCallId,
        toolName: block?.toolName ?? latest?.toolName ?? null,
      };
    }
    if (block?.status === "completed" && expectedOutputIncludes.length === 0) {
      // V4 history case's renderer-store old message projection may be empty, but DOM tool block is
      // Real execution final state; when requesting a marker, you must continue to wait for the provider tool_result actually received by the model.
      return {
        output: block.text,
        status: "completed",
        toolCallId: block.toolCallId ?? toolCallId,
        toolName: block.toolName,
      };
    }
    await new Promise<void>((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(
    `toolCallId=${toolCallId} did not complete successfully within ${timeout}ms; latest=${JSON.stringify(latest)}`,
  );
}

export async function openAssistantHistoryForAssistantContaining(
  text: string,
  timeout = 15000,
): Promise<AssistantHistoryOpenSnapshot> {
  let latest: AssistantHistoryOpenSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await clickAssistantHistoryForAssistantContaining(text);
        return latest.expanded;
      },
      {
        timeout,
        timeoutMsg: `Assistant history containing the specified content did not expand: ${text}`,
      },
    );
  } catch {
    latest = await safeClickAssistantHistoryForAssistantContaining(text, latest);
    throw new Error(
      `Assistant history containing the specified content did not expand: ${text}; latest=${JSON.stringify(latest)}`,
    );
  }
  const result = await clickAssistantHistoryForAssistantContaining(text);
  if (!result.expanded) {
    throw new Error(
      `Assistant history still did not expand after waiting: ${text}; latest=${JSON.stringify(result)}`,
    );
  }
  return result;
}

export function getToolCallBlockContaining(text: string): Promise<ToolCallBlockSnapshot | null> {
  return getMatchingToolCallBlock({ type: "text", value: text });
}

export function getToolCallBlockByToolName(
  toolName: string,
): Promise<ToolCallBlockSnapshot | null> {
  return getMatchingToolCallBlock({ type: "toolName", value: toolName });
}

export function getToolCallBlockByToolCallId(
  toolCallId: string,
): Promise<ToolCallBlockSnapshot | null> {
  return getMatchingToolCallBlock({ type: "toolCallId", value: toolCallId });
}

async function waitForToolCallBlock(
  matcher: ToolCallMatcher,
  timeout: number,
): Promise<ToolCallBlockSnapshot> {
  let latest: ToolCallDiagnostics | null = null;
  let matchedBlock: ToolCallBlockSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getToolCallDiagnostics(matcher);
        if (latest.matchedBlock?.exists === true) {
          matchedBlock = latest.matchedBlock;
          return true;
        }
        await expandAssistantHistoriesWithContent();
        await expandVisibleSummaryGroups();
        return false;
      },
      {
        timeout,
        timeoutMsg: `No matching tool call block appeared: ${JSON.stringify(matcher)}`,
      },
    );
  } catch {
    latest = await safeGetToolCallDiagnostics(matcher, latest);
    throw new Error(
      `No matching tool call block appeared: ${JSON.stringify(
        matcher,
      )}; diagnostics=${JSON.stringify(latest)}`,
    );
  }
  if (!matchedBlock) {
    latest = await safeGetToolCallDiagnostics(matcher, latest);
    throw new Error(
      `tool call block still does not exist after waiting: ${JSON.stringify(
        matcher,
      )}; diagnostics=${JSON.stringify(latest)}`,
    );
  }
  // Reason for fix: tool block may be collapsed into assistant history immediately after being hit. Query the DOM again
  // Short-lived nodes that have been successfully observed will be misjudged as non-existent, and snapshots captured by successful polling should be returned.
  return matchedBlock;
}

async function getMatchingToolCallBlock(
  matcher: ToolCallMatcher,
): Promise<ToolCallBlockSnapshot | null> {
  const diagnostics = await getToolCallDiagnostics(matcher);
  return diagnostics.matchedBlock;
}

function findRendererStoreToolCall(diagnostics: ToolCallDiagnostics, toolCallId: string) {
  for (const message of diagnostics.rendererStore.messages) {
    const match = message.toolCalls.find(
      (toolCall) =>
        toolCall.toolId === toolCallId || toolCall.toolId?.startsWith(`${toolCallId}:`) === true,
    );
    if (match) return match;
  }
  return null;
}

function createToolCallFailure(
  toolCallId: string,
  toolCall: ReturnType<typeof findRendererStoreToolCall>,
  block: ToolCallBlockSnapshot | null,
): Error {
  return new Error(
    `toolCallId=${toolCallId} failed; error=${JSON.stringify(toolCall?.error)}; ` +
      `rawError=${JSON.stringify(toolCall?.rawErrorMessage ?? toolCall?.rawErrorDetail)}; ` +
      `output=${JSON.stringify(toolCall?.output)}; block=${JSON.stringify(block)}`,
  );
}

function createProviderToolResultFailure(result: UpstreamToolResultSnapshot): Error {
  return new Error(
    `toolCallId=${result.toolCallId} failed; providerToolResult=${JSON.stringify(
      result.content,
    )}; isError=true`,
  );
}

function assertToolResultContains(
  toolCallId: string,
  output: string,
  expectedOutputIncludes: readonly string[],
): void {
  const missing = expectedOutputIncludes.filter((value) => !output.includes(value));
  if (missing.length > 0) {
    throw new Error(
      `toolCallId=${toolCallId} returned tool_result, but the result is missing ${JSON.stringify(
        missing,
      )}; output=${output}`,
    );
  }
}

async function safeGetToolCallDiagnostics(
  matcher: ToolCallMatcher,
  fallback: ToolCallDiagnostics | null,
): Promise<ToolCallDiagnostics | null> {
  try {
    return await getToolCallDiagnostics(matcher);
  } catch {
    return fallback;
  }
}

function clickAssistantHistoryForAssistantContaining(
  text: string,
): Promise<AssistantHistoryOpenSnapshot> {
  return browser.execute(
    (assistantMessagePrefix, historyTriggerPrefix, historyContentPrefix, expectedText) => {
      const normalizeText = (value: string) => value.replace(/\u00a0/g, " ").trim();
      const assistantMessages = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${assistantMessagePrefix}-"]`),
      );
      const assistantMessage = assistantMessages.find((message) =>
        normalizeText(message.innerText).includes(expectedText),
      );
      if (!assistantMessage) {
        return {
          assistantText: assistantMessages
            .map((message) => normalizeText(message.innerText))
            .join("\n---\n"),
          contentExists: false,
          contentOpen: null,
          expanded: false,
          reason: "assistant-not-found",
          triggerTestId: null,
        };
      }

      const trigger = assistantMessage.querySelector<HTMLElement>(
        `[data-testid^="${historyTriggerPrefix}-"]`,
      );
      if (!trigger) {
        return {
          assistantText: normalizeText(assistantMessage.innerText),
          contentExists: false,
          contentOpen: null,
          expanded: false,
          reason: "history-trigger-not-found",
          triggerTestId: null,
        };
      }

      const stateKey = trigger.getAttribute("data-history-state-key");
      const content =
        stateKey !== null
          ? document.querySelector<HTMLElement>(
              `[data-testid^="${historyContentPrefix}-"][data-history-state-key="${stateKey}"]`,
            )
          : null;
      const expanded =
        trigger.getAttribute("aria-expanded") === "true" ||
        trigger.getAttribute("data-history-open") === "true";
      if (!expanded) {
        trigger.click();
      }

      return {
        assistantText: normalizeText(assistantMessage.innerText),
        contentExists: Boolean(content),
        contentOpen: content?.getAttribute("data-history-open") ?? null,
        expanded,
        reason: expanded ? null : "clicked-history-trigger",
        triggerTestId: trigger.getAttribute("data-testid"),
      };
    },
    TID_CHAT_ASSISTANT_MESSAGE,
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    TID_CHAT_ASSISTANT_HISTORY_CONTENT,
    text,
  );
}

async function safeClickAssistantHistoryForAssistantContaining(
  text: string,
  fallback: AssistantHistoryOpenSnapshot | null,
): Promise<AssistantHistoryOpenSnapshot | null> {
  try {
    return await clickAssistantHistoryForAssistantContaining(text);
  } catch {
    return fallback;
  }
}
