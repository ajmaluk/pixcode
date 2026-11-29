import { resolveWebRemoteControlRoutePathFromBaseUrl } from "@pixcode/shared";

interface WebRemoteControlRouteEnv {
  readonly VITE_WEB_REMOTE_CONTROL_ROUTE_PATH?: string;
  readonly BASE_URL: string;
}

/**
 * Separate page route from asset directory: OSS multi-version releases use `/remote/v4/<version>/` as Vite base
 * so each sub-resource request carries its version, while the page entry remains `/remote/v4`. Injecting the route env var at build time overrides it;
 * when not injected (Docker, v3, dev `/remote`), fall back to deriving from BASE_URL to match historical behavior.
 */
export function resolveWebRemoteControlRoutePath(env: WebRemoteControlRouteEnv): string {
  const explicitRoutePath = env.VITE_WEB_REMOTE_CONTROL_ROUTE_PATH?.trim();
  return resolveWebRemoteControlRoutePathFromBaseUrl(explicitRoutePath || env.BASE_URL);
}
