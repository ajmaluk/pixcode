import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDesktopRemoteProdEnv,
  resolvePnpmCommand,
  resolveProductionRemoteAssetCacheDir,
} from "../../../scripts/dev-desktop-remote-prod.mjs";

const rootPackageJsonPath = resolve(import.meta.dirname, "../../../package.json");
const rootPackageJson = JSON.parse(readFileSync(rootPackageJsonPath, "utf8")) as {
  scripts: Record<string, string | undefined>;
};

describe("dev desktop remote production-like script", () => {
  it("The root package.json should provide the desktop dev startup script with production remote behavior", () => {
    expect(rootPackageJson.scripts["dev:desktop:remote-prod"]).toBe(
      "node scripts/dev-desktop-remote-prod.mjs",
    );
  });

  it("macOS should reuse the official version of PixCode remote cache by default", () => {
    expect(resolveProductionRemoteAssetCacheDir({}, "darwin", "/Users/alice")).toBe(
      "/Users/alice/Library/Application Support/PixCode/remote-assets-cache",
    );
  });

  it("Linux should reuse the official version of PixCode remote cache by default", () => {
    expect(resolveProductionRemoteAssetCacheDir({}, "linux", "/home/alice")).toBe(
      "/home/alice/.config/PixCode/remote-assets-cache",
    );
    expect(
      resolveProductionRemoteAssetCacheDir(
        { XDG_CONFIG_HOME: "/home/alice/.config-custom" },
        "linux",
        "/home/alice",
      ),
    ).toBe("/home/alice/.config-custom/PixCode/remote-assets-cache");
  });

  it("Windows should reuse the official version of PixCode remote cache by default", () => {
    expect(
      resolveProductionRemoteAssetCacheDir(
        { APPDATA: "C:\\Users\\Alice\\AppData\\Roaming" },
        "win32",
        "C:\\Users\\Alice",
      ),
    ).toBe("C:\\Users\\Alice\\AppData\\Roaming\\PixCode\\remote-assets-cache");
  });

  it("Starting env should force CDN access and allow explicit cache overrides", () => {
    const env = buildDesktopRemoteProdEnv(
      {
        PIXCODE_ENV: "test",
        PIXCODE_DEV_REMOTE_ASSET_USE_CDN: "0",
        PIXCODE_REMOTE_ASSET_CACHE_DIR: "/tmp/custom-cache",
      },
      "darwin",
      "/Users/alice",
    );

    expect(env.PIXCODE_ENV).toBe("production");
    expect(env.PIXCODE_DEV_REMOTE_ASSET_USE_CDN).toBe("1");
    expect(env.PIXCODE_REMOTE_ASSET_CACHE_DIR).toBe("/tmp/custom-cache");
  });

  it("Under Windows, pnpm.cmd should be used to start", () => {
    expect(resolvePnpmCommand("win32")).toBe("pnpm.cmd");
    expect(resolvePnpmCommand("darwin")).toBe("pnpm");
  });
});
