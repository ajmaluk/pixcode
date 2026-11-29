import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useCallback, useRef, useState } from "react";
import type { IServiceAccessor } from "@pixcode/services";
import type { PixCodeProvider } from "@pixcode/shared";
import { toast } from "@/components/ui/toast.js";
import {
  buildWorkspaceSessionReloadDraftError,
  shouldDebounceWorkspaceSessionReload,
} from "@/lib/workspaceSessionReloadPlan.js";
import { resolveWorkspaceModelConfigSyncScope } from "@/lib/modelConfigSync.js";
import { prepareWorkspaceWithPixCodeSessionService } from "@/hooks/useWorkspacePrepare.js";
import { logger } from "@/logger.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { useTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";

export function useWorkspaceSessionReload({
  intl,
  services,
  workspaceAbsPath,
  reloadSessionDisabled,
}: {
  intl: { formatMessage: (descriptor: { id: string }) => string };
  services: IServiceAccessor;
  workspaceAbsPath: string;
  reloadSessionDisabled: boolean;
}) {
  const [reloadSessionPending, setReloadSessionPending] = useState(false);
  const workspaceIdentity = useTabStore((state) => {
    if (!state.activeTabId) {
      return undefined;
    }

    const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
    if (!activeTab || !isWorkspaceTab(activeTab) || activeTab.workspacePath !== workspaceAbsPath) {
      return undefined;
    }

    return activeTab.workspaceIdentity;
  });
  const lastReloadSessionTriggeredAtRef = useRef<number | null>(null);

  const handleReloadSession = useCallback(
    async (options?: { resumeTaskId?: string | null; provider?: PixCodeProvider | null }) => {
      if (reloadSessionDisabled || reloadSessionPending) {
        return;
      }

      const now = Date.now();
      if (shouldDebounceWorkspaceSessionReload(lastReloadSessionTriggeredAtRef.current, now)) {
        // Both the header and error bar can trigger reload, and a short-term double-click/connect-dot concurrent reconstruction will occur.
        // Here, time window anti-shaking is performed at the entrance to avoid concurrent calls to restartWorkspaceProcess to preempt the same provider-workspace.
        logger.info(
          `[App] Ignore duplicate workspace session rebuild requests workspace=${workspaceAbsPath}`,
        );
        return;
      }
      lastReloadSessionTriggeredAtRef.current = now;
      setReloadSessionPending(true);

      const pixcodeSessionStore = usePixCodeSessionStore.getState();
      const latestWorkspaceState = pixcodeSessionStore.getWorkspaceState(
        workspaceAbsPath,
        workspaceIdentity,
      );
      const actionScope = resolveWorkspaceModelConfigSyncScope(latestWorkspaceState);
      const provider: PixCodeProvider = options?.provider ?? actionScope.provider;
      const resumeTaskId =
        options?.resumeTaskId?.trim() || latestWorkspaceState.activeTaskId || undefined;
      const shouldPrepareWorkspace = !resumeTaskId;

      // Before the Reload session, only the service layer reconstruction process was called, and the workspaceInit status was not synchronized to the UI store.
      // In the draft state, the subsequent preparation process will continue to read the old state, and users will misjudge that this reconstruction has not taken effect.
      // explicitly written here initializing/ready/failed, to ensure that the reconstruction status and session process are consistent.
      pixcodeSessionStore.setWorkspaceInitState(
        workspaceAbsPath,
        "initializing",
        null,
        workspaceIdentity,
      );
      if (shouldPrepareWorkspace) {
        pixcodeSessionStore.setConfigOptionsStatus(workspaceAbsPath, "loading", workspaceIdentity);
        // If you do not clear the old errors after clicking reload in the draft state, the input area will continue to display the previous round of failure prompts.
        // Users may misjudge that this reconstruction still fails. Here, the draft errors are cleared at the beginning of a new round of reconstruction.
        pixcodeSessionStore.setDraftError(workspaceAbsPath, null, workspaceIdentity);
        pixcodeSessionStore.setTaskState(workspaceAbsPath, "idle", null, workspaceIdentity);
      }

      try {
        await services.pixcodeTaskService.restartWorkspaceProcess({
          workspacePath: workspaceAbsPath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          provider,
          resumeTaskId,
        });

        if (shouldPrepareWorkspace) {
          const prepareResult = await prepareWorkspaceWithPixCodeSessionService({
            workspacePath: workspaceAbsPath,
            workspaceIdentity,
            provider,
            pixcodeSessionService: services.pixcodeSessionService,
          });

          const latestAfterPrepare = pixcodeSessionStore.getWorkspaceState(
            workspaceAbsPath,
            workspaceIdentity,
          );
          if (latestAfterPrepare.selectedProvider === provider) {
            const latestAfterResolve = pixcodeSessionStore.getWorkspaceState(
              workspaceAbsPath,
              workspaceIdentity,
            );
            if (latestAfterResolve.selectedProvider === provider) {
              pixcodeSessionStore.setConfigOptions(
                workspaceAbsPath,
                prepareResult.configOptions ?? [],
                workspaceIdentity,
              );
              pixcodeSessionStore.setConfigOptionsStatus(
                workspaceAbsPath,
                "ready",
                workspaceIdentity,
              );
              pixcodeSessionStore.setSlashCommands(
                workspaceAbsPath,
                prepareResult.slashCommands ?? [],
                workspaceIdentity,
              );
              pixcodeSessionStore.setDraftError(workspaceAbsPath, null, workspaceIdentity);
            }
          }
        }

        pixcodeSessionStore.setWorkspaceInitAttempts(workspaceAbsPath, 0, workspaceIdentity);
        pixcodeSessionStore.setWorkspaceInitState(
          workspaceAbsPath,
          "ready",
          null,
          workspaceIdentity,
        );

        logger.info(
          `[App] workspace session reconstruction completed workspace=${workspaceAbsPath} provider=${provider} resumeTaskId=${resumeTaskId ?? "<none>"}`,
        );
        toast(intl.formatMessage({ id: "appHeader.reloadSessionSuccess" }));
      } catch (error) {
        const reloadDraftError = buildWorkspaceSessionReloadDraftError(error, {
          workspacePath: workspaceAbsPath,
          provider,
        });
        const message = reloadDraftError.message;
        logger.warn(
          `[App] Workspace session reconstruction failed workspace=${workspaceAbsPath} provider=${provider}`,
          {
            resumeTaskId: resumeTaskId ?? null,
            message,
          },
        );
        pixcodeSessionStore.setWorkspaceInitState(
          workspaceAbsPath,
          "failed",
          message,
          workspaceIdentity,
        );
        if (shouldPrepareWorkspace) {
          pixcodeSessionStore.setConfigOptionsStatus(workspaceAbsPath, "error", workspaceIdentity);
          // In draft state, old errors will be cleared before reloading; if draftError is not backfilled after failure,
          // Only toasts are left in the chat area, and users cannot see detailed error reports that can be retried. Here, standardized errors are uniformly backfilled into the input area.
          pixcodeSessionStore.setDraftError(workspaceAbsPath, reloadDraftError, workspaceIdentity);
        }
        toast(intl.formatMessage({ id: "appHeader.reloadSessionFailed" }));
      } finally {
        setReloadSessionPending(false);
      }
    },
    [
      intl,
      reloadSessionDisabled,
      reloadSessionPending,
      services.pixcodeTaskService,
      services.pixcodeSessionService,
      workspaceAbsPath,
      workspaceIdentity,
    ],
  );

  return {
    reloadSessionPending,
    handleReloadSession,
  };
}

