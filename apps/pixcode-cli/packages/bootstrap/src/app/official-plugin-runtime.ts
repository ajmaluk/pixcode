import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
  PIXCODE_PLUGIN_HOST_COMMAND,
  type McpServerConfig,
} from "@pixcode/contracts";
import { PIXCODE_PLUGIN_ID_ENV_KEY } from "@pixcode/shared";
import {
  createOfficialPluginCacheRetryBudget,
  type OfficialPluginCacheRetryBudget,
  writeTextFileAtomicallyWithRetry,
} from "./official-plugin-cache-fs.js";

type SeaModule = typeof import("node:sea");

const MCP_SERVER_RELATIVE_PATH = ["dist", "mcp", "server.js"] as const;

export function createBundledMcpRuntimeConfig(input: {
  cwd: string;
  env?: Record<string, string>;
  relativeServerPath?: readonly string[];
  rootPath: string;
  timeoutMs?: number;
}): McpServerConfig | undefined {
  const hostPrefixArgs = officialPluginHostPrefixArgs();
  if (!hostPrefixArgs) return undefined;
  return {
    args: [
      ...hostPrefixArgs,
      join(input.rootPath, ...(input.relativeServerPath ?? MCP_SERVER_RELATIVE_PATH)),
    ],
    command: process.execPath,
    cwd: input.cwd,
    env: {
      ...input.env,
      // Desktop packaging state process.execPath is PixCode Helper; missing Node mode will mistakenly enter Electron main.
      ELECTRON_RUN_AS_NODE: "1",
    },
    timeoutMs: input.timeoutMs,
    type: "stdio",
  };
}

interface OfficialRuntimeManifestInput {
  sourceManifestContents?: string;
  pluginName: string;
  retryBudget?: OfficialPluginCacheRetryBudget;
  rootPath: string;
}

export async function writeOfficialPluginRuntimeManifest(
  input: OfficialRuntimeManifestInput,
): Promise<void> {
  const manifestPath = join(input.rootPath, ".pixcode-plugin", "plugin.json");
  const currentContents = await readFile(manifestPath, "utf8");
  // Entries in the cache may have been overwritten by old clients and must be regenerated from the built-in original manifest.
  const manifest = JSON.parse(input.sourceManifestContents ?? currentContents) as Record<
    string,
    unknown
  >;
  // skill-only / command-only type official plugin Without mcpServers, skip directly rewrite.
  // Previously, the stupid asRecord(manifest.mcpServers) would throw an error for undefined.
  // Block the entire seed process, and listPixCodeSkills cannot pull out the plugin skill.
  if (manifest.mcpServers === undefined) return;
  const mcpServers = asRecord(manifest.mcpServers);
  const hostPrefixArgs = officialPluginHostPrefixArgs();
  if (!hostPrefixArgs) return;

  // Preserve generic overrides of other historical official plugin MCP; pixcode-cua is currently skill/SDK-only,
  // This branch will not be entered, and a separate CUA MCP server will not be generated.
  for (const [serverKey, serverRaw] of Object.entries(mcpServers)) {
    const mcpServer = asRecord(serverRaw);
    // The HTTP/SSE plug-in has no local entry; verifying with stdio will cause image-search to block the entire session initialization.
    if (mcpServer.type !== undefined && mcpServer.type !== "stdio") continue;
    const mcpServerEnv = isRecord(mcpServer.env) ? mcpServer.env : {};
    const serverArgs =
      input.sourceManifestContents === undefined
        ? [join(input.rootPath, ...MCP_SERVER_RELATIVE_PATH)]
        : mcpServer.args;
    if (
      !Array.isArray(serverArgs) ||
      !serverArgs.every((arg): arg is string => typeof arg === "string") ||
      serverArgs.length === 0
    ) {
      throw new Error("Official plugin manifest has invalid MCP server args.");
    }
    mcpServer.command = process.execPath;
    // The document plug-in uses dist/server.mjs; uniform overwriting to dist/mcp/server.js will cause startup failure.
    mcpServer.args = [
      ...hostPrefixArgs,
      ...serverArgs.map((arg) => arg.replaceAll("${PIXCODE_PLUGIN_ROOT}", input.rootPath)),
    ];
    mcpServer.env = {
      ...mcpServerEnv,
      // Desktop packaged process.execPath yes PixCode Helper.
      // When the official plug-in MCP server lacks the Node mode env, it will enter Electron main by mistake, triggering desktop side effects such as deep-link registration.
      ELECTRON_RUN_AS_NODE: "1",
      // Authoritatively writes the plugin identity (pluginName@marketplace, from the local plugin registry, manifest/user env is not overridable).
      // Other official plugins still carry unforgeable plugin identities; CUA broker credentials are shared by
      // The trusted configuration injection of node_repl is no longer written to the independent server.
      [PIXCODE_PLUGIN_ID_ENV_KEY]: `${input.pluginName}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`,
    };
    mcpServers[serverKey] = mcpServer;
  }
  manifest.mcpServers = mcpServers;

  const nextContents = `${JSON.stringify(manifest, null, 2)}\n`;
  // Unconditionally rename plugin.json with the same content at startup will enlarge the Windows antivirus/indexer
  // temporary file occupation. The file is not touched when the bytes are completely consistent; atomic failure semantics are maintained when there is an actual update.
  if (nextContents === currentContents) return;
  await writeTextFileAtomicallyWithRetry(
    manifestPath,
    nextContents,
    input.retryBudget ?? createOfficialPluginCacheRetryBudget(),
  );
}

export function officialPluginHostPrefixArgs(): string[] | undefined {
  if (isSeaRuntime()) return [PIXCODE_PLUGIN_HOST_COMMAND];

  const entrypoint = process.argv[1];
  if (!entrypoint) return undefined;

  return [...process.execArgv, resolve(entrypoint), PIXCODE_PLUGIN_HOST_COMMAND];
}

function isSeaRuntime(): boolean {
  const getBuiltinModule = process.getBuiltinModule as ((id: "node:sea") => SeaModule) | undefined;
  try {
    return getBuiltinModule?.("node:sea").isSea() === true;
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value as Record<string, unknown>;
  }
  throw new Error("Official plugin manifest has invalid mcpServers.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The built-in skills package (bundled-skills.ts) is positioned along the same set of candidate directories to ensure that the two types of built-in assets enter and exit at the same time under each running layout. */
export function candidateBaseDirs(): string[] {
  // Reason for repair: Electron app-server runs in resources/glm/pixcode.cjs, and official plug-in resources are also included in the desktop package
  // stage to sibling packages/*-plugin. The candidate directory must first look at the entry file directory to avoid the production state from returning to
  // monorepo-only of __dirname Find assumptions.
  return [...bundleBaseDirs(), process.cwd()];
}

/** The entry file directory and the bundle's own directory, excluding cwd: the runtime assets included with the package (such as npm) cannot be replaced by the directory with the same name in the workspace. */
export function bundleBaseDirs(): string[] {
  return [entrypointDir(), runtimeDir()].filter((dir): dir is string => typeof dir === "string");
}

function runtimeDir(): string | undefined {
  return typeof __dirname === "string" ? __dirname : undefined;
}

function entrypointDir(): string | undefined {
  return process.argv[1] ? dirname(process.argv[1]) : undefined;
}
