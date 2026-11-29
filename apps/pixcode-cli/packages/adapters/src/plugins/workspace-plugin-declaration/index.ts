import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type {
  PluginDiscoverRequest,
  PluginManifest,
  PluginWorkspaceTrust,
  WorkspacePluginDiscovery,
} from "@pixcode/contracts";
import { PIXCODE_INLINE_PLUGIN_MARKETPLACE } from "@pixcode/contracts";
import { parsePluginManifest } from "../discovery/index.js";
import { resolveInside } from "../helpers.js";
import { STANDARD_HOOKS_PATH } from "../hook-sources.js";
import type { LoadedPlugin, PluginCandidate } from "../types.js";
import type { WorkspacePluginTextReader } from "./contract.js";

// ============================================================
// Summary of the declaration for the project directory plugin (docs/plugins/workspace-plugin-dir-trust.md).
// The summary covers the original text of the plug-in manifest and Hook/MCP declaration files; if any changes are made to these files, the user domain trust record will no longer be hit.
// The plug-in returns to "Pending Trust". Other files such as scripts and skill text are not included in the summary.
// Start discovery, open the real-time directory in the session, and set the page trust write to share this file to ensure that the three places calculate the same summary for the same plug-in.
// ============================================================

const DIGEST_VERSION = 1;
const MCP_DECLARATION_PATH = ".mcp.json";
/** Same manifest search order as plugin discovery: the first one that exists takes effect. */
const MANIFEST_PATHS = [
  join(".pixcode-plugin", "plugin.json"),
  join(".claude-plugin", "plugin.json"),
  join(".codex-plugin", "plugin.json"),
];

export type { WorkspacePluginDeclarationContract, WorkspacePluginTextReader } from "./contract.js";

/** The key of the plug-in root relative to the workspace directory is always `/`; the managed worktree and the source repository therefore get the same key. */
export function workspacePluginRootKey(workspaceRoot: string, rootPath: string): string {
  const key = relative(resolve(workspaceRoot), resolve(rootPath)).split(sep).join("/");
  return key === "" ? "." : key;
}

/**
 * Summary of calculation statement. Participating files: manifest, `hooks/hooks.json`, `.mcp.json`, and in manifest
 * `hooks` / `mcpServers` Files referenced as paths (paths beyond the plugin root are ignored as found).
 * Hook/MCP declarations inline in the manifest are overwritten with the original manifest text. Missing files are recorded as null,
 * Adding a new declaration file will also change the summary.
 */
export async function computeWorkspacePluginDeclarationDigest(input: {
  pluginRoot: string;
  rootPath: string;
  manifestPath: string;
  manifest: PluginManifest;
  readText: WorkspacePluginTextReader;
}): Promise<string> {
  const paths = new Set<string>([
    input.manifestPath,
    join(input.rootPath, STANDARD_HOOKS_PATH),
    join(input.rootPath, MCP_DECLARATION_PATH),
    ...referencedPaths(input.rootPath, input.manifest.hooks),
    ...referencedPaths(input.rootPath, input.manifest.mcpServers),
  ]);
  const files = await Promise.all(
    [...paths].map(async (path) => {
      const text = await input.readText(path);
      return {
        path: relative(input.rootPath, path).split(sep).join("/"),
        // Uniform line wrapping to avoid different summaries of the same statement under different checkout line wrapping settings.
        text: text === undefined ? null : text.replace(/\r\n/gu, "\n"),
      };
    }),
  );
  // Reason for fix (!3742 SG-03): localeCompare depends on the process locale, and the summary of the same plug-in will be different in different language settings.
  files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return createHash("sha256")
    .update(JSON.stringify({ version: DIGEST_VERSION, pluginRoot: input.pluginRoot, files }))
    .digest("hex");
}

/**
 * Read directly from disk to check a project's plugin directory for trust to recheck digests on write.
 * Returns undefined when there is no manifest available in the directory.
 */
