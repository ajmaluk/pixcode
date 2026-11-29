import { TID_CHAT_WORKFLOW_ARTIFACT_CHIP } from "@pixcode/shared";
import type { WorkflowNotificationMeta } from "@pixcode/shared/pixcode-protocol-v4";
import { WorkflowArtifactStrip } from "@/components/workflow-timeline/WorkflowArtifactStrip.js";

/**
 * The final notification line collapses the product bar at the head and tail: small product pills, ≤ 3 pieces + `+N`.
 *
 * ⚠ Terminology: The artifact on the bar is the output of the script published to the user via `artifact.*`, which is the same as the artifact in the same notification.
 * `result` (the script's top-level return value) is not the same thing.
 *
 * Payload absent (batch wheel / old transcript / old CLI) ⇒ Entire block absent, notification lines are pixel-for-pixel the same as today.
 * Callback absent (cold recovery connection not found, read-only session) ⇒ Pill disabled rather than disappeared: "What did this run deliver" is a fact,
 * Whether it can be opened depends on ability. The incident stopped at this level - the entire head is a folding switch, and the pills are not part of it.
 */
export function WorkflowNotificationArtifactChips({
  artifacts,
  truncated,
  onOpenArtifact,
}: {
  artifacts: NonNullable<Extract<WorkflowNotificationMeta, { kind: "terminal" }>["artifacts"]>;
  /** Launch side chopped (over 8 or filtered) - "+N" so may be underreported, use "..." instead of a number. */
  truncated?: boolean;
  onOpenArtifact?: (artifactId: string) => void;
}) {
  return (
    <WorkflowArtifactStrip
      artifacts={artifacts}
      moreTestId="workflow-notification-artifacts-more"
      pillTestId={TID_CHAT_WORKFLOW_ARTIFACT_CHIP}
      size="sm"
      variant="link"
      testId="workflow-notification-artifacts"
      {...(truncated === undefined ? {} : { truncated })}
      {...(onOpenArtifact === undefined ? {} : { onOpenArtifact })}
    />
  );
}
