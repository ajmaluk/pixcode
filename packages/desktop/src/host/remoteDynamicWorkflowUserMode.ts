import type { DynamicWorkflowMode, RemoteTarget } from "@pixcode/shared";
import type { IPixCodeAgentService } from "@pixcode/services";

/**
 * Push the user's choice of dynamic workflow to the remote Host (docs/dynamic-workflow/launch.md "The user's choice").
 *
 * desktop-attached remote Host (SSH/WSL/Docker) cannot read the desktop's settings file, and the selection can only be pushed by desktop:
 * Push once when building remote workspace services. After the local Host receives the selection change signal, it will push to all online connections in this window.
 * The standalone server has its own setting authority and is not pushed. A single connection failure (the old version does not recognize this method and the connection is disconnected) is only reported.
 * It does not affect other connections, nor does it block the establishment of remote connections.
 */
export async function pushDynamicWorkflowUserModeToRemoteHosts(
  connections: ReadonlyArray<{
    target: RemoteTarget;
    pixcodeAgentService: Pick<IPixCodeAgentService, "syncDynamicWorkflowUserMode">;
  }>,
  mode: DynamicWorkflowMode | undefined,
  onError: (error: unknown) => void,
): Promise<void> {
  await Promise.all(
    connections
      .filter((connection) => connection.target.kind !== "server")
      .map(async (connection) => {
        try {
          await connection.pixcodeAgentService.syncDynamicWorkflowUserMode(mode ? { mode } : {});
        } catch (error) {
          onError(error);
        }
      }),
  );
}
