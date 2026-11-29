import type { PixCodeRuntimeEnv } from "./runtimeEnv.js";

export type PixCodeEnv = "test" | "production";
/** Installer identity: determines app name, app ID, Electron data dir, and update policy; orthogonal to backend `PixCodeEnv`. */
export type PixCodeProductFlavor = "production" | "preview";
export type ArmsRumEnv = "local" | "prod";

// In non-bundled environments (such as Mocha E2E tests), `define` constants do not exist; use `typeof` checks + fallbacks to avoid ReferenceError.
declare const __PIXCODE_ENV__: string;
declare const __PIXCODE_PRODUCT_FLAVOR__: string;
declare const __PIXCODE_ARMS_RUM_ENDPOINT__: string;
declare const __PIXCODE_TELEMETRY_REPORT_ENDPOINT__: string;
declare const __PIXCODE_AUTO_UPDATE_ENABLED__: boolean;

export function normalizePixCodeEnv(value: string | undefined): PixCodeEnv {
  return value?.trim().toLowerCase() === "production" ? "production" : "test";
}

export const PIXCODE_ENV = normalizePixCodeEnv(
  typeof __PIXCODE_ENV__ !== "undefined" ? __PIXCODE_ENV__ : undefined,
);

/**
 * Identity defaults to following backend environment (`test` -> `preview`, `production` -> `production`).
 * Desktop builds inject `preview` explicitly via `PIXCODE_PREVIEW_IDENTITY=1` to produce Preview packages connecting to the production backend;
 * bundles without injected defines (web, CLI, tests) keep legacy single-axis semantics.
 */
export function normalizePixCodeProductFlavor(
  value: string | undefined,
  pixcodeEnv: PixCodeEnv,
): PixCodeProductFlavor {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "production" || normalized === "preview") {
    return normalized;
  }
  return pixcodeEnv === "production" ? "production" : "preview";
}

export const PIXCODE_PRODUCT_FLAVOR = normalizePixCodeProductFlavor(
  typeof __PIXCODE_PRODUCT_FLAVOR__ !== "undefined" ? __PIXCODE_PRODUCT_FLAVOR__ : undefined,
  PIXCODE_ENV,
);
export const PIXCODE_APP_VERSION_ENV = "PIXCODE_APP_VERSION" as const;
export const PIXCODE_BUILD_COMMIT_ID_ENV = "PIXCODE_BUILD_COMMIT_ID" as const;
/**
 * Current UI language (BCP-47) written by Desktop when spawning the Agent child process, used for `X-Client-Language` on model requests.
 * Agent process `Intl` reflects only the OS locale (Dock launch without `LANG` falls back to `en-US`), so Host injects it on spawn;
 * see `apps/pixcode-cli/docs/design/v2/model/README.md`.
 */
export const PIXCODE_CLIENT_LANGUAGE_ENV = "PIXCODE_CLIENT_LANGUAGE" as const;

// -- Runtime environment variables (not bundled; read from `process.env` at startup) --
// Enable debug mode; value is the `inspect-brk` port, e.g. `PIXCODE_DEBUG=9230`.
export const RUNTIME_PIXCODE_DEBUG =
  typeof process !== "undefined" ? process.env.PIXCODE_DEBUG : undefined;

// -- Build-time optional capabilities (see `docs/desktop/build-time-optional-capabilities.md`); disabled when uninjected --
/** ARMS RUM reporting endpoint; when empty, SDK initializes with `enable=false` and sends no reports. */
export const PIXCODE_ARMS_RUM_ENDPOINT: string =
  typeof __PIXCODE_ARMS_RUM_ENDPOINT__ !== "undefined" ? __PIXCODE_ARMS_RUM_ENDPOINT__ : "";
/** Event reporting (data warehouse) endpoint; when empty, reporting is disabled. */
export const PIXCODE_TELEMETRY_REPORT_ENDPOINT: string =
  typeof __PIXCODE_TELEMETRY_REPORT_ENDPOINT__ !== "undefined"
    ? __PIXCODE_TELEMETRY_REPORT_ENDPOINT__
    : "";
/** Whether desktop auto-update is enabled. */
export const PIXCODE_AUTO_UPDATE_ENABLED: boolean =
  typeof __PIXCODE_AUTO_UPDATE_ENABLED__ !== "undefined" ? __PIXCODE_AUTO_UPDATE_ENABLED__ : false;

/** Maps local runtime env and build-time `PIXCODE_ENV` to the environment tag recognized by the ARMS console. */
export function mapPixCodeEnvToArmsRumEnv(runtimeEnv: PixCodeRuntimeEnv): ArmsRumEnv {
  return runtimeEnv !== "development" && PIXCODE_ENV === "production" ? "prod" : "local";
}
