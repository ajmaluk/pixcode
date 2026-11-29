import { InternalChannels } from "@pixcode/shared";
import type {
  PluginSandboxPlatformPort,
  PluginSandboxPortsEvent,
  PluginSandboxTransportPort,
} from "@pixcode/shared/mcp-apps";

/**
 * The plug-in sandbox platform port of the desktop renderer: the native operation delegates the preload namespace, and the JSON-RPC port passes through preload
 * window.postMessage transfer arrives (MessagePort cannot pass contextBridge, same as remoteWorkspaceServicePortBridge).
 * When the old preload does not have pixcodePluginSandbox, it returns undefined, and the UI falls back to "Plug-in UI is not supported".
 */
export function createDesktopPluginSandboxPlatform(): PluginSandboxPlatformPort | undefined {
  const bridge = window.pixcodePluginSandbox;
  if (!bridge) return undefined;
  return {
    supportsRetainedMove: bridge.supportsRetainedMove,
    ...(bridge.setExecutionActive ? { setExecutionActive: bridge.setExecutionActive } : {}),
    ...(bridge.copyImage
      ? {
          copyImage: (input: import("@pixcode/shared/mcp-apps").PluginSandboxCaptureRequest) =>
            bridge.copyImage!(input),
        }
      : {}),
    getOwnerWebContentsId: () => bridge.getOwnerWebContentsId(),
    disposeSandbox: (sandboxId, initId) => bridge.disposeSandbox(sandboxId, initId),
    consumeUserGesture: (sandboxId) => bridge.consumeUserGesture(sandboxId),
    onPorts(handler) {
      const listener = (event: MessageEvent) => {
        const parsed = parsePluginSandboxPortsMessage(event);
        if (parsed) handler(parsed);
      };
      window.addEventListener("message", listener);
      return () => window.removeEventListener("message", listener);
    },
  };
}

export function parsePluginSandboxPortsMessage(event: {
  source?: unknown;
  data: unknown;
  ports: readonly MessagePort[];
}): PluginSandboxPortsEvent | null {
  if (event.source !== undefined && event.source !== window) return null;
  const data = event.data as { type?: unknown; sandboxId?: unknown; initId?: unknown };
  const port = event.ports[0];
  if (
    typeof data !== "object" ||
    data === null ||
    data.type !== InternalChannels.PluginSandboxPorts ||
    typeof data.sandboxId !== "string" ||
    typeof data.initId !== "number" ||
    !port ||
    event.ports.length !== 1
  ) {
    return null;
  }
  return {
    sandboxId: data.sandboxId,
    initId: data.initId,
    port: port as PluginSandboxTransportPort,
  };
}
