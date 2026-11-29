import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import type { StepRunStatus } from "@/components/workflow-graph/types.js";

/**
 * All shapes and colors of status lights. Consumers bring their own sizes and
 * `rounded-full`; only the shape difference (pulse/solid point/halo/empty ring) and color are given here. Timeline stand lights and sidebars
 * The list, run directory, and task list are shared - there is only one set of "running" drawing methods for a feature.
 *
 * running uses warning (active color) instead of primary: primary cross-theme inverse color (bright color is almost black), pronounced as "emphasis"
 * Instead of "moving"; active color gives way to things that are really moving (lights, moving dotted lines, circles).
 */
export const STATUS_DOT: Record<StepRunStatus, string> = {
  done: "bg-success",
  failed: "bg-destructive ring-2 ring-destructive/30",
  pending: "border-[1.5px] border-foreground-subtlest bg-transparent",
  running: "animate-pulse bg-warning motion-reduce:animate-none",
};

/**
 * Empty ring light for compile feedback lines. Shape and "compiled",
 * The stations to be started are both empty rings: nothing is running. The color only tells whether the attention is still hanging - `open` is the latest draft of this lineage (the cycle is still there,
 * or the model stops here), `settled` is a draft that has been updated later. Never use destructive: red in this feature only belongs to erroneous runs.
 */
export const DRAFT_FEEDBACK_DOT = {
  open: "border-[1.5px] border-warning bg-transparent",
  settled: STATUS_DOT.pending,
} as const;

/**
 * run Visual vocabulary (five values) for the overall status, derived from the four value `STATUS_DOT`
 * (Final state = completed / errored / stopped).
 * `stopped` goes neutral instead of destructive: stops (user cancellation, process death, model-side error) are recoverable
 * status, not a script failure; only `errored` is destructive.
 */
export const RUN_STATUS_DOT: Record<WorkflowRunState["status"], string> = {
  pending: STATUS_DOT.pending,
  running: STATUS_DOT.running,
  completed: STATUS_DOT.done,
  errored: STATUS_DOT.failed,
  stopped: STATUS_DOT.pending,
};

/** Semantic color of status words. The same set of judgments as the status point, but replaced by a text channel (states always have words, not just colors). */
export const RUN_STATUS_TEXT: Record<WorkflowRunState["status"], string> = {
  pending: "text-foreground-subtle",
  running: "text-warning",
  completed: "text-success",
  errored: "text-destructive",
  stopped: "text-foreground-subtle",
};

/**
 * The reason word for `stopped` (the presentation of the multiplexed cancellation state + a line of reason). The read-side object may be a projection run, a discovery query summary, or a tool card display—the schemas of the three are determined by different
 * The protocol layers evolve independently, so here we read an optional key according to the structure instead of tying it to a certain type.
 */
export const WORKFLOW_RUN_STOP_REASONS = [
  "user",
  "model",
  "provider",
  "interrupted",
  // Stopped and replaced by an AmendWorkflow:
  // The light is still the neutral empty ring of stopped, the difference lies in the word and the link to the successor.
  "superseded",
] as const;
export type WorkflowRunStopReason = (typeof WORKFLOW_RUN_STOP_REASONS)[number];

export function readWorkflowRunStopReason(run: {
  status?: string;
  stopReason?: unknown;
}): WorkflowRunStopReason | undefined {
  if (run.status !== "stopped") return undefined;
  const reason = run.stopReason;
  return typeof reason === "string" &&
    (WORKFLOW_RUN_STOP_REASONS as readonly string[]).includes(reason)
    ? (reason as WorkflowRunStopReason)
    : undefined;
}

/** i18n key for the reason word (`chat.toolCall.workflow.run.stopReason.*`). */
export function workflowRunStopReasonMessageId(reason: WorkflowRunStopReason): string {
  return `chat.toolCall.workflow.run.stopReason.${reason}`;
}

/** Whether the run is stopped and replaced by a revision: the card and the details page change the class words accordingly, hide the Resume bit, and draw links to subsequent ones. */
export function isWorkflowRunSuperseded(run: { status?: string; stopReason?: unknown }): boolean {
  return readWorkflowRunStopReason(run) === "superseded";
}
