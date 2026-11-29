import type { IProjectService, ProjectTask, ProjectTree } from "#src/project/contract.js";
import type { ProjectDisplayOrderKey } from "#src/window-controller/windowController.js";
import type {
  PendingInteractionSummary,
  WindowHostControllerTaskRow,
} from "@pixcode/shared/pixcode-protocol-v4";

/**
 * Real-time pending interactive overlay of mobile project tree.
 *
 * 3.16 The mobile phone reads the task list via RPC `project.readTree`; readTree only reads SQLite and cannot get sessions-index.
 * Because of the real-time interaction in the mobile phone list, "pending" cannot be displayed. Here is the project service of mobile phone attachment,
 * Add each task with the WindowHostController projection line (same origin as the desktop sidebar activity):
 * - `pendingInteractions`: { permissionCount, userInputCount } (RN contract format)
 * - `pendingInteraction`: `{ kind }` lightweight tag (KMP’s existing ProjectTreeTask only determines whether the field exists);
 *   The projection line only has counts and no interaction IDs, so interactionIds are not issued and do not carry sensitive content such as questions/commands.
 * `state:projects` is broadcast once when the interaction is increased or decreased, and the existing "reread after receiving" link of the mobile phone is reused.
 *
 * Project order (2026-11-12): The manual order of the desktop sidebar only exists in the renderer's sidebar preference (do not write Host/Remote
 * `projects.position`, see docs/superpowers/specs/2026-09-09-virtual-project-design.md §3.4.1),
 * Mobile phones can only be arranged by position, and the order of the two ends will not match after dragging. The desktop renderer reports the actual display order via window-controller.
 * Here, add the top-level `projectOrder` (a unified list of local and remote Hosts, with the top area first) on the mobile phone's readTree.
 * `state:projects` is also broadcast when the order changes. Old apps do not recognize this field and the behavior remains unchanged.
 */
/** Online extension of mobile readTree: the actual order of items displayed in the desktop sidebar; omitted when the desktop is not reported. */
export type WebRemoteProjectTree = ProjectTree & { projectOrder?: ProjectDisplayOrderKey[] };

/** The data reported by the renderer only retains legal and deduplicated keys; the upper limit prevents abnormal calls from inflating the response of each readTree. */
const MAX_PROJECT_ORDER = 5000;
export function normalizeProjectDisplayOrder(input: unknown): ProjectDisplayOrderKey[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const order: ProjectDisplayOrderKey[] = [];
  for (const item of input) {
    if (order.length >= MAX_PROJECT_ORDER) break;
    const { hostId, projectId } = (item ?? {}) as Partial<ProjectDisplayOrderKey>;
    if (typeof hostId !== "string" || typeof projectId !== "string" || !hostId || !projectId)
      continue;
    const key = JSON.stringify([hostId, projectId]);
    if (seen.has(key)) continue;
    seen.add(key);
    order.push({ hostId, projectId });
  }
  return order;
}

function sameProjectOrder(
  left: readonly ProjectDisplayOrderKey[] | undefined,
  right: readonly ProjectDisplayOrderKey[],
): boolean {
  return (
    left?.length === right.length &&
    left.every(
      (key, index) =>
        key.hostId === right[index]!.hostId && key.projectId === right[index]!.projectId,
    )
  );
}

export type WebRemoteProjectTask = Omit<ProjectTask, "pendingInteraction"> & {
  pendingInteractions?: PendingInteractionSummary;
  pendingInteraction?: ProjectTask["pendingInteraction"] | { kind: "permission" | "userInput" };
};

type TaskRows = () => readonly WindowHostControllerTaskRow[];

function taskKey(task: { workspacePath: string; workspaceIdentity?: string; taskId: string }) {
  return `${task.workspaceIdentity?.trim() || task.workspacePath}\0${task.taskId}`;
}

/** The pending interaction count of a row; if there is none or all 0, undefined is returned (the mobile phone does not display "pending"). */
export function summarizeTaskRowPendingInteractions(
  row: Pick<WindowHostControllerTaskRow, "activity">,
): PendingInteractionSummary | undefined {
  const summary = row.activity?.pendingInteractions;
  if (!summary || summary.permissionCount + summary.userInputCount <= 0) return undefined;
  return { permissionCount: summary.permissionCount, userInputCount: summary.userInputCount };
}

