import http from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { resolveRuntimePixCodeEndpointOrigin } from "@pixcode/shared/pixcodeEndpoint";
import { createSitesApi } from "./api.ts";
import { createSitesServer } from "./server.ts";

const REQUEST_TIMEOUT_MS = 15_000;

// The official plug-in host is started through the exported main; direct connection during import will be judged as an invalid entry by the host.
export async function main(): Promise<void> {
  // The host configures the network outlet to the child process via HTTP(S)_PROXY / NO_PROXY. The built-in fetch does not read by default and must be opened explicitly.
  // This API is only available since Node 24.14 (the built-in Node on the desktop is sufficient), and @types/node 24.12 has not yet been declared.
  (
    http as typeof http & { setGlobalProxyFromEnv?: () => void }
  ).setGlobalProxyFromEnv?.();
  const dist = dirname(fileURLToPath(import.meta.url));
  const pluginRoot = join(dist, "..");
  const manifest = JSON.parse(
    await readFile(join(pluginRoot, ".pixcode-plugin", "plugin.json"), "utf8"),
  ) as { version: string };

  const server = createSitesServer({
    version: manifest.version,
    // It has the same caliber as the host when verifying the official MCP target; the host will not provide an identity header when the target is inconsistent.
    api: createSitesApi({
      origin: resolveRuntimePixCodeEndpointOrigin(process.env),
      // The panel is only available on the desktop, and it will always be set on the desktop; the plug-in's own version number is not the PixCode version and will not be used to replace it.
      appVersion: process.env.PIXCODE_APP_VERSION?.trim() ?? "",
      fetch: globalThis.fetch,
      timeoutMs: REQUEST_TIMEOUT_MS,
    }),
    panelPath: join(dist, "ui", "panel.html"),
    commandsDir: join(pluginRoot, "commands"),
  });

  let stopping = false;
  const close = () => {
    if (stopping) return;
    stopping = true;
    void server.close();
  };
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
  process.stdin.once("end", close);
  await server.connect(new StdioServerTransport());
}

// Keep the usage of independent Node process starting directly.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await main();
}
