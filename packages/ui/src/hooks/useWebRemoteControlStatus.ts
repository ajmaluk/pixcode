import { useEffect, useRef, useState } from "react";
import type { WebRemoteControlStatus } from "@pixcode/shared";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { logger } from "@/logger.js";

function isSameWebRemoteControlStatus(
  left: WebRemoteControlStatus,
  right: WebRemoteControlStatus,
): boolean {
  return (
    left.status === right.status &&
    left.sessionId === right.sessionId &&
    left.windowControlSessionId === right.windowControlSessionId &&
    left.mobileConnected === right.mobileConnected &&
    left.mobileViewState?.activeWorkspaceKey === right.mobileViewState?.activeWorkspaceKey &&
    left.mobileViewState?.activeTaskId === right.mobileViewState?.activeTaskId &&
    left.mobileViewState?.updatedAt === right.mobileViewState?.updatedAt &&
    left.mobileTaskView?.taskId === right.mobileTaskView?.taskId &&
    left.mobileTaskView?.workspacePath === right.mobileTaskView?.workspacePath &&
    left.mobileTaskView?.workspaceIdentity === right.mobileTaskView?.workspaceIdentity &&
    left.mobileTaskView?.remoteSessionId === right.mobileTaskView?.remoteSessionId &&
    left.mobileDeviceInfo?.updatedAt === right.mobileDeviceInfo?.updatedAt &&
    left.mobileDeviceInfo?.userAgent === right.mobileDeviceInfo?.userAgent &&
    left.mobileDeviceInfo?.viewport?.width === right.mobileDeviceInfo?.viewport?.width &&
    left.mobileDeviceInfo?.viewport?.height === right.mobileDeviceInfo?.viewport?.height &&
    left.error === right.error &&
    left.failure?.reason === right.failure?.reason &&
    left.failure?.message === right.failure?.message
  );
}

export function useWebRemoteControlStatus({
  enabled = true,
  intervalMs = 1000,
}: {
  enabled?: boolean;
  intervalMs?: number;
} = {}): WebRemoteControlStatus {
  const platform = useOptionalPlatform();
  const [status, setStatus] = useState<WebRemoteControlStatus>({
    status: "idle",
  });
  const publishedStatusRef = useRef(status);

  useEffect(() => {
    let disposed = false;

    const applyStatus = (nextStatus: WebRemoteControlStatus) => {
      if (disposed || isSameWebRemoteControlStatus(publishedStatusRef.current, nextStatus)) {
        return;
      }
      // Although updaters with the same value do not trigger render, they will still stay in the React pending queue; idle polling will continue to accumulate.
      // Compare the last published value before enqueuing and advance it immediately to ensure that the same batch of events A→B→A is not mistakenly filtered by the old render value.
      publishedStatusRef.current = nextStatus;
      setStatus(nextStatus);
    };

    if (!enabled || !platform) {
      applyStatus({ status: "idle" });
      return;
    }

    const syncStatus = async () => {
      try {
        const nextStatus = await platform.getWebRemoteControlStatus();
        applyStatus(nextStatus);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Bugfix: The remote control connection status comes from main/relay, and the desktop UI must poll to sense the tasks opened on the mobile phone.
        // Polling failure is high-frequency diagnostic information, and only debug is used to avoid the growth of production logs with refresh frequency.
        logger.debug(
          "[useWebRemoteControlStatus] Failed to synchronize web remote control status",
          {
            error: message,
          },
        );
      }
    };

    void syncStatus();
    const disposeStatusChanged = platform.onWebRemoteControlStatusChanged?.((nextStatus) => {
      // Bugfix: If you only wait 1 second for polling after start/refresh, when the phone scans the code immediately, the main has not yet obtained the task snapshot synchronized by the renderer.
      // main is already the source of fact for the remote control session/transport status. Here, priority is given to consuming event push, and polling is only reserved for the old platform.
      applyStatus(nextStatus);
    });
    const intervalId = window.setInterval(() => {
      void syncStatus();
    }, intervalMs);

    return () => {
      disposed = true;
      disposeStatusChanged?.();
      window.clearInterval(intervalId);
    };
  }, [enabled, intervalMs, platform]);

  return status;
}
