import { useLayoutEffect, useRef } from "react";

function toolbarOverflow(root: HTMLElement): number {
  const available = root.querySelector<HTMLElement>("[data-composer-leading-actions]");
  const content = root.querySelector<HTMLElement>("[data-composer-leading-content]");
  if (!available || !content) return 0;
  const trailing = root.querySelector<HTMLElement>("[data-composer-trailing-actions]");
  const contentWidth = content.getBoundingClientRect().width;
  const gap = Number.parseFloat(getComputedStyle(root).columnGap) || 12;
  return Math.max(
    0,
    contentWidth - available.getBoundingClientRect().width,
    trailing
      ? contentWidth +
          trailing.getBoundingClientRect().width +
          gap -
          root.getBoundingClientRect().width
      : 0,
  );
}

/**
 * It only has DOM layout projection; permissions, Plan and CUA business status are still managed by the original hooks.
 * iconOnly: The single-line input box does not have a fixed toolbar width to measure, and the last level is received directly in the same order (only the icon is left).
 */
export function fitComposerToolbar(root: HTMLElement, { iconOnly = false } = {}) {
  const available = root.querySelector<HTMLElement>("[data-composer-leading-actions]");
  const content = root.querySelector<HTMLElement>("[data-composer-leading-content]");
  if (!available || !content) return;
  const controls = root.querySelectorAll<HTMLElement>("[data-composer-collapse-priority]");
  // Each measurement is performed from the complete layout to avoid independent observers of each button competing for space, and also covers language and asynchronous entry changes.
  delete root.dataset.composerModelIcon;
  delete root.dataset.composerProviderCompact;
  for (const control of controls) delete control.dataset.composerCompact;
  const overflow = iconOnly ? () => Number.POSITIVE_INFINITY : () => toolbarOverflow(root);
  // The expansion slot (composer.status) is the first to be closed; after that, the four files are closed in sequence, Computer, mode, Plan, and think text, which cannot be combined for judgment.
  for (const priority of ["extension", "0", "1", "2", "3"]) {
    if (overflow() <= 0) return;
    for (const control of controls) {
      if (control.dataset.composerCollapsePriority === priority) {
        control.dataset.composerCompact = "true";
      }
    }
  }
  if (overflow() <= 0) return;
  // The merged entrance still retains the green bar at the last level and does not enter the green bar removal stage of the old version of independent Think.
  if (root.querySelector("[data-composer-combined-model]")) {
    root.dataset.composerModelIcon = "true";
    return;
  }
  if (root.querySelector(".composer-provider-prefix")) {
    root.dataset.composerProviderCompact = "true";
  }
  if (overflow() <= 0) return;
  const thought = root.querySelector<HTMLElement>("[data-composer-thought-control]");
  if (thought) thought.dataset.composerCompact = "icon";
  // think remove the green bar and re-measure; if there is only this width difference, the full model name should be retained.
  if (overflow() <= 0) return;
  root.dataset.composerModelIcon = "true";
}

export function useComposerToolbarFit({ iconOnly = false } = {}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const update = () => {
      if (iconOnly) {
        fitComposerToolbar(root, { iconOnly });
        return;
      }
      if (!root.parentElement || root.getBoundingClientRect().width <= 0) return;
      // The observer will be notified every time the panel animation changes width; when the complete layout can fit, cloning/inserting a copy will only increase style recalculation.
      // Existing compressed states must continue to measure full copies in order to expand correctly upon space recovery, language, or model changes.
      if (
        !root.dataset.composerModelIcon &&
        !root.dataset.composerProviderCompact &&
        !root.querySelector("[data-composer-compact]") &&
        toolbarOverflow(root) <= 0
      )
        return;
      // Try expanding on an invisible copy to avoid moving around, losing hover, or closing the tooltip when measuring the real button.
      const probe = root.cloneNode(true) as HTMLElement;
      probe.setAttribute("aria-hidden", "true");
      probe.inert = true;
      Object.assign(probe.style, {
        position: "absolute",
        visibility: "hidden",
        pointerEvents: "none",
        width: `${root.getBoundingClientRect().width}px`,
        left: "0",
        top: "0",
      });
      root.parentElement.append(probe);
      try {
        fitComposerToolbar(probe);
        for (const key of ["composerModelIcon", "composerProviderCompact"]) {
          if (probe.dataset[key]) root.dataset[key] = probe.dataset[key];
          else delete root.dataset[key];
        }
        const live = root.querySelectorAll<HTMLElement>("[data-composer-collapse-priority]");
        const measured = probe.querySelectorAll<HTMLElement>("[data-composer-collapse-priority]");
        live.forEach((control, index) => {
          if (measured[index]?.dataset.composerCompact) {
            control.dataset.composerCompact = measured[index].dataset.composerCompact;
          } else delete control.dataset.composerCompact;
        });
      } finally {
        probe.remove();
      }
    };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observe = () => {
      resize?.disconnect();
      resize?.observe(root);
      for (const element of root.querySelectorAll<HTMLElement>(
        "[data-composer-leading-actions], [data-composer-leading-content], [data-composer-trailing-actions]",
      ))
        resize?.observe(element);
      update();
    };
    // Do not observe the layout properties themselves to prevent writing data-composer-compact from causing recursive measurements.
    const mutations = new MutationObserver(observe);
    mutations.observe(root, { childList: true, subtree: true, characterData: true });
    observe();
    return () => {
      resize?.disconnect();
      mutations.disconnect();
    };
  }, [iconOnly]);
  return ref;
}
