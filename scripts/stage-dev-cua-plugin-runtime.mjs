import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { isRealComputerUseProducerInstalled } from "../packages/desktop/scripts/computer-use-producer.mjs";
import { stageSharpIntoBundledAgents } from "../packages/desktop/scripts/sharp-package-assets.mjs";

const repositoryRoot = resolve(import.meta.dirname, "..");

export function stageDevCuaPluginRuntime({
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  desktopPackageRoot = resolve(repositoryRoot, "packages", "desktop"),
  pluginRoot = resolve(repositoryRoot, "apps", "pixcode-cli", "packages", "pixcode-cua-plugin"),
} = {}) {
  if (env.PIXCODE_CUA_DEV_MODE !== "1") return [];
  // Open-source stub packages do not provide native Computer Use capabilities or bundle Sharp: skip staging when no real producer is installed.
  if (!isRealComputerUseProducerInstalled({ desktopPackageRoot })) return [];

  const manifestPath = resolve(pluginRoot, ".pixcode-plugin", "plugin.json");
  if (!existsSync(manifestPath)) {
    throw new Error(
      `[stage-dev-cua-plugin-runtime] CUA plugin manifest is missing: ${manifestPath}`,
    );
  }

  // Fix rationale: sync:cache previously only wrote Sharp into the final cache, and bootstrap on desktop restart
  // atomically replaced that cache with the source plugin and deleted Sharp. Populate the CUA filesystem seed source first
  // so every rebuild produces a CUA plugin that can load native dependencies independently; Browser Use only provides
  // the shared node_repl host and is no longer used as the resolution root for CUA native dependencies.
  return stageSharpIntoBundledAgents({
    desktopPackageRoot,
    glmDir: pluginRoot,
    targetPlatform: {
      os: platform,
      arch,
      key: `${platform}-${arch}`,
    },
  });
}
