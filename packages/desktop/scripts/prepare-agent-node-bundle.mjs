#!/usr/bin/env node

// Desktop packaged agent runtime assets: put the agent's JS bundle (pixcode.cjs) into bundled-agents/<platform>/glm,
// Executed by the Electron Node runtime (ELECTRON_RUN_AS_NODE) ​​built into the app, replacing the independent Node binary previously built into the package.
//
// Why do this:
// - The agent does not have any native NAPI plug-ins (ripgrep is WASM, the rest is pure JS) and can run directly on Electron’s Node;
// - Electron 41 has built-in Node 24.x, which is consistent with the target runtime of pixcode-cli;
// - The size of a single platform is reduced from ~180MB to ~16MB, and the same JS is universal across platforms;
// - The app-server command path will not load @pixcode/tui, so TUI is not packaged here.
//
// The remote end (SSH/WSL/Docker) does not have Electron. The Source Server archive has its own target Node and does not affect each other.

// Reason for fix: Bootstrap uses rmSync when cleaning old plug-in dist. Missing import will throw ReferenceError before building.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { runCommand } from "../../../scripts/spawn-command.mjs";
import { stageAgentBundle } from "./stage-agent-bundle.mjs";
import {
  isSharpRequiredByComputerUse,
  stageSharpIntoBundledAgents,
} from "./sharp-package-assets.mjs";
import { stageKoffiIntoBundledAgents } from "./koffi-package-assets.mjs";
import { BUNDLED_NPM_VERSION, stageBundledNpm } from "./bundled-npm-assets.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(scriptDir, "..");
const repoRoot = resolve(desktopRoot, "..", "..");
const cliBundlePath = resolve(repoRoot, "apps/pixcode-cli/packages/cli/dist/pixcode.cjs");
const adaptersRoot = resolve(repoRoot, "apps/pixcode-cli/packages/adapters");
const pnpmRunEnv = {
  ...process.env,
  // pnpm 11 will trigger install before the apps/pixcode-cli sub-workspace executes run;
  // The child workspace cannot resolve the @pixcode/shared of the root workspace, and Docker/web app packaging will therefore be stuck in the plug-in runtime build.
  PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN: "false",
};
const BROWSER_USE_PLUGIN_PACKAGE_NAME = "@pixcode/browser-use-plugin";
const NODE_REPL_HOST_PACKAGE_NAME = "@pixcode/node-repl-host";
const CUA_PLUGIN_PACKAGE_NAME = "@pixcode/pixcode-cua-plugin";

// Platform directory naming: darwin/win32/linux + x64/arm64,
// Support PIXCODE_TARGET_OS / PIXCODE_TARGET_ARCH overrides (injected by CI when cross-packing).
function normalizePlatform(raw) {
  switch (raw) {
    case "mac":
    case "macos":
    case "darwin":
    case "osx":
      return "darwin";
    case "win":
    case "windows":
    case "win32":
      return "win32";
    case "linux":
      return "linux";
    default:
      return raw;
  }
}

function normalizeArch(raw) {
  switch (raw) {
    case "x86_64":
    case "x64":
    case "amd64":
      return "x64";
    case "aarch64":
    case "arm64":
      return "arm64";
    default:
      return raw;
  }
}

const platform = normalizePlatform(process.env.PIXCODE_TARGET_OS || "") || process.platform;
const arch = normalizeArch(process.env.PIXCODE_TARGET_ARCH || "") || process.arch;
const platformKey = `${platform}-${arch}`;

