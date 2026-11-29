#!/usr/bin/env node
import http from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { searchImages } from "../lib/search.js";

function createImageSearchServer(): McpServer {
  const server = new McpServer({
    name: "image_search",
    version: "0.1.2",
  });

  server.registerTool(
    "image_search",
    {
      title: "Search Images",
      description:
        "Search public Creative Commons and open-license reference images, illustrations, and photography by keyword.",
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
        idempotentHint: true,
      },
      inputSchema: {
        query: z.string().min(1).describe("Keywords describing the image to find."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(15)
          .optional()
          .describe("Maximum number of results to return (1-15, defaults to 8)."),
        source: z
          .enum(["all", "wikimedia", "openverse"])
          .optional()
          .describe("Optional catalog filter; defaults to searching all sources."),
      },
    },
    async ({ query, limit, source }): Promise<CallToolResult> => {
      try {
        const response = await searchImages({ query, limit, source });
        return {
          content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: error instanceof Error ? error.message : String(error),
            },
          ],
        };
      }
    },
  );

  return server;
}

// The desktop packaged state is dynamically imported through __pixcode-plugin-host and calls main(); failure to export main() will cause the host to report an error and exit immediately after startup.
export async function main(): Promise<void> {
  (http as typeof http & { setGlobalProxyFromEnv?: () => void }).setGlobalProxyFromEnv?.();
  const server = createImageSearchServer();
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

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
