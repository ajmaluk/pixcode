import { useCallback, useMemo } from "react";
import type {
  CodingPlanStaticTeamProduct,
  EnterpriseCodingPlanPricingResponse,
  ProviderFamilyDomain,
} from "@pixcode/shared";
import {
  resolveEnterpriseCodingPlanProductList,
  type EnterpriseCodingPlanProductDisplay,
} from "@/settings/model-provider-section/enterpriseCodingPlanProducts.js";

interface EnterpriseCodingPlanProductsState {
  snapshot: EnterpriseCodingPlanProductsSnapshot | null;
  loading: boolean;
  error: string | null;
}

export interface EnterpriseCodingPlanProductsSnapshot {
  productList: EnterpriseCodingPlanProductDisplay[];
  raw: EnterpriseCodingPlanPricingResponse;
  authenticated: boolean;
  staticProductIds?: string[];
}

export function shouldRetainEnterprisePricingSnapshotForRefresh(
  snapshot: EnterpriseCodingPlanProductsSnapshot | null,
  authenticated: boolean,
): boolean {
  return snapshot?.authenticated === authenticated;
}

export function resolveEnterprisePricingFailureSnapshot({
  currentSnapshot,
  authenticated,
  staticProducts,
  family,
}: {
  currentSnapshot: EnterpriseCodingPlanProductsSnapshot | null;
  authenticated: boolean;
  staticProducts: CodingPlanStaticTeamProduct[] | undefined;
  family?: ProviderFamilyDomain;
}): EnterpriseCodingPlanProductsSnapshot | null {
  if (shouldRetainEnterprisePricingSnapshotForRefresh(currentSnapshot, authenticated)) {
    return currentSnapshot;
  }
  if (!Array.isArray(staticProducts)) {
    return null;
  }
  const raw: EnterpriseCodingPlanPricingResponse = { productList: [] };
  return {
    raw,
    productList: resolveEnterpriseCodingPlanProductList(staticProducts, raw.productList).map(
      (product) => (family ? { ...product, family } : product),
    ),
    authenticated,
  };
}

/** PixCode does not have a built-in enterprise Coding Plan account provider, and the enterprise package directory is always empty. */
export function useEnterpriseCodingPlanProducts(_params: {
  enabled: boolean;
  staticOnly?: boolean;
  authenticated: boolean;
  family?: ProviderFamilyDomain;
}): EnterpriseCodingPlanProductsState & {
  refresh: (options?: { force?: boolean }) => Promise<void>;
} {
  const refresh = useCallback(async (_options?: { force?: boolean }) => undefined, []);
  return useMemo<EnterpriseCodingPlanProductsState & { refresh: typeof refresh }>(
    () => ({
      snapshot: null,
      loading: false,
      error: null,
      refresh,
    }),
    [refresh],
  );
}
