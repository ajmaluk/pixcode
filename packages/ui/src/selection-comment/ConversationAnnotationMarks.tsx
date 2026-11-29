import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import { cn } from "@/components/lib/utils.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { ConversationSelectionTextAnchor } from "@/lib/conversationSelectionReference.js";
import {
  AnnotationNumber,
  type AnnotationNumberVariant,
} from "@/selection-comment/AnnotationNumber.js";
import {
  CODE_BLOCK_HOST_SELECTOR,
  getSelectionLineRects,
  resolveSelectionTextAnchor,
} from "@/selection-comment/textAnchor.js";

export interface AnnotationMarkItem {
  id: string;
  number: number;
  variant: AnnotationNumberVariant;
  rowId: number;
  anchor: ConversationSelectionTextAnchor;
  text: string;
  /** The comment when the comment was sent; displayed when hovering the gray number. */
  comment?: string;
}

interface MarkLayout {
  id: string;
  number: number;
  variant: AnnotationNumberVariant;
  text: string;
  comment?: string;
  lines: { left: number; top: number; width: number; height: number }[];
}

/** Timeline message layer (relative, scrolling with content); if the mark is hung here, there is no need to recalculate the position following the scroll event. */
const MESSAGE_LAYER_SELECTOR = '[data-v4-timeline-message-layer="true"]';
const OVERLAY_ATTRIBUTE = "data-conversation-annotation-marks";

