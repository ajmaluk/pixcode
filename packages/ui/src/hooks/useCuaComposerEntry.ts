/**
 * Data arrangement of CUA input box resident entry button.
 *
 * It only does three things: gather three data sources, query gated permissions, and hand over the results to pure function derivation.
 * The determination rules themselves are all in lib/cuaComposerEntryState.ts, and no branches are copied here.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { isRemoteWorkspaceIdentity, PIXCODE_CUA_OFFICIAL_PLUGIN_ID } from "@pixcode/shared";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useServices } from "@/hooks/useServices.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { useCuaPermissionStatus } from "@/hooks/useCuaPermissionStatus.js";
import {
  resolveCuaComposerEntryView,
  type CuaComposerEntryView,
} from "@/lib/cuaComposerEntryState.js";
import {
  supportsLocalMacCuaPermissionOnboarding,
  supportsLocalWindowsCuaEntry,
} from "@/lib/cuaPlatform.js";
import { setPendingSettingsSectionIntent } from "@/lib/settingsNavigation.js";
import { usePluginManagementStore } from "@/store/pluginManagementStore.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import { getVisibleTaskMetas, getWorkspaceState } from "@/store/pixcodeSessionStoreSelectors.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";

/** The same caliber as isRunningStatus of pixcodeSessionStoreTaskSlice. */
const RUNNING_TASK_STATUSES = new Set(["creating", "restoring", "streaming"]);

export interface UseCuaComposerEntryParams {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  /** Mobile Web remote control shell; the local CUA entry is not rendered under remote control protection constraints. */
  isWebRemoteControl?: boolean;
  /** The current v4 snapshot.control.canStop of composer serves as the low-latency authority for the running state. */
  currentSessionBusy?: boolean;
}

export interface CuaComposerEntryController {
  view: CuaComposerEntryView;
  /** Click button; only has side effect if view.clickAction === "open-settings". */
  onActivate: () => void;
}

