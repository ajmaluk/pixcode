/* eslint-disable max-lines -- The cross-process protocols of Usage, Entitlement and Reset need to share the same set of Account Access fields and runtime schema, and are temporarily maintained centrally. */
import { z } from "zod";

// The quota type is in usage-quota.ts, see the header description of the file; here re-export keeps the existing import path unchanged.
export * from "./usage-quota.js";
import type { UsageMcpQuotaSnapshot, UsageQuotaSnapshot } from "./usage-quota.js";
import type {
  PixCodeAccountAccess,
  PixCodeProviderAccountAccess,
} from "./pixcode-protocol/index.js";

export const ESTIMATED_TOKEN_CHAR_DIVISOR = 3;

export type UsageStatsRange = "all" | "7d" | "30d";
export type CodingPlanUsageRange = "today" | "7d" | "30d" | "custom";
export type CodingPlanUsageGranularity = "hour" | "day";
export type CodingPlanUsageDetailMetric = "credits" | "usage";
export type CodingPlanUsageDetailSubject = "model" | "tool";

export interface UsageStatsRequest {
  range: UsageStatsRange;
  /** Use statistical data sources. App Usage explicitly uses local session aggregation, and Coding Plan explicitly uses the monitor interface. */
  dataSource?: "local" | "monitor";
  /** The settings page can pass in the usage source currently selected by the user. */
  preferredProviderId?: string;
  /** Registry static access category, or call boundary resolved dynamic account access context. */
  accountAccess?: PixCodeProviderAccountAccess | PixCodeAccountAccess;
  /** The scene from the specified source must match the preferredProviderId, otherwise it is not allowed to fall back to other providers or local aggregation. */
  requirePreferredProvider?: boolean;
  /** Whether to allow the host environment variable to override the provider key. Allowed by default, explicit provider scenarios can be turned off. */
  allowEnvApiKey?: boolean;
  /**
   * Statistics are bucketed according to the calling end's time zone.
   * The UI passes the browser's current time zone by default; by default, the host side falls back to the system time zone.
   */
  timeZone?: string;
}

export interface CodingPlanUsageRequest {
  range: CodingPlanUsageRange;
  /** Custom date range. It only takes effect when range=custom, and is interpreted according to the natural day of the calling end, with a maximum of 30 days. */
  customStartDate?: string | null;
  customEndDate?: string | null;
  preferredProviderId: string;
  /** Registry static access category, or the dynamic account access context bound to this Team query. */
  accountAccess: PixCodeProviderAccountAccess | PixCodeAccountAccess;
  timeZone?: string;
}

/** Highspeed only reads ordinary Pro/Max decode TPS and does not trigger full Coding Plan usage aggregation. */
export interface CodingPlanRegularTpsRequest {
  preferredProviderId: string;
  /**
   * Registry static access category, or call boundary resolved dynamic account access context.
   *
   * Reason for the bug: Previously, the request only carried organizationId/projectId, and the authentication during the request period relied on the host to press the provider
   * Guess the account number. After Provider reconstruction, Coding Plan authorization is uniformly resolved by accountAccess (Team scope also includes
   * Among them), resolveAuthorization will definitely return null when missing, and will be silently not displayed to save time.
   */
  accountAccess: PixCodeProviderAccountAccess | PixCodeAccountAccess;
  timeZone?: string;
}

export interface UsageEntitlementRequest {
  /** After the purchase or collection is completed, the corresponding Start Plan balance short-term cache will be invalidated. */
  invalidateBalanceCache?: boolean;
  /** Tips for compatibility with old callers; Coding Plan benefits must query the subscription and return a summary, and it is no longer allowed to infer benefits only by quota. */
  includeSubscription?: boolean;
  /** The currently selected supplier can be entered in the chat input area. */
  preferredProviderId?: string;
  /** Specify the static access category of the Account Provider, or call the dynamic account access context with resolved boundary. */
  accountAccess?: PixCodeProviderAccountAccess | PixCodeAccountAccess;
  /** When the built-in supplier is explicitly selected in the current model, its key is allowed to be read even if it is hidden in the supplier list. */
  allowDisabledPreferredProvider?: boolean;
  /** The scene from the specified source must match the preferredProviderId, otherwise it is not allowed to fall back to other providers. */
  requirePreferredProvider?: boolean;
  /** Whether to allow the host environment variable to override the provider key. Allowed by default, explicit provider scenarios can be turned off. */
  allowEnvApiKey?: boolean;
}

