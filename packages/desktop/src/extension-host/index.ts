// The only extension process in the entire App (docs/plugins/extension-host.md): controlled by Main’s supervisor
// (main/extensionHostSupervisor.ts) Pulled up with utilityProcess.fork.
// Responsibilities: Activate the extension according to the extension declaration given by the Window Host, hold the contribution table (running status and dynamic values) and push it to the Window Host.
// The static declaration (plugin.json) is read and verified by Window Host. This process does not read the manifest (§16.1).
// This process only exchanges life cycle messages with Main through parentPort; business data only passes through the L1 port connected by Main.
import type { MessagePortMain } from "electron";
import { mainToExtensionHostMessageSchema } from "@pixcode/shared/extension-host";
import { CapabilityClient } from "#src/extension-host/capabilityClient.js";
import { ExtensionRegistry } from "#src/extension-host/registry.js";
import { ViewHost } from "#src/extension-host/viewHost.js";
import {
  enableEnvironmentProxy,
  exitHost,
  hostLog,
  installRuntimeGuards,
  postToMain,
} from "#src/extension-host/runtime.js";
import { connectWindowHost, type WindowConnection } from "#src/extension-host/windowConnection.js";

/** Time budget shared by all deactivates when exiting and scheduled restart; Main kills after 1.5 seconds. */
const DEACTIVATE_BUDGET_MS = 1_000;

installRuntimeGuards();
// Turn on environment proxies before loading any extensions (§18.1 H3): Global fetch follows the settings page's proxy with No Proxy.
enableEnvironmentProxy();

const capabilities = new CapabilityClient();
const views = new ViewHost();
let registry: ExtensionRegistry | null = null;
let connection: WindowConnection | null = null;
let disposing = false;

async function dispose(): Promise<void> {
  if (disposing) return;
  disposing = true;
  hostLog("info", "dispose requested; deactivating extensions");
  connection?.dispose();
  connection = null;
  await registry?.deactivateAll(DEACTIVATE_BUDGET_MS);
  hostLog("info", "extension host exiting");
  exitHost(0);
}

process.parentPort.on("message", (event: Electron.MessageEvent) => {
  const parsed = mainToExtensionHostMessageSchema.safeParse(event.data);
  if (!parsed.success) {
    hostLog("warn", "ignored an invalid control message from main");
    return;
  }
  const message = parsed.data;
  if (message.type === "extension-host/probe") {
    // Survival detection is responded to by the event loop of this process: it will not be executed when the extension writes an infinite loop.
    postToMain({ type: "extension-host/probe-ack", seq: message.seq });
    return;
  }
  if (message.type === "extension-host/init") {
    if (registry) return;
    registry = new ExtensionRegistry(message.gen, capabilities, views, (reason) =>
      postToMain({ type: "extension-host/request-restart", reason }),
    );
    hostLog("info", `extension host started gen=${message.gen} pid=${process.pid}`);
    postToMain({ type: "extension-host/ready", gen: message.gen });
    return;
  }
  if (message.type === "extension-host/attach-window") {
    const port = event.ports[0] as MessagePortMain | undefined;
    if (!registry || !port || disposing) return;
    // Main only holds one Window Host at a time; when a new port arrives, it replaces the old connection.
    connection?.dispose();
    connection = connectWindowHost({
      port,
      gen: message.gen,
      registry,
      views,
      capabilities,
      onClosed: (closed) => {
        if (connection === closed) connection = null;
      },
    });
    return;
  }
  if (message.type === "extension-host/dispose") {
    void dispose();
  }
});
