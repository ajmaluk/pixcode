import { useCallback, useEffect, useMemo } from "react";
import type { ProviderSettingsView } from "@pixcode/services";
import type { ProviderFamilyConnectionSelectionSettings } from "@pixcode/shared";
import type { UsageEntitlementRefreshOptions } from "@/hooks/useUsageEntitlement.js";
import type { CodingPlanEntitlementState } from "@/settings/model-provider-section/constants.js";

export function resolveCodingPlanProviderFingerprintAutoRefresh({
  loading,
  providerFingerprint,
  skippedProviderFingerprint,
  suppressAutoRefresh,
}: {
  loading: boolean;
  providerFingerprint: string;
  skippedProviderFingerprint: string;
  suppressAutoRefresh: boolean;
}): {
  shouldRefresh: boolean;
  skippedProviderFingerprint: string;
} {
  if (loading || !providerFingerprint) {
    return { shouldRefresh: false, skippedProviderFingerprint };
  }
  if (suppressAutoRefresh) {
    return {
      shouldRefresh: false,
      skippedProviderFingerprint: providerFingerprint,
    };
  }
  if (skippedProviderFingerprint === providerFingerprint) {
    return {
      shouldRefresh: false,
      skippedProviderFingerprint: "",
    };
  }
  return { shouldRefresh: true, skippedProviderFingerprint: "" };
}

export function useCodingPlanAccessRefresh({
  refresh,
  selectedPlanKey,
}: {
  refresh: (options?: UsageEntitlementRefreshOptions) => Promise<void>;
  selectedPlanKey: string | null;
}): void {
  useEffect(() => {
    if (!selectedPlanKey) {
      return;
    }
    void refresh({ silent: true, reason: "access" });
  }, [refresh, selectedPlanKey]);
}

/**
 * PixCode does not have a built-in Coding Plan account provider, so there are no package benefits that can be queried;
 * The hook shape is reserved for use in setting page layout, and empty rights are always returned.
 */
export function useCodingPlanEntitlements(_params: {
  providerSettingsView: ProviderSettingsView | null;
  connectionSelections?: ProviderFamilyConnectionSelectionSettings;
  suppressProviderFingerprintAutoRefresh?: boolean;
}): {
  entitlements: Partial<Record<string, CodingPlanEntitlementState>>;
  enabledStartPlanProviderIds: string[];
  refresh: (options?: UsageEntitlementRefreshOptions) => Promise<void>;
} {
  const refresh = useCallback(
    async (_options: UsageEntitlementRefreshOptions = {}) => undefined,
    [],
  );
  return useMemo(
    () => ({
      entitlements: {},
      enabledStartPlanProviderIds: [],
      refresh,
    }),
    [refresh],
  );
}
