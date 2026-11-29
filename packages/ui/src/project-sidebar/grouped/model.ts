import type {
  GroupNode,
  MoveGroupNode,
  ProjectTask,
  TaskGroupStructure,
} from "@/project-sidebar/contract.js";
import { groupTaskRef, projectGroupedNodes } from "@/project-sidebar/grouped-view.js";
import type {
  PixCodeGroupedTaskView,
  PixCodeGroupedTaskViewNode,
} from "@/project-sidebar/grouped/types.js";
import { taskKey } from "@/project-sidebar/grouped/ids.js";

/** The old component only consumes the display tree; task facts and organizational structure still come from the current unique owner. */
export function buildGroupedTaskView(
  tasks: ProjectTask[],
  structure: TaskGroupStructure,
): PixCodeGroupedTaskView {
  const nodes: PixCodeGroupedTaskViewNode[] = [];
  const groups = new Map<string, Extract<PixCodeGroupedTaskViewNode, { type: "group" }>>();
  for (const row of projectGroupedNodes(tasks, structure, new Set())) {
    if (row.type === "group") {
      const node = { type: "group" as const, group: row.group, tasks: [] as ProjectTask[] };
      groups.set(row.group.id, node);
      nodes.push(node);
    } else if (row.type === "task") {
      if (row.groupId) groups.get(row.groupId)?.tasks.push(row.task);
      else nodes.push({ type: "task", task: row.task });
    }
  }
  return { nodes };
}

function locate(view: PixCodeGroupedTaskView, source: GroupNode) {
  for (const [index, node] of view.nodes.entries()) {
    if (source.type === "group" && node.type === "group" && node.group.id === source.groupId)
      return { groupId: null, index, siblings: view.nodes };
    if (source.type !== "task") continue;
    if (node.type === "task" && taskKey(node.task) === taskKey(source.task))
      return { groupId: null, index, siblings: view.nodes };
    if (node.type === "group") {
      const taskIndex = node.tasks.findIndex((task) => taskKey(task) === taskKey(source.task));
      if (taskIndex >= 0)
        return {
          groupId: node.group.id,
          index: taskIndex,
          siblings: node.tasks.map((task) => ({ type: "task" as const, task })),
        };
    }
  }
  return null;
}
const ref = (node: PixCodeGroupedTaskViewNode): GroupNode =>
  node.type === "group"
    ? { type: "group", groupId: node.group.id }
    : { type: "task", task: groupTaskRef(node.task) };

/** The old version of applyOrder for the entire table will overwrite invisible members; only the dragged node and adjacent anchor points will be submitted when interaction is restored. */
export function groupedMoveCommand(
  origin: PixCodeGroupedTaskView,
  preview: PixCodeGroupedTaskView,
  source: GroupNode,
): MoveGroupNode | null {
  const before = locate(origin, source),
    after = locate(preview, source);
  if (!before || !after || (before.groupId === after.groupId && before.index === after.index))
    return null;
  const next = after.siblings[after.index + 1],
    previous = after.siblings[after.index - 1];
  return {
    node: source,
    sourceGroupId: before.groupId,
    groupId: after.groupId,
    ...(next
      ? { anchor: { node: ref(next), side: "before" as const } }
      : previous
        ? { anchor: { node: ref(previous), side: "after" as const } }
        : {}),
  };
}
