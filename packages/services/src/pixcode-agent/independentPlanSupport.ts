import { pixcodeProtocolMethods, pixcodeRuntimeCapabilitiesSchema } from "@pixcode/shared";
import type { PixCodeProtocolClient } from "./pixcodeProtocolClient.js";

const checks = new WeakMap<object, Promise<void>>();

/** Host update does not mean that the remote CLI has been updated; the old CLI will strip off the Plan field and the execution side must be confirmed before sending. */
export function ensureIndependentPlanSupport(
  client: Pick<PixCodeProtocolClient, "request">,
): Promise<void> {
  const cached = checks.get(client);
  if (cached) return cached;
  const check = client
    .request(pixcodeProtocolMethods.runtimeCapabilities, {}, pixcodeRuntimeCapabilitiesSchema)
    .then((result) => {
      if (result.independentPlanState !== true) throw new Error("proto.independentPlanUnsupported");
    })
    .catch((cause: unknown) => {
      checks.delete(client);
      throw new Error("proto.independentPlanUnsupported", { cause });
    });
  checks.set(client, check);
  return check;
}

// A CLI instance is only detected once; if it fails, it is allowed to retry next time. The old strict schema will not send new fields.
type CapabilityClient = Pick<PixCodeProtocolClient, "request">;
const discoveredCapabilities = new WeakMap<
  object,
  Promise<{ historyFirst?: boolean; pluginDiscoveryUi?: boolean; pluginExtensionSummary?: boolean }>
>();
function discoverCapabilities(client: CapabilityClient) {
  let result = discoveredCapabilities.get(client);
  if (!result) {
    result = client
      .request(pixcodeProtocolMethods.runtimeCapabilities, {}, pixcodeRuntimeCapabilitiesSchema)
      .catch(() => {
        discoveredCapabilities.delete(client);
        return {};
      });
    discoveredCapabilities.set(client, result);
  }
  return result;
}
export async function supportsHistoryFirst(client: CapabilityClient): Promise<boolean> {
  return (await discoverCapabilities(client)).historyFirst === true;
}
export async function supportsPluginDiscoveryUi(client: CapabilityClient): Promise<boolean> {
  return (await discoverCapabilities(client)).pluginDiscoveryUi === true;
}
/** includeExtensionSummary of plugins/overview: The parameter schema of the old CLI is strict, and one more key is rejected in its entirety. */
export async function supportsPluginExtensionSummary(client: CapabilityClient): Promise<boolean> {
  return (await discoverCapabilities(client)).pluginExtensionSummary === true;
}

const genUiChecks = new WeakMap<object, Promise<void>>();
/** The status cannot fall back to splicing the user text; if it is not supported, the draft will be retained and refused to be sent. */
export function ensureGenUiContextSupport(
  client: Pick<PixCodeProtocolClient, "request">,
): Promise<void> {
  const cached = genUiChecks.get(client);
  if (cached) return cached;
  const check = client
    .request(pixcodeProtocolMethods.runtimeCapabilities, {}, pixcodeRuntimeCapabilitiesSchema)
    .then((result) => {
      if (result.genUiContext !== true) throw new Error("proto.genUiContextUnsupported");
    })
    .catch((cause: unknown) => {
      genUiChecks.delete(client);
      throw new Error("proto.genUiContextUnsupported", { cause });
    });
  genUiChecks.set(client, check);
  return check;
}

const highspeedOwnerChecks = new WeakMap<object, Promise<boolean>>();
/** The strict metadata of the old CLI does not recognize ownerKey; if it is not supported, only the new field will be removed and sent as it is. */
export function supportsHighspeedCardOwner(
  client: Pick<PixCodeProtocolClient, "request">,
): Promise<boolean> {
  const existing = highspeedOwnerChecks.get(client);
  if (existing) return existing;
  const check = client
    .request(pixcodeProtocolMethods.runtimeCapabilities, {}, pixcodeRuntimeCapabilitiesSchema)
    .then((result) => result.highspeedCardOwner === true)
    .catch(() => {
      highspeedOwnerChecks.delete(client);
      return false;
    });
  highspeedOwnerChecks.set(client, check);
  return check;
}