export interface UsageEntitlementSnapshot {
  generatedAt: number;
  /** The server time (milliseconds) of the current quota response; separated from the local snapshot generation time generatedAt. */
  serverTime?: number;
  authenticated: boolean;
  unavailableReason?: "not_authenticated" | "not_configured" | "no_plan" | "unavailable";
  /** When there is no Start Plan available, the clear expiration reason is reserved for display. */
  startPlanExpired?: boolean;
  /** The team subscription has a clear reason for expiration, only returned with no_plan. */
  teamPlanUnavailableReason?: "expired" | "unassigned";
  /** The current entitlement query corresponds to the personal/team context, which is used to set the main judgment of the page connection method. */
  context?: UsageEntitlementContext | null;
  /** Currently used to query quota model supplier information. */
  provider: UsageEntitlementProviderInfo | null;
  remaining: UsageEntitlementRemaining | null;
  subscription: UsageEntitlementSubscription | null;
  quota: UsageQuotaSnapshot | null;
  /**
   * The calling quota of PixCode official Server MCP (`/api/v1/mcp/usage`).
   * The same snapshot is issued with quota in order to inherit entitlement’s existing cache/in-flight merge/TTL policies;
   * If the pull fails, the Coding Plan is not activated, or the quota does not belong to the connection of this query, it will always be null (optional data surface).
   */
  mcpQuota?: UsageMcpQuotaSnapshot | null;
}

export interface UsageEntitlementContext {
  scope: "personal" | "team";
  organizationId?: string | null;
  projectId?: string | null;
  displayName?: string | null;
  productId?: string | null;
}

export type PlanIdentityStatus = "coding_plan" | "start_plan" | "no_plan" | "unknown";

export interface PlanIdentitySnapshot {
  generatedAt: number;
  planStatus: PlanIdentityStatus;
  planProductId: string;
}

export interface UsageEntitlementRemaining {
  count: number;
  isShow: boolean;
  percentage?: number;
  nextResetTime?: number | null;
}

export interface UsageEntitlementProviderInfo {
  id: string;
  name: string;
}

export interface UsageEntitlementSubscription {
  identityType: "email" | "phoneNumber" | "unknown";
  identityMasked: string | null;
  details: UsageEntitlementSubscriptionDetail[];
}

export interface UsageEntitlementSubscriptionDetail {
  productId: string;
  productName: string;
  purchaseTime: string | null;
  beginTime: string | null;
  billingCycle?: string | null;
  renewTime?: string | null;
  expireTime: string | null;
  /** The effective time of benefits under the Start Plan balance package; other subscription types may not provide it. */
  entitlements?: Array<{
    entitlementId: string;
    /** Server-side entitlement show_name, used for pending validation prompts. */
    showName?: string | null;
    effectiveTime: string | null;
  }>;
}

export interface UsageStatsSnapshot {
  range: UsageStatsRange;
  generatedAt: number;
  timeZone: string;
  estimatedTokenCharDivisor: number;
  summary: UsageStatsSummary;
  /** In the daily sequence after consecutive padding by date, blank dates will be padded with 0 for direct use in trend charts. */
  daily: UsageStatsDaySummary[];
  heatmap: UsageStatsHeatmap;
  models: UsageStatsModelUsage[];
  /**
   * Data source identifier: used for UI to identify vendor monitor interface or local session aggregated data.
   * App Usage explicitly reads the local session aggregate; Coding Plan explicitly reads the current provider monitor.
   */
  source?: "local";
  /** Remote usage source provider. */
  sourceProvider?: UsageEntitlementProviderInfo | null;
  /** Tool call dimension (not filled in for local aggregation). */
  tools?: UsageStatsToolUsage[];
}

// ──App Usage (real statistics of agent database)────────────────────────────────
export const APP_USAGE_RANGES = ["all", "7d", "30d"] as const;
export type AppUsageRange = (typeof APP_USAGE_RANGES)[number];

export const appUsageFavoriteModelSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
  share: z.number(),
});

