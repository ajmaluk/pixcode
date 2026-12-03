import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { CUA_SEA_TARGETS, collectCuaRuntimeFiles } from "./sea-cua-runtime-assets.mjs";

export const seaOfficialPluginAssetPrefix = "pixcode-official-plugins/";
export const seaOfficialPluginManifestAssetKey = `${seaOfficialPluginAssetPrefix}manifest.json`;
const browserUseRequiredRuntimePaths = [
  "scripts/browser-client.mjs",
  "docs/api.json",
  "docs/documents.json",
  "docs/overview.md",
  // The recording lookup is the model entry of the screen recording API. SEA is not allowed to accept plug-in assets with missing text.
  "docs/recording.md",
  "docs/workflow.md",
  "skills/control-browser/SKILL.md",
  "skills/web-gui-tester/SKILL.md",
];

// The build product of the document plug-in viewing panel (office-runtime output to each plug-in dist/).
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

export const officialSeaPlugins = [
  {
    marketplace: "pixcode-plugins-official",
    name: "visualize",
    packageName: "@pixcode/visualize-plugin",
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
    rootPath: join("packages", "visualize-plugin"),
    version: "0.1.22",
  },
  {
    // node_repl host: a runtime product shared by Browser Use and Computer Use. It is not a user-oriented plug-in.
    // (No skill, no market listing). It must always be embedded with the publication, otherwise there will be no host to run when either ability is enabled.
    marketplace: "pixcode-plugins-official",
    name: "node-repl-host",
    packageName: "@pixcode/node-repl-host",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    rootPath: join("packages", "node-repl-host"),
    version: "0.7.2",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "android-emulator",
    packageName: "@pixcode/android-emulator-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    rootPath: join("packages", "android-emulator-plugin"),
    version: "0.1.3",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "documents",
    packageName: "@pixcode/documents-plugin",
    // View panel is available starting from 0.2.0: SEA must verify the server and panel resources built by office-runtime before embedding.
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/docx/SKILL.md",
      "skills/docx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    rootPath: join("packages", "documents-plugin"),
    // Reason for fix: SEA manifest must be synchronized with package, plugin manifest and official definition to avoid publishing products embedding old versions.
    version: "0.2.10",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "image-search",
    packageName: "@pixcode/image-search-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    requiredSeedPaths: [".mcp.json"],
    rootPath: join("packages", "image-search-plugin"),
    // SEA manifest must stay in sync with package.json, plugin manifest, and official definitions.
    version: "0.1.2",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "pdf",
    packageName: "@pixcode/pdf-plugin",
    // View panel is available starting from 0.2.0: SEA must verify the server and panel resources built by office-runtime before embedding.
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/pdf/SKILL.md",
      "skills/pdf-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    rootPath: join("packages", "pdf-plugin"),
    // Reason for fix: SEA manifest must be synchronized with package, plugin manifest and official definition to avoid publishing products embedding old versions.
    version: "0.2.11",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "presentations",
    packageName: "@pixcode/presentations-plugin",
    // View panel is available starting from 0.2.0: SEA must verify the server and panel resources built by office-runtime before embedding.
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/pptx/SKILL.md",
      "skills/pptx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    rootPath: join("packages", "presentations-plugin"),
    // Reason for fix: SEA manifest must be synchronized with package, plugin manifest and official definition to avoid publishing products embedding old versions.
    version: "0.2.10",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "spreadsheets",
    packageName: "@pixcode/spreadsheets-plugin",
    // View panel is available starting from 0.2.0: SEA must verify the server and panel resources built by office-runtime before embedding.
    requiresRuntime: true,
    requiredRuntimePaths: officeViewerRuntimePaths,
    requiredSeedPaths: [
      "skills/xlsx/SKILL.md",
      "skills/xlsx-viewer/SKILL.md",
      ...officeInvocationPaths,
    ],
    rootPath: join("packages", "spreadsheets-plugin"),
    // Reason for fix: SEA manifest must be synchronized with package, plugin manifest and official definition to avoid publishing products embedding old versions.
    version: "0.2.10",
  },
  {
    // browser-use uses the real node_repl MCP runtime, SEA must verify and embed server.js.
    marketplace: "pixcode-plugins-official",
    name: "browser-use",
    packageName: "@pixcode/browser-use-plugin",
    requiresRuntime: true,
    // Browser Use's runtime, client, API documentation and skills are the same publishing unit;
    // The SEA build must reject any missing items before embedding, and cannot leave corrupted artifacts until the user launches them.
    requiredRuntimePaths: browserUseRequiredRuntimePaths,
    rootPath: join("packages", "browser-use-plugin"),
    // When the SEA manifest still points to the old version, the runtime will fail to match the official definition exactly.
    // As a result, the published product does not seed browser-use, and the host node_repl MCP cannot be installed.
    version: "0.5.2",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "ios-simulator",
    packageName: "@pixcode/ios-simulator-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/mcp/server.js"],
    rootPath: join("packages", "ios-simulator-plugin"),
    version: "0.1.0",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "restore-legacy-sessions",
    packageName: "@pixcode/restore-legacy-sessions-plugin",
    requiresRuntime: false,
    rootPath: join("packages", "restore-legacy-sessions-plugin"),
    version: "0.1.0",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "skill-creator",
    packageName: "@pixcode/skill-creator-plugin",
    requiresRuntime: false,
    rootPath: join("packages", "skill-creator-plugin"),
    version: "0.1.0",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "plugin-creator",
    packageName: "@pixcode/plugin-creator-plugin",
    requiresRuntime: false,
    rootPath: join("packages", "plugin-creator-plugin"),
    version: "0.1.1",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "github",
    packageName: "@pixcode/github-plugin",
    requiresRuntime: false,
    requiredSeedPaths: ["skills/github/SKILL.md"],
    rootPath: join("packages", "github-plugin"),
    version: "0.1.0",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "gitlab",
    packageName: "@pixcode/gitlab-plugin",
    requiresRuntime: false,
    requiredSeedPaths: ["skills/gitlab/SKILL.md"],
    rootPath: join("packages", "gitlab-plugin"),
    version: "0.1.0",
  },
  {
    marketplace: "pixcode-plugins-official",
    name: "canva",
    packageName: "@pixcode/canva-plugin",
    requiresRuntime: false,
    requiredSeedPaths: [".mcp.json", "skills/canva/SKILL.md"],
    rootPath: join("packages", "canva-plugin"),
    version: "0.2.0",
  },
  {
    // Pure content type (only skills are provided): requiresRuntime:false, SEA build does not verify dist/mcp/server.js.
    // Version must be in sync with package.json / plugin.json / official-plugin-definitions.ts bump——
    // The runtime accurately matches SEA assets according to (name, version). If the lag is behind, the entire plug-in will not be seeded under SEA.
    // (Existing lesson from browser-use 0.3.1, build-sea.test.mjs:564 pinned alignment everywhere).
    // 0.3.0: `/workflow` and dynamic-workflows skills are moved out of this plugin (see sea-bundled-skill-assets.mjs).
    marketplace: "pixcode-plugins-official",
    name: "pixcode-guide",
    packageName: "@pixcode/pixcode-guide-plugin",
    requiresRuntime: false,
    requiredSeedPaths: ["skills/pixcode-configuration-guide/SKILL.md"],
    rootPath: join("packages", "pixcode-guide-plugin"),
    version: "0.3.0",
  },
  {
    // skill + start.sh template + zero-dependency pixcode-site CLI, plus Sites panel (MCP server and page under dist/,
    // Built by the plugin's own build script). Versions are bumped in sync with package.json/plugin.json/official-plugin-definitions.ts.
    marketplace: "pixcode-plugins-official",
    name: "pixcode-site",
    packageName: "@pixcode/pixcode-site-plugin",
    requiresRuntime: true,
    requiredRuntimePaths: ["dist/server.mjs", "dist/ui/panel.html"],
    requiredSeedPaths: [
      "skills/site-deploy/scripts/pixcode-site.mjs",
      "skills/site-deploy/scripts/stage.mjs",
      "skills/site-deploy/scripts/errors.mjs",
      "skills/site-deploy/SKILL.md",
    ],
    rootPath: join("packages", "pixcode-site-plugin"),
    // package/manifest has been upgraded to 0.5.1; SEA still using the old version will cause the package verification to fail and the old cache identity will be inherited.
    version: "0.5.1",
  },
  {
    // design: Pure content type (skills + design resources + SessionStart hook),requiresRuntime:false.
    // requiredSeedPaths is consistent with OFFICIAL_DESIGN_REQUIRED_SEED_PATHS of official-plugin-definitions.ts;
    // Versions are bumped in sync with package.json/plugin.json/definitions.
    marketplace: "pixcode-plugins-official",
    name: "design",
    packageName: "@pixcode/design-plugin",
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
    rootPath: join("packages", "design-plugin"),
    version: "0.8.0",
  },
  {
    // Only built in darwin/win SEA: the in-process broker requires ax_native.node with the plug-in seed and sharp runtime,
    // See apps/pixcode-cli/docs/design/v2/cua-standalone-in-process-broker.md "Release (SEA)".
    collectRuntimeFiles: collectCuaRuntimeFiles,
    marketplace: "pixcode-plugins-official",
    name: "computer-use",
    packageName: "@pixcode/pixcode-cua-plugin",
    requiredSeedPaths: [
      "docs/computer-use.md",
      "scripts/computer-use-client.mjs",
      "skills/computer-use/SKILL.md",
    ],
    requiresRuntime: false,
    rootPath: join("packages", "pixcode-cua-plugin"),
    targets: CUA_SEA_TARGETS,
    version: "0.6.6",
  },
  // superpowers has been offline from the built-in plug-in, and is installed on demand in the UI recommendation area; the SEA resource list is no longer entered here.
];