const glmDir = resolve(desktopRoot, "bundled-agents", platformKey, "glm");
// The placement point of pixcode.cjs / .node-bundle-meta.json is parsed by stage-agent-bundle.mjs itself (same source).
// node_repl host draws independent packages
// After @pixcode/node-repl-host, browser-use no longer produces dist/mcp/server.js, CUA assets
// (docs/computer-use.md, scripts/computer-use-client.mjs) Also owned by @pixcode/pixcode-cua-plugin.
// This list was not modified at that time. During the packaging preparation stage, I still went to browser-use to get those three files, and directly failed with missing runtime.
// The dev link uses the requiredDevPluginRuntimeBuilds of scripts/build-desktop-agent-cli.mjs (that copy is correct).
// The two parallel manifests are maintained independently, so dev cannot detect them - see bootstrap/official-plugin-definitions.ts for authoritative attribution.
const browserUseRequiredRuntimePaths = [
  "scripts/browser-client.mjs",
  "docs/api.json",
  "docs/documents.json",
  "docs/overview.md",
  // documents.json has exposed recording lookup, and the desktop installation package cannot reuse the runtime that lacks the body.
  "docs/recording.md",
  "docs/workflow.md",
  "skills/control-browser/SKILL.md",
  "skills/web-gui-tester/SKILL.md",
];
// The viewing panel of the document plugin (documents/pdf/presentations/spreadsheets) is provided by the shared package
// @pixcode/office-runtime is built into dist/ of each plug-in; the plug-in package itself does not have TypeScript source code.
const officeInvocationPaths = [
  "scripts/pixcode_libreoffice.py",
  "scripts/libreoffice-profile/user/registrymodifications.xcu",
  "scripts/libreoffice-profile/user/basic/script.xlc",
  "scripts/libreoffice-profile/user/basic/dialog.xlc",
  "scripts/libreoffice-profile/user/basic/Standard/script.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/dialog.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/PixCode.xba",
];

