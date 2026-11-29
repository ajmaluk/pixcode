import type { TurnHeaderRow, WorkflowNotificationMeta } from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/fileSummaryTypes.js";

/**
 * Complete card analysis: Is this round "the main agent digested a
 * **completed** workflow notification" round. Pure functions, along the same lines as `resolveWorkflowTurnDigests`.
 *
 * Only three things must be present: the background result wheel, the source is workflow, the payload is terminal and `status === "completed"`.
 * failed/cancelled No card is drawn (the notification bank has said an error, and chips of some products have been hung); upgrade notification, batch round (load
 * The entire absence), bash / subagent notifications are not.
 *
 * The product list is based on the notification payload: it is persisted with the notification, and cold recovery is also included; the projection / journal is just on top of it
 * Number of padded bytes, source, Kanban spec.
 */
export type WorkflowTerminalNotification = Extract<WorkflowNotificationMeta, { kind: "terminal" }>;

export interface WorkflowTurnCompletion {
  runId: string;
  /** Notification title (CLI workflowTaskSubject, not localized), has the same origin as the notification line primaryText. */
  name: string;
  /** The wall clock time in the notification; if absent, write `—` in the "time" box. */
  durationMs?: number;
  artifacts: NonNullable<WorkflowTerminalNotification["artifacts"]>;
  /** Launch side chop (over 8 or filtered) - overflow count and therefore possible underreporting. */
  artifactsTruncated: boolean;
  /** The run that the projection is connected to; absent (eliminated by the upper limit of 8), i.e. three spaces `—`, no ⤢. Reboot no longer makes it absent: CLI cold materialization replays projections from journal. */
  summary: WorkflowRunCardSummary | undefined;
}

export function resolveWorkflowTurnCompletion(
  header: TurnHeaderRow | undefined,
  join: { byRunId?: ReadonlyMap<string, WorkflowRunCardSummary> },
): WorkflowTurnCompletion | undefined {
  if (header?.origin !== "backgroundResult") return undefined;
  const originMeta = header.originMeta;
  if (originMeta?.backgroundSource !== "workflow") return undefined;
  const notification = originMeta.workflowNotification;
  if (notification?.kind !== "terminal" || notification.status !== "completed") return undefined;
  const name = originMeta.title.trim();
  if (name.length === 0) return undefined;
  return {
    runId: originMeta.workId,
    name,
    ...(notification.durationMs === undefined ? {} : { durationMs: notification.durationMs }),
    artifacts: notification.artifacts ?? [],
    artifactsTruncated: notification.artifactsTruncated === true,
    summary: join.byRunId?.get(originMeta.workId),
  };
}
