import type {
  ApiClient,
  ProjectAccessTokenClient,
  ProjectAccessTokenMaterial,
  PixCodeAccountAccess,
  ProviderFamilyDomain,
} from "@pixcode/shared";
import type { OAuthAccountMaterial } from "#src/oauth/repo/oauthCredentialRepo.js";

interface TeamPlanRequestKeyDependencies {
  readonly apiClient: ApiClient;
  readonly tokenClient?: ProjectAccessTokenClient;
  readonly accountIdentity: string;
  readonly rejectedProjectTokenFingerprint?: string;
  readonly loadOAuthAccountMaterial: (
    family: ProviderFamilyDomain,
  ) => Promise<OAuthAccountMaterial | null>;
  readonly access: Extract<PixCodeAccountAccess, { planKind: "team-coding-plan" }>;
}

export async function resolveAccountTeamPlanRuntimeApiKey(
  params: TeamPlanRequestKeyDependencies,
): Promise<string | null> {
  return (await resolveAccountTeamPlanRuntimeMaterial(params))?.token ?? null;
}

export async function resolveAccountTeamPlanRuntimeMaterial(
  _params: TeamPlanRequestKeyDependencies,
): Promise<ProjectAccessTokenMaterial | null> {
  // PixCode does not register any provider family, and the Key is not available when Team Plan is running.
  return null;
}
