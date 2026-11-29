import { type ReactNode } from "react";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";

/**
 * The header bar of the collapsible partition in the workflow run details page.
 *
 * The questions to be answered area and the product area share this column: their folding semantics are exactly the same. Sooner or later, write each one in the rounded corners and hover color.
 * Or drift away from the chevron angle. The prototype is the toggle in the Script area back then (extracted from it as it is), so this column
 * **Does not contain any new visual vocabulary**. Results / Event Log / Script three sections have been removed,
 * The default states of the remaining two callers are opposite (problem collapse, product expansion), and that is the business of each section, not this component.
 *
 * The header is only responsible for "opening and closing": the numbering, gating and layout of the text are all left in the hands of each section.
 *
 * **Deliberately not memo**: Its caller itself is a memo component, which only re-renders when its own state or projection changes——
 * At that time, the `expanded`/`label`/`trailing` of this column happened to have changed. Wrapping memo will only combine `onToggle` with
 * `trailing` forces `useCallback`/`useMemo` (reactStableReferences that guard will require),
 * What you get in exchange is a layer of comparison that can never hit the mark.
 */
export function WorkflowRunSectionToggle({
  expanded,
  label,
  onToggle,
  testId,
  title,
  trailing,
}: {
  expanded: boolean;
  /** aria-label: Give "expand X"/"collapse X" according to the current status, and the title itself is assumed by `title`. */
  label: string;
  onToggle: () => void;
  testId: string;
  title: string;
  /**
   * Ancillary information on the right side of the header (number of items, loading prompt, etc.). Be present when folding - don't let go when folding
   * "Is there anything in this section?" becomes invisible.
   */
  trailing?: ReactNode;
}) {
  return (
    <button
      aria-expanded={expanded}
      aria-label={label}
      className="flex w-full items-center gap-1.5 px-4 py-2 text-left outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring/40"
      data-testid={testId}
      onClick={onToggle}
      type="button"
    >
      <ChevronRightIcon
        className={cn(
          "size-3.5 shrink-0 text-foreground-subtlest transition-transform",
          expanded ? "rotate-90" : undefined,
        )}
      />
      <span className="min-w-0 flex-1 truncate text-ui-xs font-medium text-foreground-subtle">
        {title}
      </span>
      {trailing}
    </button>
  );
}
