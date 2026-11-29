import { useEffect, useLayoutEffect, useRef } from "react";
import type {
  WebRemoteControlMobileTaskView,
  WebRemoteControlTaskViewSwitcher,
} from "@/web-remote-control/contract.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { logger } from "@/logger.js";

/** The actual chat surface is reused for wide and narrow screens; the navigation position and current view are reported separately, and the second navigation state is not saved. */
export function WebRemoteControlTaskViewReporter({
  enabled,
  activeTaskId,
  workspacePath,
  workspaceIdentity,
  switcher,
}: {
  enabled: boolean;
  activeTaskId: string | null;
  workspacePath: string;
  workspaceIdentity?: string;
  switcher?: WebRemoteControlTaskViewSwitcher;
}) {
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const navigationCommitted = usePixCodeSessionStore((state) => {
    const route = state.taskNavHistory.entries[state.taskNavHistory.cursor];
    return (
      route?.kind === "task" &&
      route.taskId === activeTaskId &&
      (route.workspaceIdentity?.trim() || route.workspacePath) === workspaceKey &&
      state.getWorkspaceState(workspacePath, workspaceIdentity).activeTaskId === activeTaskId
    );
  });
  const viewing = enabled && navigationCommitted && activeTaskId !== null;
  const viewKey = viewing ? JSON.stringify([workspaceKey, activeTaskId]) : null;
  const updateNavigation = switcher?.updateMobileViewState;
  const updateView = switcher?.updateMobileTaskView;
  const hasViewReporter = Boolean(updateView);
  const committed = useRef<{
    view: WebRemoteControlMobileTaskView | null;
    updateView: WebRemoteControlTaskViewSwitcher["updateMobileTaskView"];
  }>({ view: null, updateView: undefined });
  useLayoutEffect(() => {
    // Only the submitted display address is published; writing ref in render will cause the events of the old page to read the new target that has not yet been submitted in advance.
    committed.current = {
      view: viewing
        ? {
            workspacePath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
            taskId: activeTaskId,
          }
        : null,
      updateView,
    };
  });

  useEffect(() => {
    if (!updateNavigation) return;
    // Bug root cause: The draft promotion report was originally only installed in the narrow screen Shell, and the old task navigation position will always be retained in the wide screen.
    void updateNavigation(workspaceKey, activeTaskId ?? undefined).catch((error: unknown) => {
      logger.warn("[WebRemoteControlTaskViewReporter] Failed to synchronize navigation position", {
        workspaceKey,
        activeTaskId,
        error,
      });
    });
  }, [activeTaskId, workspaceKey, updateNavigation]);

  useEffect(() => {
    const initialReporter = committed.current.updateView;
    if (!initialReporter) return;
    let lastReported: string | null | undefined;
    const publish = (view: WebRemoteControlMobileTaskView | null) => {
      const key = view
        ? JSON.stringify([view.workspaceIdentity?.trim() || view.workspacePath, view.taskId])
        : null;
      if (lastReported === key) return;
      lastReported = key;
      void (committed.current.updateView ?? initialReporter)(view).catch((error: unknown) => {
        if (lastReported === key) lastReported = undefined;
        logger.warn("[WebRemoteControlTaskViewReporter] Failed to view status synchronously", {
          view,
          error,
        });
      });
    };
    const sync = () =>
      publish(document.visibilityState === "visible" ? committed.current.view : null);
    const hide = () => publish(null);
    // Bug root cause: Mounting and activeTaskId do not mean that the user can see the chat; Home, overlay and background must explicitly cancel viewing.
    sync();
    document.addEventListener("visibilitychange", sync);
    // freeze/resume is not necessarily accompanied by visibilitychange; resume rereads actual visible addresses and does not replay old reports.
    document.addEventListener("freeze", hide);
    document.addEventListener("resume", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("freeze", hide);
      document.removeEventListener("resume", sync);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", sync);
      hide();
    };
    // The callback reference change is not a one-time view; it only allows the actual display target and capability changes to rebuild the subscription to avoid erasing manual unreads.
  }, [viewKey, hasViewReporter]);
  return null;
}