export function overlayProjectTreeTaskActivity(
  tree: ProjectTree,
  rows: readonly WindowHostControllerTaskRow[],
): ProjectTree {
  if (rows.length === 0 || tree.tasks.length === 0) return tree;
  const byKey = new Map(rows.map((row) => [taskKey(row.address), row]));
  return {
    ...tree,
    // Only online extension fields (RPC serialization as is) are not consumed on the desktop side, so they are narrowed back to ProjectTree here.
    tasks: tree.tasks.map((task): WebRemoteProjectTask => {
      const row = byKey.get(taskKey(task));
      const summary = row && summarizeTaskRowPendingInteractions(row);
      if (!row || !summary) return task;
      return {
        ...task,
        // Permission priority: consistent with the priority display of "Waiting for Authorization" in the sidebar of the desktop.
        pendingInteraction: task.pendingInteraction ?? {
          kind: summary.permissionCount > 0 ? "permission" : "userInput",
        },
        pendingInteractions: summary,
      };
    }) as ProjectTree["tasks"],
  };
}

/** Only contains tasks and counts of pending interactions; the same signature will not be broadcast repeatedly. */
export function buildPendingInteractionSignature(
  rows: readonly WindowHostControllerTaskRow[],
): string {
  return rows
    .flatMap((row) => {
      const summary = summarizeTaskRowPendingInteractions(row);
      return summary
        ? [`${taskKey(row.address)}\0${summary.permissionCount}\0${summary.userInputCount}`]
        : [];
    })
    .sort()
    .join("\n");
}

export function decorateProjectServiceWithTaskActivity(
  base: IProjectService,
  readRows: TaskRows,
  readProjectOrder: () => readonly ProjectDisplayOrderKey[] | undefined = () => undefined,
): IProjectService {
  return new Proxy(base, {
    get(target, property, receiver) {
      if (property === "readTree") {
        return async (params?: Parameters<IProjectService["readTree"]>[0]) => {
          const tree = overlayProjectTreeTaskActivity(await target.readTree(params), readRows());
          const projectOrder = readProjectOrder();
          // The readTree of each Host carries the same complete list: the mobile phone presses the Host to read separately and then merge them, and the offline entries must also be arranged in their original positions.
          return projectOrder
            ? ({ ...tree, projectOrder: [...projectOrder] } satisfies WebRemoteProjectTree)
            : tree;
        };
      }
      const value = Reflect.get(target, property, receiver) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * Start and stop interactive change monitoring according to the mobile attachment reference count: no projection subscription and no additional broadcast when there is no mobile phone connection.
 * The behavior of the desktop sidebar is exactly the same as before the change.
 */
export function createWebRemoteProjectTreeActivityBridge(options: {
  readRows: TaskRows;
  subscribeRows: (onChange: () => void) => { dispose(): void };
  notifyProjectChange: () => void;
}) {
  let retained = 0;
  let subscription: { dispose(): void } | null = null;
  let projectOrder: ProjectDisplayOrderKey[] | undefined;
  return {
    decorate: (base: IProjectService) =>
      decorateProjectServiceWithTaskActivity(base, options.readRows, () => projectOrder),
    /** The sidebar display order reported by the desktop renderer; the content remains unchanged and is not broadcast. When there is no mobile phone connection, it is only recorded but not broadcast. */
    setProjectOrder(input: unknown): void {
      const next = normalizeProjectDisplayOrder(input);
      if (sameProjectOrder(projectOrder, next)) return;
      projectOrder = next;
      if (retained > 0) options.notifyProjectChange();
    },
    retain(): { dispose(): void } {
      retained += 1;
      if (!subscription) {
        let last = buildPendingInteractionSignature(options.readRows());
        subscription = options.subscribeRows(() => {
          const next = buildPendingInteractionSignature(options.readRows());
          if (next === last) return;
          last = next;
          options.notifyProjectChange();
        });
      }
      let released = false;
      return {
        dispose() {
          if (released) return;
          released = true;
          retained -= 1;
          if (retained === 0) {
            subscription?.dispose();
            subscription = null;
          }
        },
      };
    },
  };
}