/** Both UI entries only submit intents; operation merging and lifecycle facts are managed by the CLI. */
export function useSessionRuntimeRestart(
  workspacePath: string,
  sessionId: string | null | undefined,
  remoteSessionId?: string | null,
  workspaceIdentity?: string,
) {
  const services = useWorkspaceServices(
    workspacePath,
    remoteSessionId ?? undefined,
    workspaceIdentity,
  );
  const { intl } = usePixCodeIntl();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const key = `${workspaceIdentity || workspacePath}\0${sessionId ?? ""}`;
  const flight = useRef<{ key: string; promise: Promise<boolean> } | null>(null);
  const restart = useCallback((): Promise<boolean> => {
    if (!sessionId) return Promise.resolve(false);
    if (flight.current?.key === key) return flight.current.promise;
    setPendingKey(key);
    const request = services.pixcodeAgentService
      .restartSessionRuntime({
        workspacePath,
        sessionId,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      })
      .then(
        () => true,
        (error: unknown) => {
          logger.warn("[session-lifecycle] Task restart failed", { sessionId, error });
          toast(
            intl.formatMessage({
              id:
                error instanceof Error &&
                error.message.includes("fault.sessionLifecycle.unsupported")
                  ? "taskList.restartUnsupported"
                  : "taskList.restartFailed",
            }),
          );
          return false;
        },
      )
      .finally(() => {
        if (flight.current?.promise === request) {
          flight.current = null;
          setPendingKey(null);
        }
      });
    flight.current = { key, promise: request };
    return request;
  }, [key, services.pixcodeAgentService, workspacePath, workspaceIdentity, sessionId, intl]);
  return { restart, pending: pendingKey === key };
}
