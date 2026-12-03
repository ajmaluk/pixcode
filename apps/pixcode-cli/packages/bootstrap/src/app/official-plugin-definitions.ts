import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE } from "@pixcode/contracts";

// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
export interface OfficialPluginListingSeed {
  displayName?: string;
  displayName_i18n?: Record<string, string>;
  description_i18n?: Record<string, string>;
  category?: string;
  author?: { name: string; url?: string };
  icon?: string;
  homepage?: string;
  privacyPolicy?: string;
  termsOfService?: string;
  heroImage?: string;
  examplePrompts?: string[];
  examplePrompts_i18n?: Record<string, string[]>;
}

export const OFFICIAL_BROWSER_USE_PLUGIN_NAME = "browser-use";
export const OFFICIAL_BROWSER_USE_PLUGIN_ID = `${OFFICIAL_BROWSER_USE_PLUGIN_NAME}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;
export const OFFICIAL_VISUALIZE_PLUGIN_ID = `visualize@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;
/**
 * PixCode plugin definition.
 * PixCode plugin definition.
 *
 * PixCode plugin definition.
 * PixCode plugin definition.
 * PixCode plugin definition.
 * PixCode plugin definition.
 */
export const OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME = "node-repl-host";
export const OFFICIAL_NODE_REPL_HOST_PLUGIN_ID = `${OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;
export const OFFICIAL_CUA_PLUGIN_NAME = "computer-use";
export const OFFICIAL_CUA_PLUGIN_ID = `${OFFICIAL_CUA_PLUGIN_NAME}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;

export interface OfficialPluginDefinition {
  /**
   * PixCode plugin definition.
   * PixCode plugin definition.
   */
  componentTypes?: readonly string[];
  // PixCode plugin definition.
  // PixCode plugin definition.
  // PixCode plugin definition.
  defaultEnabled?: boolean;
  listing?: OfficialPluginListingSeed;
  /**
   * PixCode plugin definition.
   * PixCode plugin definition.
   */
  hostMcpServerNames?: readonly string[];
  /**
   * PixCode plugin definition.
   * PixCode plugin definition.
   */
  buildIdentityPath?: string;
  name: string;
  /** PixCode plugin definition. */
  requiredSeedPaths?: readonly string[];
  rootCandidates: readonly string[];
  /** Extra top-level paths intentionally staged as plugin runtime assets. */
  runtimeTopLevelPaths?: readonly string[];
  version: string;
}

const PIXCODE_AUTHOR = { name: "PixCode", url: "https://pixcode.uthakkan.in" } as const;
const OFFICIAL_PLUGIN_ASSETS_BASE_URL = "https://pixcode.uthakkan.in/plugins/assets";

export const OFFICIAL_NODE_REPL_HOST_REQUIRED_SEED_PATHS = ["dist/mcp/server.js"] as const;
const NODE_REPL_HOST_BUILD_IDENTITY_PATH = "dist/build-identity.json";

/** PixCode plugin definition. */
export const OFFICIAL_OFFICE_INVOCATION_PATHS = [
  "scripts/pixcode_libreoffice.py",
  "scripts/libreoffice-profile/user/registrymodifications.xcu",
  "scripts/libreoffice-profile/user/basic/script.xlc",
  "scripts/libreoffice-profile/user/basic/dialog.xlc",
  "scripts/libreoffice-profile/user/basic/Standard/script.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/dialog.xlb",
  "scripts/libreoffice-profile/user/basic/Standard/PixCode.xba",
] as const;

export const OFFICIAL_OFFICE_VIEWER_RUNTIME_PATHS = [
  "dist/server.mjs",
  "dist/ui/assets.json",
  "dist/ui/panel.html",
] as const;

export const OFFICIAL_BROWSER_USE_REQUIRED_SEED_PATHS = [
  "docs/api.json",
  "docs/documents.json",
  "docs/overview.md",
  // PixCode plugin definition.
  "docs/recording.md",
  "docs/workflow.md",
  "scripts/browser-client.mjs",
  "skills/control-browser/SKILL.md",
  "skills/web-gui-tester/SKILL.md",
] as const;

export const OFFICIAL_CUA_REQUIRED_SEED_PATHS = [
  "docs/computer-use.md",
  "scripts/computer-use-client.mjs",
  "skills/computer-use/SKILL.md",
] as const;

// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
export const OFFICIAL_PIXCODE_GUIDE_REQUIRED_SEED_PATHS = [
  "skills/pixcode-configuration-guide/SKILL.md",
] as const;

// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
export const OFFICIAL_DESIGN_REQUIRED_SEED_PATHS = [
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
] as const;

