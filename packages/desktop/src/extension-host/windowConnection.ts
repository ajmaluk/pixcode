import type { MessagePortMain } from "electron";
import {
  ChannelClient,
  ChannelServer,
  MessagePortProtocol,
  ProxyChannel,
  type Event,
  type MessagePortLike,
  type MessagePortPayload,
} from "@pixcode/rpc";
import {
  EXTENSION_HOST_CHANNEL,
  EXTENSION_WINDOW_CHANNEL,
  closeViewInputSchema,
  commandInvocationSchema,
  extensionDeclarationsSchema,
  openViewInputSchema,
  viewRequestInputSchema,
  type ContributionMessage,
  type IExtensionHostChannel,
  type IExtensionWindowChannel,
  type ViewNotification,
} from "@pixcode/shared/extension-host";
import type { CapabilityClient } from "#src/extension-host/capabilityClient.js";
import type { ExtensionRegistry } from "#src/extension-host/registry.js";
import type { ViewHost } from "#src/extension-host/viewHost.js";
import { hostLog } from "#src/extension-host/runtime.js";

// L1 connection (docs/plugins/extension-host.md §3.2): The Main port runs bidirectional @pixcode/rpc.
// This process provides the extension-host channel and proxies the extension-window channel of the Window Host.

function wrapPort(port: MessagePortMain): MessagePortLike {
  return {
    addEventListener: (_type, listener: (e: { data: MessagePortPayload }) => void) =>
      port.on("message", listener),
    removeEventListener: (_type, listener: (e: { data: MessagePortPayload }) => void) =>
      port.off("message", listener),
    postMessage: (data) => port.postMessage(data),
    start: () => port.start(),
    close: () => port.close(),
  };
}

export interface WindowConnection {
  dispose(): void;
}

export function connectWindowHost(params: {
  port: MessagePortMain;
  gen: number;
  registry: ExtensionRegistry;
  views: ViewHost;
  capabilities: CapabilityClient;
  onClosed: (connection: WindowConnection) => void;
}): WindowConnection {
  const protocol = new MessagePortProtocol(wrapPort(params.port));
  const server = new ChannelServer(protocol, "extension-host");
  const client = new ChannelClient(protocol);
  const hostChannel: IExtensionHostChannel = {
    setDeclarations: (declarations) =>
      params.registry.setDeclarations(extensionDeclarationsSchema.parse(declarations)),
    executeCommand: (input) => params.registry.executeCommand(commandInvocationSchema.parse(input)),
    // The newly connected party first receives a snapshot and then the increment.
    onDynamicContributions: () =>
      ((listener: (message: ContributionMessage) => void) => {
        listener(params.registry.snapshot());
        return params.registry.onMessage(listener);
      }) satisfies Event<ContributionMessage>,
    openView: (input) => params.registry.openView(openViewInputSchema.parse(input)),
    viewRequest: (input) => params.views.request(viewRequestInputSchema.parse(input)),
    closeView: (input) => params.views.close(closeViewInputSchema.parse(input).instanceId),
    onDynamicViewNotifications: () =>
      ((listener: (notification: ViewNotification) => void) =>
        params.views.onNotification(listener)) satisfies Event<ViewNotification>,
  };
  server.registerChannel(EXTENSION_HOST_CHANNEL, ProxyChannel.fromService(hostChannel));
  const windowChannel = ProxyChannel.toService<IExtensionWindowChannel>(
    client.getChannel(EXTENSION_WINDOW_CHANNEL),
  );
  params.capabilities.attach(windowChannel);
  let disposed = false;
  const connection: WindowConnection = {
    dispose() {
      if (disposed) return;
      disposed = true;
      params.capabilities.detach();
      // View instances are opened for pages of this Window Host; no one will use them after changing the Window Host.
      void params.views.closeAll();
      server.dispose();
      client.dispose();
      protocol.disconnect();
    },
  };
  params.port.once("close", () => {
    if (disposed) return;
    hostLog("info", `window host disconnected gen=${params.gen}`);
    connection.dispose();
    params.onClosed(connection);
  });
  hostLog("info", `window host connected gen=${params.gen}`);
  return connection;
}
