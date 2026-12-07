import {
  DesktopCommandIds,
  type UpdateCheckResultPayload,
  type UpdateStatePayload,
} from "@pixcode/shared";
import { useCallback, useEffect, useState } from "react";
import { usePlatform } from "@/hooks/usePlatform.js";
import {
  getUpdateMenuLabelId,
  getUpdateMenuLabelValues,
  shouldShowDesktopUpdateEntry,
} from "@/lib/desktopUpdateMenu.js";
import { logger } from "@/logger.js";

function getKnownStateVersion(payload: UpdateStatePayload): string | null {
  if (payload.kind === "update-available" || payload.kind === "update-downloaded") {
    return payload.version;
  }
  return payload.kind === "download-progress" ? (payload.version ?? null) : null;
}

function getKnownCheckResultVersion(payload: UpdateCheckResultPayload): string | null {
  switch (payload.kind) {
    case "up-to-date":
      return payload.currentVersion;
    case "available":
    case "downloading":
    case "already-downloading":
    case "ready":
      return payload.version;
    default:
      return null;
  }
}

export function useDesktopUpdateMenu(isDesktop: boolean) {
  const platform = usePlatform();
  const visible = isDesktop && shouldShowDesktopUpdateEntry();
  const [state, setState] = useState<UpdateStatePayload | null>(null);
  const [checkResult, setCheckResult] = useState<UpdateCheckResultPayload | null>(null);
  const [manualCheckPending, setManualCheckPending] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [lastKnownVersion, setLastKnownVersion] = useState<string | null>(null);
  const [checkRequestError, setCheckRequestError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let eventReceived = false;
    // main holds updated state; subscribe first to avoid a slower initial snapshot overwriting new state that has already been received.
    const dispose = platform.onUpdateStateChanged?.((payload) => {
      eventReceived = true;
      if (!active) return;
      setState(payload);
      const version = getKnownStateVersion(payload);
      if (version) setLastKnownVersion(version);
      // An idle snapshot ends any previous manual result. This is how a skipped update clears a
      // stale "available" result without waiting for another check.
      if (payload.kind === "idle") setCheckResult(null);
      // A check has settled once main leaves the checking state; the explicit result follows for
      // manual checks, but the button must not stay disabled if that event is delayed.
      if (payload.kind !== "checking") setManualCheckPending(false);
    });
    const disposeCheckResult = platform.onUpdateCheckResult?.((payload) => {
      if (!active) return;
      setCheckRequestError(null);
      setCheckResult(payload);
      const version = getKnownCheckResultVersion(payload);
      if (version) setLastKnownVersion(version);
      setManualCheckPending(false);
      setLastCheckedAt(Date.now());
    });
    void platform.getUpdateState?.().then(
      (payload) => {
        if (!active) return;
        if (!eventReceived) {
          setState(payload);
          const version = getKnownStateVersion(payload);
          if (version) setLastKnownVersion(version);
        }
      },
      (error) => logger.warn("[HelpMenu] Failed to synchronize automatic update status", { error }),
    );
    return () => {
      active = false;
      dispose?.();
      disposeCheckResult?.();
    };
  }, [platform, visible]);

  const checkForUpdates = useCallback(() => {
    if (!visible) return;
    setManualCheckPending(true);
    setCheckResult(null);
    setCheckRequestError(null);
    const fail = (error: unknown) => {
      setManualCheckPending(false);
      setCheckRequestError(error instanceof Error ? error.message : String(error));
      logger.warn("[SoftwareUpdate] Failed to request update check", { error });
    };
    try {
      void platform.executeDesktopCommand(DesktopCommandIds.CheckForUpdates).catch(fail);
    } catch (error) {
      fail(error);
    }
  }, [platform, visible]);

  return {
    visible,
    disabled: state?.enabled === false,
    state,
    checkResult,
    checkRequestError,
    checking: state?.kind === "checking" || manualCheckPending,
    lastCheckedAt,
    lastKnownVersion,
    labelId: getUpdateMenuLabelId(state),
    labelValues: getUpdateMenuLabelValues(state),
    checkForUpdates,
  };
}
