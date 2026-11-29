/**
 * The public side of the preset production renderer.
 *
 * Four renderers + two pure function layers:
 * - `parseArtifactPresetSpec(kind, spec)` determines the `unknown` spec on the wire as "renderable/non-renderable";
 * - `applyArtifactItems(kind, spec, items)` folds the item stream of `report(item, id)` into a view model;
 * - `<ArtifactChart|Table|Metrics|Board>` renders it, `compact` is the small form in the run side panel card.
 *
 * **There is no recharts in the static dependencies of this barrel**: `ArtifactChart` is a layer of `lazy()` encapsulation
 * (See `ArtifactChart.tsx`), so importing this module will not drag the chart library into the first screen.
 */

export { type ArtifactItem } from "@/app-shell/workflow-artifacts/presets/apply.js";
export {
  parseArtifactPresetSpec,
  type ArtifactPresetKind,
  type BoardSpec,
  type ChartSpec,
  type MetricsSpec,
  type TableSpec,
} from "@/app-shell/workflow-artifacts/presets/spec.js";

export { type PresetLabels } from "@/app-shell/workflow-artifacts/presets/parts.js";
export { ArtifactChart } from "@/app-shell/workflow-artifacts/presets/ArtifactChart.js";
export { ArtifactTable } from "@/app-shell/workflow-artifacts/presets/ArtifactTable.js";
export { ArtifactMetrics } from "@/app-shell/workflow-artifacts/presets/ArtifactMetrics.js";
export { ArtifactBoard } from "@/app-shell/workflow-artifacts/presets/ArtifactBoard.js";
