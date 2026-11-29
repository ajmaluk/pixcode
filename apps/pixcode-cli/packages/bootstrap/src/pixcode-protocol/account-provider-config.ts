import {
  pixcodeProviderRefreshRegistryParamsSchema,
  pixcodeProviderUpdateAccountConfigParamsSchema,
  type PixCodeProviderRefreshRegistryResult,
  type PixCodeProviderUpdateAccountConfigResult,
} from "@pixcode/shared";
import { parseProcessAccountProviderConfigSnapshot } from "../app/process-provider-registry-runtime.js";
import {
  parseParams,
  ProtocolRequestError,
  type PixCodeProtocolAgentServerContext,
} from "./server-types.js";

/**
 * Update process-level Account Provider Config.
 *
 * This protocol transmits Account Overlay and corresponding status; API Key, JWT and dynamic header are processed by the request period authentication protocol.
 */
export async function updateAccountProviderConfig(
  context: PixCodeProtocolAgentServerContext,
  params: unknown,
): Promise<PixCodeProviderUpdateAccountConfigResult> {
  const envelope = parseParams(pixcodeProviderUpdateAccountConfigParamsSchema, params);
  const snapshot = parseProcessAccountProviderConfigSnapshot(envelope);
  if (!context.deps.syncAccountProviderConfig) {
    throw new ProtocolRequestError(-32018, "Account Provider Config runtime is not configured");
  }
  const changed = await context.deps.syncAccountProviderConfig(snapshot);
  return {
    receivedRevision: snapshot.revision,
    providerCount: snapshot.providers.keys().length,
    status: changed ? "received" : "unchanged",
  };
}

/**
 * Let the current Worker re-read its Personal/Account Config Store.
 *
 * This request only triggers a local refresh of the Worker and does not receive Desktop Registry snapshots to avoid changing the remote Environment
 * The Provider authority is transferred back to the Host. The execution entry calls it before ACK and stores it after Provisioning is sealed.
 * The Worker still holds a window to the old Registry.
 */
export async function refreshProviderRegistry(
  context: PixCodeProtocolAgentServerContext,
  params: unknown,
): Promise<PixCodeProviderRefreshRegistryResult> {
  const envelope = pixcodeProviderRefreshRegistryParamsSchema.parse(params);
  if (!context.deps.refreshProviderRegistry) {
    throw new ProtocolRequestError(-32019, "Provider Registry refresh is not configured");
  }
  await context.deps.refreshProviderRegistry(envelope.reason);
  return { refreshed: true };
}
