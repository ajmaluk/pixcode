import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isPixCodeAgentProvider,
  PIXCODE_AGENT_PROVIDER,
  type PixCodeProvider,
} from "@pixcode/shared";
import type { IModelSelectionService, ModelSelectionView } from "@pixcode/services";
import {
  buildModelConfigMissingUiError,
  type ModelConfigMissingUiError,
} from "@/lib/chatPrepareError.js";
import { logger } from "@/logger.js";

type DraftModelReadinessStatus = "checking" | "ready" | "missing" | "check-failed";

interface DraftModelReadinessState {
  scope: object;
  status: DraftModelReadinessStatus;
  dismissed: boolean;
}

export interface DraftModelReadinessGate {
  /** Allow entry to workspace prepare/prewarm only if readiness is confirmed or the check itself is unavailable. */
  agentStartupAllowed: boolean;
  error: ModelConfigMissingUiError | null;
  dismissError(): void;
  /** Authoritative review of initial admission; false means composer should be retained and blocked returned. */
  ensureReadyForSend(): Promise<boolean>;
  /** Host Gatekeeper reprojected the same error to the draft banner when a race hit occurred after UI review. */
  markProviderNotReady(): void;
}

export function resolveModelSelectionReadinessStatus(
  view: ModelSelectionView,
): Extract<DraftModelReadinessStatus, "ready" | "missing"> {
  return view.providers.some((provider) => provider.models.length > 0) ? "ready" : "missing";
}

/**
 * V4 draft provider/model admission.
 *
 * V4 migration removes the renderer readiness access control of the old useWorkspacePrepare, and the draft is released
 * The pending command will be registered first and then rejected by the Host with provider_not_ready. This deterministic rejection will then
 * The recovered ledger was misjudged as unknown. The UI front-end access control is restored here; the Host access control continues to be responsible for the process-level race situation.
 */
export function useDraftModelReadinessGate(params: {
  workspacePath: string;
  workspaceIdentity?: string;
  provider?: PixCodeProvider;
  sessionId: string | null;
  modelSelectionService: Pick<IModelSelectionService, "getView" | "onDidChange">;
}): DraftModelReadinessGate {
  const { workspacePath, workspaceIdentity, provider, sessionId, modelSelectionService } = params;
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const displayProvider = provider ?? PIXCODE_AGENT_PROVIDER;
  const enabled = sessionId === null && isPixCodeAgentProvider(displayProvider);
  const gateKey = `${workspaceKey}\u0000${displayProvider}`;
  const scope = useMemo(() => ({ gateKey }), [enabled, gateKey, modelSelectionService]);
  const [state, setState] = useState<DraftModelReadinessState>(() => ({
    scope,
    status: enabled ? "checking" : "ready",
    dismissed: false,
  }));
  // The first frame of a new draft cannot use the ready of the formal session. Otherwise, create the warm-up and effect first and then change checking.
  // Created in transit will be recycled immediately. The inspection results only belong to this life cycle, and old reviews cannot overwrite new drafts.
  const effectiveState: DraftModelReadinessState =
    state.scope === scope
      ? state
      : { scope, status: enabled ? "checking" : "ready", dismissed: false };
  if (state.scope !== scope) setState(effectiveState);

  const commitStatus = useCallback(
    (status: DraftModelReadinessStatus, options: { revealMissing?: boolean } = {}) => {
      setState((current) =>
        current.scope !== scope
          ? current
          : {
              scope,
              status,
              // PixCode ships without a default model provider, so a missing
              // model is the normal first-run state, not an error to banner
              // on the home screen. Keep the notice hidden until the user
              // actually tries to send (revealMissing), when it explains why
              // the send was blocked.
              dismissed:
                status === "missing"
                  ? options.revealMissing
                    ? false
                    : current.status === "missing"
                      ? current.dismissed
                      : true
                  : false,
            },
      );
    },
    [scope],
  );

  useEffect(() => {
    if (!enabled) {
      commitStatus("ready");
      return;
    }

    commitStatus("checking");
    let disposed = false;
    let registryEventVersion = 0;
    const applyStatus = (status: DraftModelReadinessStatus) => {
      if (disposed) return;
      commitStatus(status);
    };
    const subscription = modelSelectionService.onDidChange((view) => {
      registryEventVersion += 1;
      applyStatus(resolveModelSelectionReadinessStatus(view));
    });
    const initialReadVersion = registryEventVersion;
    void modelSelectionService
      .getView()
      .then((view) => {
        // When a read is initiated before and returns after a change event, the event snapshot is updated; old reads are prohibited from overwriting the new state.
        if (registryEventVersion !== initialReadVersion) return;
        applyStatus(resolveModelSelectionReadinessStatus(view));
      })
      .catch((error) => {
        handleReadinessFailure(error);
      });

    function handleReadinessFailure(error: unknown) {
      if (disposed) return;
      // A registry read exception is not equivalent to "there really is no model". Keep the Host access control as a backup to avoid
      // Transient failure errors in the app-global service appear as user configuration issues.
      commitStatus("check-failed");
      logger.warn(
        "[v4-draft-readiness] provider registry check failed, falling back to Host access control",
        {
          error: error instanceof Error ? error.message : String(error),
          workspaceKey,
        },
      );
    }

    return () => {
      disposed = true;
      subscription?.dispose();
    };
  }, [commitStatus, enabled, modelSelectionService, workspaceKey]);

  const markProviderNotReady = useCallback(() => {
    commitStatus("missing", { revealMissing: true });
  }, [commitStatus]);

  const ensureReadyForSend = useCallback(async (): Promise<boolean> => {
    if (!enabled) return true;
    try {
      const view = await modelSelectionService.getView();
      const status = resolveModelSelectionReadinessStatus(view);
      commitStatus(status, { revealMissing: status === "missing" });
      if (status === "missing") {
        logger.info(
          "[v4-draft-readiness] No provider/model available, draft first rejected in UI admission",
          {
            providerCount: view.providers.length,
            revision: view.revision,
            workspaceKey,
          },
        );
        return false;
      }
      return true;
    } catch (error) {
      // Consistent with the mount check: failure to read the registry does not pretend to be "no model", and the Host continues to start the access control decision.
      commitStatus("check-failed");
      logger.warn(
        "[v4-draft-readiness] First review of provider registry failed and fell back to Host access control",
        {
          error: error instanceof Error ? error.message : String(error),
          workspaceKey,
        },
      );
      return true;
    }
  }, [commitStatus, enabled, modelSelectionService, workspaceKey]);

  const error = useMemo(
    () =>
      enabled && effectiveState.status === "missing" && !effectiveState.dismissed
        ? buildModelConfigMissingUiError()
        : null,
    [effectiveState.dismissed, effectiveState.status, enabled],
  );

  const dismissError = useCallback(() => {
    setState((current) =>
      current.scope === scope && current.status === "missing"
        ? { ...current, dismissed: true }
        : current,
    );
  }, [scope]);

  return {
    agentStartupAllowed:
      !enabled || effectiveState.status === "ready" || effectiveState.status === "check-failed",
    error,
    dismissError,
    ensureReadyForSend,
    markProviderNotReady,
  };
}
