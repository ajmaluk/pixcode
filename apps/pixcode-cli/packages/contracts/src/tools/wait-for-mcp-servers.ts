// ============================================================
// WaitForMcpServers Tool - Wait for MCP servers that are still connected
// ============================================================
//
// There is no connection announcement when ToolSearch is closed, and the model relies on this tool to wait for the server that is still connected.
// The input schema and description are fixed bytes (the tools section enters the cache prefix). For rules, see docs/mcp-async-tool-catalog-cache.md.

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

export const WAIT_FOR_MCP_SERVERS_TOOL_NAME = "WaitForMcpServers";

export const WaitForMcpServersInputSchema = z.object({
  servers: z
    .array(z.string())
    .optional()
    .describe("Server names to wait for (default: all pending)"),
});

export type WaitForMcpServersInput = z.infer<typeof WaitForMcpServersInputSchema>;

export const WaitForMcpServersInputJsonSchema = toToolJsonSchema(WaitForMcpServersInputSchema);

export const WaitForMcpServersOutputSchema = z
  .object({
    ready: z.boolean(),
    connected: z.array(z.string()),
    failed: z.array(z.string()),
    stillPending: z.array(z.string()),
    needsAuth: z.array(z.string()),
    disabled: z.array(z.string()),
    unknown: z.array(z.string()),
    /** The is_error of the provider is determined by the isError of the result; when it is not ready, the result text is given to the model as usual. */
    isError: z.boolean(),
  })
  .strict();

export type WaitForMcpServersOutput = z.infer<typeof WaitForMcpServersOutputSchema>;

export const WaitForMcpServersOutputJsonSchema = toToolJsonSchema(WaitForMcpServersOutputSchema);