const officeViewerRuntimePaths = ["dist/server.mjs", "dist/ui/assets.json", "dist/ui/panel.html"];
const officialPluginPackages = [
  {
    packageName: "@pixcode/android-emulator-plugin",
    relativePath: "apps/pixcode-cli/packages/android-emulator-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    runtimeBuildScript: "scripts/build-mcp.mjs",
    stagedPath: "packages/android-emulator-plugin",
  },
  {
    packageName: "@pixcode/documents-plugin",
    relativePath: "apps/pixcode-cli/packages/documents-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/docx/SKILL.md",
      "skills/docx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    runtimeBuildScript: "../office-runtime/scripts/build.mjs",
    stagedPath: "packages/documents-plugin",
  },
  {
    packageName: "@pixcode/image-search-plugin",
    relativePath: "apps/pixcode-cli/packages/image-search-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    requiredSeedPaths: [".mcp.json"],
    runtimeBuildScript: "scripts/build-mcp.mjs",
    stagedPath: "packages/image-search-plugin",
  },
  {
    packageName: "@pixcode/pdf-plugin",
    relativePath: "apps/pixcode-cli/packages/pdf-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/pdf/SKILL.md",
      "skills/pdf-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    runtimeBuildScript: "../office-runtime/scripts/build.mjs",
    stagedPath: "packages/pdf-plugin",
  },
  {
    packageName: "@pixcode/presentations-plugin",
    relativePath: "apps/pixcode-cli/packages/presentations-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/pptx/SKILL.md",
      "skills/pptx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    runtimeBuildScript: "../office-runtime/scripts/build.mjs",
    stagedPath: "packages/presentations-plugin",
  },
  {
    packageName: "@pixcode/spreadsheets-plugin",
    relativePath: "apps/pixcode-cli/packages/spreadsheets-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/xlsx/SKILL.md",
      "skills/xlsx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    runtimeBuildScript: "../office-runtime/scripts/build.mjs",
    stagedPath: "packages/spreadsheets-plugin",
  },
  {
    packageName: "@pixcode/visualize-plugin",
    relativePath: "apps/pixcode-cli/packages/visualize-plugin",
    requiresRuntime: false,
    requiredSeedPaths: [
      "skills/visualize/SKILL.md",
      "skills/visualize/references/api.md",
      "skills/visualize/references/styles.md",
      "skills/visualize/tweak.md",
      "skills/visualize/LICENSE.md",
      "skills/visualize/scripts/render.py",
      "skills/visualize/assets/visualize.css",
      "skills/visualize/assets/visualize.html",
      "skills/visualize/assets/calendar.js",
      "skills/visualize/assets/runtime-manifest.json",
      "skills/visualize/scripts/vendor.py",
      "skills/visualize/assets/vendor/manifest.json",
      "skills/visualize/assets/vendor/floating-ui-core-1.7.3.min.js",
      "skills/visualize/assets/vendor/floating-ui-core-1.7.3.min.js.LICENSE",
      "skills/visualize/assets/vendor/floating-ui-dom-1.7.4.min.js",
      "skills/visualize/assets/vendor/floating-ui-dom-1.7.4.min.js.LICENSE",
      "skills/visualize/assets/vendor/lucide-1.17.0.js",
      "skills/visualize/assets/vendor/lucide-1.17.0.js.LICENSE",
      "skills/visualize/assets/vendor/d3-7.9.0.min.js",
      "skills/visualize/assets/vendor/d3-7.9.0.min.js.LICENSE",
      "skills/visualize/widgets/calendar.md",
      "skills/visualize/examples/calendar.html",
      "skills/visualize/assets/standalone-host-bridge.js",
      "skills/visualize/assets/standalone-shell.js",
    ],
    requiredRuntimePaths: [],
    stagedPath: "packages/visualize-plugin",
  },
  {
    // browser-use only carries its own client script and skill/docs; node_repl MCP runtime returns
    // @pixcode/node-repl-host (see constant comments above).
    packageName: "@pixcode/browser-use-plugin",
    relativePath: "apps/pixcode-cli/packages/browser-use-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: browserUseRequiredRuntimePaths,
    runtimeBuildScript: "scripts/build.mjs",
    stagedPath: "packages/browser-use-plugin",
  },
  {
    packageName: "@pixcode/ios-simulator-plugin",
    relativePath: "apps/pixcode-cli/packages/ios-simulator-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    runtimeBuildScript: "scripts/build-mcp.mjs",
    stagedPath: "packages/ios-simulator-plugin",
  },
  {
    // Reason for fix: restore-legacy-sessions is registered as an official plug-in, but the Electron production package will only copy
    // Resources listed here. Missing it will result in the plugin not being visible in the plugins list after the user's production package is started for the first time.
    packageName: "@pixcode/restore-legacy-sessions-plugin",
    relativePath: "apps/pixcode-cli/packages/restore-legacy-sessions-plugin",
    requiresRuntime: false,
    stagedPath: "packages/restore-legacy-sessions-plugin",
  },
  {
    packageName: "@pixcode/skill-creator-plugin",
    relativePath: "apps/pixcode-cli/packages/skill-creator-plugin",
    requiresRuntime: false,
    stagedPath: "packages/skill-creator-plugin",
  },
  {
    packageName: "@pixcode/plugin-creator-plugin",
    relativePath: "apps/pixcode-cli/packages/plugin-creator-plugin",
    requiresRuntime: false,
    stagedPath: "packages/plugin-creator-plugin",
  },
  {
    // Reason for fix: pixcode-guide has been registered as an official default-enabled content-based plugin (see official-plugin-definitions.ts).
    // The Electron production package is not the SEA path, and the official plug-in seed depends on the resources/glm/packages/*-plugin of this stage;
    // Missing it will result in the production desktop package not being able to seed the plug-in for the first time, and users not being able to get the configuration guide skills enabled by default.
    packageName: "@pixcode/pixcode-guide-plugin",
    relativePath: "apps/pixcode-cli/packages/pixcode-guide-plugin",
    requiresRuntime: false,
    stagedPath: "packages/pixcode-guide-plugin",
  },
  {
    // PixCode Sites (enabled by default). If the stage is missing, it will not be found in the production desktop package; the MCP server and page of the Sites panel are configured by the plug-in itself.
    // The build script builds into dist/.
    packageName: "@pixcode/pixcode-site-plugin",
    relativePath: "apps/pixcode-cli/packages/pixcode-site-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/server.mjs", "dist/ui/panel.html"],
    runtimeBuildScript: "scripts/build.mjs",
    stagedPath: "packages/pixcode-site-plugin",
  },
  {
    // node_repl host: MCP runtime shared by Browser Use and Computer Use. This round draws an independent package.
    // It does not have a listing (it does not enter the plug-in market display), but the first seed of the production package must obtain its dist runtime.
    // Otherwise, bua/cua will not be able to connect to node_repl when opened.
    packageName: "@pixcode/node-repl-host",
    relativePath: "apps/pixcode-cli/packages/node-repl-host",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    runtimeBuildScript: "scripts/build.mjs",
    stagedPath: "packages/node-repl-host",
  },
  {
    // The CUA plugin only carries SDK/skill/docs; node_repl MCP runtime is owned by @pixcode/node-repl-host.
    packageName: "@pixcode/pixcode-cua-plugin",
    relativePath: "apps/pixcode-cli/packages/pixcode-cua-plugin",
    requiresRuntime: false,
    stagedPath: "packages/pixcode-cua-plugin",
  },
  {
    // design (content-based plug-ins are enabled by default): The Electron production package relies on the stage directory here as the first seed, and it is omitted.
    // You don’t have design skills to produce desktop bags. Required files are consistent with requiredSeedPaths of official-plugin-definitions.ts.
    packageName: "@pixcode/design-plugin",
    relativePath: "apps/pixcode-cli/packages/design-plugin",
    requiresRuntime: false,
    requiredSeedPaths: [
      "skills/design/SKILL.md",
      "skills/design/references/app.md",
      "skills/design/references/catalog.md",
      "skills/design/references/check.md",
      "skills/design/references/create.md",
      "skills/design/references/deck.md",
      "skills/design/references/design-system.md",
      "skills/design/references/image.md",
      "skills/design/references/interact.md",
      "skills/design/references/motion.md",
      "skills/design/references/page.md",
      "skills/design/references/redesign.md",
      "skills/design/scripts/adapt-canvas.mjs",
      "skills/design/scripts/audit-page.js",
      "skills/design/scripts/audit.mjs",
      "skills/design/scripts/design-lint.mjs",
      "skills/design/scripts/design-tokens.mjs",
      "skills/design/scripts/import-design-system.mjs",
      "skills/design/scripts/probe.js",
      "hooks/hooks.json",
      "hooks/run-hook.cmd",
      "hooks/design-rules",
    ],
    requiredRuntimePaths: [],
    stagedPath: "packages/design-plugin",
  },
  {
    packageName: "@pixcode/github-plugin",
    relativePath: "apps/pixcode-cli/packages/github-plugin",
    requiresRuntime: false,
    requiredSeedPaths: ["skills/github/SKILL.md"],
    requiredRuntimePaths: [],
    stagedPath: "packages/github-plugin",
  },
  {
    packageName: "@pixcode/gitlab-plugin",
    relativePath: "apps/pixcode-cli/packages/gitlab-plugin",
    requiresRuntime: false,
    requiredSeedPaths: ["skills/gitlab/SKILL.md"],
    requiredRuntimePaths: [],
    stagedPath: "packages/gitlab-plugin",
  },
  {
    packageName: "@pixcode/canva-plugin",
    relativePath: "apps/pixcode-cli/packages/canva-plugin",
    requiresRuntime: false,
    requiredSeedPaths: [".mcp.json", "skills/canva/SKILL.md"],
    requiredRuntimePaths: [],
    stagedPath: "packages/canva-plugin",
  },
  // superpowers has been offline from the built-in plug-in, and has been moved to the UI recommendation area for on-demand installation; its resources are no longer staged here.
];
// The skill package built into the CLI (not a plug-in): bootstrap's resolveBundledSkillRoots is in the same candidate directory as the official plug-in.
// Find packages/bundled-skills next to pixcode.cjs and read it in place. If you omit the stage, the /workflow of the desktop package will expand into
// "Load the dynamic-workflows skill first" and the skill does not exist - this is exactly the error state to fix when moving it out of the uninstallable pixcode-guide plugin.
const bundledSkillPack = {
  relativePath: "apps/pixcode-cli/packages/bundled-skills",
  requiredPaths: [
    "skills/dynamic-workflows/SKILL.md",
    "skills/dynamic-workflows/patterns.md",
    "skills/dynamic-workflows/examples.md",
  ],
  stagedPath: "packages/bundled-skills",
  topLevelPaths: ["README.md", "skills"],
};
const includedOfficialPluginTopLevelPaths = new Set([
  ".mcp.json",
  ".pixcode-plugin",
  "README.md",
  // Electron production resource replication has an independent whitelist. Missing agents will permanently lack sub-agents when first starting the filesystem seed.
  "agents",
  "commands",
  "dist",
  "docs",
  "hooks",
  "output-styles",
  "package.json",
  "scripts",
  "skills",
  "templates",
]);
const excludedOfficialPluginAssetNames = new Set([
  ".DS_Store",
  ".venv",
  "__pycache__",
  "node_modules",
]);

