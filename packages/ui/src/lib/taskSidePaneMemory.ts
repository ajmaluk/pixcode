import type { GitChangeSourceId } from "@pixcode/shared";
import type { SidePaneFullViewState } from "@/side-pane-full-view/contract.js";
import {
  normalizeWorkspaceSidePaneState,
  type WorkspaceSidePaneState,
} from "@/lib/workspaceSidePane.js";

export interface TaskSidePaneMemoryState {
  sidePaneState: WorkspaceSidePaneState | null;
  isSidePaneCollapsed: boolean;
  /** Conversation-level expand/collapse preferences; tabs themselves are still reused by workspace. */
  sidePaneCollapsedByOwner: Record<string, boolean>;
  /** Dialog-level full view state (docs/ui/side-pane-full-view.md); the default indicates normal view. */
  sidePaneFullViewByOwner: Record<string, SidePaneFullViewState>;
  /** Automatically open the consumed record when the tool is called; it will not be uninstalled and cleared along with the message line. */
  pluginUiAutoOpenKeys: ReadonlySet<string>;
  activeGitSourceId: GitChangeSourceId;
  browserUrls: Record<string, string>;
  /** @deprecated The URL of the old single-browser tab, reserved for reading historical memory state. */
  browserUrl: string | null;
}

const DEFAULT_TASK_SIDE_PANE_MEMORY_STATE: TaskSidePaneMemoryState = {
  sidePaneState: null,
  isSidePaneCollapsed: true,
  sidePaneCollapsedByOwner: {},
  sidePaneFullViewByOwner: {},
  pluginUiAutoOpenKeys: new Set(),
  activeGitSourceId: "unstaged",
  browserUrls: {},
  browserUrl: null,
};

export const TASK_SIDE_PANE_MEMORY_MAX_ENTRIES = 50;

const DRAFT_SIDE_PANE_OWNER_KEY = "__draft__";

const taskSidePaneMemory = new Map<string, TaskSidePaneMemoryState>();

function touchTaskSidePaneMemoryEntry(
  key: string,
  state: TaskSidePaneMemoryState,
): TaskSidePaneMemoryState {
  taskSidePaneMemory.delete(key);
  taskSidePaneMemory.set(key, state);
  return state;
}

function pruneTaskSidePaneMemory(): void {
  while (taskSidePaneMemory.size > TASK_SIDE_PANE_MEMORY_MAX_ENTRIES) {
    const oldestKey = taskSidePaneMemory.keys().next().value;
    if (!oldestKey) {
      return;
    }

    taskSidePaneMemory.delete(oldestKey);
  }
}

export function buildTaskSidePaneMemoryKey({
  workspacePath,
  workspaceIdentity,
  taskId,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string | null;
}): string | null {
  // The semantics of side pane is "the auxiliary workspace on the right side of the current workspace".
  // Not the task's own private context. After spelling taskId into key before,
  // Switching tasks in the same workspace will hit a new side pane memory.
  // As a result, the browser/git/code viewer that the user is looking at seems to be "cleared smoothly when switching tasks".
  // Here we change it back to isolation only by workspace identity, so that tasks in the same workspace share the same side pane state.
  void taskId;
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  return workspaceKey.trim() ? workspaceKey : null;
}

export function readTaskSidePaneMemoryState(key: string | null): TaskSidePaneMemoryState {
  if (!key) {
    return DEFAULT_TASK_SIDE_PANE_MEMORY_STATE;
  }

  const state = taskSidePaneMemory.get(key);
  if (!state) {
    return DEFAULT_TASK_SIDE_PANE_MEMORY_STATE;
  }

  const normalizedState = {
    ...DEFAULT_TASK_SIDE_PANE_MEMORY_STATE,
    ...state,
    sidePaneState: normalizeWorkspaceSidePaneState(state.sidePaneState),
    sidePaneCollapsedByOwner: {
      ...DEFAULT_TASK_SIDE_PANE_MEMORY_STATE.sidePaneCollapsedByOwner,
      ...state.sidePaneCollapsedByOwner,
    },
    sidePaneFullViewByOwner: { ...state.sidePaneFullViewByOwner },
  };
  return touchTaskSidePaneMemoryEntry(key, normalizedState);
}

