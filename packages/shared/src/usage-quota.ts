import type { ProviderFamilyDomain } from "./model-provider-family.js";
/**
 * Pure type definition related to Coding Plan quota.
 *
 * Removed from usage-stats.ts: After the MCP quota is connected, the file exceeds the oxlint max-lines(400) access control.
 * The quota is a set of types that can be described independently (not relying on statistical aggregation structures), and both sides are within the access control after being dismantled.
 * It only relies on itself. usage-stats.ts is one-way imported and re-exported, which does not constitute a circular dependency.
 */

export interface UsageQuotaSnapshot {
  level: string | null;
  limits: UsageQuotaLimit[];
}

export interface UsageQuotaLimit {
  type: string;
  /** Start Plan server quota bucket and cycle identity; cycle time is milliseconds for reminder deduplication. */
  bucketId?: string;
  userPlanId?: string;
  periodStart?: number;
  periodEnd?: number;
  /** The period type of the entitlement, such as daily / one_time. */
  period?: string;
  meter?: string;
  unitType?: string;
  /** The identity of the package to which the Start Plan bucket belongs is only used for group display by plan on the settings page. */
  planId?: string;
  unit?: number;
  number?: number;
  usage?: number;
  currentValue?: number;
  remaining?: number;
  percentage?: number;
  nextResetTime?: number;
  usageDetails: UsageQuotaUsageDetail[];
}

export interface UsageQuotaUsageDetail {
  modelCode: string;
  displayName?: string;
  usage: number;
}

/**
 * The composite value of `aggregate.type`.
 *
 * Do not reuse TOKENS_LIMIT / TIME_LIMIT: `isSameLimitCategory` will judge TIME_LIMIT as the same tool limit.
 * Let the MCP summary quota be accidentally hit by the existing findCodingPlanQuotaLimit query.
 */
export const MCP_USAGE_QUOTA_LIMIT_TYPE = "MCP_USAGE_LIMIT" as const;

/** The Coding Plan connection to which the MCP quota belongs is used by the UI to determine whether it can be displayed under the current provider tab. */
export type UsageMcpQuotaScope =
  | {
      providerFamily: ProviderFamilyDomain;
      targetType: "PERSONAL";
    }
  | {
      providerFamily: ProviderFamilyDomain;
      targetType: "TEAM";
      organizationId: string;
      projectId: string;
    };

export interface UsageMcpQuotaSnapshot {
  /** Server server_time, milliseconds (the interface returns Unix seconds). */
  serverTime: number;
  level: string | null;
  scope: UsageMcpQuotaScope;
  /**
   * The equivalent expression of `total_usage` (total used/total quota/total remaining) on ​​the server side, directly reusing the existing quota bar/limit card
   * Show logic. Note that percentage follows the quota interface caliber: **used percentage**, and the display end is responsible for inverting it into remaining.
   */
  aggregate: UsageQuotaLimit;
}