export function useCuaComposerEntry({
  workspacePath,
  workspaceIdentity,
  remoteSessionId,
  isWebRemoteControl = false,
  currentSessionBusy = false,
}: UseCuaComposerEntryParams): CuaComposerEntryController {
  const platform = usePlatform();
  const services = useServices();
  const { settings } = useSettings();
  const openSettingsTab = useOptionalTabStore((state) => state.openSettingsTab);

  const macLocalDesktop = supportsLocalMacCuaPermissionOnboarding(platform);
  const windowsLocalDesktop = supportsLocalWindowsCuaEntry(platform);
  // Local workspace with the same caliber as ComputerUseSection determines: CUA of the remote workspace can operate
  // The screen of the remote machine is not provided on the product.
  const isLocalWorkspace =
    !isWebRemoteControl &&
    !remoteSessionId &&
    !(workspaceIdentity?.trim() && isRemoteWorkspaceIdentity(workspaceIdentity.trim()));

  // Hidden by default: displayed only if false is explicitly stored.
  // Use !== false instead of === true because settings is not loaded (null) or old users should press it when this field is missing.
  // Hidden processing - if it is displayed by default instead, the button will flash for new users and then disappear, and a round of permission queries will be run in the background in vain.
  const hiddenBySettings = settings?.computerUseComposerEntryHidden !== false;

  const plugins = usePluginManagementStore((state) => state.plugins);
  const togglingPluginId = usePluginManagementStore((state) => state.togglingPluginId);
  const pluginStoreError = usePluginManagementStore((state) => state.error);
  // store.error is a shared field on the plug-in surface (marketplace/validate/load/any plug-in setEnabled
  // Write down all failures). Only when the target of the failed operation is pixcode-cua, it is mapped to the error state of this button.
  // Attribution is recorded by the store's lastFailedPluginId.
  const lastFailedPluginId = usePluginManagementStore((state) => state.lastFailedPluginId);
  const initializePlugins = usePluginManagementStore((state) => state.initialize);
  const cuaPlugin = plugins.find((plugin) => plugin.id === PIXCODE_CUA_OFFICIAL_PLUGIN_ID);
  const pluginEnabled = cuaPlugin?.enabled === true;

  const pluginManagementService = services.pluginManagementService;
  const platformSupported = (macLocalDesktop || windowsLocalDesktop) && isLocalWorkspace;
  // The plugin list is a required input for the button state. store is a global singleton and initialize is internally done based on workspaceKey
  // in-flight Remove duplicates + Cache reuse, so sharing the same initialization path with the settings page will not amplify plugins/list ask.
  const initializedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!platformSupported || hiddenBySettings || !workspacePath || !pluginManagementService) {
      return;
    }
    const key = `${workspacePath}\0${workspaceIdentity ?? ""}`;
    if (initializedKeyRef.current === key) return;
    initializedKeyRef.current = key;
    void initializePlugins({
      workspacePath,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
      pluginService: pluginManagementService,
    });
  }, [
    hiddenBySettings,
    initializePlugins,
    platformSupported,
    pluginManagementService,
    workspaceIdentity,
    workspacePath,
  ]);

  // The input box entrance does not carry status display (no color dots, fixed jump to the settings page), so **no permission query at all** - permission query
  // Helper will be started on demand (getStatus pulls up the chain), and checking after mounting is equivalent to "starting Helper when you open the app", which violates laziness.
  // Start semantics. Even adding the access control of "button visible + mac + plug-in enabled" does not change this: the user has enabled the plug-in and cannot
  // It is equivalent to paying the price of Helper startup at this moment. The true value of permissions is only read in two places: the settings page (queried when opened) and the explicit authorization flow.
  // permissionStatus is always null; resolveUiState puts null into the idle neutral state (not error).
  const { status: permissionStatus } = useCuaPermissionStatus(null, workspaceIdentity);

  // The session-busy determination granularity is workspace: switching plug-ins will cause all sessions in the workspace to be
  // Tool set changes, prompt cache invalidation, the affected surface and the disabled surface must be consistent, so you cannot only look at the current task.
  // Reuse the identity→path fallback of getWorkspaceState to avoid rewriting the workspaceKey rule here.
  const workspaceSessionBusy = usePixCodeSessionStore((state) => {
    const workspaceState = getWorkspaceState(state, workspacePath, workspaceIdentity);
    const runtimeBusy = Object.values(workspaceState.taskRuntimeByTaskId ?? {}).some(
      (runtime) =>
        RUNNING_TASK_STATUSES.has(runtime.status) || Boolean(runtime.activeInputId?.trim()),
    );
    if (runtimeBusy) return true;
    // Root cause: When V4 snapshot has entered a stoppable model round, the workspace runtime projection may be short-lived
    // Return to ready; task index still authoritatively records persist status=running. Just looking at the runtime will make
    // The CUA entry remains clickable in real execution. Merging two existing sources of truth, any running is locked.
    return getVisibleTaskMetas(workspaceState).some((task) => task.status === "running");
  });
  // The snapshot.control.canStop of the current pane arrives earlier than the workspace projection; the two are OR
  // This ensures that this composer is immediately locked and the shared locks of other composers in the same workspace are retained.
  const sessionBusy = currentSessionBusy || workspaceSessionBusy;

  const view = useMemo(
    () =>
      resolveCuaComposerEntryView({
        macLocalDesktop: macLocalDesktop && isLocalWorkspace,
        windowsLocalDesktop: windowsLocalDesktop && isLocalWorkspace,
        hiddenBySettings,
        permissionServiceAvailable: Boolean(services.cuaPermissionService),
        pluginEnabled,
        pluginToggling: togglingPluginId === PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
        pluginError:
          Boolean(pluginStoreError) && lastFailedPluginId === PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
        permissionStatus: permissionStatus ?? null,
        sessionBusy,
      }),
    [
      cuaPlugin,
      hiddenBySettings,
      lastFailedPluginId,
      isLocalWorkspace,
      macLocalDesktop,
      permissionStatus,
      pluginEnabled,
      pluginStoreError,
      sessionBusy,
      services.cuaPermissionService,
      togglingPluginId,
      windowsLocalDesktop,
    ],
  );

  const onActivate = useCallback(() => {
    if (!view.visible || view.clickAction !== "open-settings") return;
    setPendingSettingsSectionIntent("computerUse");
    openSettingsTab();
  }, [openSettingsTab, view]);

  return { view, onActivate };
}
