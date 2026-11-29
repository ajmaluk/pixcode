import { describe, expect, it } from "vitest";
import { SESSION_TASK_TYPES } from "@pixcode/contracts";
import { isTaskListSessionType } from "../src/pixcode-protocol-v4/task-list-session-membership.js";

describe("task-list session membership", () => {
  it("Only project the main task type into sessions-index", () => {
    expect(
      Object.fromEntries(
        SESSION_TASK_TYPES.map((taskType) => [taskType, isTaskListSessionType(taskType)]),
      ),
    ).toEqual({
      fork: true,
      interactive: true,
      nested_workflow_child: false,
      selection_side_chat: false,
      subagent_child: false,
      workflow_child: false,
      workflow_parent: true,
    });
  });

  it("Process the default taskType as legacy interactive", () => {
    expect(isTaskListSessionType(undefined)).toBe(true);
  });
});
