import { useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { MessageSquareTextIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

export interface SelectionAnchoredPlacement {
  /** Whether the floating layer falls above or below the anchor point; the arrow is drawn on the edge closest to the anchor point. */
  side: "above" | "below";
  /** The distance between the center of the anchor point and the left side of the floating layer is clamped within the floating layer. */
  arrowLeft: number;
}

/** Unified positioning of the floating layer of the selection: priority is placed on the top and center of the selection. If it cannot be placed, flip it to the bottom and clamp it in the viewport. */
export function useSelectionAnchoredPosition(
  ref: RefObject<HTMLElement | null>,
  anchor: { center: number; top: number; bottom: number },
  layoutKey: unknown,
  onPlaced?: (placement: SelectionAnchoredPlacement) => void,
  gap = 8,
) {
  const { center, top, bottom } = anchor;
  const placedRef = useRef(onPlaced);
  placedRef.current = onPlaced;
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const position = () => {
      const rect = menu.getBoundingClientRect();
      const left = Math.max(
        12,
        Math.min(window.innerWidth - rect.width - 12, center - rect.width / 2),
      );
      menu.style.left = `${left}px`;
      const above = top - rect.height - gap >= 12;
      const preferredTop = above ? top - rect.height - gap : bottom + gap;
      menu.style.top = `${Math.max(12, Math.min(window.innerHeight - rect.height - 12, preferredTop))}px`;
      placedRef.current?.({
        side: above ? "above" : "below",
        arrowLeft: Math.max(14, Math.min(rect.width - 14, center - left)),
      });
    };
    position();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(position);
    observer?.observe(menu);
    return () => observer?.disconnect();
  }, [ref, center, top, bottom, layoutKey, gap]);
}

// Cause of the problem: Markdown once copied a fixed-width vertical menu, which gradually diverged from the conversation flow.
// Only the selection position and action are transmitted between the two places, and the display and size measurement are shared to avoid style differences.
export function SelectionActionMenu({
  center,
  top,
  bottom,
  singleLimit,
  sideActionDisabled,
  sideDisabledTitle,
  onAddToCurrentTask,
  onAskInSideChat,
  onComment,
}: {
  center: number;
  top: number;
  bottom: number;
  singleLimit?: boolean;
  sideActionDisabled?: boolean;
  sideDisabledTitle?: string;
  onAddToCurrentTask: () => void;
  /** When not provided, "Ask questions in auxiliary dialogue" and the dividing line in front of it are not displayed (there is only one action left in the selection of the auxiliary dialogue itself). */
  onAskInSideChat?: () => void;
  /**
   * Show "Comments" when provided and replace "Add to current task": Comments for comments are optional, leaving blank equals the original text of the addition.
   * Markdown preview is not provided with the old CLI which does not support comments and continues to show "Add to current task".
   */
  onComment?: () => void;
}) {
  const { intl, locale } = usePixCodeIntl();
  const ref = useRef<HTMLDivElement>(null);
  useSelectionAnchoredPosition(ref, { center, top, bottom }, `${String(singleLimit)}:${locale}`);
  return createPortal(
    <div
      ref={ref}
      data-conversation-selection-tooltip="true"
      style={{
        width: "max-content",
        maxWidth: Math.min(576, window.innerWidth - 24),
        left: 12,
        top: 12,
      }}
      className="fixed z-50 flex overflow-hidden rounded-lg border border-popover-border bg-menu text-ui-sm text-foreground shadow-md"
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
    >
      {singleLimit ? (
        <div className="px-2.5 py-1.5 text-[var(--color-warning)]">
          {intl.formatMessage({ id: "chat.selections.limit.single" })}
        </div>
      ) : (
        <>
          {onComment ? (
            <button
              type="button"
              data-conversation-selection-action="comment"
              className="flex min-w-0 items-center gap-1 px-2.5 py-1.5 hover:bg-menu-hover"
              onClick={onComment}
            >
              <MessageSquareTextIcon className="size-3.5 shrink-0 text-foreground-subtle" />
              {intl.formatMessage({ id: "chat.selections.comment" })}
            </button>
          ) : (
            <button
              type="button"
              data-conversation-selection-action="add-to-task"
              className="min-w-0 px-2.5 py-1.5 hover:bg-menu-hover"
              onClick={onAddToCurrentTask}
            >
              {intl.formatMessage({ id: "chat.selections.addToTask" })}
            </button>
          )}
          {/* In the auxiliary dialogue, only the auxiliary composer is written to the selection, and the auxiliary dialogue is no longer opened; no separation line is left when there is no second button. */}
          {onAskInSideChat ? (
            <>
              <div className="w-px shrink-0 bg-border" />
              <button
                type="button"
                data-conversation-selection-action="ask-in-side-chat"
                disabled={sideActionDisabled}
                title={sideActionDisabled ? sideDisabledTitle : undefined}
                className={cn(
                  "min-w-0 px-2.5 py-1.5 hover:bg-menu-hover",
                  sideActionDisabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
                )}
                onClick={() => {
                  if (!sideActionDisabled) onAskInSideChat();
                }}
              >
                {intl.formatMessage({ id: "chat.selections.askInSideChat" })}
              </button>
            </>
          ) : null}
        </>
      )}
    </div>,
    document.body,
  );
}