export function saveTaskSidePaneMemoryState(
  key: string | null,
  patch: Partial<TaskSidePaneMemoryState>,
): void {
  if (!key) {
    return;
  }

  // Side pane memory is the renderer module-level cache, which is an old key when switching a large number of workspaces for a long time.
  // If it is never eliminated, it will continue to hold the status of tabs, browser URL, diff patch, etc. Simple LRU upper limit is used here
  // Keep the recently accessed workspace status to avoid unbounded growth of Map during long-running operations.
  const nextState = {
    ...DEFAULT_TASK_SIDE_PANE_MEMORY_STATE,
    ...taskSidePaneMemory.get(key),
    ...patch,
    sidePaneCollapsedByOwner: {
      ...DEFAULT_TASK_SIDE_PANE_MEMORY_STATE.sidePaneCollapsedByOwner,
      ...taskSidePaneMemory.get(key)?.sidePaneCollapsedByOwner,
      ...patch.sidePaneCollapsedByOwner,
    },
    // The complete view record is replaced entirely by a dedicated write port, and the ordinary patch only retains the existing record to prevent old snapshots from overwriting the new state.
    sidePaneFullViewByOwner:
      patch.sidePaneFullViewByOwner ?? taskSidePaneMemory.get(key)?.sidePaneFullViewByOwner ?? {},
  };
  nextState.sidePaneState = normalizeWorkspaceSidePaneState(nextState.sidePaneState);
  touchTaskSidePaneMemoryEntry(key, nextState);
  pruneTaskSidePaneMemory();
}

export function getSidePaneCollapsedPreference(
  state: TaskSidePaneMemoryState,
  ownerTaskId: string | null | undefined,
): boolean | undefined {
  return state.sidePaneCollapsedByOwner[ownerTaskId ?? DRAFT_SIDE_PANE_OWNER_KEY];
}

export function saveTaskSidePaneCollapsedPreference(
  key: string | null,
  ownerTaskId: string | null | undefined,
  isSidePaneCollapsed: boolean,
): void {
  if (!key) return;

  const state = readTaskSidePaneMemoryState(key);
  const ownerKey = ownerTaskId ?? DRAFT_SIDE_PANE_OWNER_KEY;
  saveTaskSidePaneMemoryState(key, {
    isSidePaneCollapsed,
    sidePaneCollapsedByOwner: {
      ...state.sidePaneCollapsedByOwner,
      [ownerKey]: isSidePaneCollapsed,
    },
  });
}

/** Reading during rendering: does not touch the LRU order, ensuring render has no side effects. */
export function peekTaskSidePaneFullView(
  key: string | null,
  ownerTaskId: string | null | undefined,
): SidePaneFullViewState | null {
  if (!key) return null;
  return (
    taskSidePaneMemory.get(key)?.sidePaneFullViewByOwner[
      ownerTaskId ?? DRAFT_SIDE_PANE_OWNER_KEY
    ] ?? null
  );
}

export function saveTaskSidePaneFullView(
  key: string | null,
  ownerTaskId: string | null | undefined,
  value: SidePaneFullViewState | null,
): void {
  if (!key) return;
  const ownerKey = ownerTaskId ?? DRAFT_SIDE_PANE_OWNER_KEY;
  const next = { ...taskSidePaneMemory.get(key)?.sidePaneFullViewByOwner };
  if (value) {
    next[ownerKey] = value;
  } else {
    delete next[ownerKey];
  }
  saveTaskSidePaneMemoryState(key, { sidePaneFullViewByOwner: next });
}

/**
 * When a new task is created from a draft, the complete view record of the draft (full view/floating window form, snap position) is given to the new task.
 * The record is saved by owner. If it is not moved, it will not be found once the owner is changed. The interface will return to three columns, like "jumping back to the main conversation flow as soon as it is sent."
 */
export function adoptDraftTaskSidePaneFullView(key: string | null, sessionId: string): void {
  const draft = peekTaskSidePaneFullView(key, null);
  if (!draft) return;
  saveTaskSidePaneFullView(key, sessionId, draft);
  saveTaskSidePaneFullView(key, null, null);
}

export function clearTaskSidePaneMemoryStateForTest(): void {
  taskSidePaneMemory.clear();
}

export function claimPluginUiSidePaneAutoOpen(
  workspaceKey: string | null,
  requestKey: string,
): boolean {
  if (!workspaceKey) return false;
  const state = readTaskSidePaneMemoryState(workspaceKey);
  if (state.pluginUiAutoOpenKeys.has(requestKey)) return false;
  // Root cause: Inline useRef lost after session switch/virtual uninstall, old fullscreen result overwrites saved collapsed state.
  // Shares the same memory owner as the sidebar preference; synchronous consumption also ensures that multiple anchors of the same call are only triggered once.
  saveTaskSidePaneMemoryState(workspaceKey, {
    pluginUiAutoOpenKeys: new Set([...state.pluginUiAutoOpenKeys, requestKey]),
  });
  return true;
}
