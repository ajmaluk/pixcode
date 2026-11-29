import { useCallback, useEffect, useMemo } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useShallow } from "zustand/react/shallow";
import type { IExtensionsService, IExtensionViewsService } from "@pixcode/services";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";
import {
  getExtensionSlotsStore,
  type ExtensionSlotsState,
} from "@/extension-slots/app/extensionSlotsStore.js";
import {
  composerCommandScope,
  selectComposerStatusEntries,
  selectExtensionProblems,
  selectLauncherViewItems,
} from "@/extension-slots/domain/slotSelectors.js";
import {
  useOpenExtensionLogs,
  useOpenExtensionView,
} from "@/extension-slots/adapters/extensionViewsContext.js";
import type {
  ComposerStatusSlotModel,
  ComposerStatusSlotProps,
  ExtensionLauncherModel,
  ExtensionLauncherSectionProps,
} from "@/extension-slots/contract.js";

/** Empty store used when there is no extended facade (Web, mobile phone remote control): hooks are called as usual, and the result is empty. */
const EMPTY_STORE = createStore<ExtensionSlotsState>(() => ({
  table: null,
  snapshot: null,
  status: null,
}));

/**
 * The extension facade is only registered on the desktop host; without it in web and mobile remote control, the slot will not be displayed.
 * The extension process is for the whole app, so it takes base services and does not switch with the current workspace (which may be remote).
 */
export function useExtensionsService(): IExtensionsService | null {
  return useOptionalBaseWorkspaceServices()?.extensionsService ?? null;
}

/** Extended view facade (§8): It has the same local Host and the same switch as the extended facade, but it is not available in web and mobile remote control. */
export function useExtensionViewsService(): IExtensionViewsService | null {
  return useOptionalBaseWorkspaceServices()?.extensionViewsService ?? null;
}

/** Subscribe to the static table, contribution table and extended process status, and take the value according to the selector (shallow comparison, only re-rendering when the selected part changes). */
export function useExtensionSlotsState<T>(
  service: IExtensionsService | null,
  selector: (state: ExtensionSlotsState) => T,
): T {
  const entry = service ? getExtensionSlotsStore(service) : null;
  useEffect(() => entry?.retain(), [entry]);
  return useStore(entry?.store ?? EMPTY_STORE, useShallow(selector));
}

/** Reload extension: Renderer → IExtensionsService.reload() → Window Host → Main. */
export function useReloadExtensions(): (() => void) | null {
  const service = useExtensionsService();
  const reload = useCallback(() => {
    if (!service) return;
    void service.reload().catch((error: unknown) => {
      logger.lifecycle.warn("[extension-slots] reload failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }, [service]);
  return service ? reload : null;
}

/** Rendering model for composer.status: null when no facade is extended. */
export function useComposerStatusSlot({
  workspacePath,
  workspaceIdentity,
  sessionId,
}: ComposerStatusSlotProps): ComposerStatusSlotModel | null {
  const service = useExtensionsService();
  const { table, snapshot, status } = useExtensionSlotsState(service, (state) => ({
    table: state.table,
    snapshot: state.snapshot,
    status: state.status,
  }));
  const workspace = useMemo(
    () =>
      workspacePath ? { workspacePath, ...(workspaceIdentity ? { workspaceIdentity } : {}) } : null,
    [workspacePath, workspaceIdentity],
  );
  const items = useMemo(
    () =>
      selectComposerStatusEntries(
        { table, snapshot, status },
        { workspace, sessionId: sessionId ?? null },
      ),
    [table, snapshot, status, workspace, sessionId],
  );
  // Command scope: current session (draft is a warm-up session); when there is no session, it is the workspace.
  const scope = useMemo(
    () => composerCommandScope(workspace, sessionId ?? null),
    [workspace, sessionId],
  );
  const runCommand = useCallback(
    (commandId: string) => {
      if (!service) return;
      void service.executeCommand({ commandId, scope }).catch((error: unknown) => {
        logger.lifecycle.warn("[extension-slots] command failed", {
          commandId,
          message: error instanceof Error ? error.message : String(error),
        });
      });
    },
    [scope, service],
  );
  return useMemo(() => (service ? { items, runCommand } : null), [items, runCommand, service]);
}

/** Rendering model of the "extended" partition of the startup page: null when there is no extended facade. */
export function useExtensionLauncher({
  workspacePath,
  workspaceIdentity,
}: ExtensionLauncherSectionProps = {}): ExtensionLauncherModel | null {
  const service = useExtensionsService();
  const { table, snapshot, status } = useExtensionSlotsState(service, (state) => ({
    table: state.table,
    snapshot: state.snapshot,
    status: state.status,
  }));
  const reload = useReloadExtensions();
  const openView = useOpenExtensionView();
  const openLogsEntry = useOpenExtensionLogs();
  const problems = useMemo(
    () => selectExtensionProblems({ table, snapshot, status }),
    [table, snapshot, status],
  );
  // The startup page is at the workspace level: dynamic values ​​are merged by App → Workspace, regardless of the session.
  const views = useMemo(
    () =>
      selectLauncherViewItems(
        { table, snapshot, status },
        {
          workspace: workspacePath
            ? { workspacePath, ...(workspaceIdentity ? { workspaceIdentity } : {}) }
            : null,
          sessionId: null,
        },
      ),
    [table, snapshot, status, workspaceIdentity, workspacePath],
  );
  const stopped = status?.state === "stopped";
  // When there is no expansion, there are only supervisor lines in the buffer, and there is no line for the "expansion log" (the command center can be opened as usual, §16.8).
  const hasExtensions = useMemo(
    () => Boolean(table?.plugins.some((plugin) => plugin.extension !== null)),
    [table],
  );
  const openLogs = hasExtensions || stopped ? openLogsEntry : null;
  // Plug-ins awaiting activation confirmation (§17.7): Static table from Window Host, which is the sole owner of this state.
  const pendingActivations = useMemo(
    () =>
      (table?.plugins ?? [])
        .filter((plugin) => plugin.activation === "pending")
        .map((plugin) => ({ pluginId: plugin.pluginId, name: plugin.name })),
    [table],
  );
  return useMemo(
    () =>
      service ? { views, openView, problems, stopped, reload, openLogs, pendingActivations } : null,
    [openLogs, openView, pendingActivations, problems, reload, service, stopped, views],
  );
}
