import { useMemo } from "react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { mapToolStatus } from "@/lib/mapToolStatus.js";
import { buildToolDisplayModel } from "@/lib/toolDisplay.js";
import { getToolCallErrorText } from "@/lib/toolError.js";
import {
  getCompactToolCallStatusMessageId,
  isCompactToolCallRunningState,
} from "@/lib/toolCallSummary.js";
import type { TaskChatToolCallTreeNode } from "@/lib/toolCallTree.js";
import { resolveToolCallIdentity } from "@/lib/toolIdentity.js";
import { resolveToolCallRenderer } from "@/ToolCallBlocks/resolveRenderer.js";
import {
  readRawToolCallFileSummaries,
  type ToolCallBlockRenderContext,
} from "@/ToolCallBlocks/shared.js";
import { useToolPresentationCapabilities } from "@/ToolCallBlocks/presentationCapabilities.js";

/** Tool assembly without host dependencies: shared original renderer; public pages do not construct services, plug-in runtimes or workspaces. */
export function ToolPresentation({
  toolCallNode,
  ...options
}: {
  toolCallNode: TaskChatToolCallTreeNode;
} & Partial<
  Pick<
    ToolCallBlockRenderContext,
    | "theme"
    | "codePreviewSettings"
    | "onOpenBrowserUrl"
    | "authoritativeAgentType"
    | "showTodoToolCalls"
  >
>) {
  const { intl } = usePixCodeIntl();
  const capabilities = useToolPresentationCapabilities();
  const { childToolCalls } = toolCallNode;
  const normalizedNode = useMemo(() => {
    if (!capabilities.normalizeOutputText || typeof toolCallNode.toolCall.output !== "string")
      return toolCallNode;
    const output = capabilities.normalizeOutputText(toolCallNode.toolCall.output);
    const raw = toolCallNode.toolCall.raw as Record<string, unknown> | undefined;
    return {
      ...toolCallNode,
      toolCall: { ...toolCallNode.toolCall, output, raw: { ...raw, rawOutput: output } },
    };
  }, [capabilities.normalizeOutputText, toolCallNode]);
  const { toolCall } = normalizedNode;
  const state = mapToolStatus(toolCall.status);
  const displayModel = useMemo(() => buildToolDisplayModel(toolCall, ""), [toolCall]);
  const context: ToolCallBlockRenderContext = {
    nestedToolRenderer: ToolPresentation,
    ...options,
    toolCallNode: normalizedNode,
    workspacePath: "",
    isOfficeMode: false,
    displayModel,
    viewerSource: displayModel.viewerSource,
    rawFileSummaries: readRawToolCallFileSummaries(toolCall.raw, toolCall),
    isRunning: isCompactToolCallRunningState(state),
    statusLabel: intl.formatMessage({
      id: getCompactToolCallStatusMessageId(state, toolCall.status),
    }),
    errorText: getToolCallErrorText(toolCall),
    disableSummaryContentAnimation: true,
    childToolList: childToolCalls.length ? (
      <div className="ml-2 space-y-2 border-l border-border pl-3.5">
        {childToolCalls.map((child) => (
          <ToolPresentation key={child.toolCall.toolId} toolCallNode={child} {...options} />
        ))}
      </div>
    ) : null,
  };
  const identity = resolveToolCallIdentity(toolCall);
  if (identity.family === "todo" && options.showTodoToolCalls !== true) return null;
  const Renderer = resolveToolCallRenderer(context);
  return <Renderer {...context} />;
}