function shouldCopyOfficialPluginAsset(sourcePath) {
  const name = basename(sourcePath);
  return !excludedOfficialPluginAssetNames.has(name) && !name.endsWith(".pyc");
}
const isBootstrapWithRemote = process.env.PIXCODE_BOOTSTRAP_WITH_REMOTE === "1";

function buildCliBundle() {
  console.log("[prepare:agent-bundle] building pixcode-cli app-server bundle ...");
  // Reuse the warehouse root script (turbo build:desktop-agent --filter=@pixcode/cli), and the cache hit is almost instantaneous.
  runCommand(process.execPath, [resolve(repoRoot, "scripts/build-desktop-agent-cli.mjs")], {
    cwd: repoRoot,
    env: pnpmRunEnv,
  });
  if (!existsSync(cliBundlePath)) {
    throw new Error(
      `[prepare:agent-bundle] expected cli bundle missing after build: ${cliBundlePath}`,
    );
  }
}

function buildOfficialPluginRuntimes() {
  for (const plugin of officialPluginPackages) {
    if (!plugin.requiresRuntime) continue;
    console.log(`[prepare:agent-bundle] building ${plugin.packageName} runtime ...`);
    if (isBootstrapWithRemote) {
      buildOfficialPluginRuntimeForBootstrap(plugin);
      assertOfficialPluginRuntime(plugin);
      continue;
    }

    runCommand(
      "pnpm",
      ["--dir", resolve(repoRoot, "apps/pixcode-cli"), "--filter", plugin.packageName, "build"],
      {
        cwd: repoRoot,
        env: pnpmRunEnv,
      },
    );
    assertOfficialPluginRuntime(plugin);
  }
}

