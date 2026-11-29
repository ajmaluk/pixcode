import { TID_WORKFLOW_ARTIFACT_CHIP, type PixCodeSavedWorkflowRun } from "@pixcode/shared";
import type { ArtifactPillSize } from "@/components/workflow-timeline/WorkflowArtifactPill.js";
import { WorkflowArtifactStrip } from "@/components/workflow-timeline/WorkflowArtifactStrip.js";

/**
 * Product bar in the hub: use small pill after the status word of the running history line,
 * The "Recent Products" line at the top of the details page uses regular size.
 *
 * ⚠ Terminology: artifact = the output of a script published to users via `artifact.*`.
 *
 * It is the same component as the notification line and the product bar under the timeline - the same product must look the same everywhere. Load type
 * (legacy `workflows/runs` line) Not the same as v4 notification meta, but four fields (id / kind / title / version)
 * There are both sides, and the article only reads these four.
 */
export function SavedWorkflowArtifactChips({
  artifacts,
  onOpenArtifact,
  className,
  size = "sm",
}: {
  artifacts: NonNullable<PixCodeSavedWorkflowRun["artifacts"]>;
  /** Absence means the pill is disabled (the old row does not have `parentSessionId`, or the host does not inject the ability to open). */
  onOpenArtifact?: (artifactId: string) => void;
  size?: ArtifactPillSize;
  className?: string;
}) {
  return (
    <WorkflowArtifactStrip
      artifacts={artifacts}
      moreTestId="workflow-run-artifact-chips-more"
      pillTestId={TID_WORKFLOW_ARTIFACT_CHIP}
      size={size}
      testId="workflow-run-artifact-chips"
      {...(className === undefined ? {} : { className })}
      {...(onOpenArtifact === undefined ? {} : { onOpenArtifact })}
    />
  );
}
