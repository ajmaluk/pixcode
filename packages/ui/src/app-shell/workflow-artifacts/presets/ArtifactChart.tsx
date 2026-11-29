/**
 * `chart` **entrance** to the preset renderer: lazy loading + local fault isolation, this module does not touch recharts itself.
 *
 * Why it must be lazy: recharts will trigger the LN10 check of decimal.js-light during the module initialization phase. In Electron
 * The Linux container will block the entire renderer from starting (the fix noted in `AppUsagePanel.tsx`; spec's
 * The "Preset Renderer" line also writes `lazy()` as a mandatory requirement). so:
 * - The drawing body is in `ArtifactChartView.tsx` and can only be reached through the dynamic import of `lazy()`;
 * - There is no recharts in the static dependencies between this file and `index.ts`. Whoever imports them will not put the chart on the first screen.
 *
 * The caller can also bypass this layer and do `lazy(() => import(".../ArtifactChartView.js"))` themselves and take over
 * Suspense / Error Boundary - This file is just the default wrapper for that socket method.
 */

import { lazy, Suspense } from "react";
import type { ArtifactItem } from "@/app-shell/workflow-artifacts/presets/apply.js";
import type { PresetLabels } from "@/app-shell/workflow-artifacts/presets/parts.js";
import type { ChartSpec } from "@/app-shell/workflow-artifacts/presets/spec.js";
import { cn } from "@/components/lib/utils.js";
import { ScopedErrorBoundary } from "@/ErrorBoundary.js";

const ArtifactChartView = lazy(
  () => import("@/app-shell/workflow-artifacts/presets/ArtifactChartView.js"),
);

/** Loading placeholder: It only takes place but does not say anything - the sentence "Loading" will only flash once during the 200ms lazy loading. */
function ChartSkeleton({ compact }: { compact: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "w-full animate-pulse rounded-lg bg-surface motion-reduce:animate-none",
        compact ? "h-14" : "h-56",
      )}
      data-testid="artifact-chart-skeleton"
    />
  );
}

export function ArtifactChart({
  spec,
  items,
  compact = false,
  labels,
  className,
}: {
  spec: ChartSpec;
  items: readonly ArtifactItem[];
  compact?: boolean;
  labels: PresetLabels;
  className?: string;
}) {
  return (
    // When the chart collapses, only this part collapses, and the rest of the run side panel remains as usual - the product area is the delivery surface and should not be a single point of failure.
    <ScopedErrorBoundary
      resetKeys={[spec, compact]}
      scope="workflow-artifact-chart"
      variant={compact ? "compact" : "inline"}
    >
      <Suspense fallback={<ChartSkeleton compact={compact} />}>
        <ArtifactChartView
          className={className}
          compact={compact}
          items={items}
          labels={labels}
          spec={spec}
        />
      </Suspense>
    </ScopedErrorBoundary>
  );
}
