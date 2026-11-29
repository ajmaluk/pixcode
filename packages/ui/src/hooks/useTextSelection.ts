import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Unify the monitoring of mouse, keyboard and touch selections; old selections cannot be routed to new tasks after the scope changes. */
export function useTextSelection<T>({
  rootRef,
  enabled,
  inspect,
  scopeKey,
  observeSelectionChange = false,
  repositionOnScroll = false,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  inspect: () => T | null;
  scopeKey: unknown;
  observeSelectionChange?: boolean;
  /**
   * Recheck selection and update position when scrolling instead of closing. The conversation timeline automatically scrolls as answers are output
   * (Scroll will also be dispatched if the position remains unchanged). Pressing the "scroll and close" processing will cause the floating layer to disappear as soon as it appears.
   * When the selection rolls out of the visible range, inspect returns null to hide it.
   */
  repositionOnScroll?: boolean;
}) {
  const [snapshot, setSnapshot] = useState<{ scopeKey: unknown; value: T } | null>(null);
  const frameRef = useRef(0);
  // The user actively turned off the floating layer (Esc, or clicked an action in the floating layer).
  // Cause of the problem: Closing it only clears the floating layer state, but the selection on the page is still there. After scrolling is changed to "Recheck Selection", the next scroll
  // Or if the container size changes, the same selection will be read again, causing the floating layer that the user just closed to bounce back.
  // After setting, scrolling and size changes will no longer reopen the floating layer; it will only be reset if the user operates the selection again (mouse, touch, keyboard, or folding the selection).
  const dismissedRef = useRef(false);
  const hide = useCallback(() => {
    window.cancelAnimationFrame(frameRef.current);
    setSnapshot(null);
  }, []);
  const close = useCallback(() => {
    dismissedRef.current = true;
    hide();
  }, [hide]);
  useEffect(() => {
    dismissedRef.current = false;
    hide();
    const root = rootRef.current;
    if (!root || !enabled) return;
    const schedule = () => {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = window.requestAnimationFrame(() => {
        const value = inspect();
        setSnapshot(value ? { scopeKey, value } : null);
      });
    };
    /** The user has operated the selection: cancel "Close" and press the new selection to decide whether to display it. */
    const onUserSelect = () => {
      dismissedRef.current = false;
      schedule();
    };
    /** The position may have changed: only the floating layers that have been displayed (or temporarily hidden due to scrolling out of the visible range) are updated, and those closed by the user are not reopened. */
    const reposition = () => {
      if (!dismissedRef.current) schedule();
    };
    const onKey = (event: KeyboardEvent) => (event.key === "Escape" ? close() : onUserSelect());
    const onSelection = () => {
      if (window.getSelection()?.isCollapsed) {
        dismissedRef.current = false;
        hide();
      } else if (observeSelectionChange) {
        onUserSelect();
      }
    };
    const onScroll = repositionOnScroll ? reposition : hide;
    root.addEventListener("mouseup", onUserSelect);
    root.addEventListener("touchend", onUserSelect, { passive: true });
    document.addEventListener("keyup", onKey);
    document.addEventListener("selectionchange", onSelection);
    root.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", hide);
    // Opening/collapsing the sidebar will not trigger window resize, nor will it necessarily trigger scroll, but the text will be rearranged when the timeline becomes narrower.
    // If the floating layer stops in place, it will point to the wrong position; the floating layer following the selection will also be repositioned after the container size changes.
    const resize =
      repositionOnScroll && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(reposition)
        : null;
    resize?.observe(root);
    return () => {
      resize?.disconnect();
      window.cancelAnimationFrame(frameRef.current);
      root.removeEventListener("mouseup", onUserSelect);
      root.removeEventListener("touchend", onUserSelect);
      document.removeEventListener("keyup", onKey);
      document.removeEventListener("selectionchange", onSelection);
      root.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
    };
  }, [
    close,
    enabled,
    hide,
    inspect,
    observeSelectionChange,
    repositionOnScroll,
    rootRef,
    scopeKey,
  ]);
  return {
    state: enabled && snapshot && snapshot.scopeKey === scopeKey ? snapshot.value : null,
    close,
  };
}