export const OFFICIAL_PLUGIN_DEFINITIONS: readonly OfficialPluginDefinition[] = [
  {
    // PixCode plugin definition.
    defaultEnabled: false,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Visualize",
      displayName_i18n: { "zh-CN": "Interactive View" },
      description_i18n: { "zh-CN": "Create interactive charts, explanations, and design previews in the conversation." },
    },
    name: "visualize",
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
    rootCandidates: [
      "packages/visualize-plugin",
      "../visualize-plugin",
      "../../visualize-plugin",
      "../../../visualize-plugin",
    ],
    version: "0.1.22",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    //
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    defaultEnabled: true,
    // PixCode plugin definition.
    buildIdentityPath: NODE_REPL_HOST_BUILD_IDENTITY_PATH,
    name: OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME,
    requiredSeedPaths: OFFICIAL_NODE_REPL_HOST_REQUIRED_SEED_PATHS,
    rootCandidates: [
      "packages/node-repl-host",
      "../node-repl-host",
      "../../node-repl-host",
      "../../../node-repl-host",
    ],
    version: "0.7.2",
  },
  {
    listing: {
      author: PIXCODE_AUTHOR,
      category: "developer-tools",
      displayName: "Android Emulator",
      displayName_i18n: { "zh-CN": "Android Emulator" },
      description_i18n: { "zh-CN": "Android development workflow and emulator automation." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/android-emulator/icon.png`,
    },
    name: "android-emulator",
    rootCandidates: [
      "packages/android-emulator-plugin",
      "../android-emulator-plugin",
      "../../android-emulator-plugin",
      "../../../android-emulator-plugin",
    ],
    version: "0.1.3",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    defaultEnabled: true,
    hostMcpServerNames: ["node_repl"],
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Browser Use",
      displayName_i18n: { "zh-CN": "Browser Use" },
      description_i18n: { "zh-CN": "Operate the built-in PixCode browser, inspect pages, and verify interactions." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/browser-use/icon.png`,
    },
    name: OFFICIAL_BROWSER_USE_PLUGIN_NAME,
    requiredSeedPaths: OFFICIAL_BROWSER_USE_REQUIRED_SEED_PATHS,
    rootCandidates: [
      "packages/browser-use-plugin",
      "../browser-use-plugin",
      "../../browser-use-plugin",
      "../../../browser-use-plugin",
    ],
    // PixCode plugin definition.
    // PixCode plugin definition.
    version: "0.5.2",
  },
  ...(
    [
      // PixCode plugin definition.
      // PixCode plugin definition.
      // PixCode plugin definition.
      [
        "documents",
        "docx",
        "Documents",
        "Create, edit, and review Word documents (DOCX) with formatting preservation, comments, and document previews.",
        "0.2.10",
      ],
      [
        "pdf",
        "pdf",
        "PDF",
        "Create, read, and edit PDF files, including reports, forms, merges, splits, and text or image extraction.",
        "0.2.11",
      ],
      [
        "presentations",
        "pptx",
        "Presentations",
        "Create, edit, and review PowerPoint presentations (PPTX) with slide design guidance and PDF or image previews.",
        "0.2.10",
      ],
      [
        "spreadsheets",
        "xlsx",
        "Spreadsheets",
        "Create, edit, analyze, and review Excel workbooks (XLSX) and tabular data, with charts and format conversion.",
        "0.2.10",
      ],
    ] as const
  ).map(
    ([name, skill, displayName, description, version]): OfficialPluginDefinition => ({
      componentTypes: ["ui"],
      defaultEnabled: true,
      listing: {
        author: PIXCODE_AUTHOR,
        category: "productivity",
        displayName,
        displayName_i18n: { "zh-CN": displayName },
        description_i18n: { "zh-CN": description },
        icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/document-skills/icon.png`,
      },
      name,
      // PixCode plugin definition.
      // PixCode plugin definition.
      requiredSeedPaths: [
        `skills/${skill}/SKILL.md`,
        `skills/${skill}-viewer/SKILL.md`,
        ...OFFICIAL_OFFICE_VIEWER_RUNTIME_PATHS,
        ...OFFICIAL_OFFICE_INVOCATION_PATHS,
      ],
      rootCandidates: [
        `packages/${name}-plugin`,
        `../${name}-plugin`,
        `../../${name}-plugin`,
        `../../../${name}-plugin`,
      ],
      version,
    }),
  ),
  {
    // PixCode plugin definition.
    defaultEnabled: true,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Image Search",
      displayName_i18n: { "zh-CN": "Image Search" },
      description_i18n: { "zh-CN": "Find illustrations and reference images." },
    },
    name: "image-search",
    requiredSeedPaths: [".mcp.json", "dist/mcp/server.js"],
    rootCandidates: [
      "packages/image-search-plugin",
      "../image-search-plugin",
      "../../image-search-plugin",
      "../../../image-search-plugin",
    ],
    version: "0.1.2",
  },
  {
    listing: {
      author: PIXCODE_AUTHOR,
      category: "developer-tools",
      displayName: "iOS Simulator",
      displayName_i18n: { "zh-CN": "iOS Simulator" },
      description_i18n: { "zh-CN": "iOS development workflow and simulator automation." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/ios-simulator/icon.png`,
    },
    name: "ios-simulator",
    rootCandidates: [
      "packages/ios-simulator-plugin",
      "../ios-simulator-plugin",
      "../../ios-simulator-plugin",
      "../../../ios-simulator-plugin",
    ],
    version: "0.1.0",
  },
  {
    listing: {
      author: PIXCODE_AUTHOR,
      category: "utilities",
      displayName: "Restore Legacy Sessions",
      displayName_i18n: { "zh-CN": "Restore Legacy Sessions" },
      description_i18n: { "zh-CN": "Restore legacy sessions as PixCode tasks and session records." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/restore-legacy-sessions/icon.png`,
    },
    name: "restore-legacy-sessions",
    rootCandidates: [
      "packages/restore-legacy-sessions-plugin",
      "../restore-legacy-sessions-plugin",
      "../../restore-legacy-sessions-plugin",
      "../../../restore-legacy-sessions-plugin",
    ],
    version: "0.1.0",
  },
  {
    defaultEnabled: true,
    name: "plugin-creator",
    version: "0.1.1",
    listing: {
      author: PIXCODE_AUTHOR,
      category: "utilities",
      displayName: "Plugin Creator",
      displayName_i18n: { "zh-CN": "Plugin Creator" },
      description_i18n: { "zh-CN": "Develop and validate PixCode plugins, with local dev-marketplace install, trial, and update." },
      // PixCode plugin definition.
    },
    rootCandidates: [
      "packages/plugin-creator-plugin",
      "../plugin-creator-plugin",
      "../../plugin-creator-plugin",
      "../../../plugin-creator-plugin",
    ],
    requiredSeedPaths: [
      "skills/plugin-creator/SKILL.md",
      "skills/plugin-creator/scripts/create-basic-plugin.mjs",
      "skills/plugin-creator/scripts/marketplace-files.mjs",
      "skills/plugin-creator/scripts/upsert-dev-marketplace.mjs",
      "skills/plugin-creator/scripts/scaffold-files.mjs",
      "skills/plugin-creator/scripts/validate-plugin.mjs",
      "skills/plugin-creator/references/plugin-json-spec.md",
      "skills/plugin-creator/references/installing-and-updating.md",
    ],
  },
  {
    defaultEnabled: true,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "utilities",
      displayName: "Skill Creator",
      displayName_i18n: { "zh-CN": "Skill Creator" },
      description_i18n: { "zh-CN": "Create, edit, and validate reusable PixCode skills." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/skill-creator/icon.png`,
    },
    name: "skill-creator",
    rootCandidates: [
      "packages/skill-creator-plugin",
      "../skill-creator-plugin",
      "../../skill-creator-plugin",
      "../../../skill-creator-plugin",
    ],
    version: "0.1.0",
  },
  {
    defaultEnabled: false,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "developer-tools",
      displayName: "GitHub",
      displayName_i18n: { "zh-CN": "GitHub" },
      description_i18n: { "zh-CN": "Work with GitHub repositories, issues, and pull requests through the GitHub CLI." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/github/icon.png`,
    },
    name: "github",
    requiredSeedPaths: ["skills/github/SKILL.md"],
    rootCandidates: [
      "packages/github-plugin",
      "../github-plugin",
      "../../github-plugin",
      "../../../github-plugin",
    ],
    version: "0.1.0",
  },
  {
    defaultEnabled: false,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "developer-tools",
      displayName: "GitLab",
      displayName_i18n: { "zh-CN": "GitLab" },
      description_i18n: { "zh-CN": "Work with GitLab projects, issues, merge requests, and pipelines through the GitLab CLI." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/gitlab/icon.png`,
    },
    name: "gitlab",
    requiredSeedPaths: ["skills/gitlab/SKILL.md"],
    rootCandidates: [
      "packages/gitlab-plugin",
      "../gitlab-plugin",
      "../../gitlab-plugin",
      "../../../gitlab-plugin",
    ],
    version: "0.1.0",
  },
  {
    defaultEnabled: false,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Canva",
      displayName_i18n: { "zh-CN": "Canva" },
      description_i18n: { "zh-CN": "Create and manage Canva designs through a configured Canva MCP connection." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/canva/icon.png`,
    },
    name: "canva",
    requiredSeedPaths: [".mcp.json", "skills/canva/SKILL.md"],
    rootCandidates: [
      "packages/canva-plugin",
      "../canva-plugin",
      "../../canva-plugin",
      "../../../canva-plugin",
    ],
    version: "0.2.0",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    defaultEnabled: true,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "utilities",
      displayName: "PixCode Guide",
      displayName_i18n: { "zh-CN": "PixCode Guide" },
      description_i18n: { "zh-CN": "PixCode configuration guides and diagnostics for plugins, skills, MCP, commands, and hooks." },
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/pixcode-guide/icon.png`,
      examplePrompts: [
        "How do I configure MCP servers in PixCode?",
        "Diagnose my current PixCode setup",
      ],
    },
    name: "pixcode-guide",
    requiredSeedPaths: OFFICIAL_PIXCODE_GUIDE_REQUIRED_SEED_PATHS,
    rootCandidates: [
      "packages/pixcode-guide-plugin",
      "../pixcode-guide-plugin",
      "../../pixcode-guide-plugin",
      "../../../pixcode-guide-plugin",
    ],
    version: "0.3.0",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Design",
      displayName_i18n: { "zh-CN": "Design" },
      description_i18n: { "zh-CN": "Web design drafts, prototypes, and decks; pick and edit locally in the built-in browser on desktop workspaces." },
      // PixCode plugin definition.
      examplePrompts: ["Design a landing page for a budgeting app", "Build an 8-page HTML deck"],
    },
    name: "design",
    requiredSeedPaths: OFFICIAL_DESIGN_REQUIRED_SEED_PATHS,
    rootCandidates: [
      "packages/design-plugin",
      "../design-plugin",
      "../../design-plugin",
      "../../../design-plugin",
    ],
    version: "0.8.0",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    name: "computer-use",
    hostMcpServerNames: ["node_repl"],
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "Computer Use",
      displayName_i18n: { "zh-CN": "Computer Use" },
      description_i18n: { "zh-CN": "Automate desktop apps: the agent drives the mouse, keyboard, and UI elements to finish real tasks for you." },
      // PixCode plugin definition.
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/pixcode-cua/icon.png`,
    },
    rootCandidates: [
      "packages/pixcode-cua-plugin",
      "../pixcode-cua-plugin",
      "../../pixcode-cua-plugin",
      "../../../pixcode-cua-plugin",
    ],
    requiredSeedPaths: OFFICIAL_CUA_REQUIRED_SEED_PATHS,
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    runtimeTopLevelPaths: ["node_modules"],
    // PixCode plugin definition.
    // PixCode plugin definition.
    version: "0.6.6",
  },
  {
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    // PixCode plugin definition.
    componentTypes: ["ui"],
    name: "pixcode-site",
    defaultEnabled: true,
    listing: {
      author: PIXCODE_AUTHOR,
      category: "productivity",
      displayName: "PixCode Sites",
      displayName_i18n: { "zh-CN": "PixCode Sites" },
      description_i18n: { "zh-CN": "Turn web projects into deployable packages that run on cloud Linux with a single start.sh." },
      examplePrompts: ["Deploy this project as a website"],
      icon: `${OFFICIAL_PLUGIN_ASSETS_BASE_URL}/pixcode-site/icon.png`,
    },
    rootCandidates: [
      "packages/pixcode-site-plugin",
      "../pixcode-site-plugin",
      "../../pixcode-site-plugin",
      "../../../pixcode-site-plugin",
    ],
    requiredSeedPaths: [
      "commands/site-deploy.md",
      "skills/site-deploy/scripts/pixcode-site.mjs",
      "skills/site-deploy/scripts/stage.mjs",
      "skills/site-deploy/scripts/errors.mjs",
      "skills/site-deploy/SKILL.md",
      "skills/site-deploy/templates/static.sh",
      "skills/site-deploy/templates/static-server.mjs",
      "skills/site-deploy/templates/node.sh",
      "skills/site-deploy/templates/python.sh",
      // PixCode plugin definition.
      "dist/server.mjs",
      "dist/ui/panel.html",
    ],
    // PixCode plugin definition.
    version: "0.5.1",
  },
];

// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
// PixCode plugin definition.
export const DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS: ReadonlySet<string> = new Set(
  OFFICIAL_PLUGIN_DEFINITIONS.filter((definition) => definition.defaultEnabled).map(
    (definition) => `${definition.name}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`,
  ),
);

/**
 * PixCode plugin definition.
 * PixCode plugin definition.
 */
export function resolveOfficialPluginNameByHostMcpServerName(
  serverName: string,
): string | undefined {
  return OFFICIAL_PLUGIN_DEFINITIONS.find((definition) =>
    definition.hostMcpServerNames?.includes(serverName),
  )?.name;
}
