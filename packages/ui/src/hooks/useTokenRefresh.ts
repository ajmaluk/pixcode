/**
 * useTokenRefresh——Token refresh hook (resident layer)
 *
 * Mounted in Root or App component to ensure 401 refresh works at all times.
 * Listen to the global 401 event and call oauthService.refreshToken to refresh the token.
 */
import { useCallback } from "react";
import { logger } from "../logger.js";
import { useServices } from "./useServices.js";

export function useTokenRefresh() {
  const { oauthService } = useServices();

  /** Try to refresh the token, return false if failed */
  const tryRefresh = useCallback(async (): Promise<boolean> => {
    try {
      await oauthService.refreshToken();
      logger.info("[useTokenRefresh] token refreshed successfully");
      return true;
    } catch (err) {
      logger.error("[useTokenRefresh] token refresh failed:", err);
      return false;
    }
  }, [oauthService]);

  /** Clear all provider credentials */
  const clearCredentials = useCallback(async () => {
    await oauthService.logoutAll();
  }, [oauthService]);

  return { tryRefresh, clearCredentials };
}