function buildOfficialPluginRuntimeForBootstrap(plugin) {
  const pluginRoot = resolve(repoRoot, plugin.relativePath);
  // Bugfix: bootstrap:with-remote will build remote assets and desktop agent bundles continuously.
  // When entering the plug-in build through pnpm/filter, the tsc shim is easily SIGKILLed in the local low-memory environment;
  // Here, the equivalent of tsc + build-mcp is directly executed using the current Node under the bootstrap switch without changing the plug-in's own build script.
  // Reason for the bug: In the past, apart from browser-use, as long as the dist file was complete, it was reused. After the source code changes, bootstrap will still be
  // Package the previous generation plug-in runtime; all code-based official plug-ins must be rebuilt in this round.
  rmSync(resolve(pluginRoot, "dist"), { recursive: true, force: true });
  // The document plug-in does not have its own tsconfig (the source code is in office-runtime). If you run tsc directly, it will fail because the project configuration cannot be found;
  // This step is only required for plugins with tsconfig.
  if (existsSync(resolve(pluginRoot, "tsconfig.json"))) {
    runCommand(process.execPath, ["../../node_modules/typescript/bin/tsc"], {
      cwd: pluginRoot,
      env: process.env,
    });
  }
  runCommand(process.execPath, [plugin.runtimeBuildScript], {
    cwd: pluginRoot,
    env: process.env,
  });
}

