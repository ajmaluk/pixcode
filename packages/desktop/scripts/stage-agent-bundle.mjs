// Agent bundle temporary storage action: put apps/pixcode-cli/packages/cli/dist/pixcode.cjs into
// bundled-agents/<platform>/glm, and write meta.
//
// dev and packaging must be implemented using the same temporary cache.
// It is not enough that only the packaging chain (prepare-agent-node-bundle.mjs) will be temporarily stored. The dev chain
// (scripts/build-desktop-agent-cli.mjs) will not; and the agent binary when dev is not packaged is
// resolveBundledPixCodeAgentBinaryPath() of desktopRuntimeEnv.ts resolves, the candidates are only **
// bundled-agents/, no cli/dist/. So dev keeps running the share left in the last package——
// The actual measurement is 3 days old. Any changes on the agent CLI side will not take effect silently in dev. During troubleshooting, "changes have not taken effect" will be displayed.
// Misjudged as "the code does not work". Both sides share this share, and dev and packaging can no longer drift separately.
import { stageCredentialKeyring } from "../../../scripts/stage-credential-keyring.mjs";
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const AGENT_BUNDLE_SOURCE_RELATIVE = "apps/pixcode-cli/packages/cli/dist/pixcode.cjs";

/**
 * Reason for repair (2026-10-24 real machine): node_repl MCP server (including inline CUA agent runtime)
 * Not in pixcode.cjs - the agent starts it from ~/.pixcode plugin cache. dev's pixcode.cjs is
 * Pure esbuild bundle (no SEA assets), bootstrap's filesystem seed rootCandidates and
 * Unable to resolve apps/pixcode-cli/packages/node-repl-host (cwd is the workspace, not the warehouse layout),
 * Therefore, the dev agent can only consume the existing contents of the cache; the only writer of the cache is the production agent.
 * SEA seed (embedded old copy), agent-side changes will never run in dev.
 * Align with the production package layout: stage the source package to glm/packages/node-repl-host, dev agent
 * entrypointDir + rootCandidates[0] can be hit. Every time dev starts seed, it will start from this latest
 * Build refresh cache (the production version overwrite only affects its own subsequent sessions - the node_repl server process
 * It is not affected by cache changes after loading the code).
 * The packaging chain (prepare-agent-node-bundle.mjs) will then use the more complete officialPluginPackages
 * Logically re-stage the same directory, and it is harmless to repeatedly temporarily store the same-origin content.
 */
const STAGED_NODE_REPL_HOST_ENTRIES = [
  "dist",
  ".pixcode-plugin",
  "package.json",
  "README.md",
  "scripts",
];

export function resolveAgentBundlePaths({ repoRoot, platformKey }) {
  const glmDir = resolve(repoRoot, "packages", "desktop", "bundled-agents", platformKey, "glm");
  return {
    cliBundlePath: resolve(repoRoot, AGENT_BUNDLE_SOURCE_RELATIVE),
    glmDir,
    stagedBundlePath: resolve(glmDir, "pixcode.cjs"),
    stagedMetaPath: resolve(glmDir, ".node-bundle-meta.json"),
  };
}

/**
 * Cleanly rebuild the glm directory and then copy it. The clearing is intentional: electron-builder copies the entire directory
 * bundled-agents/<platform>/glm → resources/glm, the remaining native binary from the last build in the local working tree
 * (pixcode-agent / pixcode-acp, etc.) and the old meta will be included in the installation package (CI clean checkout will not have it, but the local one will).
 */
export async function stageAgentBundle({ repoRoot, platformKey, log = console.log }) {
  const { cliBundlePath, glmDir, stagedBundlePath, stagedMetaPath } = resolveAgentBundlePaths({
    repoRoot,
    platformKey,
  });
  if (!existsSync(cliBundlePath)) {
    throw new Error(
      `[stage:agent-bundle] agent bundle source product does not exist: ${cliBundlePath}`,
    );
  }
  rmSync(glmDir, { recursive: true, force: true });
  mkdirSync(glmDir, { recursive: true });
  copyFileSync(cliBundlePath, stagedBundlePath);
  const meta = {
    runtime: "electron-node",
    entry: "pixcode.cjs",
    platform: platformKey,
    source: AGENT_BUNDLE_SOURCE_RELATIVE,
  };
  writeFileSync(stagedMetaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
  // node-repl-host staging (see STAGED_NODE_REPL_HOST_ENTRIES comment): dist missing description caller
  // It has not been built yet (the defaultBuildFilters of build-desktop-agent-cli will build it first and then stage it), skip it
  // It is left to the packaging chain to report errors and is not verified repeatedly in the shared implementation.
  const nodeReplHostSource = resolve(repoRoot, "apps", "pixcode-cli", "packages", "node-repl-host");
  const nodeReplHostTarget = resolve(glmDir, "packages", "node-repl-host");
  if (existsSync(resolve(nodeReplHostSource, "dist", "mcp", "server.js"))) {
    mkdirSync(nodeReplHostTarget, { recursive: true });
    for (const entry of STAGED_NODE_REPL_HOST_ENTRIES) {
      const sourcePath = resolve(nodeReplHostSource, entry);
      if (existsSync(sourcePath)) {
        cpSync(sourcePath, resolve(nodeReplHostTarget, entry), { recursive: true });
      }
    }
    log(`[stage:agent-bundle] staged node-repl-host runtime for dev self-seed`);
  }
  await stageCredentialKeyring({
    sourceRoot: resolve(repoRoot, "packages/shared"),
    targetRoot: glmDir,
    platformKey,
  });
  log(`[stage:agent-bundle] staged ${stagedBundlePath}`);
  return { stagedBundlePath, stagedMetaPath };
}
