/**
 * office-runtime External contract: built-in document plug-in (documents / pdf / presentations / spreadsheets) how to declare
 * Take a look at the panel and what is guaranteed to be produced by running `node ../office-runtime/scripts/build.mjs` in the plugin root directory.
 * The runtime contract between the panel and the MCP tool is found in src/contract.ts and src/CONTRACT.md.
 */
import type { DocKind } from "#office/contract.ts";

export type { DocKind };

/** The "office" field of the plug-in package package.json: the panel title and the format in which the plug-in is opened. PixCode only publishes English titles with the package. */
export interface OfficePluginConfig {
  title: { en: string };
  kinds: readonly DocKind[];
}

/**
 * The product must exist in the plug-in root directory after being built. Official seeds, SEA, desktop packaging and remote assets all regard them as required assets.
 * If any one is missing, the plug-in is considered incomplete.
 */
export const OFFICE_RUNTIME_OUTPUTS = [
  "dist/server.mjs",
  "dist/ui/assets.json",
  "dist/ui/panel.html",
] as const;

export interface OfficeRuntimeContract {
  /** Panel configuration declared by the plug-in; the plug-in name is taken from its .pixcode-plugin/plugin.json, which determines the MCP service and ui:// resource address. */
  config: OfficePluginConfig;
  /** Build files that guarantee output, relative to the plug-in root directory. */
  outputs: typeof OFFICE_RUNTIME_OUTPUTS;
}