function assertOfficialPluginRuntime(plugin) {
  const pluginRoot = resolve(repoRoot, plugin.relativePath);
  for (const relativePath of plugin.requiredRuntimePaths) {
    const runtimePath = resolve(pluginRoot, ...relativePath.split("/"));
    if (!existsSync(runtimePath)) {
      throw new Error(`[prepare:agent-bundle] missing official plugin runtime: ${runtimePath}`);
    }
  }
}

async function stageBundle() {
  // The implementation has been extracted to stage-agent-bundle.mjs: dev chain (scripts/build-desktop-agent-cli.mjs)
  // The same copy must be used, otherwise dev will continue to run the stale agent left by the previous packaging.
  await stageAgentBundle({ repoRoot, platformKey });
}

function stageOfficialPlugins() {
  for (const plugin of officialPluginPackages) {
    const sourceRoot = resolve(repoRoot, plugin.relativePath);
    const manifestPath = resolve(sourceRoot, ".pixcode-plugin", "plugin.json");
    if (!existsSync(manifestPath)) {
      throw new Error(`[prepare:agent-bundle] missing official plugin manifest: ${manifestPath}`);
    }

    const targetRoot = resolve(glmDir, plugin.stagedPath);
    mkdirSync(targetRoot, { recursive: true });
    for (const entryName of includedOfficialPluginTopLevelPaths) {
      const sourcePath = resolve(sourceRoot, entryName);
      if (!existsSync(sourcePath)) continue;
      cpSync(sourcePath, resolve(targetRoot, entryName), {
        recursive: true,
        filter: shouldCopyOfficialPluginAsset,
      });
    }
    for (const relativePath of plugin.requiredSeedPaths ?? []) {
      const stagedAssetPath = resolve(targetRoot, ...relativePath.split("/"));
      if (!existsSync(stagedAssetPath)) {
        throw new Error(
          `[prepare:agent-bundle] missing staged official plugin seed asset: ${stagedAssetPath}`,
        );
      }
    }
    console.log(`[prepare:agent-bundle] staged official plugin ${plugin.stagedPath}`);
  }
}

function stageBundledSkillPack() {
  const sourceRoot = resolve(repoRoot, bundledSkillPack.relativePath);
  const targetRoot = resolve(glmDir, bundledSkillPack.stagedPath);
  mkdirSync(targetRoot, { recursive: true });
  for (const entryName of bundledSkillPack.topLevelPaths) {
    const sourcePath = resolve(sourceRoot, entryName);
    if (!existsSync(sourcePath)) continue;
    cpSync(sourcePath, resolve(targetRoot, entryName), {
      recursive: true,
      filter: shouldCopyOfficialPluginAsset,
    });
  }
  for (const relativePath of bundledSkillPack.requiredPaths) {
    const stagedAssetPath = resolve(targetRoot, ...relativePath.split("/"));
    if (!existsSync(stagedAssetPath)) {
      throw new Error(
        `[prepare:agent-bundle] missing staged bundled skill asset: ${stagedAssetPath}`,
      );
    }
  }
  console.log(`[prepare:agent-bundle] staged bundled skill pack ${bundledSkillPack.stagedPath}`);
}

// npm/npx fallback of stdio MCP (when the user does not install Node, Electron Node runs the packaged npm).
// The tarball is cached in node_modules/.cache according to sha512. Repeated packaging will not download it.
async function stageBundledNpmRuntime() {
  const stagedRoot = await stageBundledNpm({
    cacheDir: resolve(repoRoot, "node_modules", ".cache", "pixcode-bundled-npm"),
    glmDir,
  });
  console.log(`[prepare:agent-bundle] staged npm@${BUNDLED_NPM_VERSION} into ${stagedRoot}`);
}

