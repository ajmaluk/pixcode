/**
 * task-row-hover Standard call example:agent If you write code by imitation, what should be imitated here is the one that should be imitated.
 */
import type { PixCodeTaskMeta } from "@pixcode/shared";
import type { TaskRowIdentityHoverCardProps } from "./contract.js";

export function exampleTaskRowHoverProps(
  task: PixCodeTaskMeta,
  rowElement: TaskRowIdentityHoverCardProps["children"],
): TaskRowIdentityHoverCardProps {
  return {
    task,
    workspaceLabel:
      task.workspacePath
        .split(/[\\/]+/)
        .filter(Boolean)
        .at(-1) ?? task.workspacePath,
    children: rowElement,
  };
}
