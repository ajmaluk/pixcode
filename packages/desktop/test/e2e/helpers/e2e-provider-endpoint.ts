import { requestSecurityEndpointEnv } from "./request-security-edition/index.js";

const LIVE_SHARE_SPEC = "conversation-session-share-ssh-artifact.test.ts";
const PRODUCTION_E2E_PROVIDER_CONFIG_ORIGIN = "https://pixcode.uthakkan.in";

export function getE2EProviderEndpointEnv(
  specs: readonly string[],
  providerPreset: string,
  httpMode: string,
): Record<string, string> {
  // Whether a common use case switches to the production control plane is only determined by the official version's request security verification implementation (the open source version is empty).
  // Public helpers no longer copy preset judgments to avoid two rule drifts.
  if (!isProductionAccountRun(specs)) return requestSecurityEndpointEnv(providerPreset, httpMode);
  return {
    PIXCODE_BASE_URL: PRODUCTION_E2E_PROVIDER_CONFIG_ORIGIN,
    PIXCODE_ENDPOINT_ORIGIN: PRODUCTION_E2E_PROVIDER_CONFIG_ORIGIN,
    PIXCODE_ENV: "production",
  };
}

export function shouldUseProductionE2EProviderEndpoint(
  specs: readonly string[],
  providerPreset: string,
  httpMode: string,
): boolean {
  return Object.keys(getE2EProviderEndpointEnv(specs, providerPreset, httpMode)).length > 0;
}

function isProductionAccountRun(specs: readonly string[]): boolean {
  const names = specs.map((spec) => spec.replaceAll("\\", "/").split("/").at(-1));
  const liveSpec = names.find((name) => name === LIVE_SHARE_SPEC);
  if (!liveSpec) return false;
  // Root cause: SSH share imports production JWT, and the 401 of the default test domain will clear OAuth and block subsequent interactions.
  // The production control surface belongs to this independent use case and cannot be spread to other specs of the same launcher.
  if (!names.every((name) => name === liveSpec)) {
    throw new Error(
      "live-share must run independently and must not share the production control plane with other specs",
    );
  }
  return true;
}
