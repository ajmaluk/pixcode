import type { ApiClient, ProviderFamilyDomain } from "@pixcode/shared";
import type { LegacyTeamConnection } from "#src/setting/legacyAccountConnectionSettings.js";

/**
 * Legacy team-organization lookup belonged to the removed account-provider
 * families. PixCode no longer resolves organizations for those connections;
 * imported legacy team connections stay unresolved instead of calling a
 * retired provider endpoint.
 */
export function createLegacyTeamOrganizationResolver(_dependencies: {
  apiClient: ApiClient;
  loadOAuthTokenSet: (family: ProviderFamilyDomain) => Promise<{
    accessToken: string;
    pixcodeJwtToken?: string | null;
    sessionRevision?: string | null;
    accountIdentity?: string;
    pixcodeUserId?: string;
  } | null>;
}): (connection: LegacyTeamConnection) => Promise<string | null> {
  return async () => null;
}
