// App-side plug-in host query: plugins/readUserOptions and plugins/mentionItems (plugin-host-queries module).
// Specifications: apps/pixcode-cli/docs/design/v2/plugin-compat.md "App Read Extension Settings" "Composer Mention Items";
// General design docs/plugins/extension-host.md §16.6, §16.7.
//
// Do not create a logger at the top level of the module: this file can be reached through pixcodeAgent to Renderer, and createServiceLogger will produce a white screen when reading process.pid.
// The result of readPluginUserOptions contains sensitive values, so no logging is done here.
//
// The exposure of the two methods is different:
// - getPluginMentionItems is hung on IPixCodeAgentService (exposed via RPC along with the PixCodeAgent channel), and the tool calls the authorization chain of the session.
// - readPluginUserOptions only in the Window Host process: pixcodeAgentService put it into the side table, node.ts
//   getPluginUserOptionsReader(services) is taken out and handed over to the extension gateway as a dependency. It is not a property of any registered service object,
//   ProxyChannel is dispatched by attribute name, so any RPC channel cannot be adjusted (structurally fail-closed, not stripped by blacklist).
import {
  pixcodePluginsMentionItemsParamsSchema,
  pixcodePluginsMentionItemsResultSchema,
  pixcodePluginsReadUserOptionsParamsSchema,
  pixcodePluginsReadUserOptionsResultSchema,
  pixcodeProtocolMethods,
  type PixCodePluginMentionItem,
  type PixCodePluginsReadUserOptionsResult,
} from "@pixcode/shared";
import type { PixCodeAgentWorkspaceTarget } from "#src/pixcode-agent/pixcodeAgentPluginParams.js";
import type { PixCodeProtocolClient } from "#src/pixcode-agent/pixcodeProtocolClient.js";

/** JSON-RPC method-not-found: The old CLI does not recognize the query method. */
const METHOD_NOT_FOUND_CODE = -32601;

export interface PixCodeAgentReadPluginUserOptionsParams {
  pluginId: string;
}

/** `supported: false`: The old CLI does not have plugins/readUserOptions, the caller only uses non-sensitive values. */
export type PixCodeAgentPluginUserOptionsResult =
  | { supported: true; values: PixCodePluginsReadUserOptionsResult["values"] }
  | { supported: false };

export interface PixCodeAgentPluginMentionItemsParams extends PixCodeAgentWorkspaceTarget {
  sessionId: string;
  pluginId: string;
  /** The original tool name on the plugin MCP server (manifest `target.tool`). */
  tool: string;
  query: string;
}

/** `supported: false`: The old CLI does not have plugins/mentionItems, and the `@` panel does not display this group. */
export type PixCodeAgentPluginMentionItemsResult =
  | { supported: true; items: PixCodePluginMentionItem[] }
  | { supported: false };

/** Only held within the Window Host process; not registered as a service or hung on any service object. */
export interface PluginUserOptionsReader {
  readPluginUserOptions(
    params: PixCodeAgentReadPluginUserOptionsParams,
  ): Promise<PixCodeAgentPluginUserOptionsResult>;
}

export interface PluginHostQueriesClientDeps {
  /** The native CLI of the plug-in management interface: user layer settings have nothing to do with the workspace, and follow the same process as plug-in management on the settings page. */
  getPluginManagementClient(): Promise<PixCodeProtocolClient>;
  /** existing-only: the workspace CLI that holds the session; when there is no running CLI, runtime-unavailable is thrown and the process is not started. */
  getExistingClient(target: PixCodeAgentWorkspaceTarget): Promise<PixCodeProtocolClient>;
}

export interface PluginHostQueriesClient extends PluginUserOptionsReader {
  getPluginMentionItems(
    params: PixCodeAgentPluginMentionItemsParams,
  ): Promise<PixCodeAgentPluginMentionItemsResult>;
}

export function createPluginHostQueriesClient(
  deps: PluginHostQueriesClientDeps,
): PluginHostQueriesClient {
  return {
    async readPluginUserOptions(params) {
      const wire = pixcodePluginsReadUserOptionsParamsSchema.parse({ pluginId: params.pluginId });
      const client = await deps.getPluginManagementClient();
      try {
        const result = await client.request(
          pixcodeProtocolMethods.pluginsReadUserOptions,
          wire,
          pixcodePluginsReadUserOptionsResultSchema,
        );
        return { supported: true, values: result.values };
      } catch (error) {
        // Old CLI: treated as "not supported", not an error. Other errors (such as data.code plugin_not_found) are thrown upward.
        if (isMethodNotFoundError(error)) return { supported: false };
        throw error;
      }
    },
    async getPluginMentionItems(params) {
      const wire = pixcodePluginsMentionItemsParamsSchema.parse({
        sessionId: params.sessionId,
        pluginId: params.pluginId,
        tool: params.tool,
        query: params.query,
      });
      // existing-only: The session must already be in CLI memory; a runtime-unavailable error is thrown when there is no running CLI.
      const client = await deps.getExistingClient(params);
      try {
        const result = await client.request(
          pixcodeProtocolMethods.pluginsMentionItems,
          wire,
          pixcodePluginsMentionItemsResultSchema,
          // The first call may wait for user approval in the session (CLI does not have a timeout). If you wait too long, it means that the CLI is stuck: the timeout will only cause this query to fail.
          // "Connection not trusted" cannot be reported according to the default semantics, otherwise the process manager will recycle the CLI of the entire workspace.
          { invalidateConnectionOnTimeout: false },
        );
        return { supported: true, items: result.items };
      } catch (error) {
        if (isMethodNotFoundError(error)) return { supported: false };
        throw error;
      }
    },
  };
}

function isMethodNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === METHOD_NOT_FOUND_CODE
  );
}
