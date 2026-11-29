import { useCallback, type ReactNode } from "react";
import type { RemoteTarget } from "@pixcode/shared";
import { isDataSyncEntryRemoteTarget } from "@/data-sync/domain/entry.js";
import {
  useDataSyncDeviceOnline,
  useDataSyncEntry,
  type DataSyncEntryCategory,
} from "@/data-sync/ui/DataSyncEntry.js";

/**
 * "Remote context" of skills, MCP, and plug-in settings pages: When the current target is a connected SSH/WSL/Docker remote workspace,
 * Display the "Current Remote Workspace" prompt. See `useSettingsDataSyncEntry` for the display conditions of the synchronization button.
 */
export function shouldShowRemoteSyncActions(params: {
  remoteSessionId?: string | null;
  remoteTarget?: RemoteTarget | null;
  isWebRemoteControl?: boolean;
}): boolean {
  if (params.isWebRemoteControl) return false;
  return Boolean(
    params.remoteSessionId?.trim() && isDataSyncEntryRemoteTarget(params.remoteTarget),
  );
}

/** Target description in "Current remote workspace: {target}". */
export function formatRemoteSyncTargetLabel(
  remoteTarget: RemoteTarget,
  workspacePath: string,
): string {
  const target =
    remoteTarget.kind === "ssh"
      ? `${remoteTarget.username}@${remoteTarget.host}${remoteTarget.port ? `:${remoteTarget.port}` : ""}`
      : remoteTarget.kind === "wsl"
        ? ["WSL", remoteTarget.distro, remoteTarget.user?.trim()].filter(Boolean).join(" · ")
        : remoteTarget.kind === "docker"
          ? `Docker · ${remoteTarget.container}`
          : remoteTarget.kind;
  return workspacePath ? `${target} · ${workspacePath}` : target;
}

/**
 * The synchronization button on the skills, MCP, and plug-in settings page: Open the data synchronization pop-up window and locate the category of the page.
 * Display conditions: The "user" of an online remote device is selected in the Scope menu (the caller passes in its sourceServerId at this time).
 * The setting page entry does not pass the workspace mapping (MCP only does home rewriting).
 * `onPushFinished` is used to refresh the list of this page (classified afterPush only refreshes the running state of the open projects on the device).
 */
export function useSettingsDataSyncEntry(params: {
  category: DataSyncEntryCategory;
  sourceServerId: string | null | undefined;
  onPushFinished?(): void | Promise<void>;
}): { visible: boolean; disabled: boolean; open(): void; dialog: ReactNode } {
  const entry = useDataSyncEntry({ onPushFinished: params.onPushFinished });
  const sourceServerId = entry.available ? (params.sourceServerId ?? null) : null;
  const online = useDataSyncDeviceOnline(sourceServerId);
  const { category } = params;
  const { open: openEntry } = entry;
  const open = useCallback(() => {
    if (sourceServerId) openEntry({ sourceServerId, category });
  }, [category, openEntry, sourceServerId]);
  return { visible: Boolean(sourceServerId), disabled: !online, open, dialog: entry.dialog };
}
