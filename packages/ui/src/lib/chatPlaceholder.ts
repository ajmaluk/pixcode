import type { PixCodeTaskRuntimeStatus } from "@pixcode/shared";

type ChatPlaceholderMessageKey =
  | "chat.placeholder.newTask"
  | "chat.placeholder.newTaskMobile"
  | "chat.placeholder.followUpAsk"
  | "chat.placeholder.followUpQueue";

export function resolveChatPlaceholderKey(options: {
  hasHistoryMessages: boolean;
  isTaskProcessing: boolean;
  compactNewTask?: boolean;
}): ChatPlaceholderMessageKey {
  const { compactNewTask = false, hasHistoryMessages, isTaskProcessing } = options;

  // When the first batch has been submitted but the message projection has not yet arrived, it is still in the processing state, and the new task prompt cannot be flashed back due to empty history.
  if (isTaskProcessing) return "chat.placeholder.followUpQueue";
  if (!hasHistoryMessages) {
    return compactNewTask ? "chat.placeholder.newTaskMobile" : "chat.placeholder.newTask";
  }

  return "chat.placeholder.followUpAsk";
}

export function shouldDeferChatPlaceholder(options: {
  hasBoundTask: boolean;
  taskStatus: PixCodeTaskRuntimeStatus;
}): boolean {
  const { hasBoundTask, taskStatus } = options;

  // Bugfix: When switching historical tasks, it will first go through creating/restoring, and then complete the message and running status.
  // If you continue to render the placeholder during this transition period, there will be a flicker of "Question -> New Task -> Questioning".
  // Here, the placeholder is hidden before the task enters the interactive state, and then displayed after the runtime is ready.
  return hasBoundTask && (taskStatus === "creating" || taskStatus === "restoring");
}
