import {
  DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
  PIXCODE_VERSION,
  buildHelpAppConfigUrl,
  createHelpAppConfigReader,
  resolveOptionalPixCodeAuthorization,
  resolveHelpAppConfig,
  toZhOrEnLocale,
  type Locale,
  type PixCodeJwtTokenResolver,
} from "@pixcode/shared";
import { BrowserOAuthCredentialRepo } from "#src/auth/browserOAuthCredentialRepo.js";
import localDefaultAppConfig from "../../../config/default.json" with { type: "json" };

interface ResolveWebCommunityUrlOptions {
  fetchImpl?: typeof fetch;
  localConfig?: unknown;
  endpointOrigin?: string;
  resolvePixCodeJwtToken?: PixCodeJwtTokenResolver;
}

const readHelpConfig = createHelpAppConfigReader({
  fetchImpl: (input, init) => fetch(input, init),
});

export async function resolveWebHelpConfig(options: ResolveWebCommunityUrlOptions = {}) {
  const env = import.meta.env;
  const endpoint =
    options.endpointOrigin ??
    (env?.VITE_PIXCODE_BASE_URL?.trim() ||
      env?.VITE_PIXCODE_ENDPOINT_ORIGIN?.trim() ||
      DEFAULT_PIXCODE_ENDPOINT_ORIGIN);
  // Server rejects platform=web; browser omits the optional platform parameter to avoid spoofing desktop OS.
  const url = buildHelpAppConfigUrl(endpoint, PIXCODE_VERSION);
  const authorization = await resolveOptionalPixCodeAuthorization(
    // Optional config reads must not clear expired or incomplete login state; recovery/logout stays on the auth entry point.
    options.resolvePixCodeJwtToken ??
      (() => new BrowserOAuthCredentialRepo().loadPixCodeJwtToken()),
  );
  let remote: unknown;
  try {
    remote = await (
      options.fetchImpl
        ? createHelpAppConfigReader({ fetchImpl: options.fetchImpl })
        : readHelpConfig
    )(url, authorization ? { Authorization: authorization } : undefined);
  } catch {
    // Keep built-in entry when remote is unavailable; do not fall back to legacy CDN as a second remote config source.
  }
  return resolveHelpAppConfig(remote, options.localConfig ?? localDefaultAppConfig);
}

export async function resolveWebCommunityUrl(
  locale: Locale,
  options: ResolveWebCommunityUrlOptions = {},
): Promise<string | undefined> {
  // Community URLs only support zh/en; non-Chinese UI locales use the English URL.
  return (await resolveWebHelpConfig(options)).community_urls?.[toZhOrEnLocale(locale)];
}
