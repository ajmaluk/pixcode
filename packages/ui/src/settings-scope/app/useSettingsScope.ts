import { useCallback, useEffect, useMemo, useState } from "react";
import type { IServiceAccessor } from "@pixcode/services";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useRemoteDevicePresentationInputs } from "@/hooks/useSourceServerStatuses.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { getWorkspaceSourceServerId } from "@/conversation-workspace-target/sourceIdentity.js";
import {
  formatRemoteDeviceName,
  resolveRemoteConnectionPresentation,
} from "@/lib/remoteConnectionPresentation.js";
import { getPathLeaf } from "@/lib/path.js";
import { logger } from "@/logger.js";
import type {
  SettingsScopeDevice,
  SettingsScopeDeviceState,
  SettingsScopeState,
  SettingsUserScope,
} from "@/settings-scope/contract.js";
import {
  LOCAL_USER_SCOPE_KEY,
  buildSettingsScopeGroups,
  isUserScopeKey,
  remoteUserScopeKey,
  resolveDefaultSettingsScopeKey,
  resolveSettingsScope,
} from "@/settings-scope/domain/scope.js";
import {
  ensureSourceSettingsServices,
  useSourceSettingsServices,
} from "@/store/sourceSettingsServiceStore.js";
import {
  useConfigWorkspaceTargets,
  type ConfigWorkspaceTarget,
} from "@/workspace-config-catalog/index.js";

function useServicesHomeDir(services: IServiceAccessor | undefined): string | undefined {
  const [snapshot, setSnapshot] = useState<{
    services: IServiceAccessor;
    homedir: string;
  } | null>(null);
  useEffect(() => {
    const info = services?.systemService?.info;
    if (!services || !info) return;
    let current = true;
    // Late results belong only to the set of services that initiated the request: old results are discarded after device switching or attachment replacement.
    void info.call(services.systemService).then(
      (result) => {
        if (current) setSnapshot({ services, homedir: result.homedir });
      },
      (error: unknown) => {
        if (current) logger.warn("[settings-scope] Failed to read device home directory", error);
      },
    );
    return () => {
      current = false;
    };
  }, [services]);
  return snapshot && snapshot.services === services ? snapshot.homedir : undefined;
}

/**
 * The remote "user" only reads and writes through the device's source-settings attachment, and does not require opening the project.
 * When the device is offline, the Host will detach the attachment, but the renderer can only detect it through port close;
 * Therefore, the online judgment is based on the management snapshot. When offline, even if the old service is still in the registry, it is no longer used (fail-closed).
 */
function useRemoteUserServices(sourceServerId: string | null, online: boolean) {
  const request = useOptionalPlatform()?.requestSourceSettingsAttachment;
  const registered = useSourceSettingsServices(sourceServerId ?? undefined);
  const services = sourceServerId && online ? registered : undefined;
  const [failedSourceServerId, setFailedSourceServerId] = useState<string | null>(null);
  useEffect(() => {
    if (!sourceServerId || !online || registered || !request) return;
    let current = true;
    setFailedSourceServerId(null);
    ensureSourceSettingsServices(sourceServerId, request).catch((error: unknown) => {
      logger.warn("[settings-scope] Failed to apply for device configuration connection", {
        sourceServerId,
        error: error instanceof Error ? error.message : String(error),
      });
      if (current) setFailedSourceServerId(sourceServerId);
    });
    return () => {
      current = false;
    };
  }, [online, registered, request, sourceServerId]);
  const homedir = useServicesHomeDir(services);
  return {
    services,
    homedir,
    failed: Boolean(sourceServerId && failedSourceServerId === sourceServerId && !registered),
  };
}

function normalizeInitialScopeKey(key: string | undefined): string | null {
  const trimmed = key?.trim();
  // The "user" returned by the plug-in store represents the "user view of the current device" and is resolved to the device where the current workspace is located according to default rules.
  return trimmed && trimmed !== LOCAL_USER_SCOPE_KEY ? trimmed : null;
}

/**
 * The unique state owner of the settings page Scope (Plugin/MCP/Skills/Commands/Sub-Agents/Hook Sharing).
 *
 * ```text
 * Configuration directory table of contents (project)──┐
 * Management snapshot (device name/online)──┼─▶ groups ─▶ Menu
 * Platform capabilities (attachment)──┘
 * selectedScopeKey ─▶ resolveSettingsScope ─▶ ready / offline(fail-closed) / missing (return to the same device "user")
 *                                         └▶ user: local base services | remote source-settings + home
 * ```
 */
