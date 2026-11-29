// Dialogue host for Side Pane full view (spec: docs/ui/side-pane-full-view.md).
// It wraps the only SessionPane instance in conversation-column and only changes the positioning method, without moving the DOM or remounting:
// - normal: static layout, consistent with the original three columns;
// - conversation: fixed covers the panel content area (slot), and the conversation is full width;
// - floating: fixed. Floats at the adsorption position in the slot. In the folded state, only the bottom input area is exposed.
// The geometric value is the DOM layout projection and is written directly to the host style without entering the React state to avoid re-rendering the dialog tree for each measurement.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  GripVerticalIcon,
  LoaderCircle,
  Maximize2Icon,
  MessageCircleIcon,
  MinusIcon,
  XIcon,
} from "lucide-react";
import {
  TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE,
  TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE_CLOSE,
  TID_SIDE_PANE_FULL_VIEW_BUBBLE,
  TID_SIDE_PANE_FULL_VIEW_DRAWER,
  TID_SIDE_PANE_FULL_VIEW_EXPAND,
  TID_SIDE_PANE_FULL_VIEW_HANDLE,
  TID_SIDE_PANE_FULL_VIEW_HEADER,
  TID_SIDE_PANE_FULL_VIEW_HOST,
  TID_SIDE_PANE_FULL_VIEW_MENU_MINIMIZE,
  TID_SIDE_PANE_FULL_VIEW_MENU_OPEN_CONVERSATION,
  TID_SIDE_PANE_FULL_VIEW_MINIMIZE,
  TID_SIDE_PANE_FULL_VIEW_RUNNING,
  TID_V4_COMPOSER_INPUT,
} from "@pixcode/shared/test-ids";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  clampFloatingPosition,
  dismissFloatingAnswerBubble,
  FLOATING_DRAG_CLICK_THRESHOLD_PX,
  FLOATING_MINIMIZED_SIZE_PX,
  rebaselineFloatingAnswerBubbles,
  reduceFloatingAnswerBubbles,
  resolveFloatingAnswerPreview,
  resolveFloatingExpandedHeight,
  resolveFloatingPosition,
  resolveFloatingTransformOrigin,
  resolveFloatingWidth,
  resolveNearestFloatingAnchor,
  type FloatingPosition,
  type FloatingRect,
} from "@/side-pane-full-view/model.js";
import type {
  ConversationPaneFloatingStatus,
  ConversationPanePresentationValue,
  FloatingAnchor,
  FloatingAnswerBubbleState,
  SidePaneFullViewFloating,
  SidePaneFullViewHostMode,
} from "@/side-pane-full-view/contract.js";
import { ConversationPanePresentationContext } from "@/side-pane-full-view/conversationPanePresentation.js";

const FLOATING_HEADER_HEIGHT_PX = 40;
/** The height at which the drawer is hidden behind the input box when the action bar is hidden; it slides out from here when focused. */
const DRAWER_TUCK_UNDER_COMPOSER_PX = 16;
const GEOMETRY_PROPERTIES = ["left", "top", "width", "height"] as const;
const GEOMETRY_VARIABLES = [
  "--side-pane-full-view-frame-width",
  "--side-pane-full-view-pane-height",
  "--side-pane-full-view-clip-height",
  "--side-pane-full-view-drawer-height",
] as const;

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  origin: FloatingPosition;
  moved: boolean;
}

