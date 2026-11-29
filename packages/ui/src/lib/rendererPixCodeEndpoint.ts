import {
  buildRuntimePixCodeEndpointUrls,
  PIXCODE_ENV,
  type RuntimePixCodeEndpointEnv,
} from "@pixcode/shared";

interface RendererImportMetaEnv {
  VITE_PIXCODE_BASE_URL?: string;
  VITE_PIXCODE_ENDPOINT_ORIGIN?: string;
}

function readRendererImportMetaEnv(): RendererImportMetaEnv {
  return ((import.meta as ImportMeta & { env?: RendererImportMetaEnv }).env ??
    {}) as RendererImportMetaEnv;
}

export function createRendererPixCodeEndpointEnv(
  env: RendererImportMetaEnv = readRendererImportMetaEnv(),
): RuntimePixCodeEndpointEnv {
  return {
    PIXCODE_ENV,
    // The pixcode-plan placeholder provider on the UI side used to only look at PIXCODE_ENV.
    // The base url injected by Vite is not consumed, causing the renderer and host/service to be inconsistent when customizing the test domain name.
    PIXCODE_BASE_URL: env.VITE_PIXCODE_BASE_URL,
    PIXCODE_ENDPOINT_ORIGIN: env.VITE_PIXCODE_ENDPOINT_ORIGIN,
  };
}

export const RENDERER_PIXCODE_ENDPOINT_URLS = buildRuntimePixCodeEndpointUrls(
  createRendererPixCodeEndpointEnv(),
);
