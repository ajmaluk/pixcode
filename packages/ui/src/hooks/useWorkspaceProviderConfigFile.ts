import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PixCodeProvider } from "@pixcode/shared";
import { logger } from "@/logger.js";
import { shouldEnableWorkspaceRpc } from "@/lib/workspaceRpcAvailability.js";
import { usePixCodeTaskService } from "@/hooks/usePixCodeTaskService.js";
import { useRemoteWorkspaceSessionStore } from "@/store/remoteWorkspaceSessionStore.js";
import { useResolvedRemoteWorkspaceSessionId } from "@/hooks/useResolvedRemoteWorkspaceSessionId.js";
import type { IPixCodeTaskService } from "@pixcode/services";

interface WorkspaceProviderConfigFileState {
  path: string | null;
  exists: boolean;
  loading: boolean;
  error: string | null;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || String(error);
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.length > 0) {
      return message;
    }
  }

  return String(error);
}

const INITIAL_STATE: WorkspaceProviderConfigFileState = {
  path: null,
  exists: false,
  loading: true,
  error: null,
};

type WorkspaceProviderConfigServiceScope = "workspace" | "base";

export function resolveWorkspaceProviderConfigPixCodeService(params: {
  configuredServiceScope: WorkspaceProviderConfigServiceScope;
  workspacePixCodeService: IPixCodeTaskService;
  basePixCodeService: IPixCodeTaskService | null;
  remoteSessionId: string | null;
}): IPixCodeTaskService | null {
  if (params.configuredServiceScope === "workspace") {
    return params.workspacePixCodeService;
  }

  if (params.basePixCodeService) {
    return params.basePixCodeService;
  }

  // Bugfix: If you accidentally fall back to workspacePixCodeService in remote workspace,
  // "Go to configuration" will read the remote absolute path (such as /root/...), and the machine cannot be opened correctly.
  // Here, basePixCodeService is strictly required in the remote session, wait before it is ready, and no longer risk error fallback.
  if (params.remoteSessionId) {
    return null;
  }

  return params.workspacePixCodeService;
}

/**
 * Read the main configuration file path of the current workspace + provider.
 *
 * Unifiedly obtain path rules through pixcodeTaskService to avoid splicing provider configuration paths in the UI layer.
 */
export function useWorkspaceProviderConfigFile(
  workspacePath: string,
  provider: PixCodeProvider,
  preferredRemoteSessionId?: string | null,
  workspaceIdentity?: string,
  options?: {
    serviceScope?: "workspace" | "base";
    enabled?: boolean;
  },
) {
  const workspacePixCodeService = usePixCodeTaskService(
    workspacePath,
    preferredRemoteSessionId,
    workspaceIdentity,
  );
  const configuredServiceScope = options?.serviceScope ?? "workspace";
  const enabled = options?.enabled ?? true;
  const remoteSessionId = useResolvedRemoteWorkspaceSessionId(
    workspacePath,
    preferredRemoteSessionId,
    workspaceIdentity,
  );
  const basePixCodeService = useRemoteWorkspaceSessionStore(
    (state) => state.baseServices?.pixcodeTaskService ?? null,
  );
  const workspaceRpcEnabled = shouldEnableWorkspaceRpc({
    workspaceIdentity,
    remoteSessionId,
  });
  const pixcodeTaskService = resolveWorkspaceProviderConfigPixCodeService({
    configuredServiceScope,
    workspacePixCodeService,
    basePixCodeService,
    remoteSessionId,
  });
  const pixcodeServiceScope =
    configuredServiceScope === "base"
      ? "base"
      : remoteSessionId && workspacePixCodeService !== basePixCodeService
        ? "remote"
        : "base";
  const [state, setState] = useState<WorkspaceProviderConfigFileState>(INITIAL_STATE);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestVersionRef = useRef(0);

  const refresh = useCallback(() => {
    setRefreshVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    let disposed = false;

    if (!workspacePath || !enabled || !workspaceRpcEnabled) {
      requestVersionRef.current += 1;
      // Bugfix: When restoring a disconnected remote workspace, the provider configuration path cannot be read before the remote session.
      // Access the disconnected agent before binding, otherwise PIXCODE_REMOTE_WORKSPACE_DISCONNECTED will be recorded as a configuration read failure.
      setState({
        path: null,
        exists: false,
        loading: false,
        error: null,
      });
      return () => {
        disposed = true;
      };
    }

    if (!pixcodeTaskService) {
      requestVersionRef.current += 1;
      setState({
        path: null,
        exists: false,
        loading: true,
        error: null,
      });
      return () => {
        disposed = true;
      };
    }

    const requestVersion = requestVersionRef.current + 1;
    requestVersionRef.current = requestVersion;

    // Bugfix: If the old path is retained when switching providers, the user will mistakenly click on the configuration file of the previous provider before the new request is returned.
    // Here, path/exists is cleared immediately when the request is initiated, and only the latest response is accepted in conjunction with requestVersion to avoid writing back old results.
    setState({
      path: null,
      exists: false,
      loading: true,
      error: null,
    });

    logger.info(
      `[useWorkspaceProviderConfigFile] Start reading the provider configuration path workspace=${workspacePath} provider=${provider} scope=${pixcodeServiceScope} session=${remoteSessionId ?? "none"}`,
    );

    void pixcodeTaskService
      .getWorkspaceProviderConfigFile({
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        provider,
      })
      .then((result) => {
        if (disposed || requestVersionRef.current !== requestVersion) {
          return;
        }

        logger.info(
          `[useWorkspaceProviderConfigFile] Read provider configuration path successfully workspace=${workspacePath} provider=${provider} scope=${pixcodeServiceScope} session=${remoteSessionId ?? "none"} exists=${result.exists} path=${result.path}`,
        );

        setState({
          path: result.path,
          exists: result.exists,
          loading: false,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (disposed || requestVersionRef.current !== requestVersion) {
          return;
        }

        const message = getErrorMessage(error);
        logger.warn("[useWorkspaceProviderConfigFile] Failed to read provider configuration path", {
          workspacePath,
          provider,
          scope: pixcodeServiceScope,
          remoteSessionId,
          error: message,
        });
        setState({
          path: null,
          exists: false,
          loading: false,
          error: message,
        });
      });

    return () => {
      disposed = true;
    };
  }, [
    pixcodeTaskService,
    pixcodeServiceScope,
    enabled,
    provider,
    refreshVersion,
    remoteSessionId,
    workspaceIdentity,
    workspacePath,
    workspaceRpcEnabled,
  ]);

  // Bugfix: provider configuration status will continue to be transparently transmitted as Shell/Header/Menu props.
  // Reuse the returned object when the field remains unchanged to avoid parent-independent re-rendering causing downstream memo components to misjudge configuration status changes.
  return useMemo(
    () => ({
      ...state,
      refresh,
    }),
    [refresh, state],
  );
}
