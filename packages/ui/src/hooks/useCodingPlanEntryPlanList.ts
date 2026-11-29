import { useCallback, useEffect, useState } from "react";
import { useProviderSettingsView } from "@/hooks/useProviderSettingsView.js";
import { useServices } from "@/hooks/useServices.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { useCodingPlanEntitlements } from "@/settings/model-provider-section/useCodingPlanEntitlements.js";
import {
  MODEL_PROVIDER_FAMILY_SPECS,
  isCodingPlanModelProviderId,
  isStartPlanModelProviderId,
  type EnterpriseCodingPlanPricingProduct,
} from "@pixcode/shared";
import { buildOwnedEntryPlanList } from "@/lib/codingPlanOwnedEntryPlans.js";
import { resolveAccountProviderInspectionAccess } from "@/lib/accountProviderAccess.js";
import { logger } from "@/logger.js";

export interface CodingPlanEntryInventory {
  entryPlanList: string;
  status: "loading" | "error" | "ready";
  retry: () => void;
}

export function useCodingPlanEntryPlanList(): CodingPlanEntryInventory {
  const { state, reload } = useProviderSettingsView();
  const providerSettingsView = state.status === "ready" ? state.view : null;
  const loading = state.status === "loading";
  const { oauthService, codingPlanSubscriptionService } = useServices();
  const user = usePixCodeStore((state) => state.user);
  // The currently selected team context is not passed, and the four Start/Personal connections use existing equity caches respectively.
  const { entitlements, refresh } = useCodingPlanEntitlements({
    providerSettingsView,
    suppressProviderFingerprintAutoRefresh: true,
  });
  const [generation, setGeneration] = useState(0);
  const retry = useCallback(() => {
    if (state.status === "error") reload();
    setGeneration((value) => value + 1);
  }, [state.status, reload]);
  const [teams, setTeams] = useState<{
    user: typeof user;
    view: typeof providerSettingsView;
    sources: { identity: string | null; products: EnterpriseCodingPlanPricingProduct[] | null }[];
    generation: number;
  } | null>(null);
  useEffect(() => {
    if (!providerSettingsView) return;
    let cancelled = false;
    // Team subscriptions are based on authenticated pricing, and static product catalogs are not used to infer purchased packages.
    void Promise.all([
      refresh({ force: true, silent: true }),
      Promise.all(
        MODEL_PROVIDER_FAMILY_SPECS.map(async ({ id: family }) => {
          let identity: string | null = null;
          try {
            const account = await oauthService.getAccountAvailability();
            if (!account.families.includes(family)) return { identity, products: [] };
            identity = JSON.stringify([account.userId, account.sessionRevision, family]);
            const result = await codingPlanSubscriptionService.getEnterprisePricing({
              authenticated: true,
              family,
            });
            const current = await oauthService.getAccountAvailability();
            // After changing the number or making up the association during the query, the old package results cannot be entered into the cache of the new account.
            if (
              current.userId !== account.userId ||
              current.sessionRevision !== account.sessionRevision
            )
              return { identity: null, products: null };
            return { identity, products: result.productList };
          } catch (error) {
            logger.warn("[purchaseTelemetry] Failed to read team package", { family, error });
            return { identity, products: null };
          }
        }),
      ),
    ]).then(([, sources]) => {
      if (!cancelled)
        setTeams((previous) => ({
          user,
          view: providerSettingsView,
          generation,
          sources: sources.map((source, index) => {
            // Refresh failure does not mean no purchase; the successful result will only be reused if the account, family and session version are consistent.
            const cached = previous?.sources[index];
            return source.products === null &&
              source.identity &&
              previous?.user === user &&
              cached?.identity === source.identity
              ? { ...source, products: cached.products }
              : source;
          }),
        }));
    });
    return () => {
      cancelled = true;
    };
  }, [
    oauthService,
    codingPlanSubscriptionService,
    user,
    providerSettingsView,
    generation,
    loading,
    refresh,
  ]);
  const sameIdentity = teams?.user === user && teams.view === providerSettingsView;
  const current = sameIdentity && teams.generation === generation;
  const usableTeams = sameIdentity && teams.sources.every((source) => source.products !== null);
  const planIds: readonly string[] = Object.keys(entitlements).filter(
    (providerId) =>
      isCodingPlanModelProviderId(providerId) || isStartPlanModelProviderId(providerId),
  );
  // The account model does not have a Personal API Key; the read-only Access determination of the rights hook is used, and unselected/disabled packages cannot be filtered.
  const required = planIds
    .filter((providerId) =>
      resolveAccountProviderInspectionAccess(providerSettingsView, providerId),
    )
    .map((providerId) => entitlements[providerId]);
  // The error describes this refresh and cannot negate the historical snapshots that are still available (including successful confirmation but not activated).
  const missing = required.filter((item) => {
    const snapshot = item?.snapshot;
    return (
      !snapshot ||
      (snapshot.unavailableReason !== "no_plan" &&
        (!snapshot.authenticated || snapshot.unavailableReason))
    );
  });
  const pending = loading || !current || missing.some((item) => item?.loading);
  const failed = !usableTeams || missing.length > 0;
  const status =
    state.status === "error" ? "error" : pending ? "loading" : failed ? "error" : "ready";
  useEffect(() => {
    logger.debug("[purchaseTelemetry] Package entrance query status", {
      status,
      configuredSources: required.length,
      generation,
    });
  }, [status, required.length, generation]);
  return {
    status,
    retry,
    entryPlanList:
      status === "ready"
        ? buildOwnedEntryPlanList({
            snapshots: required.map((item) => item?.snapshot),
            teamProducts: teams?.sources.flatMap((source) => source.products ?? []) ?? [],
          })
        : "",
  };
}
