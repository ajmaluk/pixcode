import { MessagePortProtocol, ChannelClient } from "@pixcode/rpc";
import type { IServiceAccessor } from "@pixcode/services";
import { RemoteServiceAccess } from "./remoteServiceAccess.js";
import { isRendererProductionBuild } from "./rendererLoggingEnv.js";

function logMessagePortDebug(message: string): void {
  // Suppress renderer connection logs in production builds to avoid synchronous console overhead on window startup and reconnect paths.
  if (isRendererProductionBuild()) {
    return;
  }
  console.log(message);
}

export interface MessagePortServiceConnection {
  services: IServiceAccessor;
  dispose: (reason?: Error) => void;
}

/**
 * Creates a MessagePort service connection with an explicit lifecycle.
 *
 * When a scoped remote session rotates, both ChannelClient and the underlying port must be disposed;
 * otherwise pending RPCs on the old attachment never settle and continue occupying upper-layer dedup state.
 */
export function createMessagePortServiceConnection(
  port: MessagePort,
  options: {
    sourceServerManagementService?: boolean;
    deviceSyncStateService?: boolean;
    extensionsService?: boolean;
    managedWorktreeService?: boolean;
  } = {},
): MessagePortServiceConnection {
  logMessagePortDebug("[messageport] creating protocol and client...");
  const protocol = new MessagePortProtocol(port);
  const client = new ChannelClient(protocol);
  client.onDidInitialize(() => {
    logMessagePortDebug("[messageport] ChannelClient received Initialize from server");
  });
  logMessagePortDebug("[messageport] client created, waiting for Initialize...");

  const services = new RemoteServiceAccess(client, options);
  let disposed = false;
  return {
    services,
    dispose: (reason?: Error) => {
      if (disposed) {
        return;
      }
      disposed = true;
      client.dispose(reason);
      protocol.disconnect();
    },
  };
}

/**
 * Connect to services over MessagePort.
 *
 * In Desktop mode, utilityProcess (or a remote proxy in the main process) exposes
 * ChannelServer over MessagePort, and the renderer uses this function to establish a ChannelClient connection.
 */
export function connectViaMessagePort(
  port: MessagePort,
  options: {
    sourceServerManagementService?: boolean;
    deviceSyncStateService?: boolean;
    extensionsService?: boolean;
    managedWorktreeService?: boolean;
  } = {},
): IServiceAccessor {
  return createMessagePortServiceConnection(port, options).services;
}
