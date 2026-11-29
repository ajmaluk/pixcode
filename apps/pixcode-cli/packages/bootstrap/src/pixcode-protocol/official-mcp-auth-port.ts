/* The official MCP identity header port on the agent side.
   Agent process is not an identity authority: reverse request to host via interaction/requestOfficialMcpAuthHeaders,
   The host parses the current Coding Plan credentials and returns the identity header of this request. The credentials do not fall into runtime config,
   No persistence, no logging. */
import {
  pixcodeOfficialMcpAuthHeadersResponseSchema,
  pixcodeProtocolMethods,
  type PixCodeWorkspaceRef,
} from "@pixcode/shared";
import type {
  Logger,
  OfficialMcpAuthHeadersPort,
  OfficialMcpAuthHeadersResult,
} from "@pixcode/contracts";
import type { PixCodeProtocolAgentServerContext } from "./server-types.js";

let requestSequence = 0;

/** The port only needs the ability to send reverse requests, not the entire server context. */
export type OfficialMcpAuthRequestContext = Pick<PixCodeProtocolAgentServerContext, "requestClient">;

/**
 * Construct the port for obtaining the identity header through the protocol reverse request.
 *
 * `resolveContext` is lazy: the MCP connection pool was constructed earlier than PixCodeProtocolAgentServer,
 * Undefined is returned before the server is ready. At this time, it is treated as unavailable (it is not downgraded to an anonymous request).
 *
 * In case of failure, the return value (ok:false + enumerable reason) will be returned, and no exception will be thrown:
 * Transport layer exceptions are uniformly classified as official_auth_unavailable, and the MCP adapter sets the server to failed.
 *
 * Uses and known gaps of workspace:
 * - The host side does not use it to route responses - the response is returned to the requester via `client.respond(request.id, ...)`
 *   For that stdio connection, routing is determined by the connection itself. This field is only for request context/auditing purposes;
 * - But still must comply with the warehouse convention `workspaceKey = workspaceIdentity?.trim() || workspacePath`,
 *   Otherwise, remote workspaces with the same path and different identities cannot be distinguished in the audit context;
 * - **Remaining Gap**: The CLI agent process currently has no workspaceIdentity source
 *   (`RunPixCodeProtocolAgentOptions` only has cwd/env/... and no corresponding environment variables), so this field is actually
 *   Degenerates into workspacePath. What is guaranteed here is "correct and transparent transmission once the identity is obtained", not "identity must exist".
 *   If the real remote identity is required for future audits, the identity needs to be passed to the agent at the spawn or protocol layer, which is not within the scope of this stage.
 */
export function createOfficialMcpAuthHeadersPort(input: {
  resolveContext: () => OfficialMcpAuthRequestContext | undefined;
  resolveWorkspace: (input: {
    workspaceIdentity?: string;
    workspacePath?: string;
    workspaceKey?: string;
  }) => PixCodeWorkspaceRef | undefined;
}): OfficialMcpAuthHeadersPort {
  return {
    async resolveHeaders(request) {
      const context = input.resolveContext();
      const workspace = input.resolveWorkspace({
        ...(request.workspaceIdentity ? { workspaceIdentity: request.workspaceIdentity } : {}),
        ...(request.workspacePath ? { workspacePath: request.workspacePath } : {}),
        ...(request.workspaceKey ? { workspaceKey: request.workspaceKey } : {}),
      });
      if (!context || !workspace) {
        return { ok: false, reason: "official_auth_unavailable" };
      }
      requestSequence += 1;
      try {
        return await context.requestClient(
          pixcodeProtocolMethods.interactionRequestOfficialMcpAuthHeaders,
          {
            mcpKey: request.mcpKey,
            pluginId: request.pluginId,
            requestId: `official-mcp-auth:${requestSequence}`,
            targetOrigin: request.targetOrigin,
            workspace,
          },
          pixcodeOfficialMcpAuthHeadersResponseSchema,
          request.signal ? { signal: request.signal } : {},
        );
      } catch {
        // Host unreachable/protocol error: treated as unavailable. Error details are not brought out (may include request context),
        // Classification logs without secrets have been recorded on the host side.
        return { ok: false, reason: "official_auth_unavailable" };
      }
    },
  };
}

/**
 * The identity header port of the official plug-in command process (technical solution 5.8): used for the agent-side proxy endpoint.
 * The request contains consumer=plugin-command, without mcpKey, and the host is resolved according to "Package Optional".
 * workspace takes the workspace of the session that initiated the command (the endpoint is recorded by session), and does not take the agent process cwd.
 * Like the MCP port, the return value will always be returned; if the host rejects or the transmission is abnormal, an additional warn will be recorded to avoid being misjudged as not logged in.
 */
export function createOfficialCommandAuthHeadersPort(input: {
  resolveContext: () => OfficialMcpAuthRequestContext | undefined;
  logger?: Pick<Logger, "warn">;
}): {
  resolveHeaders(request: {
    pluginId: string;
    targetOrigin: string;
    workspace: { workspacePath: string; workspaceIdentity?: string };
    signal?: AbortSignal;
  }): Promise<OfficialMcpAuthHeadersResult>;
} {
  return {
    async resolveHeaders(request) {
      const context = input.resolveContext();
      if (!context) {
        return { ok: false, reason: "official_auth_unavailable" };
      }
      const identity = request.workspace.workspaceIdentity?.trim();
      const workspace: PixCodeWorkspaceRef = {
        ...(identity ? { workspaceIdentity: identity } : {}),
        workspaceKey: identity || request.workspace.workspacePath,
        workspacePath: request.workspace.workspacePath,
      };
      requestSequence += 1;
      try {
        return await context.requestClient(
          pixcodeProtocolMethods.interactionRequestOfficialMcpAuthHeaders,
          {
            consumer: "plugin-command",
            pluginId: request.pluginId,
            requestId: `official-command-auth:${requestSequence}`,
            targetOrigin: request.targetOrigin,
            workspace,
          },
          pixcodeOfficialMcpAuthHeadersResponseSchema,
          request.signal ? { signal: request.signal } : {},
        );
      } catch (error: unknown) {
        input.logger?.warn("Official command auth request failed", {
          error: error instanceof Error ? error.message : String(error),
          event: "pixcode_protocol.official_command_endpoint.auth_request_failed",
          pluginId: request.pluginId,
          workspaceKey: workspace.workspaceKey,
        });
        return { ok: false, reason: "official_auth_unavailable" };
      }
    },
  };
}
