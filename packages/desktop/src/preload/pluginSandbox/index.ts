import { ipcRenderer } from "electron";
import { PluginSandboxChannels } from "@pixcode/shared";

/**
 * Plugin UI sandbox guest preload. Just do one thing: pass the MessagePort sent by main through window.postMessage
 * Transfer it to the trusted relay shell as it is (contextBridge will wrap the MessagePort into a Proxy, losing the native method, for the same reason as preload/index.ts).
 * Does not expose any contextBridge API; the plug-in iframe is in a subframe in the shell, and nodeIntegrationInSubFrames=false,
 * Therefore this code only runs in the top-level frame of the shell.
 */
const PLUGIN_SANDBOX_SCHEME = "pixcode-sandbox:";

if (window.location.protocol === PLUGIN_SANDBOX_SCHEME && window.top === window) {
  ipcRenderer.on(
    PluginSandboxChannels.Init,
    (event, payload: { sandboxId?: unknown; initId?: unknown; allow?: unknown }) => {
      if (
        typeof payload?.sandboxId !== "string" ||
        typeof payload?.initId !== "number" ||
        event.ports.length !== 1
      ) {
        return;
      }
      window.postMessage(
        {
          type: "init",
          sandboxId: payload.sandboxId,
          initId: payload.initId,
          ...(typeof payload.allow === "string" ? { allow: payload.allow } : {}),
        },
        window.location.origin,
        event.ports,
      );
    },
  );
}