export async function inspectWorkspacePluginRoot(input: {
  workspaceRoot: string;
  rootPath: string;
}): Promise<{ pluginName: string; pluginRoot: string; declarationDigest: string } | undefined> {
  const rootPath = resolve(input.rootPath);
  for (const relativePath of MANIFEST_PATHS) {
    const manifestPath = join(rootPath, relativePath);
    const text = await readTextIfExists(manifestPath);
    if (text === undefined) continue;
    let manifest: PluginManifest;
    try {
      manifest = parsePluginManifest(JSON.parse(text));
    } catch {
      // Consistent with the findings: when the first existing manifest is invalid, the plug-in is unavailable and does not fall back to the next directory.
      return undefined;
    }
    const pluginRoot = workspacePluginRootKey(input.workspaceRoot, rootPath);
    return {
      pluginName: manifest.name,
      pluginRoot,
      declarationDigest: await computeWorkspacePluginDeclarationDigest({
        pluginRoot,
        rootPath,
        manifestPath,
        manifest,
        readText: readTextIfExists,
      }),
    };
  }
  return undefined;
}

/** Project directory candidate; the same directory that the user has registered is loaded according to the user's source, and project trust is no longer required. */
export function candidatesOf(
  workspace: WorkspacePluginDiscovery | undefined,
  userCandidates: readonly PluginCandidate[],
): PluginCandidate[] {
  const userRoots = new Set(userCandidates.map((candidate) => candidate.rootPath));
  return [...new Set((workspace?.roots ?? []).map((root) => resolve(root)))]
    .filter((rootPath) => !userRoots.has(rootPath))
    .map((rootPath) => ({
      defaultEnabled: true,
      marketplace: PIXCODE_INLINE_PLUGIN_MARKETPLACE,
      rootPath,
      source: "inline" as const,
      workspace: true,
    }));
}

/**
 * Access to the project directory plug-in: the summary and manifest are read from the same batch of discovered materials, and the materials are reconstructed as a whole if they change during the discovery.
 * Therefore, the statement of the admission decision is the statement that is subsequently parsed and executed.
 */
export async function trustOf(
  request: Pick<PluginDiscoverRequest, "workspacePlugins" | "workingDirectory">,
  candidate: PluginCandidate,
  loaded: LoadedPlugin,
): Promise<PluginWorkspaceTrust | undefined> {
  if (!candidate.workspace) return undefined;
  const workspace = request.workspacePlugins;
  const pluginRoot = workspacePluginRootKey(
    workspace?.workspaceRoot ?? request.workingDirectory,
    loaded.rootPath,
  );
  const materials = loaded.materials;
  const declarationDigest = await computeWorkspacePluginDeclarationDigest({
    pluginRoot,
    rootPath: loaded.rootPath,
    manifestPath: loaded.manifestPath,
    manifest: loaded.manifest,
    readText: async (path) =>
      materials
        ? (await materials.fileExists(path))
          ? await materials.text(path)
          : undefined
        : readTextIfExists(path),
  });
  const trusted =
    workspace?.trusted.some(
      (record) =>
        record.pluginRoot === pluginRoot && record.declarationDigest === declarationDigest,
    ) ?? false;
  return { state: trusted ? "trusted" : "pending", pluginRoot, declarationDigest };
}

export async function readTextIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

// Reason for fix (!3742 CR-01): MCP loading presses mcpSourcesFromSpec to recursively expand nested arrays. Here, only one layer was looked at.
// The declaration file referenced by the nested array is not included in the summary, and the plug-in does not return to pending trust after modification. The expansion diameter must be consistent with the loading.
function referencedPaths(rootPath: string, spec: unknown): string[] {
  if (Array.isArray(spec)) return spec.flatMap((item) => referencedPaths(rootPath, item));
  if (typeof spec !== "string") return [];
  const path = resolveInside(rootPath, spec);
  return path ? [path] : [];
}
