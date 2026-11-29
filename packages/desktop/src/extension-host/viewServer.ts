import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { INVALID_PARAMS, ProtocolError, Server } from "@modelcontextprotocol/server";
import { MCP_APPS_RESOURCE_MIME_TYPE } from "@pixcode/shared/mcp-apps";
import type { ViewCall, ViewDefinition } from "@pixcode/shared/extension-host";
import { runAsPlugin } from "#src/extension-host/runtime.js";

// Extended view writing method 1 (docs/plugins/extension-host.md §8): The host packages the ViewDefinition into an MCP server.
// Use a low-level Server: The inputSchema provided by the plug-in is an ordinary JSON Schema. The host puts it into tools/list as it is and does not verify the input parameters for the plug-in.
// resources/subscribe is answered by the host; subscription accounting and view.notify filtering are in viewHost (request layer), and the two writing methods are shared.

const SERVER_INFO = { name: "pixcode-extension-view", version: "1" } as const;
const DEFAULT_RESOURCE_MIME_TYPE = "text/plain";

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** The return value of run: the object with the content array is used as CallToolResult; other values ​​are serialized as text, and the object is put into structuredContent. */
function toCallToolResult(value: unknown) {
  if (isPlainObject(value) && Array.isArray(value.content)) return value as { content: [] };
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "null");
  return {
    content: [{ type: "text" as const, text }],
    ...(isPlainObject(value) ? { structuredContent: value } : {}),
  };
}

/**
 * The entry is read each time the view is opened. The path must be within the plug-in root directory: first judge it literally, and then judge it based on the real path (to prevent symbolic links from jumping out).
 */
export async function readViewEntry(rootPath: string, entry: string): Promise<string> {
  const target = resolve(rootPath, entry);
  const lexical = relative(rootPath, target);
  if (!lexical || lexical.startsWith("..") || isAbsolute(lexical)) {
    throw new Error(`view entry must be a file inside the plugin root: ${entry}`);
  }
  const [realRoot, realTarget] = await Promise.all([realpath(rootPath), realpath(target)]);
  const real = relative(realRoot, realTarget);
  if (!real || real.startsWith("..") || isAbsolute(real)) {
    throw new Error(`view entry resolves outside the plugin root: ${entry}`);
  }
  return readFile(realTarget, "utf8");
}

export function createHelperViewServer(params: {
  pluginId: string;
  rootPath: string;
  pageUri: string;
  definition: ViewDefinition;
  call: ViewCall;
}): Server {
  const { pluginId, rootPath, pageUri, definition, call } = params;
  const tools = definition.tools ?? {};
  const resources = definition.resources ?? {};
  const server = new Server(SERVER_INFO, {
    capabilities: { tools: {}, resources: { subscribe: true } },
  });
  server.setRequestHandler("tools/list", async () => ({
    tools: Object.entries(tools).map(([name, tool]) => ({
      name,
      ...(tool.description ? { description: tool.description } : {}),
      inputSchema: tool.inputSchema ?? { type: "object" as const, properties: {} },
    })),
  }));
  server.setRequestHandler("tools/call", async (request) => {
    const name = request.params.name;
    const tool = Object.hasOwn(tools, name) ? tools[name] : undefined;
    if (!tool) throw new ProtocolError(INVALID_PARAMS, `unknown view tool: ${name}`);
    try {
      const value = await runAsPlugin(pluginId, () =>
        tool.run(request.params.arguments ?? {}, call),
      );
      return toCallToolResult(value);
    } catch (error) {
      // Tool errors are put into the result according to MCP convention, and the reason can be obtained on the page; it is not allowed to become a protocol error.
      return { isError: true, content: [{ type: "text" as const, text: describe(error) }] };
    }
  });
  server.setRequestHandler("resources/list", async () => ({
    resources: [
      { uri: pageUri, name: pageUri, mimeType: MCP_APPS_RESOURCE_MIME_TYPE },
      ...Object.entries(resources).map(([uri, resource]) => ({
        uri,
        name: uri,
        mimeType: resource.mimeType ?? DEFAULT_RESOURCE_MIME_TYPE,
      })),
    ],
  }));
  server.setRequestHandler("resources/templates/list", async () => ({ resourceTemplates: [] }));
  server.setRequestHandler("resources/read", async (request) => {
    const uri = request.params.uri;
    if (uri === pageUri) {
      const text = await readViewEntry(rootPath, definition.entry);
      return { contents: [{ uri, mimeType: MCP_APPS_RESOURCE_MIME_TYPE, text }] };
    }
    const resource = Object.hasOwn(resources, uri) ? resources[uri] : undefined;
    if (!resource) throw new ProtocolError(INVALID_PARAMS, `unknown view resource: ${uri}`);
    const text = await runAsPlugin(pluginId, () => resource.read(call));
    if (typeof text !== "string") {
      throw new ProtocolError(INVALID_PARAMS, `view resource must return a string: ${uri}`);
    }
    return {
      contents: [{ uri, mimeType: resource.mimeType ?? DEFAULT_RESOURCE_MIME_TYPE, text }],
    };
  });
  // The subscription only needs to respond; whether to send the changes to the page is judged by the viewHost according to the subscription recorded by the request layer.
  server.setRequestHandler("resources/subscribe", async () => ({}));
  server.setRequestHandler("resources/unsubscribe", async () => ({}));
  return server;
}
