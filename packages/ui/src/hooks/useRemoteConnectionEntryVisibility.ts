import type { PixCodeEnv } from "@pixcode/shared";

export function shouldShowRemoteConnectionEntry(params: {
  env: PixCodeEnv;
  isIntranet: boolean;
}): boolean {
  void params;
  return true;
}

export function useRemoteConnectionEntryVisibility(): boolean {
  // The SSH entry previously reused the internal-only gate, and the production external network environment was also hidden.
  // However, whether SSH is available depends on the target machine, network link and credentials, and should not depend on "whether the current client is on the internal network".
  // Remote connection is a general SSH capability and should not be gated by intranet policies of retired products.
  return true;
}
