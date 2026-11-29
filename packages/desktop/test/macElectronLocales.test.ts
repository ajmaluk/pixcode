import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MAC_ELECTRON_LANGUAGES,
  findMissingMacElectronLocales,
  resolveMacElectronFrameworkResourcesDir,
} from "../scripts/mac-electron-locales.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function createPackagedApp(lprojNames: string[]) {
  const root = mkdtempSync(join(tmpdir(), "pixcode-mac-locales-"));
  tempDirs.push(root);
  const appPath = join(root, "PixCode.app");
  const resourcesDir = resolveMacElectronFrameworkResourcesDir(appPath);
  mkdirSync(resourcesDir, { recursive: true });
  for (const name of lprojNames) mkdirSync(join(resourcesDir, `${name}.lproj`));
  return resourcesDir;
}

it("The retained en/zh_CN lproj passed the verification", () => {
  const resourcesDir = createPackagedApp(["en", "zh_CN"]);

  expect(findMissingMacElectronLocales(resourcesDir)).toEqual([]);
});

it("Missing language packs are reported when lproj is completely deleted", () => {
  const resourcesDir = createPackagedApp([]);

  expect(findMissingMacElectronLocales(resourcesDir)).toEqual(["en", "zh_CN"]);
});

it("When the whitelist is written as Windows pak name, it is also missing.", () => {
  const resourcesDir = createPackagedApp(["en", "zh_CN"]);

  expect(findMissingMacElectronLocales(resourcesDir, ["en-US", "zh-CN"])).toEqual([
    "en-US",
    "zh-CN",
  ]);
});

it("The whitelist is the value used in the mac segment in the packaging configuration.", async () => {
  const { default: config } = await import("../electron-builder.config.js");

  expect(config.mac?.electronLanguages).toBe(MAC_ELECTRON_LANGUAGES);
});
