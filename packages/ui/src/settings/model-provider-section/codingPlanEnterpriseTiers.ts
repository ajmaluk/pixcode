import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { EnterpriseCodingPlanProductDisplay } from "@/settings/model-provider-section/enterpriseCodingPlanProducts.js";

// 2026-09: The native purchase panel (CodingPlanPurchasePanel) is offline as a whole, and the purchase process is switched to the embedded official website
// webview. This file is moved out of the panel and is still used by the settings page (Detail.tsx) and login recovery logic.
// Enterprise package grouping/level display helper to avoid live code dependence on 6200 dead panel files.

export type PurchaseAudience = "personal" | "team";

export interface EnterpriseCodingPlanProductGroup {
  key: string;
  title: string;
  products: EnterpriseCodingPlanProductDisplay[];
}

export interface EnterpriseTierFormatOptions {
  locale: string;
  formatMessage?: EnterpriseTierMessageFormatter;
}

export type EnterpriseTierMessageFormatter = (id: string, fallback: string) => string;

export function formatEnterpriseTier(
  tier: string,
  options: EnterpriseTierFormatOptions | string = "en-US",
): string {
  const normalized = tier.trim();
  if (!normalized) {
    return tier;
  }
  const { formatMessage } = normalizeEnterpriseTierFormatOptions(options);
  const upper = normalized.toUpperCase();
  const fallback = normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase();
  const messageId = resolveEnterpriseTierMessageId(upper);
  if (messageId && formatMessage) {
    // Bugfix: Enterprise pricing only returns technical grades such as PRO/MAX, and the display name must use i18n copywriting.
    // Chinese cannot be written in the helper, otherwise the team package status card and purchase page cannot be updated along with the locale/operation naming.
    return formatMessage(messageId, fallback);
  }
  return fallback;
}

export function resolveEnterpriseTierMessageId(normalizedTier: string): string | null {
  const key = normalizedTier.trim().toLowerCase();
  if (key === "lite" || key === "pro" || key === "max") {
    return `settings.modelProvider.codingPlan.enterprise.tier.${key}`;
  }
  return null;
}

function normalizeEnterpriseTierFormatOptions(
  options: EnterpriseTierFormatOptions | string,
): EnterpriseTierFormatOptions {
  return typeof options === "string" ? { locale: options } : options;
}

export function createEnterpriseTierMessageFormatter(
  intl: ReturnType<typeof usePixCodeIntl>["intl"],
): EnterpriseTierMessageFormatter {
  return (id, fallback) => {
    const message = intl.formatMessage({ id });
    return message === id ? fallback : message;
  };
}

function resolveEnterpriseTierRank(tier: string): number {
  const normalized = tier.trim().toLowerCase();
  if (normalized === "lite") {
    return 0;
  }
  if (normalized === "pro") {
    return 1;
  }
  if (normalized === "max") {
    return 2;
  }
  return 99;
}

export function groupEnterpriseCodingPlanProductsByTier(
  products: EnterpriseCodingPlanProductDisplay[],
  options: EnterpriseTierFormatOptions | string,
): EnterpriseCodingPlanProductGroup[] {
  const formatOptions = normalizeEnterpriseTierFormatOptions(options);
  const groups = new Map<string, EnterpriseCodingPlanProductGroup>();
  for (const product of products) {
    const key = product.tier.trim().toLowerCase() || product.productId;
    const current = groups.get(key);
    if (current) {
      current.products.push(product);
      continue;
    }
    groups.set(key, {
      key,
      title:
        (product.staticCatalogAvailable ? product.productName?.trim() : undefined) ||
        formatEnterpriseTier(product.tier, formatOptions),
      products: [product],
    });
  }
  return [...groups.values()].sort(
    (left, right) => resolveEnterpriseTierRank(left.key) - resolveEnterpriseTierRank(right.key),
  );
}
