import type { UsageEntitlementSnapshot, UsageQuotaLimit } from "@pixcode/shared";

export type CodingPlanQuotaResetFormat = "date" | "dateTime" | "adaptive";

/**
 * Equivalent type collection of Token/Credit class quota.
 *
 * The quota/limit of different business backend Team Plan may use `CREDIT_LIMIT` or `TOKENS_LIMIT`
 * as type. The unit/number semantics of the two are consistent, only the type enumeration naming is different.
 * Here, the two types are regarded as equivalent, so that the same set of UI consumers can hit it.
 */
const TOKEN_LIMIT_TYPES = new Set(["TOKENS_LIMIT", "CREDIT_LIMIT"]);

/**
 * Type of Tool class quota.
 * The backend uses TIME_LIMIT to represent the monthly tool call quota, and no equivalent set is needed for the time being.
 */
const TOOL_LIMIT_TYPES = new Set(["TIME_LIMIT"]);

export function isSameLimitCategory(
  limitType: string,
  queryType: UsageQuotaLimit["type"],
): boolean {
  if (limitType === queryType) {
    return true;
  }
  // Team plan may return CREDIT_LIMIT, and the consumer must also hit it when querying by TOKENS_LIMIT.
  if (TOKEN_LIMIT_TYPES.has(queryType)) {
    return TOKEN_LIMIT_TYPES.has(limitType);
  }
  if (TOOL_LIMIT_TYPES.has(queryType)) {
    return TOOL_LIMIT_TYPES.has(limitType);
  }
  return false;
}

export function findCodingPlanQuotaLimit(
  limits: UsageQuotaLimit[] | undefined,
  type: UsageQuotaLimit["type"],
  unit: number,
  number?: number,
): UsageQuotaLimit | null {
  return (
    limits?.find(
      (limit) =>
        isSameLimitCategory(limit.type, type) &&
        limit.unit === unit &&
        (number == null || limit.number === number),
    ) ?? null
  );
}

/**
 * Official Server MCP quota (total quota issued by the server).
 *
 * The server puts it in an independent field of the entitlement snapshot instead of quota.limits[], so it cannot be used.
 * findCodingPlanQuotaLimit query; here it is closed as the only entry to get the number, so as to avoid writing the `?.` link for each display position.
 */
export function resolveMcpQuotaLimit(
  snapshot: UsageEntitlementSnapshot | null | undefined,
): UsageQuotaLimit | null {
  return snapshot?.mcpQuota?.aggregate ?? null;
}

export function normalizeQuotaPercentage(value: number | undefined): number {
  if (value == null || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

export function getQuotaRemainingPercentage(limit: UsageQuotaLimit | null): number | null {
  if (typeof limit?.percentage !== "number" || !Number.isFinite(limit.percentage)) {
    return null;
  }

  // The percentage of the quota interface indicates the used proportion, while Usage Remaining is related to
  // The limit cards used in statistics all express "how much is left". Invert them uniformly here to avoid inconsistent display calibers in the two places.
  return Math.max(0, Math.min(100, 100 - limit.percentage));
}

export function formatQuotaRemainingPercentage(
  locale: string,
  limit: UsageQuotaLimit | null,
): string {
  const remainingPercentage = getQuotaRemainingPercentage(limit);
  if (remainingPercentage == null) {
    return "--";
  }

  return `${new Intl.NumberFormat(locale, {
    maximumFractionDigits: remainingPercentage >= 10 ? 0 : 1,
  }).format(remainingPercentage)}%`;
}

/**
 * The only formatting entry for the Start Plan quota bucket refresh time (shared by the balance card on the settings page and the chat input bubble).
 *
 * Both ends once maintained a verbatim identical formatStartPlanBalanceRenewTime.
 * If you miss any part of the format adjustment, the display will be inconsistent at both ends. Bucket refresh time format and Coding Plan
 * Alignment: current day only HH:mm, non-current day only date.
 */
export function formatStartPlanBucketResetTime(
  locale: string,
  value: number | null | undefined,
): string | undefined {
  return formatQuotaResetTime({ locale, value, format: "adaptive" });
}

export function formatQuotaResetTime(params: {
  locale: string;
  value: number | null | undefined;
  format: CodingPlanQuotaResetFormat;
  compactToday?: boolean;
}): string | undefined {
  if (!params.value) {
    return undefined;
  }

  const resetAt = new Date(params.value);
  if (Number.isNaN(resetAt.getTime())) {
    return undefined;
  }

  const now = new Date();
  const isToday =
    resetAt.getFullYear() === now.getFullYear() &&
    resetAt.getMonth() === now.getMonth() &&
    resetAt.getDate() === now.getDate();

  if (params.format === "date") {
    return new Intl.DateTimeFormat(params.locale, {
      month: "short",
      day: "numeric",
    }).format(resetAt);
  }

  // Adaptive: Only display HH:mm on the current day (you can only take action at the time), and only display the date on non-current days.
  //(Same as the display semantics of the Coding Plan's five-hour window/week-month reset).
  if (params.format === "adaptive") {
    if (isToday) {
      return new Intl.DateTimeFormat(params.locale, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(resetAt);
    }
    return new Intl.DateTimeFormat(params.locale, {
      month: "short",
      day: "numeric",
    }).format(resetAt);
  }

  return new Intl.DateTimeFormat(params.locale, {
    ...(params.compactToday && isToday
      ? {}
      : {
          month: "short",
          day: "numeric",
        }),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(resetAt);
}
