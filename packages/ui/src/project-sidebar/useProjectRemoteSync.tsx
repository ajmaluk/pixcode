import { useCallback } from "react";
import { RefreshCw } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import {
  buildRemoteHostWorkspaceIdentity,
  type ProjectRowAction,
  type RemoteProjectDirectory,
  type VirtualProject,
} from "@/project-sidebar/contract.js";
import {
  resolveDataSyncEntrySourceServerId,
  useDataSyncEntry,
  type DataSyncEntryCategory,
} from "@/data-sync/index.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";

const LABEL_ID: Record<DataSyncEntryCategory, string> = {
  skills: "remote.syncSkills",
  mcp: "remote.syncMcp",
  plugins: "remote.syncPlugins",
};

/**
 * The synchronization item of the remote project menu in the sidebar: open the data synchronization pop-up window, locate the device where the project is located and the selected category, and MCP performs workspace mapping according to the project.
 * Only provided when the device is online; the pop-up window is read and written through the device's source-settings attachment, and no tab, connection or agent is created for displaying the menu.
 */
export function useProjectRemoteSync(directory: RemoteProjectDirectory) {
  const entry = useDataSyncEntry();
  // The first new creation will complete the local tab category; the synchronization menu only consumes the remote directory mapping and cannot redraw all items.
  const localWorkspacePaths = useOptionalTabStore(
    useShallow(
      (state) =>
        new Map(
          state.tabs
            .filter(isWorkspaceTab)
            .flatMap((tab) =>
              tab.workspaceIdentity && tab.localWorkspacePath
                ? [[tab.workspaceIdentity, tab.localWorkspacePath] as const]
                : [],
            ),
        ),
    ),
  );
  const { intl } = usePixCodeIntl();
  // ProjectSidebarNode does memo based on shallow comparison of attributes; actions changing references will cause the task activity to redraw all project nodes.
  const { available, open } = entry;
  const actions = useCallback(
    (project: VirtualProject): ProjectRowAction[] => {
      const host = directory.hosts.find(
        (item) => item.id === project.hostId && item.connectionStatus === "online",
      );
      if (!host || !available) return [];
      return project.roots.flatMap((root, index) => {
        const identity = buildRemoteHostWorkspaceIdentity(host.id, root.rootPath);
        const sourceServerId = resolveDataSyncEntrySourceServerId({
          workspacePath: root.rootPath,
          workspaceIdentity: identity,
          remoteTarget: host.target,
        });
        if (!sourceServerId) return [];
        const localWorkspacePath = localWorkspacePaths.get(identity);
        return (["skills", "mcp", "plugins"] as const).map((category) => ({
          id: `sync-${category}-${index}`,
          icon: RefreshCw,
          label: `${intl.formatMessage({ id: LABEL_ID[category] })}${project.roots.length > 1 ? ` · ${root.rootPath}` : ""}`,
          run: () =>
            open({
              sourceServerId,
              category,
              ...(localWorkspacePath
                ? {
                    workspace: {
                      sourceWorkspacePath: localWorkspacePath,
                      targetWorkspacePath: root.rootPath,
                    },
                  }
                : {}),
            }),
        }));
      });
    },
    [directory.hosts, available, open, localWorkspacePaths, intl],
  );
  return { actions, dialog: entry.dialog };
}
