import { memo, useMemo, useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import {
  TID_WORKFLOW_ARTIFACTS_SECTION,
  TID_WORKFLOW_ARTIFACTS_TOGGLE,
  TID_WORKFLOW_ARTIFACT_CARD,
} from "@pixcode/shared";
import { cn } from "@/components/lib/utils.js";
import { WorkflowArtifactIndex } from "@/components/workflow-timeline/WorkflowArtifactIndex.js";
import { WorkflowArtifactRow } from "@/components/workflow-timeline/WorkflowArtifactRow.js";
import { WorkflowArtifactTile } from "@/components/workflow-timeline/WorkflowArtifactTile.js";
import { PILL_STAGGER_MS } from "@/components/workflow-timeline/WorkflowTimeline.js";
import {
  ArtifactDetail,
  artifactDisplayTitle,
  artifactKindMessageId,
  buildPresetLabels,
  resolvePrimaryArtifact,
} from "@/app-shell/workflow-artifacts/artifactPresentation.js";
import { WorkflowArtifactTilePreview } from "@/app-shell/workflow-artifacts/WorkflowArtifactTilePreview.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { WorkflowRunArtifactView } from "@/hooks/useWorkflowRunArtifacts.js";
import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";

/**
 * Product area of ​​workflow run details page.
 *
 * ⚠ Terminology: The artifact in this section is the output of the script delivered to the **user** via `artifact.*`. It is the same as the "result" above
 * The panel (the top-level return value of the script, given to the model) is two things, and the convention requires that both be visible and worded on the screen at the same time
 * distinguishable.
 *
 * Rhythm of the section head walking stage list (same height, same retraction, same chevron). There are two ways to draw the body:
 * - **There is a deliverable** (the one with the primary flag, or there is only one item in the list): Deliverable line (same line as the completion card
 *   `WorkflowArtifactRow`; panel is narrower than 380px when the frame is 136 × 85, determined by the container query of the section), below the thin line
 *   Other products are indexed: one row, one column, all listed (the same `WorkflowArtifactIndex` as the completion card, on the card
 *   Six lines are capped, not capped here). Twelve products are twelve lines, within one screen.
 * - **No deliverables**: one **Gallery**: one product one tile (preview box + description row, `WorkflowArtifactTile`), number of columns
 *   Adapts to panel width - starting at 130px for a column and up to 180px for a single column. The abbreviation is legible at this size, so leave it at that.
 * In the preview box is the product itself: the board is centered according to the natural size and grows in real time with the report items; the document is zoomed to reveal the beginning; the first few lines of the CSV;
 * PDF with binary drawing page glyphs. The list is already with deliverables first, and the rest in order of first release (hook first).
 *
 * **Expand by default** (opposite to the stage section): The product is what is delivered to the user during this run. Collapse is equivalent to hiding the deliverables.
 * And it is precisely the most common purpose for users to open this panel. It can still be folded manually, and the number of pieces of headbands can be adjusted when folded.
 * **Failures are rendered the same as canceled runs**: a run that dies at step 12 may still have published a pdf.
 */
export const WorkflowRunArtifactsSection = memo(function WorkflowRunArtifactsSection({
  artifacts,
  sessionId,
  runId,
  onOpenArtifact,
}: {
  /** It has been confirmed that it is not empty; the entire area of ​​the caller will not be rendered when the part is in use ("absent if nothing" convention, leaving no empty shell). */
  artifacts: readonly WorkflowRunArtifactView[];
  sessionId: string;
  runId: string;
  /** If absent, the tile is disabled (the host has not injected the ability to open tabs). */
  onOpenArtifact?: (artifactId: string) => void;
}) {
  const { intl } = usePixCodeIntl();
  const [expanded, setExpanded] = useState(true);
  // For markdown abbreviations, you need to select the code block color according to the theme; the host without Provider (single test) gets the system.
  const theme = usePixCodeStoreWithDefault((state) => state.theme, "system");
  const title = intl.formatMessage({ id: "chat.toolCall.workflow.run.artifacts.title" });
  // Stable reference: The four renderers are all memo. Changing labels to a new object every frame will make that layer of comparison never hit.
  const labels = useMemo(
    () => buildPresetLabels((descriptor, values) => intl.formatMessage(descriptor, values)),
    [intl],
  );
  const primary = resolvePrimaryArtifact(artifacts);
  const rest = primary === undefined ? artifacts : artifacts.filter((a) => a !== primary);
  const preview = (artifact: WorkflowRunArtifactView) => (
    <WorkflowArtifactTilePreview
      artifact={artifact}
      key={`${artifact.id}:${artifact.version}`}
      runId={runId}
      sessionId={sessionId}
      theme={theme}
    />
  );
  // The source of the workspace is entered into the tooltip: it is a path, indicating that the row cannot be placed, and the position of the title should not be occupied.
  const tooltipOf = (
    artifact: Pick<WorkflowRunArtifactView, "id" | "kind" | "title" | "sourcePath">,
  ) => {
    const kindLabel = intl.formatMessage({ id: artifactKindMessageId(artifact.kind) });
    return (
      `${kindLabel} · ${artifactDisplayTitle(artifact)}` +
      (artifact.sourcePath === undefined ? "" : `\n${artifact.sourcePath}`)
    );
  };

  return (
    <section
      className="wf-motion shrink-0 border-t border-border/60"
      data-artifacts-open={expanded ? "true" : "false"}
      data-testid={TID_WORKFLOW_ARTIFACTS_SECTION}
    >
      <button
        aria-expanded={expanded}
        aria-label={intl.formatMessage({
          id: expanded
            ? "chat.toolCall.workflow.run.artifacts.collapse"
            : "chat.toolCall.workflow.run.artifacts.expand",
        })}
        className="flex h-9 w-full items-center gap-2 px-3 text-left outline-none transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring/40"
        data-testid={TID_WORKFLOW_ARTIFACTS_TOGGLE}
        onClick={() => setExpanded((previous) => !previous)}
        type="button"
      >
        <span className="min-w-0 shrink-0 truncate text-ui-base font-medium text-foreground">
          {title}
        </span>
        {/* Pieces are present when folded - folding cannot make "what exactly this run delivers" invisible. */}
        <span
          className="shrink-0 font-mono text-ui-xs tabular-nums text-foreground-subtlest"
          data-testid="workflow-run-artifacts-count"
        >
          {artifacts.length.toLocaleString()}
        </span>
        {/* When collapsed, the name of the deliverable remains in the section header: it is the item that users most often look for when opening the panel. */}
        {!expanded && primary !== undefined ? (
          <span
            className="min-w-0 truncate text-ui-sm text-foreground-subtle"
            data-testid="workflow-run-artifacts-primary-title"
          >
            · {artifactDisplayTitle(primary)}
          </span>
        ) : null}
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "ml-auto size-3.5 shrink-0 text-foreground-subtlest transition-transform",
            expanded && "rotate-90",
          )}
        />
      </button>
      {expanded && primary !== undefined ? (
        // `@container/wf-artifacts`: The deliverable row box is selected as 160 × 100 or 136 × 85 according to the width of this container.
        <div
          className="wf-unfold @container/wf-artifacts flex max-h-[50vh] flex-col gap-2.5 overflow-auto px-3 pb-3 pt-0.5"
          data-testid="workflow-run-artifact-primary-body"
        >
          <WorkflowArtifactRow
            artifact={primary}
            enterDelayMs={PILL_STAGGER_MS}
            labels={labels}
            preview={preview(primary)}
            // The same testid as the tile (`data-variant="row"` to distinguish the state): it is still "a card of a product".
            testId={TID_WORKFLOW_ARTIFACT_CARD}
            title={tooltipOf(primary)}
            {...(onOpenArtifact === undefined ? {} : { onOpen: onOpenArtifact })}
          />
          {rest.length > 0 ? (
            // Single column, no cap: The side panel is where all products are allowed to be listed. A line is also a "card of a product" (`data-variant="line"`).
            <WorkflowArtifactIndex
              artifacts={rest}
              columns="one"
              firstDelayMs={PILL_STAGGER_MS * 2}
              labels={labels}
              lineTestId={TID_WORKFLOW_ARTIFACT_CARD}
              rule
              testId="workflow-run-artifact-index"
              tooltipOf={tooltipOf}
              {...(onOpenArtifact === undefined ? {} : { onOpenArtifact })}
            />
          ) : null}
        </div>
      ) : expanded ? (
        <div
          className="wf-unfold grid max-h-[50vh] grid-cols-[repeat(auto-fill,minmax(130px,180px))] gap-3 overflow-auto px-3 pb-3 pt-0.5"
          data-testid="workflow-run-artifact-gallery"
        >
          {artifacts.map((artifact, index) => (
            <WorkflowArtifactTile
              artifact={artifact}
              detail={<ArtifactDetail artifact={artifact} labels={labels} />}
              enterDelayMs={PILL_STAGGER_MS * (index + 1)}
              key={artifact.id}
              preview={preview(artifact)}
              testId={TID_WORKFLOW_ARTIFACT_CARD}
              title={tooltipOf(artifact)}
              {...(onOpenArtifact === undefined ? {} : { onOpen: onOpenArtifact })}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
});