function readSlotRect(slot: HTMLElement): FloatingRect {
  const rect = slot.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

export function SidePaneFullViewConversationHost({
  mode,
  floating,
  anchor,
  slotElement,
  onFloatingChange,
  onAnchorChange,
  onOpenConversation,
  children,
}: {
  mode: SidePaneFullViewHostMode;
  floating: SidePaneFullViewFloating;
  anchor: FloatingAnchor;
  slotElement: HTMLElement | null;
  onFloatingChange: (floating: SidePaneFullViewFloating) => void;
  onAnchorChange: (anchor: FloatingAnchor) => void;
  onOpenConversation: () => void;
  children: ReactNode;
}) {
  const { intl } = usePixCodeIntl();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const isFloating = mode === "floating";
  const isMinimized = isFloating && floating === "minimized";
  const isExpanded = isFloating && floating === "expanded";
  const [status, setStatus] = useState<
    Pick<ConversationPaneFloatingStatus, "running" | "blockingInteractionId" | "ownerKey">
  >({
    running: false,
    blockingInteractionId: null,
    ownerKey: "",
  });
  /** Answer bubbles are recorded according to the conversation owner (only in memory), and can only be cleared by clicking × or clicking on the bubble. */
  const [answerBubbles, setAnswerBubbles] = useState<
    ReadonlyMap<string, FloatingAnswerBubbleState>
  >(() => new Map());
  const [focusWithin, setFocusWithin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const headerVisible =
    isFloating && !isMinimized && (isExpanded || focusWithin || menuOpen || dragging);
  const dockHeightRef = useRef(0);
  const dragRef = useRef<DragSession | null>(null);
  const dragPositionRef = useRef<FloatingPosition | null>(null);
  /** Whether the last written geometry is in a minimized form; used to identify the switch between minimize and restore. */
  const appliedMinimizedRef = useRef<boolean | null>(null);
  const applyGeometryRef = useRef<() => void>(() => {});

  const reportFloatingStatus = useCallback((next: ConversationPaneFloatingStatus) => {
    setStatus((current) =>
      current.running === next.running &&
      current.blockingInteractionId === next.blockingInteractionId &&
      current.ownerKey === next.ownerKey
        ? current
        : {
            running: next.running,
            blockingInteractionId: next.blockingInteractionId,
            ownerKey: next.ownerKey,
          },
    );
    setAnswerBubbles((current) => reduceFloatingAnswerBubbles(current, next));
  }, []);
  // Clear the baseline when leaving the floating window form (conversation tab, exit full view): answers read in the conversation tab,
  // Switching back to the floating window will no longer pop up; the bubbles that have popped up will remain.
  useEffect(() => {
    if (!isFloating) setAnswerBubbles(rebaselineFloatingAnswerBubbles);
  }, [isFloating]);
  const answer =
    isFloating && floating === "collapsed"
      ? (answerBubbles.get(status.ownerKey)?.answer ?? null)
      : null;
  const answerPreview = useMemo(
    () => (answer ? resolveFloatingAnswerPreview(answer.text) : ""),
    [answer],
  );
  const reportComposerDockHeight = useCallback((heightPx: number) => {
    if (dockHeightRef.current === heightPx) return;
    dockHeightRef.current = heightPx;
    applyGeometryRef.current();
  }, []);
  const presentationValue = useMemo<ConversationPanePresentationValue>(
    () => ({
      presentation: isFloating ? "floating" : "docked",
      reportFloatingStatus,
      reportComposerDockHeight,
    }),
    [isFloating, reportComposerDockHeight, reportFloatingStatus],
  );

  const resolveFrameSize = useCallback(
    (slot: FloatingRect) => {
      if (isMinimized) {
        return { width: FLOATING_MINIMIZED_SIZE_PX, height: FLOATING_MINIMIZED_SIZE_PX };
      }
      const paneHeight = Math.max(
        0,
        resolveFloatingExpandedHeight(slot.height) - FLOATING_HEADER_HEIGHT_PX,
      );
      const headerHeight = headerVisible ? FLOATING_HEADER_HEIGHT_PX : 0;
      // The outer layer in the collapsed state is the input box itself; the input layer in the expanded state shrinks 1px inside the drawer, exposing the drawer border.
      const clipHeight = isExpanded
        ? Math.max(0, paneHeight - 1)
        : Math.min(dockHeightRef.current, paneHeight);
      const height = headerHeight + (isExpanded ? paneHeight : clipHeight);
      return {
        width: resolveFloatingWidth(slot.width),
        height,
        paneHeight: isExpanded ? clipHeight : paneHeight,
        clipHeight,
        // Reason for repair: When the drawer only extends 16px behind the input box, there is a notch between the bottom corner of the drawer and the rounded corner of the top corner of the input box.
        // When the action bar is visible, the drawer extends to the bottom of the floating window, with continuous edges on both sides, and the input box looks like it is placed in the drawer.
        drawerHeight: headerVisible ? height : DRAWER_TUCK_UNDER_COMPOSER_PX,
      };
    },
    [headerVisible, isExpanded, isMinimized],
  );

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (mode === "normal" || !slotElement) {
      for (const property of GEOMETRY_PROPERTIES) host.style.removeProperty(property);
      for (const variable of GEOMETRY_VARIABLES) host.style.removeProperty(variable);
      applyGeometryRef.current = () => {};
      appliedMinimizedRef.current = null;
      return;
    }
    const apply = () => {
      const slot = readSlotRect(slotElement);
      if (mode === "conversation") {
        appliedMinimizedRef.current = null;
        host.style.left = `${slot.left}px`;
        host.style.top = `${slot.top}px`;
        host.style.width = `${slot.width}px`;
        host.style.height = `${slot.height}px`;
        return;
      }
      const size = resolveFrameSize(slot);
      // The dialog tab shares the host with the floating window; if the geometric transition is used when switching back to the floating window, the input box will shrink from the full page width.
      // Answer bubbles also move across the screen. When entering the floating window for the first time, the geometry is directly submitted, and the expansion, collapse, and adsorption in the floating window are still transitional.
      const enteringFloating = appliedMinimizedRef.current === null;
      // Reason for repair: When restoring, the width of the circular button transitions from 48px to 560px, and the single-line input box is folded into multiple lines under narrow width.
      // The measured height of the input area first increases (actually measured 258px) and then shrinks to 46px, and the background of the floating window first increases and then drops down.
      // When switching between minimize and restore, the geometry is directly in place, and only zoom + fade in from the corner of the button (transform does not trigger reflow).
      const crossingMinimized =
        appliedMinimizedRef.current !== null && appliedMinimizedRef.current !== isMinimized;
      appliedMinimizedRef.current = isMinimized;
      if (enteringFloating || crossingMinimized) host.style.transition = "none";
      // Internal content is always typed according to the width of the floating window: it is not reflowed by 48px during minimization, and the measured height of the input area remains correct.
      host.style.setProperty(
        "--side-pane-full-view-frame-width",
        `${resolveFloatingWidth(slot.width)}px`,
      );
      if ("paneHeight" in size) {
        host.style.setProperty("--side-pane-full-view-pane-height", `${size.paneHeight}px`);
        host.style.setProperty("--side-pane-full-view-clip-height", `${size.clipHeight}px`);
        host.style.setProperty("--side-pane-full-view-drawer-height", `${size.drawerHeight}px`);
      }
      const position = dragPositionRef.current
        ? clampFloatingPosition(dragPositionRef.current, slot, size)
        : resolveFloatingPosition(anchor, slot, size);
      host.style.left = `${position.left}px`;
      host.style.top = `${position.top}px`;
      host.style.width = `${size.width}px`;
      host.style.height = `${size.height}px`;
      if (enteringFloating || crossingMinimized) {
        // Forcibly submit the style once so that the above geometry takes effect without transition, and then restore the CSS transition.
        void host.offsetWidth;
        host.style.removeProperty("transition");
      }
      if (crossingMinimized) {
        host.style.transformOrigin = resolveFloatingTransformOrigin(anchor);
        host.animate?.(
          [
            { opacity: 0, transform: "scale(0.92)" },
            { opacity: 1, transform: "scale(1)" },
          ],
          { duration: 150, easing: "ease-out" },
        );
      }
    };
    applyGeometryRef.current = apply;
    apply();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    resizeObserver?.observe(slotElement);
    window.addEventListener("resize", apply);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [anchor, isMinimized, mode, resolveFrameSize, slotElement]);

  // When minimizing, new blocking interactions (permissions/Q&A) will automatically return to the collapsed state, and the card replacement input box will be displayed in the floating window.
  // Only respond to new request ids: The user is minimized again while the request is waiting and will not be bounced repeatedly by the same request.
  const seenBlockingInteractionIdRef = useRef(status.blockingInteractionId);
  useEffect(() => {
    const previous = seenBlockingInteractionIdRef.current;
    seenBlockingInteractionIdRef.current = status.blockingInteractionId;
    if (isMinimized && status.blockingInteractionId && status.blockingInteractionId !== previous) {
      onFloatingChange("collapsed");
    }
  }, [isMinimized, onFloatingChange, status.blockingInteractionId]);

  const focusComposer = useCallback(() => {
    window.requestAnimationFrame(() => {
      hostRef.current
        ?.querySelector<HTMLElement>(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`)
        ?.focus();
    });
  }, []);

  const handleFocusCapture = useCallback(() => setFocusWithin(true), []);
  const handleBlurCapture = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setFocusWithin(false);
  }, []);

  const beginDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const host = hostRef.current;
    if (!host) return;
    // Prevents Radix from opening the menu on pointerdown; whether it opens is determined by whether drag occurs when letting go.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = host.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: { left: rect.left, top: rect.top },
      moved: false,
    };
  }, []);
  const moveDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;
    if (!session.moved && Math.hypot(dx, dy) < FLOATING_DRAG_CLICK_THRESHOLD_PX) return;
    if (!session.moved) {
      session.moved = true;
      setDragging(true);
    }
    dragPositionRef.current = { left: session.origin.left + dx, top: session.origin.top + dy };
    applyGeometryRef.current();
  }, []);
  const endDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, onClick: () => void) => {
      const session = dragRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      dragRef.current = null;
      if (!session.moved) {
        onClick();
        return;
      }
      const host = hostRef.current;
      const dropped = dragPositionRef.current;
      dragPositionRef.current = null;
      setDragging(false);
      if (!host || !dropped || !slotElement) return;
      const slot = readSlotRect(slotElement);
      const rect = host.getBoundingClientRect();
      const nextAnchor = resolveNearestFloatingAnchor(
        clampFloatingPosition(dropped, slot, rect),
        slot,
        { width: rect.width, height: rect.height },
      );
      if (nextAnchor === anchor) {
        applyGeometryRef.current();
      } else {
        onAnchorChange(nextAnchor);
      }
    },
    [anchor, onAnchorChange, slotElement],
  );
  const cancelDrag = useCallback(() => {
    dragRef.current = null;
    dragPositionRef.current = null;
    setDragging(false);
    applyGeometryRef.current();
  }, []);

  const handleToggleExpanded = useCallback(() => {
    onFloatingChange(isExpanded ? "collapsed" : "expanded");
  }, [isExpanded, onFloatingChange]);
  const handleMinimize = useCallback(() => {
    setMenuOpen(false);
    onFloatingChange("minimized");
  }, [onFloatingChange]);
  const handleDismissAnswer = useCallback(() => {
    setAnswerBubbles((current) => dismissFloatingAnswerBubble(current, status.ownerKey));
  }, [status.ownerKey]);
  const handleOpenAnswer = useCallback(() => {
    handleDismissAnswer();
    onFloatingChange("expanded");
  }, [handleDismissAnswer, onFloatingChange]);
  const handleRestore = useCallback(() => {
    onFloatingChange("collapsed");
    focusComposer();
  }, [focusComposer, onFloatingChange]);

  const statusIcon = status.running ? (
    <LoaderCircle className="size-4 animate-spin text-foreground-subtle" aria-hidden="true" />
  ) : (
    <MessageCircleIcon className="size-4 text-foreground-subtle" aria-hidden="true" />
  );
  const statusLabel = intl.formatMessage({
    id: status.running ? "sidePane.fullView.statusRunning" : "sidePane.fullView.statusIdle",
  });
  const handleLabel = intl.formatMessage({ id: "sidePane.fullView.handle" });
  const expandLabel = intl.formatMessage({
    id: isExpanded ? "sidePane.fullView.collapseMessages" : "sidePane.fullView.expandMessages",
  });
  const ExpandIcon = isExpanded ? ChevronDownIcon : ChevronUpIcon;

  return (
    <div
      ref={hostRef}
      data-testid={TID_SIDE_PANE_FULL_VIEW_HOST}
      data-side-pane-full-view-host={mode}
      data-floating={isFloating ? floating : undefined}
      data-header-visible={headerVisible ? "true" : "false"}
      data-dragging={dragging ? "true" : undefined}
      data-running={status.running ? "true" : "false"}
      onFocusCapture={isFloating ? handleFocusCapture : undefined}
      onBlurCapture={isFloating ? handleBlurCapture : undefined}
      className={cn(
        mode === "normal" && "relative h-full w-full",
        mode === "conversation" && "fixed z-30 flex flex-col",
        isFloating &&
          "fixed z-30 transition-[left,top,width,height] duration-150 ease-out data-[dragging=true]:transition-none",
      )}
    >
      <ConversationPanePresentationContext.Provider value={presentationValue}>
        {answer ? (
          // Answer bubble: Only the first two lines of the answer text are displayed, and the icon and title are not displayed; the top snap position is placed below the floating window.
          <div
            data-testid={TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE}
            className={cn(
              "absolute inset-x-0 z-20",
              anchor.startsWith("top") ? "top-full mt-2" : "bottom-full mb-2",
            )}
          >
            <button
              type="button"
              aria-label={intl.formatMessage({ id: "sidePane.fullView.openAnswer" })}
              className="block w-full rounded-2xl border border-border bg-background px-4 py-3 text-left shadow-lg transition-colors hover:bg-hover"
              onClick={handleOpenAnswer}
            >
              <span className="line-clamp-2 text-ui-base text-foreground">{answerPreview}</span>
            </button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              data-testid={TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE_CLOSE}
              aria-label={intl.formatMessage({ id: "common.close" })}
              className="absolute -top-2 -left-2 rounded-full border bg-background shadow-sm"
              // Closing does not take away the focus of the input box and prevents the drawer from flashing due to the focus entering and exiting.
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleDismissAnswer}
            >
              <XIcon className="size-3" />
            </Button>
          </div>
        ) : null}
        {isFloating && !isMinimized ? (
          // Drawer layer: Behind the input box, when focused, it slides out from behind the input box as the floating window becomes taller; when expanded, it covers the entire floating window.
          <div
            data-testid={TID_SIDE_PANE_FULL_VIEW_DRAWER}
            data-open={headerVisible ? "true" : "false"}
            className={cn(
              "absolute inset-x-0 top-0 h-[var(--side-pane-full-view-drawer-height)] overflow-hidden rounded-2xl border border-border bg-background shadow-lg transition-[height,opacity] duration-150 ease-out",
              headerVisible ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          >
            {headerVisible ? (
              <div
                data-testid={TID_SIDE_PANE_FULL_VIEW_HEADER}
                data-expanded={isExpanded ? "true" : "false"}
                className="flex h-10 items-center gap-1 px-2"
                // Reason for repair: Although the menu content is portal to the body, the React synthesis event still bubbles along the component tree; the action bar container
                // It does not hang on the click behavior, but only prevents mousedown from taking away the focus of the input box, and prevents the operation bar from disappearing due to defocus before clicking.
                onMouseDown={(event) => event.preventDefault()}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  data-testid={TID_SIDE_PANE_FULL_VIEW_MINIMIZE}
                  aria-label={intl.formatMessage({ id: "sidePane.fullView.minimize" })}
                  onClick={handleMinimize}
                >
                  <MinusIcon className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  data-testid={TID_SIDE_PANE_FULL_VIEW_EXPAND}
                  aria-label={expandLabel}
                  aria-expanded={isExpanded}
                  title={expandLabel}
                  onClick={handleToggleExpanded}
                >
                  <ExpandIcon className="size-4" />
                </Button>
                {status.running ? (
                  <span
                    role="status"
                    data-testid={TID_SIDE_PANE_FULL_VIEW_RUNNING}
                    aria-label={statusLabel}
                    title={statusLabel}
                    className="flex size-6 items-center justify-center"
                  >
                    <LoaderCircle
                      className="size-4 animate-spin text-foreground-subtle"
                      aria-hidden="true"
                    />
                  </span>
                ) : null}
                <div className="min-w-0 flex-1" />
                <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen} modal={false}>
                  <ControlHintTooltip title={handleLabel} side="top" align="end">
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        data-testid={TID_SIDE_PANE_FULL_VIEW_HANDLE}
                        aria-label={handleLabel}
                        className="cursor-grab touch-none data-[state=open]:bg-selected"
                        onPointerDown={beginDrag}
                        onPointerMove={moveDrag}
                        onPointerUp={(event) => endDrag(event, () => setMenuOpen(true))}
                        onPointerCancel={cancelDrag}
                      >
                        <GripVerticalIcon className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                  </ControlHintTooltip>
                  <DropdownMenuContent align="end" side="top" className="w-52">
                    <DropdownMenuItem
                      data-testid={TID_SIDE_PANE_FULL_VIEW_MENU_OPEN_CONVERSATION}
                      onSelect={onOpenConversation}
                    >
                      <Maximize2Icon className="size-4" />
                      {intl.formatMessage({ id: "sidePane.fullView.openConversation" })}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      data-testid={TID_SIDE_PANE_FULL_VIEW_MENU_MINIMIZE}
                      onSelect={handleMinimize}
                    >
                      <MinusIcon className="size-4" />
                      {intl.formatMessage({ id: "sidePane.fullView.minimize" })}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : null}
          </div>
        ) : null}
        {isMinimized ? (
          <button
            type="button"
            data-testid={TID_SIDE_PANE_FULL_VIEW_BUBBLE}
            aria-label={intl.formatMessage({ id: "sidePane.fullView.restore" })}
            title={statusLabel}
            className="absolute inset-0 z-10 flex cursor-grab touch-none items-center justify-center rounded-full border border-border bg-background shadow-lg hover:bg-hover"
            onPointerDown={beginDrag}
            onPointerMove={moveDrag}
            onPointerUp={(event) => endDrag(event, handleRestore)}
            onPointerCancel={cancelDrag}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleRestore();
              }
            }}
          >
            {statusIcon}
          </button>
        ) : null}
        <div
          data-side-pane-full-view-clip=""
          className={cn(
            "relative min-h-0",
            mode === "normal" && "h-full",
            mode === "conversation" && "flex-1",
            // Input layer: The shell in the collapsed state is the input box (with shadow), and the expanded state shrinks 1px to expose the drawer border.
            isFloating &&
              "absolute z-10 h-[var(--side-pane-full-view-clip-height)] overflow-hidden",
            isFloating && !isExpanded && "inset-x-0 bottom-0 rounded-2xl shadow-lg",
            isExpanded && "inset-x-px bottom-px rounded-b-2xl",
            // When minimized, the input layer is not visible, but the floating window width is maintained and is not rearranged with the 48px button.
            isMinimized && "invisible w-[var(--side-pane-full-view-frame-width)]",
          )}
        >
          <div
            className={cn(
              "h-full",
              // The collapsed state maintains the fixed height of the expanded state and is attached to the bottom: only the bottom input area is exposed, and the content above is still mounted.
              isFloating &&
                "absolute inset-x-0 bottom-0 h-[var(--side-pane-full-view-pane-height)]",
            )}
          >
            {children}
          </div>
        </div>
      </ConversationPanePresentationContext.Provider>
    </div>
  );
}
