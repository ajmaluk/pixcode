import { posix } from "node:path";

export const REMOTE_AGENT_OFFICIAL_PLUGIN_DIR_NAME = "packages";

export const REMOTE_AGENT_OFFICIAL_PLUGIN_PACKAGE_NAMES = [
  "android-emulator-plugin",
  "browser-use-plugin",
  "pixcode-cua-plugin",
  "documents-plugin",
  "pdf-plugin",
  "presentations-plugin",
  "spreadsheets-plugin",
  "image-search-plugin",
  "ios-simulator-plugin",
  "restore-legacy-sessions-plugin",
  "skill-creator-plugin",
  "plugin-creator-plugin",
  "pixcode-guide-plugin",
  "visualize-plugin",
  "pixcode-site-plugin",
  "design-plugin",
  // Fix: official-plugin-definitions and desktop packaging manifest added github/gitlab/canva;
  // omitting them from the remote sync list leaves SSH workspaces without these 3 built-in plugins.
  "github-plugin",
  "gitlab-plugin",
  "canva-plugin",
] as const;

export const REMOTE_AGENT_OFFICIAL_PLUGIN_INCLUDED_TOP_LEVEL_PATHS = [
  ".mcp.json",
  ".pixcode-plugin",
  "README.md",
  // Dev remote plugin copy uses an independent allowlist; omitting `agents` drops subagents only on remote.
  "agents",
  "commands",
  "dist",
  "docs",
  "hooks",
  "output-styles",
  "package.json",
  // Browser bootstrap dynamically imports scripts/browser-client.mjs from the plugin root.
  // Omitting `scripts` in dev SSH deploy leaves a half-baked state where the MCP server starts but browser binding fails to initialize.
  "scripts",
  "skills",
  "templates",
] as const;

const officeInvocationPaths = [
  "scripts/pixcode_libreoffice.py",
  "scripts/libreoffice-profile/user/registrymodifications.xcu",
  "scripts/libreoffice-profile/user/basic/script.xlc",
  "scripts/libreoffice-profile/user/basic/dialog.xlc",
  "scripts/libreoffice-profile/user/basic/Standard/script.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/dialog.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/PixCode.xba",
] as const;

