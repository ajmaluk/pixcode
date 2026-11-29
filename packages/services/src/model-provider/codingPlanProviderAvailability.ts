import type {
  ApiClient,
  ProviderFamilyConnectionSelectionSettings,
  ProviderFamilyDomain,
} from "@pixcode/shared";
import type {
  OAuthAccountMaterial,
  OAuthStartPlanMaterial,
} from "#src/oauth/repo/oauthCredentialRepo.js";

export type CodingPlanUnavailableReason =
  | "coding_plan_not_authenticated"
  | "coding_plan_not_connected"
  | "coding_plan_auth_failed"
  | "coding_plan_not_entitled";

interface CodingPlanAvailabilityCredentialService {
  load(key: string): Promise<string | null>;
}

export interface CodingPlanAvailabilityContext {
  apiClient?: ApiClient;
  accountMaterial?: OAuthAccountMaterial | null;
  startPlanMaterial?: OAuthStartPlanMaterial | null;
  credentialService?: CodingPlanAvailabilityCredentialService;
  providerFamilyConnectionSelections?: ProviderFamilyConnectionSelectionSettings;
}

export type CodingPlanAvailabilityResult =
  | { kind: "available"; models?: readonly string[] }
  | { kind: "pending"; effectiveAt: number; models: readonly string[] }
  | { kind: "unavailable"; reason: CodingPlanUnavailableReason }
  | { kind: "unknown" };

export interface CodingPlanAvailabilityProvider {
  readonly providerId: string;
  readonly family: ProviderFamilyDomain;
  readonly planKind: "start-plan" | "individual-coding-plan" | "team-coding-plan";
  readonly apiKey?: string | null;
}

/**
 * PixCode does not register any Coding Plan provider family, so the account-based plan provider
 * Always unavailable; normal API Key providers do not pass here.
 */
export async function validateCodingPlanProviderAvailability(
  _provider: CodingPlanAvailabilityProvider,
  _context: CodingPlanAvailabilityContext,
): Promise<CodingPlanAvailabilityResult> {
  return { kind: "unavailable", reason: "coding_plan_not_connected" };
}

export async function validateFamilyAccountProviders(params: {
  family: ProviderFamilyDomain;
  providers: readonly CodingPlanAvailabilityProvider[];
  context: CodingPlanAvailabilityContext;
}): Promise<Partial<Record<string, CodingPlanAvailabilityResult>>> {
  const results: Partial<Record<string, CodingPlanAvailabilityResult>> = {};
  for (const provider of params.providers) {
    results[provider.providerId] = await validateCodingPlanProviderAvailability(
      provider,
      params.context,
    );
  }
  return results;
}
