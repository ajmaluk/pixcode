/**
 * External contract of pixcode-site plug-in panel (UI plugin): resources, tools and result shapes provided by the plug-in MCP server.
 * and building documentation that guarantees output. The panel page interacts with the server only through the URI and shape agreed here. For specifications, see
 * docs/site/sites-panel.md.
 */

/** The key of mcpServers in `.pixcode-plugin/plugin.json` is also ui.surfaces[].server. */
export const SITES_SERVER_NAME = "sites";
export const SITES_SURFACE_ID = "sites";
export const PANEL_URI = "ui://pixcode-site/panel.html";
export const PANEL_MIME = "text/html;profile=mcp-app";

/** The URI of the data resource starts with the plug-in name, and the path is consistent with REST: `pixcode-site://sites/{siteId}` ↔ `GET /api/v1/sites/{siteId}`. */
export const RESOURCE_SCHEME = "pixcode-site:";
export const RESOURCE_MIME = "application/json";
export const USAGE_URI = "pixcode-site://usage";
export const PLANS_URI = "pixcode-site://plans";
export const SITES_URI = "pixcode-site://sites";
export const COMMANDS_URI = "pixcode-site://commands";

/** Batch resources of PV in the last 24 hours: `pixcode-site://sites/analytics/pv24h?siteIds=1,2` ↔ `GET /api/v1/sites/analytics/pv24h`. */
export const PV24H_URI = "pixcode-site://sites/analytics/pv24h";
/** The range of access statistics is consistent with the `range` of the contract getSiteAnalytics. */
export const ANALYTICS_RANGES = ["24h", "7d", "30d"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];
/** pv24h The maximum number of sites at one time, consistent with the server. */
export const MAX_PV24H_SITES = 20;

export const RENAME_SITE_TOOL = "rename_site";
export const SET_SITE_BADGE_TOOL = "set_site_badge";
/** Deleted site, irrecoverable (contract deleteSite). */
export const DELETE_SITE_TOOL = "delete_site";

/** Products that must exist in the plug-in root directory after being built; the official plug-in definition and the three packaging lists list them as required assets. */
export const SITES_PANEL_OUTPUTS = ["dist/server.mjs", "dist/ui/panel.html"] as const;

/**
 * The reason why the request did not get the pixcode-server business response:
 * - `official_auth_*` / `official_mcp_origin_untrusted`: The host does not provide the identity header and forwards it as is;
 * - `unauthenticated`: pixcode-server returns 401 (not logged in or JWT invalid) and does not retry;
 * - `network`: Unable to connect or timed out; `bad_response`: The response is not a `{code, data}` envelope.
 */
export const SITES_FAILURE_REASONS = [
  "official_auth_unavailable",
  "official_auth_plan_required",
  "official_mcp_origin_untrusted",
  "unauthenticated",
  "network",
  "bad_response",
] as const;
export type SitesFailureReason = (typeof SITES_FAILURE_REASONS)[number];

/** `code` is the error code of pixcode-server (Sites business code 36xx, etc.), choose one from `reason`. */
export interface SitesError {
  code?: number;
  reason?: SitesFailureReason;
  /** Logid of pixcode-server response, only used for troubleshooting display. */
  logid?: string;
}

/** Shape of resource content and tool structuredContent: on success `data` is taken unchanged from the pixcode-server response. */
export type SitesResult<T = unknown> = { data: T } | { error: SitesError };

/** An entry in `pixcode-site://commands`, taken from the filename and frontmatter of the plugin `commands/*.md`. */
export interface SiteCommand {
  /** Slash command name without `/`, such as `site-deploy`. */
  name: string;
  description: string;
  argumentHint?: string;
}

export interface RenameSiteInput {
  siteId: string;
  name: string;
}

export interface DeleteSiteInput {
  siteId: string;
}

export interface SetSiteBadgeInput {
  siteId: string;
  hidden: boolean;
}
