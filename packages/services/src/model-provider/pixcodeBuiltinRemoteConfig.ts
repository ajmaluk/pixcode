import {
  downloadPixCodeBuiltinRelease,
  type PixCodeBuiltinDownloadResult,
} from "@pixcode/provider-node";
import type { ApiClient, PixCodeJwtTokenResolver } from "@pixcode/shared";

export interface FetchPixCodeBuiltinRemoteReleaseOptions {
  readonly apiClient: ApiClient;
  readonly endpointOrigin: string;
  readonly appVersion: string;
  readonly platform: string;
  readonly signal?: AbortSignal;
  readonly resolvePixCodeJwtToken?: PixCodeJwtTokenResolver;
  readonly reuseUrl?: string;
}

/** Services are only injected into the existing network assembly; URL, budget and Release validation are uniquely implemented by provider-node. */
export async function fetchPixCodeBuiltinRemoteRelease(
  options: FetchPixCodeBuiltinRemoteReleaseOptions,
): Promise<PixCodeBuiltinDownloadResult> {
  return downloadPixCodeBuiltinRelease({
    endpointOrigin: options.endpointOrigin,
    appVersion: options.appVersion,
    platform: options.platform,
    signal: options.signal,
    resolvePixCodeJwtToken: options.resolvePixCodeJwtToken,
    request: (url, init) => options.apiClient.request(url, init),
    ...(options.reuseUrl ? { reuseUrl: options.reuseUrl } : {}),
  });
}