export const REMOTE_AGENT_OFFICIAL_PLUGIN_REQUIRED_RELATIVE_PATHS = [
  // Workflow skills have moved out of plugins; remote reuse must still check this Agent-required asset.
  "bundled-skills/skills/dynamic-workflows/SKILL.md",
  "bundled-skills/skills/dynamic-workflows/patterns.md",
  "bundled-skills/skills/dynamic-workflows/examples.md",
  ...REMOTE_AGENT_OFFICIAL_PLUGIN_PACKAGE_NAMES.map(
    (packageName) => `${packageName}/.pixcode-plugin/plugin.json`,
  ),
  // Checking only the Browser Use manifest would misclassify an incomplete directory with just a plugin shell as reusable.
  // Production remote, dev remote, and release source verification share this required-assets contract.
  //
  // Only list assets **produced by browser-use itself** here. After node_repl host was extracted to @pixcode/node-repl-host,
  // browser-use no longer produces dist/mcp/server.js;
  // pointing to a non-existent file in this list would cause remote asset verification to report a phantom path missing.
  // Remote workspaces do not currently host Browser Use / Computer Use, so the host runtime is excluded from this remote contract —
  // when remote bua/cua is supported, add node-repl-host to PACKAGE_NAMES above and declare its dist/mcp/server.js here rather than under browser-use.
  "visualize-plugin/skills/visualize/SKILL.md",
  "visualize-plugin/skills/visualize/references/api.md",
  "visualize-plugin/skills/visualize/references/styles.md",
  "visualize-plugin/skills/visualize/tweak.md",
  "visualize-plugin/skills/visualize/LICENSE.md",
  "visualize-plugin/skills/visualize/scripts/render.py",
  "visualize-plugin/skills/visualize/assets/visualize.css",
  "visualize-plugin/skills/visualize/assets/visualize.html",
  "visualize-plugin/skills/visualize/assets/calendar.js",
  "visualize-plugin/skills/visualize/assets/runtime-manifest.json",
  "visualize-plugin/skills/visualize/scripts/vendor.py",
  "visualize-plugin/skills/visualize/assets/vendor/manifest.json",
  "visualize-plugin/skills/visualize/assets/vendor/floating-ui-core-1.7.3.min.js",
  "visualize-plugin/skills/visualize/assets/vendor/floating-ui-core-1.7.3.min.js.LICENSE",
  "visualize-plugin/skills/visualize/assets/vendor/floating-ui-dom-1.7.4.min.js",
  "visualize-plugin/skills/visualize/assets/vendor/floating-ui-dom-1.7.4.min.js.LICENSE",
  "visualize-plugin/skills/visualize/assets/vendor/lucide-1.17.0.js",
  "visualize-plugin/skills/visualize/assets/vendor/lucide-1.17.0.js.LICENSE",
  "visualize-plugin/skills/visualize/assets/vendor/d3-7.9.0.min.js",
  "visualize-plugin/skills/visualize/assets/vendor/d3-7.9.0.min.js.LICENSE",
  "visualize-plugin/skills/visualize/assets/standalone-host-bridge.js",
  "visualize-plugin/skills/visualize/assets/standalone-shell.js",
  "visualize-plugin/skills/visualize/widgets/calendar.md",
  "visualize-plugin/skills/visualize/examples/calendar.html",
  "browser-use-plugin/docs/api.json",
  "browser-use-plugin/docs/documents.json",
  "browser-use-plugin/docs/overview.md",
  // If remote cache lacks recording.md, documents.json would still falsely advertise that lookup as available.
  "browser-use-plugin/docs/recording.md",
  "browser-use-plugin/docs/workflow.md",
  "browser-use-plugin/scripts/browser-client.mjs",
  "browser-use-plugin/skills/control-browser/SKILL.md",
  "browser-use-plugin/skills/web-gui-tester/SKILL.md",
  // Fix: checking only the manifest misses missing skill bodies in document plugins.
  // Since 0.2.0 document plugins include a viewer panel, so remote must also have the server and panel assets built by office-runtime.
  "image-search-plugin/.mcp.json",
  "image-search-plugin/dist/mcp/server.js",
  ...["documents", "pdf", "presentations", "spreadsheets"].flatMap((name) =>
    officeInvocationPaths.map((path) => `${name}-plugin/${path}`),
  ),
  "documents-plugin/skills/docx/SKILL.md",
  "documents-plugin/skills/docx-viewer/SKILL.md",
  "documents-plugin/dist/server.mjs",
  "documents-plugin/dist/ui/assets.json",
  "documents-plugin/dist/ui/panel.html",
  "pdf-plugin/skills/pdf/SKILL.md",
  "pdf-plugin/skills/pdf-viewer/SKILL.md",
  "pdf-plugin/dist/server.mjs",
  "pdf-plugin/dist/ui/assets.json",
  "pdf-plugin/dist/ui/panel.html",
  "presentations-plugin/skills/pptx/SKILL.md",
  "presentations-plugin/skills/pptx-viewer/SKILL.md",
  "presentations-plugin/dist/server.mjs",
  "presentations-plugin/dist/ui/assets.json",
  "presentations-plugin/dist/ui/panel.html",
  "spreadsheets-plugin/skills/xlsx/SKILL.md",
  "spreadsheets-plugin/skills/xlsx-viewer/SKILL.md",
  "spreadsheets-plugin/dist/server.mjs",
  "spreadsheets-plugin/dist/ui/assets.json",
  "spreadsheets-plugin/dist/ui/panel.html",
  // design lists all local seed required paths (bootstrap OFFICIAL_DESIGN_REQUIRED_SEED_PATHS, mechanically cross-checked in server/test),
  // unlike other plugins that only list sentinels: hooks exit silently when SKILL.md is missing, and rules/scripts are read/run on demand, so any missing file only fails mid-session.
  "design-plugin/skills/design/SKILL.md",
  "design-plugin/skills/design/references/app.md",
  "design-plugin/skills/design/references/catalog.md",
  "design-plugin/skills/design/references/check.md",
  "design-plugin/skills/design/references/create.md",
  "design-plugin/skills/design/references/deck.md",
  "design-plugin/skills/design/references/design-system.md",
  "design-plugin/skills/design/references/image.md",
  "design-plugin/skills/design/references/interact.md",
  "design-plugin/skills/design/references/motion.md",
  "design-plugin/skills/design/references/page.md",
  "design-plugin/skills/design/references/redesign.md",
  "design-plugin/skills/design/scripts/adapt-canvas.mjs",
  "design-plugin/skills/design/scripts/audit-page.js",
  "design-plugin/skills/design/scripts/audit.mjs",
  "design-plugin/skills/design/scripts/design-lint.mjs",
  "design-plugin/skills/design/scripts/design-tokens.mjs",
  "design-plugin/skills/design/scripts/import-design-system.mjs",
  "design-plugin/skills/design/scripts/probe.js",
  "design-plugin/hooks/hooks.json",
  "design-plugin/hooks/run-hook.cmd",
  "design-plugin/hooks/design-rules",
  "pixcode-cua-plugin/docs/computer-use.md",
  "pixcode-cua-plugin/scripts/computer-use-client.mjs",
  "pixcode-cua-plugin/skills/computer-use/SKILL.md",
  "github-plugin/skills/github/SKILL.md",
  "gitlab-plugin/skills/gitlab/SKILL.md",
  "canva-plugin/.mcp.json",
  "canva-plugin/skills/canva/SKILL.md",
] as const;

export function buildRemoteAgentOfficialPluginDir(remoteProviderDir: string): string {
  return posix.join(remoteProviderDir, REMOTE_AGENT_OFFICIAL_PLUGIN_DIR_NAME);
}

export function buildRemoteAgentOfficialPluginSourceRelativePath(params: {
  runtimeResourceDir: string;
  platformArch: string;
}): string {
  return posix.join(
    params.runtimeResourceDir,
    params.platformArch,
    REMOTE_AGENT_OFFICIAL_PLUGIN_DIR_NAME,
  );
}

export function buildRemoteAgentOfficialPluginRequiredPaths(remoteProviderDir: string): string[] {
  const remoteOfficialPluginDir = buildRemoteAgentOfficialPluginDir(remoteProviderDir);
  return REMOTE_AGENT_OFFICIAL_PLUGIN_REQUIRED_RELATIVE_PATHS.map((relativePath) =>
    posix.join(remoteOfficialPluginDir, relativePath),
  );
}
