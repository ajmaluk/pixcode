/**
 * PixCode Session Store Navigation Slice - Task forward/backward history management
 *
 * Split from pixcodeSessionStore.ts and encapsulate all initial states and actions related to task navigation.
 * Return an object that can be directly expanded to the store via createNavigationSlice(set, get).
 */
import { Emitter } from "@pixcode/rpc";
import {
  createTaskNavigationHistory,
  goBack as navGoBack,
  goForward as navGoForward,
  pushAutomationsNavEntry,
  pushPluginStoreNavEntry,
  removeTaskFromHistory,
  type AutomationsNavigationTab,
  type WorkspaceNavEntry,
  type TaskNavEntry,
} from "@/lib/taskNavigationHistory.js";
import type { PixCodeSessionStoreState } from "./pixcodeSessionStoreTypes.js";

type SetFn = (
  partial:
    | PixCodeSessionStoreState
    | Partial<PixCodeSessionStoreState>
    | ((
        state: PixCodeSessionStoreState,
      ) => PixCodeSessionStoreState | Partial<PixCodeSessionStoreState>),
) => void;
type GetFn = () => PixCodeSessionStoreState;

// View facts are only published by full navigation submission; tab activation and history cursor movement may expose caching tasks and cannot replace submission.
const taskNavigationCommitted = new Emitter<TaskNavEntry>();
export const onTaskNavigationCommitted = taskNavigationCommitted.event;
export function notifyTaskNavigationCommitted(target: Omit<TaskNavEntry, "kind">): void {
  taskNavigationCommitted.fire({ kind: "task", ...target });
}

/** Deep component requests jump to the target of a task (spec 0.13). */
export interface TaskNavigationRequest {
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * Jump to the **Request** channel, as opposed to the "Submitted" channel above: this one is inbound.
 *
 * Deep display components such as "From Session
 * With multiple layers such as V4ChatPane, passing callbacks layer by layer will tie the display component to the shell structure. I only express my intention here, by
 * useWorkspaceTaskNavigation (the only holder of handleSelectTask) subscribes and executes -
 * It has the same shape as "External Request → Existing Navigation Owner" with the App Control Tool's OpenSession.
 * The navigation owner is still unique and no second navigation path is added.
 */
const taskNavigationRequested = new Emitter<TaskNavigationRequest>();
export const onTaskNavigationRequested = taskNavigationRequested.event;
export function requestTaskNavigation(target: TaskNavigationRequest): void {
  taskNavigationRequested.fire(target);
}

/**
 * Create navigation slices for store creator to expand and use:
 * `...createNavigationSlice(set, get)`
 */
export function createNavigationSlice(set: SetFn, get: GetFn) {
  return {
    taskNavHistory: createTaskNavigationHistory(),

    taskNavPushAutomations: (
      workspacePath: string,
      workspaceIdentity?: string,
      automationId?: string,
      automationTab?: AutomationsNavigationTab,
    ) => {
      set((state) => ({
        taskNavHistory: pushAutomationsNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
          automationId,
          automationTab,
        ),
      }));
    },

    taskNavPushPluginStore: (workspacePath: string, workspaceIdentity?: string) => {
      set((state) => ({
        taskNavHistory: pushPluginStoreNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
        ),
      }));
    },

    taskNavGoBack: (): WorkspaceNavEntry | null => {
      const state = get();
      const result = navGoBack(state.taskNavHistory);
      if (!result) {
        return null;
      }

      set({ taskNavHistory: result.history });
      return result.entry;
    },

    taskNavGoForward: (): WorkspaceNavEntry | null => {
      const state = get();
      const result = navGoForward(state.taskNavHistory);
      if (!result) {
        return null;
      }

      set({ taskNavHistory: result.history });
      return result.entry;
    },

    removeTaskFromNavHistory: (taskId: string) => {
      set((state) => ({
        taskNavHistory: removeTaskFromHistory(state.taskNavHistory, taskId),
      }));
    },
  };
}
