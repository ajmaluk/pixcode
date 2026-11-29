import { readFile } from "node:fs/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import {
  COMMANDS_URI,
  DELETE_SITE_TOOL,
  PANEL_MIME,
  PANEL_URI,
  RENAME_SITE_TOOL,
  RESOURCE_MIME,
  SET_SITE_BADGE_TOOL,
  type SitesResult,
} from "../contract.ts";
import type { SitesApi } from "./api.ts";
import { readCommands } from "./commands.ts";
import { resourcePath } from "./routes.ts";

const SITE_ID = "^[1-9][0-9]{0,19}$";
const SITE_ID_RE = new RegExp(SITE_ID);
const MAX_NAME_LENGTH = 100;
// The prefix is ​​normalized by the server (lowercase, non-[a-z0-9] changed to -, truncated by 30), and only input that is obviously too long is blocked here.

// Click "Copy" on the page and the authorization will not pop up: the host will add allow="clipboard-write" to the iframe accordingly.
const PANEL_META = { ui: { permissions: { clipboardWrite: {} } } };
// Tools are only adjusted for the page: The host does not put app-only tools into the tool list of the model, and the Agent still uses Skill + CLI.
const APP_ONLY = { ui: { visibility: ["app"] } };

const TOOLS = [
  {
    name: RENAME_SITE_TOOL,
    title: "Rename site",
    description:
      "Change the display name of a PixCode Sites site. The domain does not change.",
    inputSchema: {
      type: "object" as const,
      properties: {
        siteId: { type: "string", pattern: SITE_ID },
        name: { type: "string", minLength: 1, maxLength: MAX_NAME_LENGTH },
      },
      required: ["siteId", "name"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
    _meta: APP_ONLY,
  },
  {
    name: SET_SITE_BADGE_TOOL,
    title: "Show or hide the PixCode badge",
    description: "Hide or show the PixCode badge on a PixCode Sites site.",
    inputSchema: {
      type: "object" as const,
      properties: {
        siteId: { type: "string", pattern: SITE_ID },
        hidden: { type: "boolean" },
      },
      required: ["siteId", "hidden"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
    _meta: APP_ONLY,
  },
  {
    name: DELETE_SITE_TOOL,
    title: "Delete site",
    description:
      "Permanently delete a PixCode Sites site: its address returns 404 at once and it cannot be restored.",
    inputSchema: {
      type: "object" as const,
      properties: { siteId: { type: "string", pattern: SITE_ID } },
      required: ["siteId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    },
    _meta: APP_ONLY,
  },
];

export interface SitesServerOptions {
  version: string;
  api: SitesApi;
  /** The constructed panel page `dist/ui/panel.html`. */
  panelPath: string;
  /** The `commands/` directory of the plugin. */
  commandsDir: string;
}

/**
 * Do not write server instructions: The model should not know this server, and there is no model-oriented tool for reading resources.
 * To read resources, the resources of the host processing page are read without tool approval, and polling will not pop up; to write tools (rename, subscript, prefix, delete), the existing approval chain of the host is passed.
 */
export function createSitesServer(options: SitesServerOptions): Server {
  const server = new Server(
    { name: "pixcode-site", version: options.version },
    { capabilities: { resources: {}, tools: {} } },
  );

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: PANEL_URI,
        name: "Sites",
        mimeType: PANEL_MIME,
        _meta: PANEL_META,
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const { uri } = request.params;
    if (uri === PANEL_URI) {
      const text = await readFile(options.panelPath, "utf8");
      return {
        contents: [{ uri, mimeType: PANEL_MIME, text, _meta: PANEL_META }],
      };
    }
    if (uri === COMMANDS_URI) {
      const commands = await readCommands(options.commandsDir);
      return json(uri, { data: commands });
    }
    const path = resourcePath(uri);
    if (!path)
      throw new McpError(ErrorCode.InvalidParams, `Unknown resource: ${uri}`);
    return json(uri, await options.api(request.params._meta, "GET", path));
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, _meta } = request.params;
    const args = request.params.arguments ?? {};
    const siteId = args.siteId;
    if (typeof siteId !== "string" || !SITE_ID_RE.test(siteId))
      throw new McpError(ErrorCode.InvalidParams, "siteId must be a site id");
    let patch: Record<string, unknown> | undefined;
    if (name === DELETE_SITE_TOOL) {
      patch = undefined;
    } else if (name === RENAME_SITE_TOOL) {
      // The length and content are verified by the server (3001/3611), only the type is blocked here.
      if (typeof args.name !== "string")
        throw new McpError(ErrorCode.InvalidParams, "name");
      patch = { name: args.name };
    } else if (name === SET_SITE_BADGE_TOOL) {
      if (typeof args.hidden !== "boolean")
        throw new McpError(ErrorCode.InvalidParams, "hidden");
      patch = { badgeHidden: args.hidden };
    } else {
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${name}`);
    }
    const result = patch
      ? await options.api(_meta, "PATCH", `/api/v1/sites/${siteId}`, patch)
      : await options.api(_meta, "DELETE", `/api/v1/sites/${siteId}`);
    return {
      content: [{ type: "text" as const, text: JSON.stringify(result) }],
      structuredContent: result,
      ...("error" in result ? { isError: true } : {}),
    };
  });

  return server;
}

function json(uri: string, result: SitesResult) {
  return {
    contents: [{ uri, mimeType: RESOURCE_MIME, text: JSON.stringify(result) }],
  };
}
