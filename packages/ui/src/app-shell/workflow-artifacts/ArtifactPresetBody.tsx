import {
  ArtifactBoard,
  ArtifactChart,
  ArtifactMetrics,
  ArtifactTable,
  parseArtifactPresetSpec,
  type ArtifactItem,
  type BoardSpec,
  type ChartSpec,
  type MetricsSpec,
  type TableSpec,
} from "@/app-shell/workflow-artifacts/presets/index.js";
import { isArtifactPresetKind } from "@/app-shell/workflow-artifacts/artifactPresentation.js";
import type { PresetLabels } from "@/app-shell/workflow-artifacts/presets/index.js";
import type { WorkflowRunArtifactView } from "@/hooks/useWorkflowRunArtifacts.js";

/**
 * Preset the main text of the board.
 *
 * ⚠ Terminology: artifact = the output of the script published to the user via `artifact.*`, not the "script top-level return value" inside the engine
 * synonymous with.
 *
 * It once lived in the same file as the product card on the side panel; after the card was replaced with the product pill,
 * There is only one assignment shared between the small preview of the side panel and the full-size tab.
 */
/**
 * Press kind to give the spec + entry to one of the four renderers. The side panel card (`compact`) shares it with the full-size tab——
 * If you write a switch in two places, sooner or later there will be a deviation that only occurs in one place, "the small card draws a picture, and the big picture draws nothing."
 */
export function ArtifactPresetBody({
  artifact,
  items,
  labels,
  compact,
  invalidLabel,
  missingLabel,
  className,
}: {
  artifact: Pick<WorkflowRunArtifactView, "kind" | "spec">;
  items: readonly ArtifactItem[];
  labels: PresetLabels;
  compact?: boolean;
  /** The downgrade copy when spec is present but cannot be parsed; if it is absent, the whole block will not be rendered. */
  invalidLabel?: string;
  /** Spec **The entire copy is not present**; when absent, the entire block is not rendered (see the note about loading below). */
  missingLabel?: string;
  className?: string;
}) {
  if (!isArtifactPresetKind(artifact.kind)) return null;
  // "spec is not present" and "spec is broken" must be said separately.
  //
  // spec can only be brought back by journal query (living projection deliberately does not bring it), so **the first few frames of the panel are opened each time**
  // spec is still undefined. The result of merging the two into a sentence of "unable to render" is that each Kanban board is first
  // Flash the wrong copy once. So: Not present ⇒ Leave it to the caller to decide (the side panel card passes undefined, keep quiet;
  // Full-size tab (missingLabel is only passed after the metadata has been read).
  if (artifact.spec === undefined) {
    return missingLabel === undefined ? null : (
      <p
        className="text-ui-sm text-foreground-subtlest"
        data-testid="workflow-run-artifact-preset-missing"
      >
        {missingLabel}
      </p>
    );
  }
  const spec = parseArtifactPresetSpec(artifact.kind, artifact.spec);
  if (spec === undefined) {
    return invalidLabel === undefined ? null : (
      <p
        className="text-ui-sm text-foreground-subtlest"
        data-testid="workflow-run-artifact-preset-invalid"
      >
        {invalidLabel}
      </p>
    );
  }
  // The four `as` are all guaranteed by the same kind: `parseArtifactPresetSpec(kind, …)` is verified by kind,
  // The shape it recognizes is the spec of that kind. This function of 4b does not have overloading by kind (only
  // `applyArtifactItems` has), so this layer of narrowing can only be done on the caller side.
  const shared = { compact, items, labels, className };
  switch (artifact.kind) {
    case "chart":
      return <ArtifactChart spec={spec as ChartSpec} {...shared} />;
    case "table":
      return <ArtifactTable spec={spec as TableSpec} {...shared} />;
    case "metrics":
      return <ArtifactMetrics spec={spec as MetricsSpec} {...shared} />;
    default:
      return <ArtifactBoard spec={spec as BoardSpec} {...shared} />;
  }
}
