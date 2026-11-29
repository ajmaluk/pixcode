import { join } from "node:path";

export const WINDOWS_CUA_DEV_ROOT_ENV = "PIXCODE_CUA_DEV_ROOT";

/**
 * Location of the workspace producer relative to the repo root. Windows runtime resolution requires
 * DEV_ROOT to be a physical directory (root cannot be a symlink/junction); packages/pixcode-cua is
 * a real directory in the checkout and satisfies this constraint.
 */
export const WINDOWS_CUA_PRODUCER_SEGMENTS = ["packages", "pixcode-cua"];

/**
 * CUA runtime root to bind on Windows for standard dev launches.
 *
 * Fix reason (2026-08-18): on macOS, `pnpm dev:desktop` binds PIXCODE_CUA_BUNDLED_HELPER_APP_PATH
 * to the Helper.app built from this checkout so it works out of the box; Windows previously injected
 * nothing, so host fell into the product branch reading process.resourcesPath—which in dev points to
 * node_modules/electron/dist/resources containing only default_app.asar without tools/cua-helper,
 * inevitably failing resolution with invalid-runtime-manifest. As a result, Windows computer use in
 * standard dev was always broken unless developers remembered to set PIXCODE_CUA_DEV_ROOT manually.
 * Apply the same principle as macOS here: bind by default to this checkout's workspace producer
 * (packages/pixcode-cua, from the same source as product builds).
 *
 * When a developer explicitly sets PIXCODE_CUA_DEV_ROOT (e.g. pointing to their own pixcode-cua
 * source checkout), always respect that value without overriding; this only supplies a default and
 * does not change the runtime boundary that only recognizes PIXCODE_CUA_DEV_ROOT.
 */
export function resolveDevDesktopWindowsCuaEnv({ platform, repoRoot, env }) {
  if (platform !== "win32") return {};
  if (typeof repoRoot !== "string" || !repoRoot.trim()) {
    throw new Error("[dev-desktop-cua-env] repoRoot is required to resolve the Windows CUA root");
  }
  if (!env || typeof env !== "object") {
    throw new Error("[dev-desktop-cua-env] env is required to resolve the Windows CUA root");
  }
  // The runtime side also treats whitespace-only values as unset; match that here so "   " neither activates an override nor falls back to default.
  if (env[WINDOWS_CUA_DEV_ROOT_ENV]?.trim()) return {};
  return { [WINDOWS_CUA_DEV_ROOT_ENV]: join(repoRoot, ...WINDOWS_CUA_PRODUCER_SEGMENTS) };
}
