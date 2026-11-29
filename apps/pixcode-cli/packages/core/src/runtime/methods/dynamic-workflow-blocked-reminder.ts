// ============================================================
// Reminder that "run still needs a decision, and the main agent is idle": host and wiring on the runtime side
// ============================================================
// docs/dynamic-workflow/transcript-and-notifications.md "Reminding an idle main agent". rules (idle clock,
// Twice, who gives a new pair) in the clock of runtime-task/workflow-blocked-reminder.ts; this file only does two things:
//
//   1. Connect the four necessary things to the runtime: the run in flight comes from the task registry, and the open set comes from the port snapshot
//      (The `holes` of `pendingQuestions` and `waiting` - the same projection as GetWorkflowRun), whether idle or not comes from
//      Command queue, send out the existing background notification entrance (the same queue, ledger, branch fence and close discard, no new delivery path).
//   2. The wiring point only leaves one line on the caller: there is a function here for the command start and the open event of run; the queue emptying (idle edge) and
//      The user steers the clock directly, in runtime-command-queue.ts and steering.ts respectively.
//
// The difference with `run-stalled`: stalling is a fact of run itself, discovered by the driver's clock and entered into the journal; the "idle" here is the **parent session**
// Neither run nor journal know the fact, so it is not a run event, and it will not be restored with the process restart - the process is gone, and the running run
// Resulting as interrupted, resume will cause each open decision to reappear with its own notification.

import type { RuntimeCommand } from "../command-queue.js";
import type { DynamicWorkflowRunProgressPayload } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  WorkflowBlockedReminderClock,
  type WorkflowBlockedReminder,
  type WorkflowOpenDecisions,
} from "../../runtime-task/workflow-blocked-reminder.js";
import { formatWorkflowBlockedNotification } from "../../runtime-task/workflow-notification-copy.js";

/** The type of workflow run in the task registry. */
const WORKFLOW_RUN_TASK_TYPE = "local_dynamic_workflow";
/** The status word "still flying" in the registry. */
const RUNNING_TASK_STATUS = "running";

/** Change a run's open set of four events (the engine's `RunEvent.type`). */
const OPEN_SET_EVENT_TYPES: ReadonlySet<string> = new Set([
  "escalation-raised",
  "escalation-resolved",
  "hole-reached",
  "hole-filled",
]);

/** Create a reminder clock for this runtime (call it once in the constructor). */
export function createWorkflowBlockedReminder(
  runtime: AgentRuntimeInternal,
): WorkflowBlockedReminderClock {
  return new WorkflowBlockedReminderClock({
    isIdle: () => !runtime.shuttingDown && !runtime.hasActiveOrQueuedTurnWork(),
    liveRunIds: () => liveWorkflowRunIds(runtime),
    onReadError: (runId, error) => {
      runtime.logger?.warn?.("Dynamic workflow blocked reminder: snapshot read failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "dynamic_workflow.blocked.snapshot_failed",
        module: "core.runtime",
        runId,
      });
    },
    readOpen: (runId) => readOpenDecisions(runtime, runId),
    remind: (reminder) => {
      enqueueBlockedReminder(runtime, reminder);
    },
  });
}

/**
 * This session is in the fly workflow run. The registry is per-runtime, so what you see here are all initiated by this session; those that are rewinded
 * A run on a branch doesn't count - its notification will be dropped by the entrance branch fence, reminding it that it will only be used once.
 */
function liveWorkflowRunIds(runtime: AgentRuntimeInternal): string[] {
  const live: string[] = [];
  for (const task of Object.values(runtime.runtimeTaskRegistry.all())) {
    if (task.type !== WORKFLOW_RUN_TASK_TYPE || task.status !== RUNNING_TASK_STATUS) continue;
    if ((task.branchGeneration ?? runtime.branchGeneration) !== runtime.branchGeneration) continue;
    live.push(task.taskId);
  }
  return live;
}

