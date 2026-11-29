export interface DefaultPluginMarketplace {
  id: string;
  source: string;
  name: string;
  description: string;
  pluginCount: number;
  lastUpdated?: string;
}

export const PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID = "pixcode-plugins-official";

/**
 * Claude Code official marketplace (GitHub git source). It is not a strong dependency on PixCode: the refresh will fail when GitHub is unreachable.
 * This failure should not bother the user as an error message, and the UI side silently handles its refresh failure (for any reason) by pressing this id.
 */
export const CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE_ID = "claude-plugins-official";

/** The three types of resource discovery in Settings are shared; the Bootstrap single test is mechanically compared with the defaultEnabled of the official definition. */
export const DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS: ReadonlySet<string> = new Set([
  "browser-use@pixcode-plugins-official",
  "image-search@pixcode-plugins-official",
  "documents@pixcode-plugins-official",
  "pdf@pixcode-plugins-official",
  "presentations@pixcode-plugins-official",
  "spreadsheets@pixcode-plugins-official",
  // node_repl Host: does not enter the market, does not expose it to users, and does not contribute anything skill/command/subagent, but must
  // Always available - the registration access control of node_repl is "Either Browser Use or Computer Use is enabled", the host itself
  // Don’t get involved in that judgment. Browser Use is on by default. If the host is off by default, it means there will be no host when it comes up.
  "node-repl-host@pixcode-plugins-official",
  "skill-creator@pixcode-plugins-official",
  "plugin-creator@pixcode-plugins-official",
  "pixcode-guide@pixcode-plugins-official",
  "pixcode-site@pixcode-plugins-official",
  // Computer control and interactive views are turned off by default, so computer-use and visualize are not included in this list.
  // This collection must correspond to the plugins marked defaultEnabled in official-plugin-definitions.ts.
  // Bootstrap's "Settings default enabled collection is consistent with the CLI's official plug-in statement." A single test machine compares the two.
]);

export const DEFAULT_PLUGIN_MARKETPLACES: DefaultPluginMarketplace[] = [
  {
    // The only official PixCode market: local seed shards and CDN shards are merged in Agent storage.
    // The name of the CDN manifest must be consistent with the canonical id.
    id: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
    source: "https://pixcode.uthakkan.in/plugins/marketplace.json",
    name: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
    description:
      "Official PixCode plugins marketplace: built-in and community plugins for PixCode.",
    pluginCount: 0,
  },
  {
    id: CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
    source: "anthropics/claude-plugins-official",
    name: CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
    description:
      "Directory of popular Claude Code extensions including development tools, productivity plugins, and MCP integrations",
    // Only the official catalog source is built in, and remote manifest snapshots are not packaged into the warehouse; the quantity is unknown before the first refresh.
    pluginCount: 0,
  },
];

// The "public" segment of the store has only one PixCode official market ID, and the built-in and CDN identities are no longer separated.
export const PUBLIC_STORE_MARKETPLACE_IDS = [PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID] as const;

export function isPublicStoreMarketplaceId(id: string): boolean {
  return (PUBLIC_STORE_MARKETPLACE_IDS as readonly string[]).includes(id);
}
