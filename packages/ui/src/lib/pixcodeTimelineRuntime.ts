import type { PixCodeTimelineMeta } from "@pixcode/shared";
import type { TaskChatMessage } from "@/lib/taskChatMessageTypes.js";

const RUNNING_CONTEXT_COMPACTION_STATUSES = new Set(["started", "retrying"]);
const RUNNING_GOAL_VERIFICATION_STATUSES = new Set(["started"]);

export function isRunningGoalVerificationTimeline(
  timeline: PixCodeTimelineMeta | undefined,
): boolean {
  return (
    timeline?.type === "goal_verification" &&
    RUNNING_GOAL_VERIFICATION_STATUSES.has(timeline.status) &&
    // Reason for repair: In CI/snapshot recovery, status may still be started, but verification has been brought.
    // Inconsistent bars for passed/reason. The verification result is an authoritative signal that the verifier has ended,
    // You cannot continue to judge the session as running, otherwise the new `/goal` under the completed goal will be queued by mistake.
    timeline.verification === undefined
  );
}

export function isRunningPixCodeTimeline(timeline: PixCodeTimelineMeta | undefined): boolean {
  if (!timeline) {
    return false;
  }
  if (timeline.type === "context_compaction") {
    return RUNNING_CONTEXT_COMPACTION_STATUSES.has(timeline.status);
  }
  if (timeline.type === "goal_verification") {
    return isRunningGoalVerificationTimeline(timeline);
  }
  return false;
}

export function hasRunningPixCodeTimeline(messages: readonly TaskChatMessage[]): boolean {
  return messages.some((message) => isRunningPixCodeTimeline(message.syntheticTimeline));
}

export function hasRunningContextCompactionTimeline(messages: readonly TaskChatMessage[]): boolean {
  return messages.some((message) => {
    const timeline = message.syntheticTimeline;
    return (
      timeline?.type === "context_compaction" &&
      RUNNING_CONTEXT_COMPACTION_STATUSES.has(timeline.status)
    );
  });
}

export function hasRunningGoalVerificationTimeline(messages: readonly TaskChatMessage[]): boolean {
  return messages.some((message) => isRunningGoalVerificationTimeline(message.syntheticTimeline));
}

export function hasRunningGoalContinuationMessage(messages: readonly TaskChatMessage[]): boolean {
  // Bugfix: model-only input of goal normal continuation will not generate visible user bubbles, nor will goalIteration be advanced;
  // The UI will only leave the streaming assistant with streamGroupId. Queue "send immediately" interception must recognize this running state,
  // Otherwise, when the target meta-information is temporarily missing, the active goal will be preempted by mistake.
  return messages.some(
    (message) =>
      message.role === "assistant" &&
      message.streaming === true &&
      !message.syntheticTimeline &&
      !message.uiTimeline &&
      typeof message.streamGroupId === "string" &&
      message.streamGroupId.length > 0,
  );
}

export function hasRunningGoalRuntimeSignal(messages: readonly TaskChatMessage[]): boolean {
  return (
    hasRunningGoalVerificationTimeline(messages) || hasRunningGoalContinuationMessage(messages)
  );
}