export const collectSeaOfficialPluginAssets = async ({
  cuaRuntime,
  requireRuntime = false,
  root,
  stagingDirectory,
  target,
} = {}) => {
  const files = [];
  const assets = {};
  const plugins = [];

  await rm(stagingDirectory, {
    force: true,
    recursive: true,
  });

  for (const plugin of officialSeaPlugins) {
    if (plugin.targets && !plugin.targets.includes(target)) continue;
    const runtimeFiles = plugin.collectRuntimeFiles
      ? await plugin.collectRuntimeFiles({
          ...cuaRuntime,
          root,
          stagingDirectory: join(stagingDirectory, plugin.name),
          target,
        })
      : [];
    if (runtimeFiles === null) continue;
    const pluginRoot = resolve(root, plugin.rootPath);
    assertPluginRoot(pluginRoot, plugin);
    assertPluginRequiredSeedAssets(pluginRoot, plugin);
    // Content-based plug-ins that only provide skills do not have an MCP server, so use requiresRuntime:false to skip verification;
    // Other runtime plug-ins still need to be verified here to avoid releasing products that lack executable entries.
    if (requireRuntime && plugin.requiresRuntime !== false) assertPluginRuntime(pluginRoot, plugin);

    const pluginFiles = [];
    const pluginSources = [];
    for await (const sourcePath of walkFiles(pluginRoot)) {
      const relativePath = relative(pluginRoot, sourcePath);
      if (shouldIncludePluginFile(relativePath)) pluginSources.push({ relativePath, sourcePath });
    }
    for (const file of runtimeFiles) {
      pluginSources.push({ relativePath: file.path.split("/").join(sep), sourcePath: file.sourcePath });
    }
    for (const { relativePath, sourcePath } of pluginSources) {
      const bytes = await readFile(sourcePath);
      const sourceStats = await stat(sourcePath);
      const assetPath = toPosixPath(
        join(plugin.marketplace, plugin.name, plugin.version, relativePath),
      );
      assets[`${seaOfficialPluginAssetPrefix}${assetPath}`] = sourcePath;
      const file = {
        mode: modeForSeedFile(relativePath, sourceStats.mode),
        path: toPosixPath(relativePath),
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
      pluginFiles.push(file);
      files.push({
        ...file,
        plugin: plugin.name,
      });
    }

    pluginFiles.sort((left, right) => left.path.localeCompare(right.path));
    plugins.push({
      files: pluginFiles,
      marketplace: plugin.marketplace,
      name: plugin.name,
      version: plugin.version,
    });
  }

  plugins.sort((left, right) => left.name.localeCompare(right.name));
  const manifestHash = createHash("sha256")
    .update(
      JSON.stringify(
        plugins.map((plugin) => [
          plugin.marketplace,
          plugin.name,
          plugin.version,
          plugin.files.map(({ path, sha256, mode }) => [path, sha256, modeForSeedFile(path, mode)]),
        ]),
      ),
    )
    .digest("hex");
  const manifest = {
    hash: manifestHash,
    plugins,
    version: 1,
  };
  const manifestPath = resolve(stagingDirectory, "official-plugins-manifest.json");
  await mkdir(stagingDirectory, {
    recursive: true,
  });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  assets[seaOfficialPluginManifestAssetKey] = manifestPath;

  return {
    assets,
    manifest,
  };
};

function assertPluginRoot(pluginRoot, plugin) {
  if (!existsSync(join(pluginRoot, ".pixcode-plugin", "plugin.json"))) {
    throw new Error(`Missing ${plugin.name} plugin manifest at ${pluginRoot}`);
  }
}

function assertPluginRequiredSeedAssets(pluginRoot, plugin) {
  for (const relativePath of plugin.requiredSeedPaths ?? []) {
    const assetPath = join(pluginRoot, ...relativePath.split("/"));
    if (!existsSync(assetPath)) {
      throw new Error(`Missing ${plugin.name} required seed asset at ${assetPath}`);
    }
  }
}

function assertPluginRuntime(pluginRoot, plugin) {
  for (const relativePath of plugin.requiredRuntimePaths ?? ["dist/mcp/server.js"]) {
    const runtimePath = join(pluginRoot, ...relativePath.split("/"));
    if (!existsSync(runtimePath)) {
      const assetKind = relativePath === "dist/mcp/server.js" ? "MCP runtime" : "runtime asset";
      throw new Error(
        `Missing ${plugin.name} ${assetKind} at ${runtimePath}. ` +
          `Run \`pnpm --filter ${plugin.packageName} build\` before \`pnpm sea\`.`,
      );
    }
  }
}

async function* walkFiles(directory) {
  const entries = await readdir(directory, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    if (shouldSkipDirectory(entry.name)) continue;
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      yield* walkFiles(fullPath);
      continue;
    }
    if (entry.isFile()) {
      yield fullPath;
    }
  }
}

