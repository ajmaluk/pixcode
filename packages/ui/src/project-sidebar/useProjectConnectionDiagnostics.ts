import { useMemo } from "react";
import {
  remoteHostIdFromWorkspaceIdentity,
  type ProjectSidebarProps,
  type RemoteProjectDirectory,
} from "@/project-sidebar/contract.js";

const NO_READ_ERRORS: ReadonlyMap<string, string> = new Map();

/**
 * Only the connection errors between the Host projection and the old workspace are merged; the connection progress is directly read from the operation log of the connection management service for details.
 * Reason for repair: Originally, the requestId text log was subscribed here, but the channel Host was not injected, the Main was not registered, and the sidebar always got an empty log.
 * readErrors is the latest failure to read the project tree by Host in the sidebar, which is only used as a project error when the device is online.
 */
export function useProjectConnectionDiagnostics(
  directory: RemoteProjectDirectory,
  props: ProjectSidebarProps,
  readErrors: ReadonlyMap<string, string> = NO_READ_ERRORS,
) {
  return useMemo(
    () =>
      new Map(
        directory.hosts.map((host) => {
          const keys = new Set<string>(
            Object.keys(props.remoteWorkspaceErrorByWorkspaceKey ?? {})
              .concat(props.reconnectingRemoteWorkspaceKeys ?? [])
              .filter((key) => remoteHostIdFromWorkspaceIdentity(key) === host.id),
          );
          for (const entry of directory.entries)
            if (entry.hostId === host.id && entry.legacyWorkspace?.workspaceIdentity)
              keys.add(entry.legacyWorkspace.workspaceIdentity);
          return [
            host.id,
            {
              // Bug reason: The project reading of the online device failed (for example, the remote SQLite could not be opened) and was discarded.
              // Item lines can only be deduced as "Connecting" without errors. This read error is used instead when online and is displayed as "Connection failed".
              error:
                host.connectionStatus === "online"
                  ? readErrors.get(host.id)
                  : host.lastConnectionError ||
                    [...keys]
                      .map((key) => props.remoteWorkspaceErrorByWorkspaceKey?.[key])
                      .find(Boolean),
            },
          ];
        }),
      ),
    [
      directory,
      props.remoteWorkspaceErrorByWorkspaceKey,
      props.reconnectingRemoteWorkspaceKeys,
      readErrors,
    ],
  );
}