export const appUsageSummarySchema = z.object({
  totalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  reasoningTokens: z.number(),
  cacheCreationTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheHitRate: z.number(),
  totalSessions: z.number(),
  totalTurns: z.number(),
  toolCallCount: z.number(),
  toolErrorRate: z.number(),
  modelErrorRate: z.number(),
  avgTimeToFirstTokenMs: z.number().nullable(),
  avgTurnDurationMs: z.number().nullable(),
  activeDays: z.number(),
  currentStreakDays: z.number(),
  longestSessionMs: z.number(),
  longestStreakDays: z.number(),
  peakDayTokens: z.number(),
  favoriteModel: appUsageFavoriteModelSchema.nullable(),
});

export const appUsageHeatmapCellSchema = z.object({
  date: z.string(),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  totalTokens: z.number(),
  turnCount: z.number(),
  toolCallCount: z.number(),
});

export const appUsageHeatmapWeekSchema = z.object({
  weekIndex: z.number(),
  days: z.array(appUsageHeatmapCellSchema.nullable()),
});

export const appUsageHeatmapSchema = z.object({
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  maxTokens: z.number(),
  weeks: z.array(appUsageHeatmapWeekSchema),
});

export const appUsageDailyModelItemSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
});

export const appUsageDailyModelUsageSchema = z.object({
  date: z.string(),
  models: z.array(appUsageDailyModelItemSchema),
});

export const appUsageModelUsageSchema = z.object({
  modelId: z.string().nullable(),
  totalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  requestCount: z.number(),
  share: z.number(),
});

export const appUsageToolUsageSchema = z.object({
  toolName: z.string(),
  callCount: z.number(),
  errorCount: z.number(),
  errorRate: z.number(),
  avgDurationMs: z.number().nullable(),
});

export const appUsageSnapshotSchema = z.object({
  range: z.enum(APP_USAGE_RANGES),
  generatedAt: z.number(),
  timeZone: z.string(),
  source: z.literal("agent-db"),
  summary: appUsageSummarySchema,
  heatmap: appUsageHeatmapSchema,
  dailyModelUsage: z.array(appUsageDailyModelUsageSchema),
  models: z.array(appUsageModelUsageSchema),
  tools: z.array(appUsageToolUsageSchema),
});

export type AppUsageSummary = z.infer<typeof appUsageSummarySchema>;
export type AppUsageHeatmapCell = z.infer<typeof appUsageHeatmapCellSchema>;
export type AppUsageHeatmapWeek = z.infer<typeof appUsageHeatmapWeekSchema>;
export type AppUsageHeatmap = z.infer<typeof appUsageHeatmapSchema>;
export type AppUsageDailyModelItem = z.infer<typeof appUsageDailyModelItemSchema>;
export type AppUsageDailyModelUsage = z.infer<typeof appUsageDailyModelUsageSchema>;
export type AppUsageModelUsage = z.infer<typeof appUsageModelUsageSchema>;
export type AppUsageToolUsage = z.infer<typeof appUsageToolUsageSchema>;
export type AppUsageFavoriteModel = z.infer<typeof appUsageFavoriteModelSchema>;
export type AppUsageSnapshot = z.infer<typeof appUsageSnapshotSchema>;

export interface AppUsageRequest {
  range: AppUsageRange;
  timeZone?: string;
}

export interface CodingPlanUsageSnapshot {
  range: CodingPlanUsageRange;
  rangeStartDate: string;
  rangeEndDate: string;
  generatedAt: number;
  sourceProvider: UsageEntitlementProviderInfo;
  quota: UsageQuotaSnapshot | null;
  activity: CodingPlanActivitySnapshot;
  detail: CodingPlanUsageDetailSnapshot;
  modelUsage: CodingPlanModelUsageSnapshot;
  toolUsage: CodingPlanToolUsageSnapshot;
  health: CodingPlanHealthSnapshot;
}

export interface CodingPlanActivitySnapshot {
  summary: CodingPlanActivitySummary;
  heatmap: AppUsageHeatmap;
}

export interface CodingPlanActivitySummary {
  totalTokens: number;
  peakDailyTokens: number;
  peakDailyTokensDate: string | null;
  totalUsageDurationMs: number;
  currentStreakDays: number;
  longestStreakDays: number;
  favoriteModelName: string | null;
}

export interface CodingPlanUsageDetailSnapshot {
  model: CodingPlanUsageDetailSummary;
  tool: CodingPlanUsageDetailSummary;
}

