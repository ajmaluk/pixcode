import { useMemo } from "react";
import { GlobeIcon } from "lucide-react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { ToolLayout } from "@/ToolCallBlocks/ToolLayout.js";
import type { ToolCallBlockRenderContext } from "@/ToolCallBlocks/shared.js";

// Inline JSX will cause the memoized ToolLayout to receive a new reference every time; the icon will be reused, and the title will only be rebuilt when the URL changes.
const WEB_FETCH_ICON = <GlobeIcon className="size-4 shrink-0" />;

export function getWebFetchPrimaryText(input: unknown): string {
  // The crawl target and the extraction request are different facts; prompt cannot replace the URL, otherwise sharing and approval will hide the target address.
  if (!input || typeof input !== "object" || Array.isArray(input)) return "";
  const url = (input as Record<string, unknown>).url;
  return typeof url === "string" ? url.trim() : "";
}

export function WebFetchToolCallBlock(context: ToolCallBlockRenderContext) {
  const { intl } = usePixCodeIntl();
  const { toolCall } = context.toolCallNode;
  const url = getWebFetchPrimaryText(toolCall.input);
  const primaryText = useMemo(() => <span className="min-w-0 truncate">{url}</span>, [url]);
  return (
    <ToolLayout
      toolId={toolCall.toolId}
      icon={WEB_FETCH_ICON}
      showIcon={context.showIcon !== false}
      canToggle={false}
      kindLabel={
        context.kindLabelOverride ??
        intl.formatMessage({
          id: context.isRunning ? "chat.toolCall.webFetch.fetching" : "chat.toolCall.kind.webFetch",
        })
      }
      primaryText={primaryText}
      statusLabel={context.statusLabel}
      showFailureStatus={toolCall.status === "failed"}
      statusTooltip={toolCall.status === "failed" ? context.errorText : undefined}
      isRunning={context.isRunning}
      title={url || undefined}
      content={null}
    />
  );
}
