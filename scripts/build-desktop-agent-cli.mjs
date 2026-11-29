import { access } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageAgentBundle } from "../packages/desktop/scripts/stage-agent-bundle.mjs";
import { runCommand } from "./spawn-command.mjs";

// adapters tsc OOMs (exit 134) on memory-constrained machines; raise the heap limit for the entire build pipeline.
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ? process.env.NODE_OPTIONS + " " : ""}--max-old-space-size=8192`;
import { stageDevCuaPluginRuntime } from "./stage-dev-cua-plugin-runtime.mjs";
import { resolveBuiltinProviderBuildEnvironment } from "./builtin-provider-config.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const useTurboBuild = process.env.PIXCODE_DESKTOP_AGENT_BUILD_MODE === "turbo";
const useBootstrapWithRemoteBuild = process.env.PIXCODE_BOOTSTRAP_WITH_REMOTE === "1";
const pnpmRunEnv = {
  ...process.env,
  PIXCODE_ENV: await resolveBuiltinProviderBuildEnvironment({ root: repoRoot }),
  // pnpm 11's verify-deps-before-run triggers pnpm install before every run in the apps/pixcode-cli
  // sub-workspace; the sub-workspace depends on root @pixcode/shared at runtime, and auto-install
  // cannot resolve root workspace packages, causing dev:desktop:test and E2E onPrepare to fail.
  PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN: "false",
};
// Bug root cause: if the filesystem plugin seed lacks the Sharp closure, it won't fail until screenshot/zoom.
// This script serves local Dev, prebuild, server CLI, and packaged desktop agent; all three build branches
// must include the same copyable runtime. PIXCODE_CUA_DEV_MODE is only passed to the staging helper and does not enter
// the final product/runtime environment, so this describes staging input rather than product runtime mode.
const cuaPluginRuntimeStagingEnv = {
  ...process.env,
  PIXCODE_CUA_DEV_MODE: "1",
};
// Fix reason: Desktop Agent build has two paths: normal pnpm and bootstrap:with-remote running tsc directly.
// Previously the two paths maintained dependency order separately; after adding @pixcode/telemetry, only bootstrap deps were updated,
// so in clean CI where telemetry/dist did not yet exist, bootstrap failed to resolve type entrypoints.
// Derive both paths from this single ordered list to avoid future drift when adding workspace dependencies.
const cliWorkspaceBuilds = [
  { packageName: "@pixcode/shared-types", packageDir: "shared-types" },
  { packageName: "@pixcode/contracts", packageDir: "contracts" },
  // dynamic-workflow's tsc build depends on gitignored libs.generated.ts,
  // while the bare-tsc path (runBootstrapWithRemoteBuild) does not run package build scripts,
  // so the generate script must run first; it must precede @pixcode/core since core depends on dynamic-workflow.
  {
    packageName: "@pixcode/dynamic-workflow",
    packageDir: "dynamic-workflow",
    prepareScript: "scripts/generate-libs.mjs",
  },
  // dynamic-workflow-runtime's type entrypoint is dist/index.d.ts and must be built before bootstrap.
  { packageName: "@pixcode/dynamic-workflow-runtime", packageDir: "dynamic-workflow-runtime" },
  { packageName: "@pixcode/core", packageDir: "core" },
  { packageName: "@pixcode/adapters", packageDir: "adapters" },
  { packageName: "@pixcode/i18n", packageDir: "i18n" },
  { packageName: "@pixcode/telemetry", packageDir: "telemetry" },
  { packageName: "@pixcode/bootstrap", packageDir: "bootstrap" },
];
// Official plugin manifests can be filesystem-seeded even when server.js is missing, only failing when a session
// connects to MCP and causing a half-started state ("Helper ready but CUA tools missing"). All standalone MCP runtimes
// required for normal Dev must be centrally registered, with real entrypoint files verified after build before allowing the Agent bundle to start.
// Bug reason: this script is also the sole plugin build entrypoint for Source Server archive staging (stageCli.ts ensureAgentBundle).
// After legacy prepare-prebuilds.mjs was removed, dist/mcp/server.js for android-emulator / ios-simulator was no longer produced
// by any remote build step, and plugin dist is gitignored, so clean CI would package plugins missing MCP entrypoints into the archive.
// Every official plugin whose plugin.json declares mcpServers must be registered here.
const requiredDevPluginRuntimeBuilds = [
  {
    packageName: "@pixcode/android-emulator-plugin",
    artifactPath: "android-emulator-plugin/dist/mcp/server.js",
  },
  {
    packageName: "@pixcode/ios-simulator-plugin",
    artifactPath: "ios-simulator-plugin/dist/mcp/server.js",
  },
  {
    // node_repl host: shared by Browser Use and Computer Use; artifact belongs to an independent package.
    packageName: "@pixcode/node-repl-host",
    artifactPath: "node-repl-host/dist/mcp/server.js",
  },
  {
    // browser-use's own runtime only retains browser-client; the host is no longer carried by it.
    packageName: "@pixcode/browser-use-plugin",
    artifactPath: "browser-use-plugin/scripts/browser-client.mjs",
  },
  // Document plugin viewer servers are built by office-runtime; without building in dev, panel entrypoints are visible but MCP fails to start.
  ...["documents", "pdf", "presentations", "spreadsheets"].map((name) => ({
    packageName: `@pixcode/${name}-plugin`,
    artifactPath: `${name}-plugin/dist/server.mjs`,
  })),
  // Sites panel MCP server is built by the plugin itself; without building, panel entrypoints are visible but MCP fails to start.
  {
    packageName: "@pixcode/pixcode-site-plugin",
    artifactPath: "pixcode-site-plugin/dist/server.mjs",
  },
];
const defaultBuildFilters = [
  ...cliWorkspaceBuilds.map(({ packageName }) => packageName),
  ...requiredDevPluginRuntimeBuilds.map(({ packageName }) => packageName),
];

async function verifyRequiredDevPluginRuntimeArtifacts() {
  for (const runtime of requiredDevPluginRuntimeBuilds) {
    const artifactPath = resolve(repoRoot, "apps/pixcode-cli/packages", runtime.artifactPath);
    try {
      await access(artifactPath);
    } catch (error) {
      throw new Error(
        `[build-desktop-agent-cli] ${runtime.packageName} build succeeded without required MCP runtime: ${artifactPath}`,
        { cause: error },
      );
    }
  }
}

/**
 * Stage the freshly built agent bundle into bundled-agents.
 *
 * Required: when dev is unpackaged, the agent binary is resolved by desktopRuntimeEnv.ts's
 * resolveBundledPixCodeAgentBinaryPath(), whose **only** candidate is bundled-agents/, not
 * cli/dist/. Relying only on the packaging pipeline to stage would leave dev running the stale
 * copy from the last package build — observed 3 days stale in practice, silently ignoring any
 * agent CLI changes in dev and disguising "changes didn't land" as "code didn't work".
 * Shares stage-agent-bundle.mjs with the packaging pipeline so the two sides can never drift.
 *
 * Dev only runs on the host platform, so platformKey is taken directly from process; the packaging pipeline resolves cross-platform targets itself.
 */
async function stageDevAgentBundle() {
  await stageAgentBundle({
    repoRoot,
    platformKey: `${process.platform}-${process.arch}`,
  });
}

function runBootstrapWithRemoteBuild() {
  // Bug reason: bootstrap previously treated the existence of dist/pixcode.cjs as already built for this run,
  // putting the previous-generation Agent into the Source Server archive after source changes. A successful bootstrap must represent a real rebuild in this run.
  for (const { packageDir, prepareScript } of cliWorkspaceBuilds) {
    // bootstrap:with-remote builds the agent bundle during the remote assets phase.
    // Running tsc package-by-package via pnpm goes through shim/env node layers and can hang for a long time in low-memory local environments.
    // Here only bootstrap-specific env vars apply, so launch TypeScript CLI directly with the current Node process.
    // Bare tsc bypasses package build scripts, so packages with a prepareScript (dynamic-workflow)
    // must manually run their generate script first to populate gitignored libs.generated.ts, otherwise tsc fails on missing files.
    if (prepareScript) {
      runCommand(process.execPath, [prepareScript], {
        cwd: `apps/pixcode-cli/packages/${packageDir}`,
        env: pnpmRunEnv,
        stdio: "inherit",
      });
    }
    runCommand(process.execPath, ["../../node_modules/typescript/bin/tsc"], {
      cwd: `apps/pixcode-cli/packages/${packageDir}`,
      env: pnpmRunEnv,
      stdio: "inherit",
    });
  }

  runCommand(process.execPath, ["scripts/build.mjs", "--desktop-agent"], {
    cwd: "apps/pixcode-cli/packages/cli",
    env: pnpmRunEnv,
    stdio: "inherit",
  });
}

if (useBootstrapWithRemoteBuild) {
  runBootstrapWithRemoteBuild();
  await stageDevAgentBundle();
  stageDevCuaPluginRuntime({ env: cuaPluginRuntimeStagingEnv });
  process.exit(0);
}

if (!useTurboBuild) {
  // Linux container demos lack a repo-level turbo root, so `turbo --cwd apps/pixcode-cli`
  // treats apps/pixcode-cli as root and rejects inputs in turbo.json pointing to ../../packages/shared.
  // Meanwhile the agent sub-workspace does not include root packages/shared, though agent packages depend on @pixcode/shared.
  // Therefore default to building in explicit pnpm package order from the repo root workspace to avoid WDIO pre-build stalling on sub-workspace resolution.
  for (const filter of defaultBuildFilters) {
    runCommand("pnpm", ["--filter", filter, "build"], {
      env: pnpmRunEnv,
      stdio: "inherit",
    });
  }

  await verifyRequiredDevPluginRuntimeArtifacts();
  runCommand("pnpm", ["--filter", "@pixcode/cli", "build:desktop-agent"], {
    env: pnpmRunEnv,
    stdio: "inherit",
  });
  await stageDevAgentBundle();
  stageDevCuaPluginRuntime({ env: cuaPluginRuntimeStagingEnv });
  process.exit(0);
}

runCommand(
  "pnpm",
  [
    "exec",
    "turbo",
    "--skip-infer",
    "--cwd",
    "apps/pixcode-cli",
    "run",
    "build:desktop-agent",
    "--filter=@pixcode/cli",
  ],
  {
    env: pnpmRunEnv,
    stdio: "inherit",
  },
);
await stageDevAgentBundle();
stageDevCuaPluginRuntime({ env: cuaPluginRuntimeStagingEnv });
