import {
  ESTIMATED_TOKEN_CHAR_DIVISOR,
  type ApiClient,
  type AppUsageRequest,
  type AppUsageSnapshot,
  type CodingPlanResetOpportunityResult,
  type CodingPlanResetStatusSnapshot,
  type CodingPlanResetUseResult,
  type CodingPlanUsageSnapshot,
  type ProviderFamilyDomain,
  type UsageEntitlementRequest,
  type UsageEntitlementSnapshot,
  type UsageStatsRequest,
  type UsageStatsSnapshot,
} from "@pixcode/shared";
import type { OAuthAccountMaterial } from "#src/oauth/repo/oauthCredentialRepo.js";
import type { IAccountRequestAuthService } from "../model-provider/accountRequestAuthService.js";
import type { IPixCodeAgentService } from "../pixcode-agent/pixcodeAgent.js";
import type { IUsageStatsService } from "./usageStats.js";
import type { OfficialMcpCredentialSource } from "./providers/pixcodeMcpQuotaProvider.js";

export interface UsageApiAuthorizationRequest {
  providerId?: string;
  accountAccess?: unknown;
}

export interface UsageApiAuthorization {
  headers: Record<string, string>;
}

interface UsageStatsServiceDependencies {
  apiClient: ApiClient;
  loadOAuthAccountMaterial(family: ProviderFamilyDomain): Promise<OAuthAccountMaterial | null>;
  accountRequestAuthService: Pick<
    IAccountRequestAuthService,
    "resolveAccessCurrent" | "resolveCurrent"
  >;
  resolveApiAuthorization?: (
    request: UsageApiAuthorizationRequest,
  ) => Promise<UsageApiAuthorization | null>;
  env?: NodeJS.ProcessEnv;
  /** App Usage reads the real statistics of the agent database via PixCode Protocol. */
  pixcodeAgentService: Pick<IPixCodeAgentService, "getAppUsageStats">;
  officialMcpCredentialSource?: OfficialMcpCredentialSource;
}

const CODING_PLAN_UNAVAILABLE = "coding_plan_unavailable";

function unavailable(): never {
  throw new Error(CODING_PLAN_UNAVAILABLE);
}

/**
 * PixCode does not have a built-in Coding Plan account provider: App Usage continues to read the local agent database.
 * Coding Plan usage and equity interfaces uniformly return unavailable.
 */
export function createUsageStatsService(
  dependencies: UsageStatsServiceDependencies,
): IUsageStatsService {
  return {
    async getAppUsageSnapshot(request: AppUsageRequest): Promise<AppUsageSnapshot> {
      return dependencies.pixcodeAgentService.getAppUsageStats({
        range: request.range,
        timeZone: request.timeZone,
      });
    },
    async getCodingPlanUsageSnapshot(): Promise<CodingPlanUsageSnapshot> {
      return unavailable();
    },
    async getCodingPlanRegularTps(): Promise<number | undefined> {
      return undefined;
    },
    async getCodingPlanResetStatus(): Promise<CodingPlanResetStatusSnapshot> {
      return unavailable();
    },
    async requestCodingPlanResetOpportunity(): Promise<CodingPlanResetOpportunityResult> {
      return unavailable();
    },
    async useCodingPlanReset(): Promise<CodingPlanResetUseResult> {
      return unavailable();
    },
    async markCodingPlanResetHistoryRead(): Promise<void> {
      return unavailable();
    },
    async getSnapshot(request: UsageStatsRequest): Promise<UsageStatsSnapshot> {
      return {
        range: request.range,
        generatedAt: Date.now(),
        timeZone: request.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        estimatedTokenCharDivisor: ESTIMATED_TOKEN_CHAR_DIVISOR,
        summary: {
          totalSessions: 0,
          totalMessages: 0,
          totalCharacters: 0,
          totalEstimatedTokens: 0,
          activeDays: 0,
          mostActiveDay: null,
          favoriteModel: null,
          longestSessionMs: 0,
          longestStreakDays: 0,
          currentStreakDays: 0,
          firstActivityDate: null,
          lastActivityDate: null,
          peakHour: null,
        },
        daily: [],
        heatmap: {
          startDate: null,
          endDate: null,
          maxActivityScore: 0,
          weeks: [],
          monthLabels: [],
        },
        models: [],
        source: "local",
        sourceProvider: null,
      };
    },
    async getEntitlementSnapshot(
      _request: UsageEntitlementRequest = {},
    ): Promise<UsageEntitlementSnapshot> {
      return {
        generatedAt: Date.now(),
        authenticated: false,
        unavailableReason: "unavailable",
        provider: null,
        remaining: null,
        subscription: null,
        quota: null,
        mcpQuota: null,
      };
    },
  };
}
