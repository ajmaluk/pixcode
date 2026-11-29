import { type UsageEntitlementSnapshot } from "@pixcode/shared";
import type { ProviderSettingsFormProvider } from "@/lib/providerSettingsFormTypes.js";

export function pickCodingPlanEntitlementProvider(
  codingPlanProvider: ProviderSettingsFormProvider | null | undefined,
): ProviderSettingsFormProvider | null {
  // Reason for repair: Coding Plan and ordinary API Key are two independent entrances.
  // Equity and model entries only follow the package account Provider, and the subscription status cannot be inferred from the ordinary provider Key.
  return codingPlanProvider ?? null;
}

export function hasActiveUsageEntitlementSnapshot(
  snapshot: UsageEntitlementSnapshot | null,
  providerId?: string,
): boolean {
  return resolveUsageEntitlementOutcome(snapshot, providerId) === "active";
}

export type UsageEntitlementOutcome = "active" | "inactive" | "unknown";

/** Only interpret authoritative no_plan as invalid; network, authentication and incomplete snapshots all remain unknown. */
export function resolveUsageEntitlementOutcome(
  snapshot: UsageEntitlementSnapshot | null,
  providerId?: string,
): UsageEntitlementOutcome {
  if (!snapshot) return "unknown";
  if (providerId && snapshot.provider?.id && snapshot.provider.id !== providerId) {
    return "unknown";
  }
  if (snapshot.unavailableReason === "no_plan") return "inactive";
  // The quota or remaining quota does not represent a subscription; individuals/teams are certified by the subscription summary returned by the service.
  return snapshot.subscription?.details.length ? "active" : "unknown";
}
