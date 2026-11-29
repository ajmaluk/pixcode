import { useEffect, useRef } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";

export function useAnimatedResizablePanel({
  open,
  animateWidth = false,
  expandedSize,
  rememberExpandedSize = false,
  resizeOnInitialVisibleMount = true,
}: {
  open: boolean;
  animateWidth?: boolean;
  expandedSize?: string;
  rememberExpandedSize?: boolean;
  resizeOnInitialVisibleMount?: boolean;
}) {
  const panelRef = useRef<PanelImperativeHandle | null>(null);
  const panelElementRef = useRef<HTMLDivElement | null>(null);
  const expandedSizeRef = useRef(expandedSize);
  const hasHandledVisibilityRef = useRef(false);
  // The visibility is still derived from the original switch; the animation only manages the temporary style and does not maintain the second switch state.
  const isVisible = open;

  useEffect(() => {
    expandedSizeRef.current = expandedSize;
  }, [expandedSize]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) {
      return;
    }

    if (!hasHandledVisibilityRef.current) {
      hasHandledVisibilityRef.current = true;
      if (isVisible && !resizeOnInitialVisibleMount) {
        // The sidebar's PanelGroup has the width persisted via layoutId.
        // If it is resized to the default value when the mount is first visible, it will overwrite the width saved by the user last drag and drop.
        return;
      }
    }

    const element = panelElementRef.current;
    const transition =
      animateWidth && element && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? prepareWidthTransition(element)
        : undefined;
    // Only switches enable size transitions to avoid window resize and dragging from triggering animations as well.
    // When Panel is mounted for the first time, react-resizable-panels will register constraints in the internal effect.
    // If we call collapse/expand immediately on the same beat, occasionally the constraint registration will be completed before the trigger.
    // "Panel constraints not found" crash. This is delayed by one frame to ensure that the panel completes registration before executing the size command.
    const rafId = window.requestAnimationFrame(() => {
      const groupWidth =
        transition && element
          ? Array.from(
              element.parentElement!.querySelectorAll<HTMLElement>(":scope > [data-panel]"),
            ).reduce((width, panel) => width + panel.offsetWidth, 0)
          : 0;
      const previousSize = panel.getSize().asPercentage;
      if (isVisible) {
        const nextExpandedSize = expandedSizeRef.current;
        if (nextExpandedSize) {
          panel.resize(nextExpandedSize);
        } else {
          panel.expand();
        }
      } else {
        if (rememberExpandedSize) {
          const currentSize = panel.getSize().asPercentage;
          if (Number.isFinite(currentSize) && currentSize > 0) {
            expandedSizeRef.current = `${currentSize}%`;
          }
        }
        panel.collapse();
      }
      if (transition && element) {
        // The percentage of getSize is the target value of the Panel owner, but the pixel value is the DOM width in the animation.
        // Use the target ratio to lock the expanded content to prevent Tabs/terminals from being squeezed and wrapped first when collapsing or quickly reversing.
        const targetSize = isVisible ? panel.getSize().asPercentage : previousSize;
        element.style.setProperty(
          "--side-pane-content-width",
          `${(groupWidth * targetSize) / 100}px`,
        );
        transition.settle();
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      transition?.dispose();
    };
  }, [animateWidth, isVisible, rememberExpandedSize, resizeOnInitialVisibleMount]);

  return {
    panelRef,
    panelElementRef,
    isVisible,
  };
}

const WIDTH_TRANSITION_CLASSES = [
  "transition-[flex-grow]",
  "duration-200",
  "ease-out",
  "motion-reduce:transition-none",
];

function prepareWidthTransition(element: HTMLElement) {
  let active = true;
  let frame = 0;
  element.classList.add(...WIDTH_TRANSITION_CLASSES);
  const dispose = () => {
    if (!active) return;
    active = false;
    window.cancelAnimationFrame(frame);
    element.classList.remove(...WIDTH_TRANSITION_CLASSES);
    element.style.removeProperty("--side-pane-content-width");
  };
  return {
    dispose,
    settle() {
      // Read the real transition after the Panel's target layout is submitted; completion, cancellation and zero changes can be cleaned up,
      // Without relying on the 200ms timer to guess the end, the completion callback of the old animation cannot clean up the new round of styles.
      frame = window.requestAnimationFrame(() => {
        const animations = element
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSTransition && animation.transitionProperty === "flex-grow",
          );
        void Promise.allSettled(animations.map((animation) => animation.finished)).then(dispose);
      });
    },
  };
}
