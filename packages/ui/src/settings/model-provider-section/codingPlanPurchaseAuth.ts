import {
  isCodingPlanModelProviderId,
  type OAuthProviderId,
  type OAuthAccountAvailability,
} from "@pixcode/shared";
import { type CodingPlanProviderId } from "@/settings/model-provider-section/constants.js";

export type CodingPlanPurchaseAuthStatus =
  | "unknown"
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";

export function isCodingPlanPurchaseAuthPending(status: CodingPlanPurchaseAuthStatus): boolean {
  return status === "unknown" || status === "loading";
}

export function readCodingPlanPurchaseTokenState(
  _availability: OAuthAccountAvailability | null,
): Partial<Record<string, boolean>> {
  // PixCode does not have a built-in Coding Plan account provider, and there is no purchasable package token status.
  return {};
}

export function normalizeCodingPlanProviderId(
  providerId: string | null | undefined,
): CodingPlanProviderId | null {
  const normalized = providerId?.trim();
  return normalized && isCodingPlanModelProviderId(normalized)
    ? (normalized as CodingPlanProviderId)
    : null;
}

export function isCodingPlanProviderId(
  providerId: CodingPlanProviderId | null,
): providerId is CodingPlanProviderId {
  return Boolean(providerId);
}

export function resolveCodingPlanOAuthProviderId(
  providerId: CodingPlanProviderId,
): OAuthProviderId {
  return providerId;
}
