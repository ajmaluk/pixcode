import { useEffect, useRef, useState } from "react";
import type { PixCodeProvider, PixCodeTaskMeta } from "@pixcode/shared";
import { usePixCodeTaskService } from "@/hooks/usePixCodeTaskService.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useTaskNativeSessionLogFile } from "@/hooks/useTaskNativeSessionLogFile.js";
import { useTaskSessionFilePath } from "@/hooks/useTaskSessionFilePath.js";
import { logger } from "@/logger.js";
import { resolveWorkspaceHeaderProvider } from "@/lib/workspaceHeaderProvider.js";
import {
  getTaskMeta as getStoredTaskMeta,
  selectWorkspacePixCodeState,
  usePixCodeSessionStore,
} from "@/store/pixcodeSessionStore.js";

interface UseWorkspaceActiveTaskStateParams {
  workspaceAbsPath: string;
  activeTaskId: string | null;
  workspaceRemoteSessionId?: string | null;
  workspaceIdentity?: string;
  selectedProvider: PixCodeProvider;
  intl: {
    formatMessage(descriptor: { id: string }): string;
  };
}

function areTaskMetaJsonFieldsEqual(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function areResolvedTaskMetasEqual(left: PixCodeTaskMeta | null, right: PixCodeTaskMeta | null) {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  return (
    left.taskId === right.taskId &&
    left.traceId === right.traceId &&
    left.title === right.title &&
    left.titleOverridden === right.titleOverridden &&
    left.workspacePath === right.workspacePath &&
    left.workspaceIdentity === right.workspaceIdentity &&
    left.createdAt === right.createdAt &&
    left.updatedAt === right.updatedAt &&
    left.mode === right.mode &&
    left.model === right.model &&
    left.thoughtLevel === right.thoughtLevel &&
    left.runtimeEpoch === right.runtimeEpoch &&
    left.provider === right.provider &&
    left.migrationSource === right.migrationSource &&
    left.forkedFromTaskId === right.forkedFromTaskId &&
    left.unreadAt === right.unreadAt &&
    left.status === right.status &&
    areTaskMetaJsonFieldsEqual(left.lastError, right.lastError) &&
    areTaskMetaJsonFieldsEqual(left.repairState, right.repairState) &&
    areTaskMetaJsonFieldsEqual(left.changeSummary, right.changeSummary) &&
    areTaskMetaJsonFieldsEqual(left.target, right.target)
  );
}

/**
 * Task metadata is read-only. Host's tasks-index (unique data source): subscribe first and then read, and re-read when the task list or project changes.
 * The session header shares this reading logic with the cwd work interface (docs/git/worktree.md §3.7).
 */
export function useIndexedTaskMeta({
  workspacePath: workspaceAbsPath,
  workspaceIdentity,
  remoteSessionId: workspaceRemoteSessionId,
  taskId: activeTaskId,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  taskId: string | null;
}): PixCodeTaskMeta | null {
  const service = usePixCodeTaskService(
    workspaceAbsPath,
    workspaceRemoteSessionId,
    workspaceIdentity,
  );
  const { broadcastService } = useBaseWorkspaceServices();
  const version = usePixCodeSessionStore(
    (state) =>
      selectWorkspacePixCodeState(state, workspaceAbsPath, workspaceIdentity).taskListVersion,
  );
  const targetKey = JSON.stringify([
    workspaceIdentity?.trim() || workspaceAbsPath,
    activeTaskId,
    workspaceRemoteSessionId ?? null,
  ]);
  const [indexed, setIndexed] = useState<{
    service: typeof service;
    targetKey: string;
    meta: PixCodeTaskMeta | null;
  } | null>(null);
  useEffect(() => {
    if (!activeTaskId) return;
    let disposed = false;
    let serial = 0;
    const target = { workspacePath: workspaceAbsPath, workspaceIdentity, taskId: activeTaskId };
    const refresh = async () => {
      const request = ++serial;
      try {
        // Bugfix: After the old list retires, the readSession of the title fallback is reported earlier than the V4 cold recovery.
        // Session is not active. Titles are read-only for the Host index; text recovery no longer determines whether titles are available.
        const meta = await service.getTaskMeta(target);
        if (!disposed && request === serial) setIndexed({ service, targetKey, meta });
      } catch (error) {
        if (!disposed && request === serial)
          logger.warn("[active-task-meta] Failed to read Host task metadata", { ...target, error });
      }
    };
    // Subscribe first and then query to avoid missing renames/archives between reading and subscribing; late results for the same target cannot overwrite new results.
    const events = service.onDynamicWorkspaceEvent(target)((event) => {
      if (event.type === "workspace_task_list_changed") void refresh();
    });
    const projects = broadcastService.onMessage((event) => {
      if (event.channel === "state:projects") void refresh();
    });
    void refresh();
    return () => {
      disposed = true;
      events.dispose();
      projects.dispose();
    };
  }, [
    service,
    broadcastService,
    workspaceAbsPath,
    workspaceIdentity,
    activeTaskId,
    targetKey,
    version,
  ]);
  // The same ID can exist in different remote ends; the old target is rejected when rendering and cannot wait for the effect to clear the title.
  const indexedMeta =
    indexed?.service === service && indexed.targetKey === targetKey ? indexed.meta : null;
  return indexedMeta;
}

export function useStableResolvedActiveTaskMeta(taskMeta: PixCodeTaskMeta | null) {
  const stableTaskMetaRef = useRef<PixCodeTaskMeta | null>(null);
  const stableTaskMeta = stableTaskMetaRef.current;
  // When the stream chunk only updates the message stream, the active task meta may have the same fields but changed references after being resynthesized by the list/optimistic layer.
  // Header/Shell relies on memo props; old references of equivalent meta are reused here to avoid continuous streaming updates dragging the title bar to re-render.
  if (!areResolvedTaskMetasEqual(stableTaskMeta, taskMeta)) {
    stableTaskMetaRef.current = taskMeta;
  }
  return stableTaskMetaRef.current;
}

export function useWorkspaceActiveTaskState({
  workspaceAbsPath,
  activeTaskId,
  workspaceRemoteSessionId,
  workspaceIdentity,
  selectedProvider,
  intl,
}: UseWorkspaceActiveTaskStateParams) {
  const optimisticMeta = usePixCodeSessionStore((state) => {
    const workspace = selectWorkspacePixCodeState(state, workspaceAbsPath, workspaceIdentity);
    return activeTaskId ? (workspace.optimisticTaskListByTaskId[activeTaskId] ?? null) : null;
  });
  // getTaskMeta is the lightweight indexed row and deliberately omits the dynamic task change
  // summary. The list cache carries the aggregation computed by listTaskList, so use it as the
  // summary fallback instead of showing the whole workspace's dirty Git files in this task.
  const cachedTaskChangeSummary = usePixCodeSessionStore((state) => {
    if (!activeTaskId) return null;
    const workspace = selectWorkspacePixCodeState(state, workspaceAbsPath, workspaceIdentity);
    return getStoredTaskMeta(workspace, activeTaskId)?.changeSummary ?? null;
  });
  const indexedMeta = useIndexedTaskMeta({
    workspacePath: workspaceAbsPath,
    workspaceIdentity,
    remoteSessionId: workspaceRemoteSessionId,
    taskId: activeTaskId,
  });
  const activeTaskMeta = indexedMeta ?? optimisticMeta;
  const resolvedActiveTaskMeta = useStableResolvedActiveTaskMeta(activeTaskMeta);
  // M5② store ending: taskMessagesByTaskId has no writer (old ChatView/bot message playback is retired).
  // The live summary is empty, so prefer the persisted meta summary and the dynamic list-cache summary.
  const activeTaskChangeSummary =
    resolvedActiveTaskMeta?.changeSummary ?? cachedTaskChangeSummary ?? null;
  const activeTraceId = resolvedActiveTaskMeta?.traceId ?? null;
  const activeSessionId = resolvedActiveTaskMeta?.taskId ?? null;
  const activeTaskProvider = resolvedActiveTaskMeta?.provider ?? null;
  const workspaceHeaderProvider = resolveWorkspaceHeaderProvider(
    activeTaskProvider,
    selectedProvider,
  );
  // After switching tasks, the Host metadata is returned asynchronously; filling in the empty title with "New Task" will first flash the placeholder and then jump to the real title.
  // Keep the title empty while waiting, do not retain the title of the previous task, and do not add another title cache.
  const activeTaskTitle = resolvedActiveTaskMeta?.title?.trim()
    ? resolvedActiveTaskMeta.title
    : resolvedActiveTaskMeta?.forkedFromTaskId
      ? intl.formatMessage({ id: "taskList.forkedUntitled" })
      : "";
  const taskNativeSessionLogFile = useTaskNativeSessionLogFile(
    workspaceAbsPath,
    activeTaskId,
    activeTaskProvider,
    workspaceIdentity,
  );
  const taskSessionFile = useTaskSessionFilePath(workspaceAbsPath, activeTaskId, workspaceIdentity);

  return {
    activeTaskMeta,
    resolvedActiveTaskMeta,
    activeTraceId,
    activeSessionId,
    activeTaskProvider,
    workspaceHeaderProvider,
    activeTaskChangeSummary,
    activeTaskTitle,
    taskNativeSessionLogFile,
    taskSessionFile,
  };
}