function sameLayouts(a: readonly MarkLayout[], b: readonly MarkLayout[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Annotation marks in the text: selection underline + end number bubble.
 *
 * The Markdown rendering tree is unchanged: the markup is an absolutely positioned overlay on the message layer, and the coordinates are calculated from the Range restored from the text anchor point.
 * In this way, streaming output, virtual scrolling uninstall/remount, and theme switching do not require modification of the row component; if the row is not mounted or the text does not match, it will not be drawn.
 * The overall overlay pointer-events: none, only the portion of the corner mark exposed above the text line can be interacted with, and it does not affect the continuation of wording in the main text.
 */
export function ConversationAnnotationMarks({
  rootRef,
  items,
  hoveredId,
  onHover,
  onActivate,
}: {
  rootRef: RefObject<HTMLElement | null>;
  items: readonly AnnotationMarkItem[];
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  /** Point number bubble: open the editing floating layer, rect is the position of the bubble in the viewport. */
  onActivate: (id: string, rect: DOMRect) => void;
}) {
  const { intl } = usePixCodeIntl();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [layouts, setLayouts] = useState<readonly MarkLayout[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const frameRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    frameRef.current = null;
    const root = rootRef.current;
    const nextHost = root?.querySelector<HTMLElement>(MESSAGE_LAYER_SELECTOR) ?? null;
    setHost((current) => (current === nextHost ? current : nextHost));
    if (!root || !nextHost) {
      setLayouts((current) => (current.length === 0 ? current : []));
      return;
    }
    const hostRect = nextHost.getBoundingClientRect();
    const next: MarkLayout[] = [];
    for (const item of itemsRef.current) {
      const row = root.querySelector<HTMLElement>(`[data-row-id="${item.rowId}"]`);
      const range = row ? resolveSelectionTextAnchor(row, item.anchor, item.text) : null;
      const lines = range ? getSelectionLineRects(range) : [];
      if (lines.length === 0) continue;
      next.push({
        id: item.id,
        number: item.number,
        variant: item.variant,
        text: item.text,
        ...(item.comment ? { comment: item.comment } : {}),
        lines: lines.map((line) => ({
          left: line.left - hostRect.left,
          top: line.top - hostRect.top,
          width: line.right - line.left,
          height: line.bottom - line.top,
        })),
      });
    }
    setLayouts((current) => (sameLayouts(current, next) ? current : next));
  }, [rootRef]);

  const schedule = useCallback(() => {
    if (frameRef.current !== null) return;
    // The cause of the problem: only setState is adjusted in rAF, and React will not submit it until the subsequent task. The old position is still drawn in this frame.
    // The text has been rearranged and the underlining is a beat slower (most obvious when switching back to the session and remounting the virtual row). rAF is executed before drawing,
    // Use flushSync to bring the new position and text to the screen on the same frame.
    frameRef.current = requestAnimationFrame(() => flushSync(measure));
  }, [measure]);

  useLayoutEffect(() => {
    measure();
  }, [items, measure]);

  const active = items.length > 0;
  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root) return;
    // Streaming delta, virtual row mounting/displacement, and table expansion will all change the text position; they will be merged into the next frame and recalculated.
    // The updates of the overlay itself are also in the root subtree and must be filtered out, otherwise it will trigger an infinite loop.
    // Cause of the problem: The horizontal scrolling container of the code block is in the Shadow DOM, and the scroll event will not be transmitted to the outside or generated.
    // mutation. The underline of the code line is cropped according to the position after scrolling. After horizontal scrolling, it will remain at the old position without recalculation.
    // Here, it is monitored directly on the shadow root of each code block; the code block will be mounted and unloaded with the virtual row, so every time the DOM changes
    // Synchronize again: add monitors for newly mounted ones, remove monitors for those that have left the timeline and remove them from the collection, otherwise long conversations will scroll back and forth.
    // The collection will always hold the unloaded code blocks.
    const codeRoots = new Set<ShadowRoot>();
    const watchCodeBlocks = () => {
      for (const shadow of codeRoots) {
        if (root.contains(shadow.host)) continue;
        shadow.removeEventListener("scroll", schedule, { capture: true });
        codeRoots.delete(shadow);
      }
      for (const host of root.querySelectorAll(CODE_BLOCK_HOST_SELECTOR)) {
        const shadow = host.shadowRoot;
        if (!shadow || codeRoots.has(shadow)) continue;
        codeRoots.add(shadow);
        shadow.addEventListener("scroll", schedule, { capture: true, passive: true });
      }
    };
    watchCodeBlocks();
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList")) watchCodeBlocks();
      if (
        records.some(
          (record) =>
            !(
              record.target instanceof Element ? record.target : record.target.parentElement
            )?.closest(`[${OVERLAY_ATTRIBUTE}]`),
        )
      ) {
        schedule();
      }
    });
    mutations.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class", "open", "data-state"],
    });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(root);
    const layer = root.querySelector(MESSAGE_LAYER_SELECTOR);
    if (layer) resize?.observe(layer);
    window.addEventListener("resize", schedule);
    return () => {
      mutations.disconnect();
      resize?.disconnect();
      for (const shadow of codeRoots) {
        shadow.removeEventListener("scroll", schedule, { capture: true });
      }
      codeRoots.clear();
      window.removeEventListener("resize", schedule);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [active, rootRef, schedule]);

  if (!host || layouts.length === 0) return null;
  return createPortal(
    <div
      {...{ [OVERLAY_ATTRIBUTE]: "true" }}
      aria-hidden="false"
      className="pointer-events-none absolute inset-0 select-none"
    >
      {layouts.map((layout) => {
        const sent = layout.variant === "sent-comment" || layout.variant === "sent-quote";
        const pending = layout.variant === "pending";
        const solid = layout.variant === "comment" || layout.variant === "sent-comment";
        const highlighted = hoveredId === layout.id && !sent;
        const last = layout.lines[layout.lines.length - 1];
        if (!last) return null;
        // The corner mark is an 18px bubble, the lower left corner is tapered, and it is attached to the upper right corner of the end of the selection: only about 4px of the bottom edge is inserted into the text line.
        // The rest is in the space between the rows and the lower edge of the previous row. If it's too small, you can't see the number clearly, and if it's too low, it will cover the words behind it.
        const numberStyle = { left: last.left + last.width - 3, top: last.top - 14 };
        const numberClassName = "absolute flex rounded-full rounded-bl-sm";
        const numberHitClassName = "pointer-events-auto absolute inset-x-0 top-0 h-3.5";
        return (
          <div key={layout.id} data-annotation-mark={layout.id}>
            {layout.lines.map((line, index) => (
              <div
                key={index}
                className={cn(
                  "absolute",
                  // When the input box takes away the focus when adding, the browser selection will be collapsed; use the same color background to retain the highlight of "which paragraph is being annotated".
                  (pending || highlighted) && "rounded-[2px] bg-icon-blue/15",
                )}
                style={{ left: line.left, top: line.top, width: line.width, height: line.height }}
              >
                <div
                  className={cn(
                    "absolute inset-x-0 bottom-0 border-b-[1.5px]",
                    solid ? "border-solid" : "border-dotted",
                    sent ? "border-foreground-subtlest" : "border-icon-blue",
                  )}
                />
              </div>
            ))}
            {/* The corner mark itself does not accept the mouse, only the section above the text line (14px) can be hovered or clicked.
                Cause of the problem: The bottom edge of the corner mark protrudes into the text line by about 4px. When the entire corner mark is interactive, it will block the words below it.
                On the upper edge, when you press the mouse to draw the word, it will land on the corner mark. The sent mark remains in the text, making the impact more obvious. */}
            <span className={numberClassName} style={numberStyle}>
              <AnnotationNumber
                value={layout.number}
                variant={layout.variant}
                highlighted={highlighted}
                size="mark"
              />
              {pending ? null : sent ? (
                // The sent mark is left in the text for easy review; hover the number to see the original text and comments sent at that time.
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      data-annotation-sent-mark={layout.number}
                      className={cn(numberHitClassName, "cursor-default")}
                    />
                  </TooltipTrigger>
                  <TooltipContent
                    side="top"
                    sideOffset={4}
                    data-annotation-sent-detail="true"
                    className="max-w-sm flex-col items-start gap-1"
                  >
                    <span className="text-foreground-subtle">
                      {intl.formatMessage({ id: "chat.selections.sentTitle" })}
                    </span>
                    <span className="line-clamp-3 border-l-2 border-border pl-2 text-foreground-subtle">
                      {layout.text}
                    </span>
                    {layout.comment ? <span className="line-clamp-6">{layout.comment}</span> : null}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <button
                  type="button"
                  data-annotation-mark-id={layout.id}
                  data-annotation-mark-number={layout.number}
                  aria-label={String(layout.number)}
                  className={cn(
                    numberHitClassName,
                    "rounded-full outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused",
                  )}
                  onPointerDown={(event) => event.preventDefault()}
                  onMouseEnter={() => onHover(layout.id)}
                  onMouseLeave={() => onHover(null)}
                  onClick={(event) =>
                    onActivate(layout.id, event.currentTarget.getBoundingClientRect())
                  }
                />
              )}
            </span>
          </div>
        );
      })}
    </div>,
    host,
  );
}
