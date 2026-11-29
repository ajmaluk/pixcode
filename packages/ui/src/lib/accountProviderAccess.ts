import type { ProviderSettingsView } from "@pixcode/services";
import {
  type PixCodeProviderAccountAccess,
  pixcodeProviderAccountAccessSchema,
} from "@pixcode/shared";

export interface EntitledAccountProviderAccess {
  readonly providerId: string;
  readonly access: PixCodeProviderAccountAccess;
  readonly label?: string;
}

export function resolveEntitledAccountProviderAccess(
  view: ProviderSettingsView | null | undefined,
  providerId: string,
): EntitledAccountProviderAccess | null {
  const provider = view?.providers.find((entry) => entry.providerId === providerId);
  if (provider?.effectiveConfig.access?.type !== "account") {
    return null;
  }

  // Registry Access is a static accountType/mode constraint, dynamic planKind and Team scope
  // Can only be parsed by the account service during request time. The old Schema will misidentify all real Registry Providers as empty.
  const parsed = pixcodeProviderAccountAccessSchema.safeParse(provider.effectiveConfig.access);
  if (!parsed.success || parsed.data.entitled !== true) return null;
  const label = provider.providerName?.trim();
  return {
    providerId,
    access: parsed.data,
    ...(label ? { label } : {}),
  };
}

export function resolveEntitledAccountProviderAccessFingerprint(
  view: ProviderSettingsView | null | undefined,
  providerId: string,
): string {
  const access = resolveEntitledAccountProviderAccess(view, providerId);
  return access ? JSON.stringify([view?.revision, access.providerId, access.access]) : "";
}

/**
 * Package read-only queries are not equivalent to execution models. Pending/unselected accounts still need to display their rights and interests and cannot require current.
 * This function is only used for balance/subscription queries and must not be used for model requests or ModelSelection completion.
 */
export function resolveAccountProviderInspectionAccess(
  view: ProviderSettingsView | null | undefined,
  providerId: string,
): EntitledAccountProviderAccess | null {
  const provider = view?.providers.find((entry) => entry.providerId === providerId);
  if (!provider) return null;
  // It is clear that if you have no Start rights, you still need to read-only to query the expiration reason; execution permissions are still controlled by the entitled access control.
  if (
    provider.accountState?.availability === "unavailable" &&
    !(
      provider.effectiveConfig.access?.type === "account" &&
      provider.effectiveConfig.access.mode === "start-plan" &&
      provider.accountState.unavailableReason === "not-entitled"
    )
  )
    return null;
  const parsed = pixcodeProviderAccountAccessSchema.safeParse(provider.effectiveConfig.access);
  if (!parsed.success || parsed.data.mode === "off-peak") return null;
  if (!provider.accountState && parsed.data.entitled !== true) return null;
  return { providerId, access: parsed.data };
}
