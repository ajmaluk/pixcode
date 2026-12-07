/**
 * Build-time switch: When true, the installation package uses the Preview identity, and the backend environment is still determined by `PIXCODE_ENV` alone.
 * Typical usage is `PIXCODE_ENV=production PIXCODE_PREVIEW_IDENTITY=1` to get a connection to the production backend,
 * `PixCode Preview` that can be installed side by side with the official version.
 */
export const PIXCODE_PREVIEW_IDENTITY_ENV = "PIXCODE_PREVIEW_IDENTITY";

/**
 * PixCode is the only definition of brand truth. The name, slug, bundle id and external metadata can only be changed here.
 * Desktop packaging identity, About window and Linux desktop entry are all derived from this module to avoid the same facts being scattered in
 * Write one copy each in the build script, main process and installer (see specs/pixcode-rebrand.md).
 *
 * Note: The brand name and slug are user-visible facts and do not enter the internal package scope (`@pixcode/*`) or environment variable name;
 * Migration of those identifiers is scheduled separately in Phase B, and mixing them together would make the workspace unresolvable.
 */
export const pixcodeBrand = Object.freeze({
  name: "PixCode",
  slug: "pixcode",
  bundleId: "in.uthakkan.pixcode",
  tagline: "Your AI Coding Agent. Build. Code. Debug.",
  category: "AI Coding Agent",
  // External homepage and support email; only change these two lines when changing domain names, packaging metadata and README are referenced here.
  homepage: "https://pixcode.uthakkan.in",
  supportEmail: "support@uthakkan.in",
  // Public attribution; keep in sync with specs/agent-identity.md and the CLI identity prefix.
  developerName: "Muhammed Ajmal U K (UTHAKKAN)",
  developerLocation: "Kerala, India",
  contactEmail: "contact@uthakkan.in",
});

const PRODUCTION_IDENTITY = Object.freeze({
  flavor: "production",
  appId: pixcodeBrand.bundleId,
  productName: pixcodeBrand.name,
  linuxExecutableName: pixcodeBrand.slug,
  linuxPackageName: pixcodeBrand.slug,
  cuaHelperInstallVariant: null,
});

const PREVIEW_IDENTITY = Object.freeze({
  flavor: "preview",
  appId: `${pixcodeBrand.bundleId}.preview`,
  productName: `${pixcodeBrand.name} Preview`,
  linuxExecutableName: `${pixcodeBrand.slug}-preview`,
  linuxPackageName: `${pixcodeBrand.slug}-preview`,
  cuaHelperInstallVariant: "preview",
});

export const desktopProductIdentities = Object.freeze({
  production: PRODUCTION_IDENTITY,
  preview: PREVIEW_IDENTITY,
});

function normalizeDesktopPixCodeEnv(env) {
  return env.PIXCODE_ENV?.trim().toLowerCase() === "production" ? "production" : "test";
}

/**
 * The switch has only one on spelling `1` (`0` / empty = off), as is the case with CI workflow rules and release gates
 * `$PIXCODE_PREVIEW_IDENTITY == "1"` Exact comparisons maintain the same set of semantics. Other spellings simply fail during the build phase,
 * To prevent `true` from leaking matches at the YAML routing layer but being treated as enabled at the script layer, enter the Preview package into the production acceptance directory.
 */
export function isPreviewIdentityRequested(env = process.env) {
  const value = env[PIXCODE_PREVIEW_IDENTITY_ENV]?.trim() ?? "";
  if (value === "1") {
    return true;
  }
  if (value === "" || value === "0") {
    return false;
  }
  throw new Error(
    `invalid ${PIXCODE_PREVIEW_IDENTITY_ENV}=${env[PIXCODE_PREVIEW_IDENTITY_ENV]}; expected 1 or 0`,
  );
}

/**
 * Product identity (flavor) and backend environment (`PIXCODE_ENV`) are two axes:
 * - `PIXCODE_ENV=test` is always Preview, and the test backend cannot overwrite the user's official installation with the official `PixCode` identity;
 * - `PIXCODE_ENV=production` defaults to the official identity. When `PIXCODE_PREVIEW_IDENTITY=1` is specified, the Preview identity is used instead.
 * Unknown `PIXCODE_ENV` continues to be processed as test, which is consistent with the fail-safe default value of normalizePixCodeEnv in the shared layer.
 */
export function resolveDesktopProductFlavor(env = process.env) {
  if (isPreviewIdentityRequested(env)) {
    return "preview";
  }
  return normalizeDesktopPixCodeEnv(env) === "production" ? "production" : "preview";
}

export function resolveDesktopProductIdentity(env = process.env) {
  return desktopProductIdentities[resolveDesktopProductFlavor(env)];
}

/**
 * The product file name suffix marks the backend environment rather than the identity: `_TEST` only appears on the installation package of the test backend.
 * The Preview package of the production backend is distinguished from the official package by productName (`PixCode Preview-<version>-...`).
 */
export function resolveDesktopArtifactSuffix(env = process.env) {
  return normalizeDesktopPixCodeEnv(env) === "test" ? "_TEST" : "";
}

/**
 * Returns the AppUserModelId used by the Windows Shell.
 *
 * The packaged state must reuse the appId of electron-builder, otherwise the AUMID and start menu index in the shortcut
 * and a running Electron process will be treated as three different applications by Windows. Development mode uses independent
 * `.development` identity to avoid local debugging shortcuts and official/Preview installation packages from contaminating each other.
 */
export function resolveWindowsAppUserModelIdForFlavor(flavor, runtime = { isPackaged: true }) {
  if (runtime.isPackaged === false) {
    return `${pixcodeBrand.bundleId}.development`;
  }
  return desktopProductIdentities[flavor === "preview" ? "preview" : "production"].appId;
}

export function resolveWindowsAppUserModelId(env = process.env, runtime = { isPackaged: true }) {
  return resolveWindowsAppUserModelIdForFlavor(resolveDesktopProductFlavor(env), runtime);
}
