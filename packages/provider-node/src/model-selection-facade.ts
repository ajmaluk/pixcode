import { ModelSelectionFacade, type ProviderRegistryFacadeSource } from "@pixcode/provider";
import {
  isBuiltinModelProviderId,
  isStartPlanModelProviderId,
  OFF_PEAK_PROVIDER_IDS,
} from "@pixcode/shared";
import { resolveLegacyReasoningLevel } from "./legacy-reasoning-level.js";

/** Shared identity classifier for Host and managed Workers; resolution remains in the pure Provider Facade. */
export function createNodeModelSelectionFacade(
  source: ProviderRegistryFacadeSource,
): ModelSelectionFacade {
  return new ModelSelectionFacade(
    source,
    (providerId) => {
      // Start resolves by exact ID; it must not participate in paid-connection uniqueness checks or map to paid quota.
      if (isStartPlanModelProviderId(providerId)) return "ordinary";
      // Account plan identity comes from the applied snapshot (account state / account-family group) rather than a hardcoded ID table:
      // PixCode no longer bundles built-in account providers, yet current-switching semantics must still apply to providers in the account snapshot.
      const snapshot = source.getSnapshot();
      if (snapshot?.account.states?.[providerId]) return "account-plan";
      const resolved = snapshot?.resolution.resolvedProviders.find(
        (provider) => provider.providerId === providerId,
      );
      if (resolved?.config.group === "account-family") return "account-plan";
      if (isBuiltinModelProviderId(providerId)) return "account-plan";
      if (Object.values(OFF_PEAK_PROVIDER_IDS).some((id) => id === providerId))
        return "account-offpeak";
      return "ordinary";
    },
    resolveLegacyReasoningLevel,
  );
}
