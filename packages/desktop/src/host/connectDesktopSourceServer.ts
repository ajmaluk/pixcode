import type { IBotsService, ServiceCollection } from "@pixcode/services";
import type { DynamicWorkflowMode, WindowHostAttachmentScope } from "@pixcode/shared";
import {
  connectServerRemoteOverDuplex,
  type ServerRemoteConnection,
  type ServerRemoteDuplexConnectionOptions,
} from "./serverRemoteConnection.js";
import { createWindowTopicResourceRelay } from "./windowTopicResourceRelay.js";

/** Desktop private review and setting initialization follow the physical Source connection and are re-established each time the connection is reconnected. */
export async function connectDesktopSourceServer(
  options: ServerRemoteDuplexConnectionOptions,
  deps: {
    connectServer?: typeof connectServerRemoteOverDuplex;
    resolveServices(scope: WindowHostAttachmentScope): ServiceCollection;
    getBots(): IBotsService | undefined;
    readDynamicWorkflowMode(): Promise<DynamicWorkflowMode | undefined>;
    onModeSyncError(error: unknown): void;
  },
): Promise<ServerRemoteConnection> {
  let connection: ServerRemoteConnection | undefined;
  const relay = createWindowTopicResourceRelay({
    getPeerAgentService: () => connection?.services.pixcodeAgentService,
    resolveServices: deps.resolveServices,
    getBots: deps.getBots,
  });
  try {
    connection = await (deps.connectServer ?? connectServerRemoteOverDuplex)({
      ...options,
      topicResourceChannel: relay.channel,
      onClose(event) {
        relay.dispose();
        options.onClose?.(event);
      },
    });
    // The old link is pushed when the logical handle is first established; after migration, it must be synchronized before each generation of physical connection is released.
    // Otherwise, the manager will automatically reconnect and change services directly, and the current user selection of Desktop will be lost.
    try {
      const mode = await deps.readDynamicWorkflowMode().catch(() => undefined);
      await connection.services.pixcodeAgentService.syncDynamicWorkflowUserMode(
        mode ? { mode } : {},
      );
    } catch (error) {
      // Old versions of Source remain connectable when they do not recognize this method, consistent with the existing workflow synchronization compatibility policy.
      deps.onModeSyncError(error);
    }
    const connected = connection;
    return {
      serverInfo: connected.serverInfo,
      services: connected.services,
      dispose() {
        relay.dispose();
        connected.dispose();
      },
    };
  } catch (error) {
    relay.dispose();
    connection?.dispose();
    throw error;
  }
}