const shouldSkipDirectory = (name) =>
  name === "node_modules" ||
  name === ".turbo" ||
  name === "coverage" ||
  name === ".venv" ||
  name === "__pycache__";

const includedTopLevelPaths = new Set([
  ".mcp.json",
  ".pixcode-plugin",
  "README.md",
  // SEA resource collection once only allowed skills/commands, resulting in the judge subagent of document-skills not entering the executable file.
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

const shouldIncludePluginFile = (relativePath) => {
  const segments = relativePath.split(sep);
  if (segments.includes(".DS_Store") || segments.some((segment) => segment.endsWith(".pyc"))) {
    return false;
  }
  const [topLevel] = relativePath.split(sep);
  return topLevel !== undefined && includedTopLevelPaths.has(topLevel);
};

const toPosixPath = (value) => value.split(sep).join("/");

const modeForSeedFile = (filePath, sourceMode) => {
  if (sourceMode !== undefined && (sourceMode & 0o111) !== 0) return 0o755;

  const normalizedPath = toPosixPath(filePath);
  if (/(?:^|\/)dist\/mcp\/server\.js$/i.test(normalizedPath)) return 0o755;
  if (/^hooks\//u.test(normalizedPath) && !/\.(json|md|txt)$/iu.test(normalizedPath)) {
    return 0o755;
  }

  return 0o644;
};