export function useSettingsScope(params: {
  workspacePath?: string | null;
  workspaceIdentity?: string | null;
  initialScopeKey?: string;
  /** Notification when the selected item has been closed and returned to the same device "user" (the plug-in page will retain the original prompt). */
  onFallback?(): void;
}): SettingsScopeState {
  const { workspacePath, workspaceIdentity, initialScopeKey, onFallback } = params;
  const base = useBaseWorkspaceServices();
  const remoteUserAvailable = Boolean(useOptionalPlatform()?.requestSourceSettingsAttachment);
  const { targets, loaded: catalogLoaded } = useConfigWorkspaceTargets();
  const inputs = useRemoteDevicePresentationInputs();
  const devices = useMemo<SettingsScopeDeviceState[]>(
    () =>
      [...inputs.entries()].map(([sourceServerId, input]) => ({
        sourceServerId,
        name: formatRemoteDeviceName(input.target, input.displayName) ?? sourceServerId,
        // It is consistent with the "Connected" judgment of the device row on the data synchronization page: only taken from the management snapshot.
        online: resolveRemoteConnectionPresentation(input).status === "online",
      })),
    [inputs],
  );
  const context = useMemo(
    () => ({ targets, devices, remoteUserAvailable }),
    [devices, remoteUserAvailable, targets],
  );
  const groups = useMemo(() => buildSettingsScopeGroups(context), [context]);
  const activeTarget = workspaceIdentity?.trim()
    ? targets.find((target) => target.workspaceIdentity === workspaceIdentity)
    : undefined;
  const defaultKey = resolveDefaultSettingsScopeKey({
    workspacePath,
    workspaceIdentity,
    remoteTarget: activeTarget?.remoteTarget,
    remoteUserAvailable,
  });
  const [pickedKey, setPickedKey] = useState(() => normalizeInitialScopeKey(initialScopeKey));
  useEffect(() => setPickedKey(normalizeInitialScopeKey(initialScopeKey)), [initialScopeKey]);
  const selectedScopeKey = pickedKey ?? defaultKey;
  const rawResolution = resolveSettingsScope(selectedScopeKey, context);
  // The item pointed to by the default key may not yet appear in the directory table (asynchronous reading): it is only parsed according to the fallback target in this frame, and the selection is not overwritten.
  const resolution =
    rawResolution.status === "missing" && pickedKey === null
      ? resolveSettingsScope(rawResolution.fallbackKey, context)
      : rawResolution;
  const fallbackKey =
    // The empty directory mounted for the first time is not a workspace where the project has been deleted and the audit entry cannot be discarded before asynchronous reading.
    catalogLoaded && rawResolution.status === "missing" && pickedKey !== null
      ? rawResolution.fallbackKey
      : null;
  useEffect(() => {
    if (fallbackKey === null) return;
    // The item selected by the user has been closed or disconnected: Explicitly fall back to the "user" of the same device and prompt, do not silently overwrite to other devices.
    setPickedKey(fallbackKey);
    onFallback?.();
  }, [fallbackKey, onFallback]);

  const device: SettingsScopeDevice =
    resolution.status === "missing" ? { kind: "local" } : resolution.device;
  const deviceId = device.kind === "local" ? "local" : device.id;
  const deviceTargets = useMemo(
    () =>
      groups
        .find((group) => (group.device.kind === "local" ? "local" : group.device.id) === deviceId)
        ?.options.flatMap((option) => (option.target ? [option.target] : [])) ?? [],
    [deviceId, groups],
  );

  const remoteSourceServerId =
    device.kind === "remote" && remoteUserAvailable ? device.sourceServerId : null;
  const remoteOnline = remoteSourceServerId
    ? devices.some((item) => item.sourceServerId === remoteSourceServerId && item.online)
    : false;
  const remote = useRemoteUserServices(remoteSourceServerId, remoteOnline);
  const localHomeDir = useServicesHomeDir(base);
  const localAnchor = useMemo<ConfigWorkspaceTarget | null>(() => {
    if (device.kind !== "local") return null;
    // The local "user" borrows a local project as the cwd required by the plug-in/skill interface (consistent with the old behavior); uses the local home when there is no local project.
    const activeLocal =
      workspacePath && !workspaceIdentity?.trim()
        ? (deviceTargets.find((target) => target.workspacePath === workspacePath) ?? {
            workspacePath,
            label: getPathLeaf(workspacePath) || workspacePath,
          })
        : undefined;
    const anchor = activeLocal ?? deviceTargets[0];
    if (anchor) return anchor;
    return localHomeDir ? { workspacePath: localHomeDir, label: localHomeDir } : null;
  }, [device.kind, deviceTargets, localHomeDir, workspaceIdentity, workspacePath]);

  const user: SettingsUserScope =
    device.kind === "local"
      ? localAnchor
        ? { status: "ready", target: localAnchor, unscopedServices: base }
        : { status: "connecting" }
      : !remoteSourceServerId
        ? { status: "unavailable" }
        : !remoteOnline || remote.failed
          ? { status: "offline" }
          : remote.services && remote.homedir
            ? {
                status: "ready",
                target: { workspacePath: remote.homedir, label: remote.homedir },
                unscopedServices: remote.services,
                cacheAuthorityKey: `source-settings:${remoteSourceServerId}`,
              }
            : { status: "connecting" };

  const syncSourceServerId =
    resolution.status === "ready" && resolution.kind === "user" && device.kind === "remote"
      ? device.sourceServerId
      : null;
  const activeDeviceId = workspaceIdentity?.trim()
    ? workspacePath
      ? (getWorkspaceSourceServerId({
          workspacePath,
          workspaceIdentity: workspaceIdentity.trim(),
          remoteTarget: activeTarget?.remoteTarget,
        }) ??
        activeTarget?.hostId ??
        null)
      : null
    : "local";
  const deviceUserKey =
    device.kind === "local"
      ? LOCAL_USER_SCOPE_KEY
      : device.sourceServerId
        ? remoteUserScopeKey(device.sourceServerId)
        : LOCAL_USER_SCOPE_KEY;
  const setSelectedScopeKey = useCallback((key: string) => setPickedKey(key), []);
  const toLocalScopeKey = useCallback(
    (pageKey: string) => (isUserScopeKey(pageKey) ? LOCAL_USER_SCOPE_KEY : pageKey),
    [],
  );
  const toPageScopeKey = useCallback(
    (localKey: string) => (localKey === LOCAL_USER_SCOPE_KEY ? deviceUserKey : localKey),
    [deviceUserKey],
  );
  return {
    groups,
    selectedScopeKey: resolution.status === "missing" ? selectedScopeKey : resolution.key,
    setSelectedScopeKey,
    resolution,
    device,
    deviceTargets,
    user,
    syncSourceServerId,
    isActiveWorkspaceDevice: activeDeviceId === deviceId,
    toLocalScopeKey,
    toPageScopeKey,
  };
}