async function readOpenDecisions(
  runtime: AgentRuntimeInternal,
  runId: string,
): Promise<WorkflowOpenDecisions | undefined> {
  const snapshot = await runtime.dynamicWorkflowRunPort?.getTask(runId);
  if (snapshot === undefined) return undefined;
  const questions = snapshot.pendingQuestions ?? [];
  const holes = (snapshot.holes ?? []).filter((hole) => hole.state === "waiting");
  if (questions.length + holes.length === 0) return undefined;
  return {
    questions,
    holes,
    ...(snapshot.scriptPath === undefined ? {} : { draftPath: snapshot.scriptPath }),
  };
}

function enqueueBlockedReminder(
  runtime: AgentRuntimeInternal,
  reminder: WorkflowBlockedReminder,
): void {
  const { runId, open, now } = reminder;
  // The backend link of the display name has the same origin as the rest of the run notifications: description → runId of the registry entry.
  const runLabel = runtime.runtimeTaskRegistry.get(runId)?.description ?? runId;
  const sinceMs = Math.max(
    0,
    ...open.questions.map((question) => Math.floor(now - question.askedAt)),
    ...open.holes.map((hole) => (hole.since === undefined ? 0 : Math.floor(now - hole.since))),
  );
  // One line is also reserved for production: at most two stopped runs for each idle period. When a problem occurs, you must be able to see "reminder passed" in the log.
  runtime.logger?.info?.("Dynamic workflow blocked reminder sent", {
    event: "dynamic_workflow.blocked.reminder_sent",
    holes: open.holes.length,
    module: "core.runtime",
    ordinal: reminder.ordinal,
    questions: open.questions.length,
    runId,
    sinceMs,
  });
  runtime.enqueueBackgroundTaskNotification({
    originMeta: {
      backgroundSource: "workflow",
      title: runLabel,
      // workId ≡ runId: the same presentation anchor as the rest of the notifications for this run.
      workId: runId,
      // The payload only carries the count and the longest wait: the text of each decision is on its own notification line, which is not repeated.
      // Use its own key instead of a kind of `workflowNotification`: that union is a closed set online, and one more member will make
      // Clients that don't understand it reject the entire frame (there's a reason for this in contracts' WorkflowBlockedMeta).
      workflowBlocked: {
        questions: open.questions.length,
        holes: open.holes.length,
        sinceMs,
      },
    },
    // taskId causes the notification to inherit the branchGeneration of this run (fencing of late notifications).
    taskId: runId,
    text: formatWorkflowBlockedNotification({
      runLabel,
      runId,
      ordinal: reminder.ordinal,
      total: reminder.total,
      now,
      questions: open.questions,
      holes: open.holes,
      ...(open.draftPath === undefined ? {} : { draftPath: open.draftPath }),
    }),
    traceContext: runtime.rootTraceContext,
  });
}

/**
 * The command queue starts running a command (or a batch of notifications): the clock stops. Prompts with synthetic sources (reminder class injection, goal continuation, etc.) are not
 * The user speaks; the prompt without source is the one typed by the user himself, which gives a new pair of reminders for each run.
 */
export function noteWorkflowReminderCommandStarted(
  runtime: AgentRuntimeInternal,
  command: RuntimeCommand,
): void {
  const clock = runtime.workflowBlockedReminder;
  if (clock === undefined) return;
  clock.sessionBusy();
  if (command.mode === "prompt" && command.options?.inputSource === undefined) clock.userSpoke();
}

/** A run progress event: changing the four types of open sets allows the run to get a pair of reminders again, and ignore the rest. */
export function noteWorkflowReminderRunEvent(
  runtime: AgentRuntimeInternal,
  payload: DynamicWorkflowRunProgressPayload,
): void {
  if (!OPEN_SET_EVENT_TYPES.has(payload.eventType)) return;
  runtime.workflowBlockedReminder?.openSetChanged(payload.runId);
}
