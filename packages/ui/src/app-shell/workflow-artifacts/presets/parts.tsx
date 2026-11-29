/**
 * Small parts shared by the four preset renderers: labels contract, empty state, field labels, and class names that reveal animations.
 *
 * These components will never touch i18n: the run side panel and the `workflow-artifact` tab each hold intl,
 * Pass the translated copy in via `labels`. The reason is that the renderer must be able to be used by side panels, tabs, and (future) hub details pages.
 * Three places are reused, and it is up to the caller to decide who calls what in what context; if the component checks the message id by itself, these three places will be welded together.
 */

import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils.js";

/** Three translation sentences that the caller must provide (the rest of the text comes from the label/title written by the author himself in the spec). */
export type PresetLabels = {
  /** The name of the column in the Kanban board that accepts "status not listed in columns". */
  otherColumn: string;
  /** A reminder that the data has not yet arrived. */
  empty: string;
  /** "N items" - the number of table rows and kanban cards. */
  itemsCount: (count: number) => string;
};

/**
 * Reveal animation for new elements. Stable React key + only plays once when **mount**, so old points will not be replayed as new points arrive;
 * Turn it off entirely under `motion-reduce`.
 */
export const REVEAL_ANIMATION_CLASS =
  "animate-in fade-in duration-300 ease-out motion-reduce:animate-none";

/** Placeholder when there is no data. Minimize presence: The Kanban board itself will be empty first during the running period. */
export function PresetEmpty({ label, compact }: { label: string; compact?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-lg border border-dashed border-border text-foreground-subtlest",
        compact ? "px-2 py-3 text-ui-xs" : "px-4 py-8 text-ui-sm",
      )}
      data-testid="artifact-preset-empty"
    >
      {label}
    </div>
  );
}

/** Unified writing of field name + unit: the unit follows the label in brackets and is not repeated for each value (dataviz convention). */
export function fieldHeading(label: string, unit?: string): string {
  return unit ? `${label} (${unit})` : label;
}

/**
 * Full-size title bar: The title/description of the spec is written by the author in the user language and is presented here as is.
 * When none of the three are present, the entire block is **absent** (even the margins disappear) - so the margins are brought here instead of the caller wrapping a layer of div.
 */
export function PresetHeading({
  title,
  description,
  trailing,
  className,
}: {
  title?: string;
  description?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  if (!title && !description && !trailing) {
    return null;
  }
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {title ? (
          <div className="truncate text-ui-base font-medium text-foreground">{title}</div>
        ) : null}
        {description ? (
          <div className="mt-0.5 text-ui-sm text-foreground-subtle">{description}</div>
        ) : null}
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  );
}
