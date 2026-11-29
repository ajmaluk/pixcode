import { join } from "node:path";
import type { Logger } from "@pixcode/contracts";
import { createMcpNodeFallbackProvider, type McpNodeFallbackProvider } from "@pixcode/adapters/mcp";
import { bundleBaseDirs } from "./bundled-plugins.js";

/** The location of npm package relative to pixcode.cjs; the same convention as the staging directory of desktop prepare:agent-bundle. */
const BUNDLED_NPM_RELATIVE_SEGMENTS = ["node-runtime", "npm"] as const;

export interface McpNodeFallbackRuntime {
  /** Entry file directory, bundle's own directory (by priority). */
  baseDirs: readonly string[];
  /** `process.versions.electron`; undefined means the agent is not running on the Electron Node. */
  electronVersion: string | undefined;
  execPath: string;
}

export interface ResolveMcpNodeFallbackProviderOptions {
  cliStorageRoot: string;
  logger?: Logger;
  /** Test injection; defaults to reading the current process. */
  runtime?: McpNodeFallbackRuntime;
}

/**
 * Fallback is provided only when the agent itself runs on the Electron Node (desktop): pure Node CLI, SEA and remote
 * It is not needed, the remote end uses prependRunningNodeDirectory. See docs/design/v2/mcp-node-fallback.md for specifications.
 */
export function resolveMcpNodeFallbackProvider(
  options: ResolveMcpNodeFallbackProviderOptions,
): McpNodeFallbackProvider | undefined {
  const runtime = options.runtime ?? currentRuntime();
  if (!runtime.electronVersion) return undefined;
  return createMcpNodeFallbackProvider({
    execPath: runtime.execPath,
    logger: options.logger,
    npmRootCandidates: bundledNpmRootCandidates(runtime.baseDirs),
    storageRoot: options.cliStorageRoot,
  });
}

export function bundledNpmRootCandidates(baseDirs: readonly string[]): string[] {
  return [...new Set(baseDirs.map((dir) => join(dir, ...BUNDLED_NPM_RELATIVE_SEGMENTS)))];
}

function currentRuntime(): McpNodeFallbackRuntime {
  return {
    baseDirs: bundleBaseDirs(),
    electronVersion: process.versions.electron,
    execPath: process.execPath,
  };
}