export interface CodingPlanUsageDetailSummary {
  cacheHitRate: number | null;
  cacheHitRateTrend: number | null;
  totalCredits: number;
  totalCreditsTrend: number | null;
  averageDailyCredits: number;
  averageDailyCreditsTrend: number | null;
}

export interface CodingPlanModelUsageSnapshot {
  xTime: string[];
  granularity: CodingPlanUsageGranularity;
  totalModelCallCount: number;
  totalTokensUsage: number;
  modelDataList: CodingPlanModelData[];
  modelSummaryList: CodingPlanModelSummary[];
}

export interface CodingPlanModelData {
  modelName: string;
  sortOrder: number;
  tokensUsage: number[];
  creditsUsage?: number[];
  cachedInputTokensUsage?: number[];
  uncachedInputTokensUsage?: number[];
  outputTokensUsage?: number[];
  cachedInputCreditsUsage?: number[];
  uncachedInputCreditsUsage?: number[];
  outputCreditsUsage?: number[];
  totalTokens: number;
  totalCredits?: number;
}

export interface CodingPlanModelSummary {
  modelName: string;
  totalTokens: number;
  totalCredits?: number;
  sortOrder: number;
}

export interface CodingPlanToolUsageSnapshot {
  xTime: string[];
  granularity: CodingPlanUsageGranularity;
  toolDataList: CodingPlanToolData[];
  toolSummaryList: CodingPlanToolSummary[];
}

export interface CodingPlanToolData {
  toolCode: string;
  toolName: string;
  sortOrder: number;
  usageCount: number[];
  creditsUsage?: number[];
  totalUsageCount: number;
  totalCredits?: number;
}

export interface CodingPlanToolSummary {
  toolCode: string;
  toolName: string;
  totalUsageCount: number;
  totalCredits?: number;
  sortOrder: number;
}

export interface CodingPlanHealthSnapshot {
  xTime: string[];
  proMaxDecodeSpeed: number[];
  liteDecodeSpeed: number[];
}

export interface UsageStatsToolUsage {
  /** Tool internal codename: search-prime / web-reader / zread / search-mcp, etc. */
  toolCode: string;
  /** Human-readable name for display purposes. */
  displayName: string;
  totalCalls: number;
  /** The number of calls per day with the same length as daily, making it easier to draw trends. */
  dailyCalls: number[];
}

export interface UsageStatsSummary {
  totalSessions: number;
  totalMessages: number;
  totalCharacters: number;
  totalEstimatedTokens: number;
  activeDays: number;
  mostActiveDay: UsageStatsDaySummary | null;
  favoriteModel: UsageStatsFavoriteModel | null;
  longestSessionMs: number;
  longestStreakDays: number;
  currentStreakDays: number;
  firstActivityDate: string | null;
  lastActivityDate: string | null;
  peakHour: UsageStatsPeakHour | null;
}

export interface UsageStatsPeakHour {
  hour: number;
  totalEstimatedTokens: number;
  messageCount: number;
}

export interface UsageStatsFavoriteModel {
  modelId: string | null;
  totalCharacters: number;
  totalEstimatedTokens: number;
  share: number;
}

export interface UsageStatsDaySummary {
  date: string;
  label: string;
  totalCharacters: number;
  totalEstimatedTokens: number;
  sessionCount: number;
  messageCount: number;
  activityScore: number;
}

export interface UsageStatsHeatmap {
  startDate: string | null;
  endDate: string | null;
  maxActivityScore: number;
  weeks: UsageStatsHeatmapWeek[];
  monthLabels: UsageStatsHeatmapMonthLabel[];
}

export interface UsageStatsHeatmapWeek {
  weekIndex: number;
  days: Array<UsageStatsHeatmapCell | null>;
}

export interface UsageStatsHeatmapMonthLabel {
  weekIndex: number;
  date: string;
}

export interface UsageStatsHeatmapCell {
  date: string;
  level: 0 | 1 | 2 | 3 | 4;
  totalCharacters: number;
  totalEstimatedTokens: number;
  sessionCount: number;
  messageCount: number;
  activityScore: number;
}

export interface UsageStatsModelUsage {
  modelId: string | null;
  totalCharacters: number;
  totalEstimatedTokens: number;
  inputCharacters: number;
  inputEstimatedTokens: number;
  outputCharacters: number;
  outputEstimatedTokens: number;
  sessionCount: number;
  messageCount: number;
  share: number;
}
