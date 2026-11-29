import {
  BackgroundSubagentStallClock,
  backgroundSubagentStallDescription,
  formatBackgroundSubagentStallNotification,
  type BackgroundSubagentStallReminder,
} from "../../subagent/background-stall.js";
import type { RuntimeTaskSnapshot } from "../../runtime-task/registry.js";
import type { AgentRuntimeInternal } from "../internal.js";

/**
 * The background Agent stagnation clock of the parent runtime (called once in the constructor). The clock only derives the running background Agent from the registry.
 * Align the timer after each registry change; remind the same background notification queue as the final state notification: start a round when the parent session is idle,
 * Insert during turn when busy.
 */
export function createSubagentStallReminder(
  runtime: AgentRuntimeInternal,
): BackgroundSubagentStallClock {
  const options = runtime.config.subagents;
  const clock = new BackgroundSubagentStallClock(
    {
      now: () => Date.now(),
      liveAgents: () => liveBackgroundAgents(runtime),
      remind: (reminder) => enqueueStallReminder(runtime, reminder),
      setTimer: (callback, delayMs) => {
        const handle = setTimeout(callback, delayMs);
        handle.unref?.();
        return () => clearTimeout(handle);
      },
    },
    {
      ...(options?.backgroundStallNotifyMs === undefined
        ? {}
        : { firstAfterMs: options.backgroundStallNotifyMs }),
      ...(options?.backgroundStallMaxIntervalMs === undefined
        ? {}
        : { maxIntervalMs: options.backgroundStallMaxIntervalMs }),
    },
  );
  runtime.runtimeTaskRegistry.subscribe?.(() => {
    if (runtime.shuttingDown) {
      clock.dispose();
      return;
    }
    clock.reconcile();
  });
  return clock;
}

function liveBackgroundAgents(runtime: AgentRuntimeInternal): RuntimeTaskSnapshot[] {
  return Object.values(runtime.runtimeTaskRegistry.all()).filter(
    (task) =>
      task.type === "local_agent" &&
      task.status === "running" &&
      task.isBackgrounded === true &&
      (task.parentSessionId === undefined || task.parentSessionId === runtime.sessionId) &&
      // For tasks on branches that have been rewinded, notifications will be discarded by the branch fence at the entrance and no reminder will be given.
      (task.branchGeneration ?? runtime.branchGeneration) === runtime.branchGeneration,
  );
}

function enqueueStallReminder(
  runtime: AgentRuntimeInternal,
  reminder: BackgroundSubagentStallReminder,
): void {
  runtime.logger?.info?.("Background subagent stall reminder sent", {
    agentId: reminder.agentId,
    event: "subagent.background.stall_reminder_sent",
    module: "core.runtime",
    noProgressForMs: reminder.noProgressForMs,
    nextReportInMs: reminder.nextReportInMs,
    ordinal: reminder.ordinal,
    runningTools: reminder.runningTools.map((tool) => tool.toolName),
  });
  runtime.enqueueBackgroundTaskNotification({
    originMeta: {
      backgroundSource: "subagent",
      // The title is given by the CLI, and the App displays it as the title of the background result wheel as it is; without subagentResult, the Agent card status is not changed.
      title: `${backgroundSubagentStallDescription(reminder.description)} — no progress for ${Math.max(1, Math.round(reminder.noProgressForMs / 60_000))} min`,
      workId: reminder.agentId,
      subagentStall: {
        noProgressForMs: Math.floor(reminder.noProgressForMs),
        lastProgressAt: reminder.lastProgressAt,
        ...(reminder.executionId ? { executionId: reminder.executionId } : {}),
      },
    },
    // taskId makes the reminder inherit this Agent's branchGeneration (fencing of late notifications).
    taskId: reminder.agentId,
    text: formatBackgroundSubagentStallNotification(reminder),
    traceContext: runtime.rootTraceContext,
  });
}
