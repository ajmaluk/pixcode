#!/usr/bin/env node

import process from "node:process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveNativeSearchReleasePlan } from "../../../scripts/native-search-tools-config.mjs";
import { runCommand } from "../../../scripts/spawn-command.mjs";
import { getTargetPlatform } from "./target-platform.mjs";
import { isRealComputerUseProducerInstalled } from "./computer-use-producer.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(scriptDir, "..");
const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const target = getTargetPlatform();
const nativeSearchReleasePlan = resolveNativeSearchReleasePlan({
  platform: target.os,
  arch: target.arch,
});
// The Windows Chrome import portal is not enabled, and the default build continues to compile the helper, which will increase CI time and release signing time.
// Explicit switches are retained, and the existing native implementation and supply chain verification can still be reused when the entry is restored later.
const shouldPrepareWindowsBrowserImportHelper =
  target.os === "win32" && process.env.PIXCODE_ENABLE_WINDOWS_BROWSER_IMPORT === "1";
// Windows Computer Use Helper is provided by real producers; the open source placeholder package does not have Helper runtime, so preparation is skipped.
const shouldPrepareWindowsCuaHelper =
  target.os === "win32" && isRealComputerUseProducerInstalled({ desktopPackageRoot: desktopRoot });
// CUA permission floating window's adsorption data source. macOS only; when swiftc is missing, the script internally downgrades to skip (floating window fail-open
// to the bottom of the screen, still available), so hanging on darwin unconditionally doesn't make the build brittle.
const shouldPrepareMacosWindowBounds = target.os === "darwin";

// The native desktop package no longer has a built-in glm native binary (prepare:glm), but has a built-in agent JS bundle (prepare:agent-bundle).
// The runtime is executed by the app's Electron Node runtime. Source Server resources are managed by a separate stage:remote-assets entry.
const localRuntimeScripts = [
  "prepare:agent-bundle",
  ...(target.os === "win32" ? ["prepare:windows-runtime-host"] : []),
  ...(shouldPrepareWindowsCuaHelper ? ["prepare:windows-cua-helper"] : []),
  ...(nativeSearchReleasePlan.enabled ? ["prepare:native-search"] : []),
  ...(shouldPrepareWindowsBrowserImportHelper ? ["prepare:browser-import-helper"] : []),
  // Windows entries for pre-installed tools are provided by this shim; if missing, the entry cannot be written.
  ...(target.os === "win32" ? ["prepare:preinstalled-entry-shim"] : []),
  ...(shouldPrepareMacosWindowBounds ? ["prepare:macos-window-bounds"] : []),
];

function runTimedPnpmScript(scriptName) {
  const startMs = Date.now();
  console.log(`[ci][timer] prepare-runtime-assets:${scriptName} start`);
  try {
    runCommand(pnpmCommand, [scriptName], {
      cwd: desktopRoot,
      env: process.env,
    });
  } finally {
    console.log(
      `[ci][timer] prepare-runtime-assets:${scriptName} end duration_ms=${Date.now() - startMs}`,
    );
  }
}

for (const scriptName of localRuntimeScripts) {
  runTimedPnpmScript(scriptName);
}
