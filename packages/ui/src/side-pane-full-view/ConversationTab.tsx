import { MessageCircleIcon } from "lucide-react";
import { TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB } from "@pixcode/shared/test-ids";
import { cn } from "@/components/lib/utils.js";
import { TabsTrigger } from "@/components/ui/tabs.js";

/** The dialogue tab fixed at the first position in the tab bar in full view; the Radix value is retained and does not enter the panel tab registry. */
export const SIDE_PANE_FULL_VIEW_CONVERSATION_TAB_VALUE = "__side-pane-full-view-conversation__";

export function SidePaneFullViewConversationTab({
  title,
  isActive,
}: {
  title: string;
  isActive: boolean;
}) {
  return (
    <TabsTrigger value={SIDE_PANE_FULL_VIEW_CONVERSATION_TAB_VALUE} asChild>
      <div
        title={title}
        data-testid={TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB}
        data-active={isActive ? "" : undefined}
        data-state={isActive ? "active" : "inactive"}
        className={cn(
          "group relative inline-flex shrink-0 items-center gap-1.5",
          "!h-7 max-w-60 justify-start overflow-hidden rounded-lg border px-1.5 pr-2 text-ui-base font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring",
          "!border-transparent !bg-transparent text-foreground-subtle hover:text-foreground",
          !isActive && "hover:!bg-hover",
          "data-active:!bg-selected data-active:text-foreground",
          "cursor-default",
          // Reason for repair: The tab bar is the window drag area, and the panel tabs are excluded by data-side-pane-tab-id; the dialogue tabs are not excluded.
          // Real mouse clicks are treated as drag windows by Electron (CDP synthetic clicks bypass the drag area, and E2E was unable to detect it).
          "[app-region:no-drag]",
        )}
      >
        <MessageCircleIcon className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{title}</span>
      </div>
    </TabsTrigger>
  );
}
