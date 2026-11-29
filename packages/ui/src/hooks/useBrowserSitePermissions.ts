import { useCallback, useEffect, useRef, useState } from "react";
import type { EmbeddedBrowserSitePermissionsSnapshot } from "@pixcode/shared";
import { usePlatform } from "@/hooks/usePlatform.js";
import { logger } from "@/logger.js";

type WriteOperation =
  | { kind: "set"; permission: string; state: "allow" | "deny" | "ask" }
  | { kind: "reset" };
type WriteState =
  | { status: "idle" }
  | { status: "pending" | "failed" | "succeeded"; operation: WriteOperation };

/** The main site permissions store is the only source of authorization status; the hook only holds the progress of read projections and user operations. */
export function useBrowserSitePermissions(origin: string, enabled: boolean) {
  const platform = usePlatform();
  const [states, setStates] = useState<Record<string, "allow" | "deny"> | null>(null);
  const [error, setError] = useState(false);
  const [writeState, setWrite] = useState<WriteState>({ status: "idle" });
  const pendingWrite = useRef<WriteOperation | null>(null);
  const generation = useRef(0);
  const supported =
    !!platform.getEmbeddedBrowserSitePermissions &&
    !!platform.setEmbeddedBrowserSitePermission &&
    !!platform.resetEmbeddedBrowserSitePermission;

  useEffect(() => {
    setWrite({ status: "idle" });
    // Hiding a label does not cancel committed writes; only a target site/platform change or uninstall causes the old operation to lose UI ownership.
    return () => {
      pendingWrite.current = null;
    };
  }, [origin, platform]);

  const refresh = useCallback(async () => {
    if (!enabled || !platform.getEmbeddedBrowserSitePermissions) return;
    const current = ++generation.current;
    try {
      const snapshot: EmbeddedBrowserSitePermissionsSnapshot =
        await platform.getEmbeddedBrowserSitePermissions();
      if (current !== generation.current) return;
      setStates(snapshot[origin] ?? {});
      setError(false);
    } catch (cause) {
      if (current !== generation.current) return;
      setError(true);
      logger.warn("[browser-permissions] settings read failed", cause);
    }
  }, [enabled, origin, platform]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return () => {
      generation.current++;
    };
  }, [enabled, origin, platform, refresh]);

  async function run(operation: WriteOperation) {
    if (!enabled || !supported || pendingWrite.current) return;
    // The React state only accepts one click when it has not yet been rendered; this reference also identifies the operation to which the asynchronous completion belongs.
    pendingWrite.current = operation;
    setWrite({ status: "pending", operation });
    try {
      if (operation.kind === "reset") {
        await platform.resetEmbeddedBrowserSitePermission!({ origin });
      } else {
        await platform.setEmbeddedBrowserSitePermission!({
          origin,
          permission: operation.permission,
          state: operation.state,
        });
      }
    } catch (cause) {
      logger.warn("[browser-permissions] settings write failed", cause);
      if (pendingWrite.current === operation) {
        pendingWrite.current = null;
        setWrite({ status: "failed", operation });
      }
      return;
    }
    if (pendingWrite.current !== operation) return;
    // Write and reread failures are separate operations. A successful write cannot be recommitted due to a read failure.
    await refresh();
    if (pendingWrite.current !== operation) return;
    pendingWrite.current = null;
    setWrite({ status: "succeeded", operation });
  }

  return {
    states,
    error,
    refresh,
    supported,
    write: writeState,
    setPermission: (permission: string, setting: "ask" | "allow" | "block") =>
      run({ kind: "set", permission, state: setting === "block" ? "deny" : setting }),
    reset: () => run({ kind: "reset" }),
    retryWrite: async () => {
      if (writeState.status === "failed") await run(writeState.operation);
    },
  };
}
