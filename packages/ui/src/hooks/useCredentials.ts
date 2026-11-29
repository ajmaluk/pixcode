/**
 * useCredentials - Credential service hooks
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";

export function useCredentialStoreRecovery(enabled: boolean) {
  const { credentialService } = useServices();
  const [state, setState] = useState<
    | null
    | { status: "corrupt"; fingerprint: string }
    | { status: "recovered"; backupPath: string }
    | { status: "changed" }
  >(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const running = useRef(false);
  useEffect(() => {
    const current = ++generation.current;
    if (!enabled) {
      setState(null);
      return;
    }
    void credentialService
      .inspectStore()
      .then((result) => {
        if (generation.current === current && result?.status === "corrupt") setState(result);
      })
      .catch((error) => {
        // Permissions, network, and old Host do not support this capability. This does not mean that the container is damaged and cannot provide a clearing entry.
        if (generation.current === current)
          logger.warn("[credential-recovery] inspect failed", error);
      });
    return () => {
      generation.current += 1;
    };
  }, [credentialService, enabled]);
  const recover = useCallback(async () => {
    if (!enabled || state?.status !== "corrupt" || running.current) return;
    const current = generation.current;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await credentialService.recoverStore(state.fingerprint);
      if (generation.current === current) setState(result);
    } catch (error) {
      if (generation.current === current) {
        logger.error("[credential-recovery] recovery failed", error);
        setFailed(true);
      }
    } finally {
      running.current = false;
      if (generation.current === current) setBusy(false);
    }
  }, [credentialService, enabled, state]);
  return { state, busy, failed, recover };
}

/**Basic hook for credential management */
export function useCredentials() {
  const { credentialService } = useServices();

  const load = useCallback((key: string) => credentialService.load(key), [credentialService]);
  const save = useCallback(
    (key: string, value: string) => credentialService.save(key, value),
    [credentialService],
  );
  const del = useCallback((key: string) => credentialService.delete(key), [credentialService]);

  return { load, save, delete: del };
}

/** active provider access_token dedicated convenient hook */
export function useAuthToken() {
  const { credentialService, oauthService } = useServices();

  const getToken = useCallback(async () => {
    const activeProvider = await oauthService.getActiveProvider();
    if (!activeProvider) {
      return null;
    }

    const namespacedToken = await credentialService.load(`oauth:${activeProvider}:access_token`);
    if (namespacedToken) {
      return namespacedToken;
    }

    return null;
  }, [credentialService, oauthService]);
  const setToken = useCallback(
    async (token: string) => {
      const activeProvider = await oauthService.getActiveProvider();
      if (!activeProvider) {
        throw new Error("No active provider; cannot write the auth token");
      }
      await credentialService.save(`oauth:${activeProvider}:access_token`, token);
    },
    [credentialService, oauthService],
  );
  const clearToken = useCallback(async () => {
    const activeProvider = await oauthService.getActiveProvider();
    if (!activeProvider) {
      return;
    }
    await credentialService.delete(`oauth:${activeProvider}:access_token`);
  }, [credentialService, oauthService]);

  return { getToken, setToken, clearToken };
}
