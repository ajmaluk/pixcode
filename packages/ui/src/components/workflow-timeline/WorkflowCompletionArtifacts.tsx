import type { ReactNode } from "react";
import { resolvePrimaryArtifact } from "@/app-shell/workflow-artifacts/artifactPresentation.js";
import type { PresetLabels } from "@/app-shell/workflow-artifacts/presets/index.js";
import { WorkflowArtifactIndex } from "./WorkflowArtifactIndex.js";
import { WorkflowArtifactRow } from "./WorkflowArtifactRow.js";
import { ArtifactSheetGlyph, type WorkflowCompletionArtifact } from "./WorkflowArtifactTile.js";
import { PILL_STAGGER_MS } from "./WorkflowTimeline.js";

/**
 * Complete the product area of ​​the card.
 * Split from `WorkflowCompletionCard`: the card itself has to guard the 400-line gate.
 *
 * - **There is a deliverable** (the one with the primary flag, or there is only one item in the list): Delivery items are listed, and then the other products are **indexed**——
 *   One item per row, two columns when the card is wide; up to six rows, five rows from the seventh item + one row "N more" (click on the run side panel to see them all).
 * - **No deliverables**: Nothing is worthy of a preview, just don’t draw one - index exclusive product area, same upper limit.
 *
 * Only the frame bytes of the deliverable are read (the preview is either readable or not); the index line and "N more" are never read.
 *
 * ⚠ Terminology: artifact = the output of a script published to users via `artifact.*`.
 */

/** The upper limit of the number of index rows on the card is also the upper limit when not folded. */
export const COMPLETION_INDEX_MAX = 6;
/** When "N more" is needed, the number of rows with it. */
const COMPLETION_INDEX_WITH_MORE = COMPLETION_INDEX_MAX - 1;

export interface CompletionArtifactLayout {
  /** Deliverable; absence means index exclusive. */
  primary?: WorkflowCompletionArtifact;
  /** Draw those pieces in rows (outside of deliverables). */
  lines: readonly WorkflowCompletionArtifact[];
  /** The number of items not drawn (the N of "there are N more"). */
  folded: number;
  /** Draw "N more": There are folded pieces, or the list has been cut by the launch side (N is unknown at this time, write `…`). */
  more: boolean;
}

/** The **only** determination of layout; cards (rhythm), number gates (which pieces read bytes) and rendering are all read from here. */
export function completionArtifactLayout(
  artifacts: readonly WorkflowCompletionArtifact[],
  truncated: boolean,
): CompletionArtifactLayout {
  if (artifacts.length === 0) return { lines: [], folded: 0, more: false };
  const primary = resolvePrimaryArtifact(artifacts);
  const rest = primary === undefined ? artifacts : artifacts.filter((a) => a !== primary);
  // Chopped list (over 8) Don't know the true number of pieces: Still given a door, N writes `…` - the same thing as the ellipsis in the product bar.
  const more = rest.length > COMPLETION_INDEX_MAX || truncated;
  const lines = rest.slice(0, more ? COMPLETION_INDEX_WITH_MORE : COMPLETION_INDEX_MAX);
  return {
    ...(primary === undefined ? {} : { primary }),
    lines,
    folded: rest.length - lines.length,
    more,
  };
}

/** The number of squares drawn on the card (one square per row, one square for each index line, and one square for "N more"): the landing beat of the four-square numbers follows them. */
export function completionArtifactCellCount(layout: CompletionArtifactLayout): number {
  return (layout.primary === undefined ? 0 : 1) + layout.lines.length + (layout.more ? 1 : 0);
}

/** Those that read bytes: only the delivered frame is read; index rows and gates are never read. */
export function completionPreviewIds(layout: CompletionArtifactLayout): ReadonlySet<string> {
  return new Set(layout.primary === undefined ? [] : [layout.primary.id]);
}

export function WorkflowCompletionArtifacts({
  artifactsTruncated,
  labels,
  layout,
  onOpenArtifact,
  onOpenRun,
  renderPreview,
}: {
  layout: CompletionArtifactLayout;
  artifactsTruncated: boolean;
  labels: PresetLabels;
  renderPreview?: (artifact: WorkflowCompletionArtifact) => ReactNode;
  onOpenArtifact?: (artifactId: string) => void;
  onOpenRun?: () => void;
}) {
  const { primary, lines, folded, more } = layout;
  if (primary === undefined && lines.length === 0 && !more) return null;
  const hasPrimary = primary !== undefined;
  return (
    <>
      {hasPrimary ? (
        <WorkflowArtifactRow
          artifact={primary}
          enterDelayMs={PILL_STAGGER_MS}
          labels={labels}
          preview={renderPreview?.(primary) ?? <ArtifactSheetGlyph />}
          testId="workflow-completion-row"
          {...(onOpenArtifact === undefined ? {} : { onOpen: onOpenArtifact })}
        />
      ) : null}
      {lines.length > 0 || more ? (
        // There is a thin line between the index and the deliverable line; not when the product area is exclusive (there is nothing to separate it).
        <WorkflowArtifactIndex
          artifacts={lines}
          columns="auto"
          firstDelayMs={PILL_STAGGER_MS * (hasPrimary ? 2 : 1)}
          folded={folded}
          labels={labels}
          lineTestId="workflow-completion-line"
          more={more}
          moreTestId="workflow-completion-more"
          rule={hasPrimary}
          testId="workflow-completion-index"
          truncated={artifactsTruncated}
          {...(onOpenArtifact === undefined ? {} : { onOpenArtifact })}
          {...(onOpenRun === undefined ? {} : { onOpenRun })}
        />
      ) : null}
    </>
  );
}
