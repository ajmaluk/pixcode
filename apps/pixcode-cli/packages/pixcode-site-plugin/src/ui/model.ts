import {
  MAX_PV24H_SITES,
  type AnalyticsRange,
  type SiteCommand,
  type SitesError,
} from "../contract.ts";

// Consistent with Site / Deployment / Usage / Plans / DeploymentLogs in api/openapi.yaml; the panel only reads the used fields.
export type SiteStatus = "pending" | "online" | "offline";
export type DeploymentStatus =
  | "preparing"
  | "uploading"
  | "publishing"
  | "verifying"
  | "success"
  | "failed";
export type DeploymentStage =
  | "preparing"
  | "uploading"
  | "publishing"
  | "verifying";
export const STAGES: readonly DeploymentStage[] = [
  "preparing",
  "uploading",
  "publishing",
  "verifying",
];

export interface Deployment {
  id: string;
  siteId: string;
  status: DeploymentStatus;
  artifactSize: number;
  isCurrent: boolean;
  failure: { stage: DeploymentStage; code: string; message: string } | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface Site {
  id: string;
  name: string;
  domainLabel: string;
  url: string;
  status: SiteStatus;
  offlineReason?: "review_rejected";
  badgeHidden: boolean;
  badgeVisible: boolean;
  /** The online version has a cover (screenshot of the home page), which reads `pixcode-site://sites/{id}/cover` when true. */
  hasCover: boolean;
  currentDeployment: Deployment | null;
  latestDeployment: Deployment | null;
  createdAt: string;
  updatedAt: string;
}

/** The data of getSiteCover; the resource returns null when there is no cover. */
export interface SiteCover {
  deploymentId: string;
  contentType: string;
  /** The base64 of the image. */
  data: string;
}

/** Cover cache key for the online version of the site: the cover follows the deployment, and will be replaced with a new image after redeployment. */
export function coverKey(site: Site): string | undefined {
  return site.hasCover && site.currentDeployment
    ? site.currentDeployment.id
    : undefined;
}

export interface Meter {
  used: number;
  limit: number;
}

export type Metric = "traffic" | "requests" | "storage" | "sites";
export const METRICS: readonly Metric[] = [
  "traffic",
  "requests",
  "storage",
  "sites",
];

export interface Usage {
  plan: string;
  badgeRemovable: boolean;
  canDeploy: boolean;
  period: { start: string; end: string };
  traffic: Meter;
  requests: Meter;
  storage: Meter;
  sites: Meter;
  quotaState: "active" | "exceeded";
  exceededReasons: Metric[];
  updatedAt: string;
}

/** An item of listPlans: the amount of a level, the field corresponds to the limit of the meter with the same name in Usage. */
export interface Plan extends Record<Metric, number> {
  tier: string;
  badgeRemovable: boolean;
}

/** data for listPlans. The gears and values ​​are issued by the server and displayed in the order returned; when current is null, the current gear is not marked. */
export interface Plans {
  current: string | null;
  plans: Plan[];
}

/** The stall name is only for display: the server gives a lowercase key, the first letter can be capitalized (free → Free), and the name is not used for judgment. */
export function planName(tier: string): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export interface LogEntry {
  offset: number;
  ts: string;
  stage: DeploymentStage;
  level: "info" | "warn" | "error";
  message: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DeploymentLogs {
  entries: LogEntry[];
  nextOffset: number;
  done: boolean;
}

export const ACTIVE_POLL_MS = 3_000;
export const IDLE_POLL_MS = 30_000;
export const LOG_POLL_MS = 2_000;

export function isInProgress(
  deployment: Deployment | null | undefined,
): boolean {
  return (
    !!deployment &&
    deployment.status !== "success" &&
    deployment.status !== "failed"
  );
}

/** Read once every 3 seconds when there is deployment in progress, otherwise 30 seconds (docs/site/sites-panel.md "Polling"). */
export function pollInterval(
  deployments: readonly (Deployment | null | undefined)[],
): number {
  return deployments.some(isInProgress) ? ACTIVE_POLL_MS : IDLE_POLL_MS;
}

/** What the status points look like: In-progress circles, success and online are green points, failure is red, and the rest are gray points. */
export type PhaseTone = "busy" | "success" | "danger" | "muted";
export interface Phase {
  label: SiteStatus | DeploymentStatus;
  tone: PhaseTone;
}

export function deploymentPhase(deployment: Deployment): Phase {
  if (isInProgress(deployment))
    return { label: deployment.status, tone: "busy" };
  return deployment.status === "success"
    ? { label: "success", tone: "success" }
    : { label: "failed", tone: "danger" };
}

/**
 * What the site shows on the list and overview: In-progress deployments first, then offline; when the most recent deployment fails even if the older version is still online
 * It also shows failure, and the details page prompts "The previous released version remains available."
 */
export function sitePhase(site: Site): Phase {
  const latest = site.latestDeployment;
  if (latest && isInProgress(latest)) return deploymentPhase(latest);
  if (site.status === "offline") return { label: "offline", tone: "muted" };
  if (latest?.status === "failed") return { label: "failed", tone: "danger" };
  return site.status === "online"
    ? { label: "online", tone: "success" }
    : { label: "pending", tone: "muted" };
}

/** The protocol is removed from the access address, and only the host is displayed in the card and domain name fields. */
export function siteHost(site: Site): string {
  try {
    return new URL(site.url).host;
  } catch {
    return site.url;
  }
}

export type StageState = "done" | "active" | "failed" | "pending";
export interface StageView {
  stage: DeploymentStage;
  state: StageState;
  /** The first and last time of the log in this stage; default when there is no log. */
  startedAt?: string;
  endedAt?: string;
}

/** The progress of the four stages: the status is based on deployment, and the start and end times are the first and last `ts` of the log in that stage. */
export function stageViews(
  deployment: Deployment,
  entries: readonly LogEntry[],
): StageView[] {
  const reached =
    deployment.status === "success"
      ? STAGES.length
      : deployment.status === "failed"
        ? STAGES.indexOf(deployment.failure?.stage ?? lastStage(entries))
        : STAGES.indexOf(deployment.status);
  return STAGES.map((stage, index) => {
    const logs = entries.filter((entry) => entry.stage === stage);
    const state: StageState =
      index < reached
        ? "done"
        : index > reached
          ? "pending"
          : deployment.status === "failed"
            ? "failed"
            : "active";
    return {
      stage,
      state,
      ...(logs.length
        ? { startedAt: logs[0].ts, endedAt: logs.at(-1)!.ts }
        : {}),
    };
  });
}

function lastStage(entries: readonly LogEntry[]): DeploymentStage {
  return entries.at(-1)?.stage ?? "preparing";
}

/**
 * How errors are presented (docs/site/sites-panel.md "Errors and Status"):
 * - `page`: full page status page, users must first process outside the panel (login, renewal, upgrade PixCode);
 * - `missing`: The site or deployment does not exist, return to the list;
 * - `bar`: The error bar at the top, retain the existing data and try again in the next round.
 * Errors in renaming and subscripting are handled locally by the calling site according to the code and do not go through here.
 */
export type ErrorView =
  | { kind: "page"; key: "login" | "relogin" | "plan" | "appVersion" }
  | { kind: "missing" }
  | { kind: "bar"; logid?: string };

export function errorView(error: SitesError): ErrorView {
  switch (error.reason) {
    case "official_auth_unavailable":
    case "unauthenticated":
      return { kind: "page", key: "login" };
    case "official_auth_plan_required":
      return { kind: "page", key: "plan" };
  }
  switch (error.code) {
    case 3101:
      return { kind: "page", key: "relogin" };
    case 3609:
      return { kind: "page", key: "appVersion" };
    case 3601:
    case 3602:
      return { kind: "missing" };
  }
  return { kind: "bar", ...(error.logid ? { logid: error.logid } : {}) };
}

/** Menu item: Click to copy `text` to the clipboard, and the user can paste and send it by himself. */
export interface MenuItem {
  command: string;
  text: string;
}

const LIST_MENU = [
  "site-deploy",
  "site-status",
  "site-logs",
  "site-offline",
  "site-online",
  "site-usage",
];

/** "New Deployment" in the upper right corner of the list: the command does not include a site. */
export function listMenu(commands: readonly SiteCommand[]): MenuItem[] {
  return pick(commands, LIST_MENU).map((command) => ({
    command,
    text: `/${command}`,
  }));
}

/** The operation and maintenance menu of the site overview: with site ID; the log with the latest deployment ID; choose one of offline and online again according to the current status. */
export function siteMenu(
  commands: readonly SiteCommand[],
  site: Site,
): MenuItem[] {
  const toggle =
    site.status === "online"
      ? "site-offline"
      : site.status === "offline" && site.offlineReason !== "review_rejected"
        ? "site-online"
        : undefined;
  const args: Record<string, string | undefined> = {
    "site-deploy": site.id,
    "site-status": site.id,
    "site-logs": site.latestDeployment?.id,
    "site-offline": site.id,
    "site-online": site.id,
    "site-analytics": site.id,
    "site-usage": undefined,
  };
  const wanted = [
    "site-deploy",
    "site-status",
    "site-logs",
    ...(toggle ? [toggle] : []),
    "site-analytics",
    "site-usage",
  ];
  return pick(commands, wanted)
    .filter((command) => command !== "site-logs" || site.latestDeployment)
    .map((command) => ({
      command,
      text: args[command] ? `/${command} ${args[command]}` : `/${command}`,
    }));
}

function pick(
  commands: readonly SiteCommand[],
  names: readonly string[],
): string[] {
  const available = new Set(commands.map((command) => command.name));
  return names.filter((name) => available.has(name));
}

/** Filter by name and domain name, ignoring case. */
export function filterSites(sites: readonly Site[], query: string): Site[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...sites];
  return sites.filter(
    (site) =>
      site.name.toLowerCase().includes(needle) ||
      site.url.toLowerCase().includes(needle),
  );
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // Whole numbers without the .0 (5 GB instead of 5.0 GB), and numbers above three digits plus the thousandth place (1,000 GB).
  const rounded =
    unit === 0 || value >= 100
      ? Math.round(value)
      : Math.round(value * 10) / 10;
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 1 })} ${units[unit]}`;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** The byte type is in KB/MB/GB, the number of requests is in compact form (128K, 10M), and the number of sites is the original number. */
export function formatMeter(metric: Metric, value: number): string {
  if (metric === "traffic" || metric === "storage") return formatBytes(value);
  return metric === "requests"
    ? compact.format(value)
    : value.toLocaleString("en-US");
}

/** Progress bar width, 0-100; when the quota is 0, it will be treated as full. */
export function meterPercent(meter: Meter): number {
  if (meter.limit <= 0) return meter.used > 0 ? 100 : 0;
  return Math.min(100, Math.round((meter.used / meter.limit) * 100));
}

// ---------- Access statistics (contract getSiteAnalytics / getSitesPV24h, technical solution 8.1) ----------

export interface AnalyticsSummary {
  pv: number;
  uv: number;
  /** The length of stay is only reported when the visitor leaves the page, and is null if not yet. */
  avgDurationSeconds: number | null;
  bounceRate: number | null;
}

export interface AnalyticsPoint {
  start: string;
  pv: number;
  uv: number;
}

export interface AnalyticsShare {
  key: string;
  pv: number;
  share: number;
}

/** The result of status=ready; when there is no PV in the interval, summary, series and each distribution are null. */
export interface SiteAnalytics {
  status: "ready";
  range: AnalyticsRange;
  generatedAt: string;
  partial: boolean;
  summary: AnalyticsSummary | null;
  series: AnalyticsPoint[] | null;
  pages: AnalyticsShare[] | null;
  referrers: AnalyticsShare[] | null;
  devices: AnalyticsShare[] | null;
  regions: AnalyticsShare[] | null;
}

/** The search is not completed within 5 seconds: the server continues in the background, and the client reads again with the same parameters after a few seconds. */
export interface AnalyticsPending {
  status: "computing";
  range: AnalyticsRange;
}

export interface SitesPV24h {
  items: { siteId: string; pv24h: number | null }[];
}

/** Statistics are read again every 3 seconds when calculated in the server background, up to about 1 minute (contract getSiteAnalytics). */
export const ANALYTICS_RETRY_MS = 3_000;
export const ANALYTICS_MAX_RETRIES = 20;

/**
 * The status of a certain interval on the statistics page:
 * - `loading`: first reading or background calculation;
 * - `failed`: 3613 (query failed, timed out or the queue is full) or the retry has not finished for one minute, and a prompt will be given to try again later;
 * - The rest is the result.
 */
export type AnalyticsState =
  | { status: "loading" }
  | { status: "failed" }
  | SiteAnalytics;

/** PV in the last 24 hours on the list card: null means it was not found this time and displays "—". */
export type PV24hMap = Record<string, number | null>;

/** Sites taken at one time when reading pv24h: up to 20 sites that have not been read yet. */
export function pv24hBatches(siteIds: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < siteIds.length; i += MAX_PV24H_SITES)
    batches.push(siteIds.slice(i, i + MAX_PV24H_SITES));
  return batches;
}

const integer = new Intl.NumberFormat("en-US");

export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : integer.format(value);
}

/** Proportion and bounce rate: decimals from 0 to 1 are displayed as a percentage, and values ​​less than 10% are kept to one decimal place. */
export function formatShare(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const percent = value * 100;
  return `${percent < 10 && percent > 0 ? percent.toFixed(1) : Math.round(percent)}%`;
}

/**Average dwell time: Display seconds if less than 1 minute, otherwise "x m y s"; display "x h y m" if more than 1 hour. PixCode only releases English interface copy with the package. */
export function formatDuration(
  seconds: number | null | undefined,
  _locale: "en" | "zh-CN",
): string {
  if (seconds === null || seconds === undefined) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  if (total < 3600) {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}m ${s}s`;
  }
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${h}h ${m}m`;
}

/** The original value of the device type reported by RUM; if it is not recognized, it will be displayed as it is. */
export const DEVICE_TYPES = ["pc", "mobile", "tablet"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];
export function isDeviceType(key: string): key is DeviceType {
  return (DEVICE_TYPES as readonly string[]).includes(key);
}

/** Trend chart coordinates: normalized to [0, 1] according to the maximum value. When the maximum value is 0, it is on the bottom line. */
export function chartPoints(
  values: readonly number[],
): { x: number; y: number }[] {
  const max = Math.max(0, ...values);
  const last = Math.max(1, values.length - 1);
  return values.map((value, index) => ({
    x: values.length === 1 ? 0.5 : index / last,
    y: max === 0 ? 0 : value / max,
  }));
}