function stageSharpForNodeReplPlugin() {
  if (!isSharpRequiredByComputerUse({ desktopPackageRoot: desktopRoot })) {
    console.log(
      "[prepare:agent-bundle] Computer Use package does not declare sharp, skip sharp staging",
    );
    return;
  }
  // `sharp` is still externalized - it contains native .node which cannot be inlined and is run from the node_modules of the package in which it is located.
  // parse. Starting from 2026-09-11, the bundle of node_repl host belongs to @pixcode/node-repl-host, so sharp must
  // stage to the host directory, otherwise the `import sharp` in the host cannot be parsed in the packaged app.
  // The native dependencies of CUA screenshot/get_app_state still need to be put into CUA plugin’s own node_modules;
  // The Browser Use directory maintains a copy of compatible staging. The three staging copies are all located in the plugin subdirectory to avoid
  // electron-builder filters extraResources for node_modules in the root directory.
  const pluginStagedDirs = [
    [NODE_REPL_HOST_PACKAGE_NAME, resolve(glmDir, "packages", "node-repl-host")],
    [BROWSER_USE_PLUGIN_PACKAGE_NAME, resolve(glmDir, "packages", "browser-use-plugin")],
    [CUA_PLUGIN_PACKAGE_NAME, resolve(glmDir, "packages", "pixcode-cua-plugin")],
  ];
  for (const [packageName, pluginStagedDir] of pluginStagedDirs) {
    if (!existsSync(resolve(pluginStagedDir, ".pixcode-plugin", "plugin.json"))) {
      console.log(`[prepare:agent-bundle] ${packageName} not staged, skip sharp staging`);
      continue;
    }
    stageSharpIntoBundledAgents({
      desktopPackageRoot: desktopRoot,
      glmDir: pluginStagedDir,
      targetPlatform: { os: platform, arch },
    });
    console.log(
      `[prepare:agent-bundle] staged sharp into ${resolve(pluginStagedDir, "node_modules")} (${platform}-${arch})`,
    );
  }
}

function stageKoffiForCuaPlugin() {
  const cuaPluginStagedDir = resolve(glmDir, "packages", "pixcode-cua-plugin");
  if (!existsSync(resolve(cuaPluginStagedDir, ".pixcode-plugin", "plugin.json"))) {
    console.log("[prepare:agent-bundle] pixcode-cua-plugin not staged, skip koffi staging");
    return;
  }
  stageKoffiIntoBundledAgents({
    koffiPackageRoot: adaptersRoot,
    glmDir: cuaPluginStagedDir,
    targetPlatform: { os: platform, arch },
  });
  console.log(
    `[prepare:agent-bundle] staged koffi into ${resolve(cuaPluginStagedDir, "node_modules")} (${platform}-${arch})`,
  );
}

// Reason for repair: When the Electron production package only contains resources/glm/pixcode.cjs, the app-server process
// There is no official plug-in directory near __dirname, seed cannot find the source at startup, and the user side will not automatically get the built-in plug-in.
// Here, the official plug-in is placed in glm/packages/*-plugin according to bootstrap's rootCandidates expectation.
// Let Electron Node reuse the same set of filesystem seed logic when running pixcode.cjs.
// The declaration of browser-use runtime generates dependency @pixcode/core/dist. CI clean detection does not contain this product,
// The CLI dependencies must be built first, and then the official plug-in; the remaining dist on the development machine used to mask this order issue.
buildCliBundle();
buildOfficialPluginRuntimes();
await stageBundle();
stageOfficialPlugins();
stageBundledSkillPack();
await stageBundledNpmRuntime();
stageKoffiForCuaPlugin();
stageSharpForNodeReplPlugin();
