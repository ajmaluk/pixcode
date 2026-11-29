import type { OAuthProviderId } from "@pixcode/shared";
import type { AccountProviderCredentialStore } from "../model-provider/accountProviderCredentialStore.js";

interface OAuthProviderLogoutDependencies {
  readonly accountProviderCredentialStore: Pick<AccountProviderCredentialStore, "deleteApiKey">;
  readonly refreshAccountProviders?: (reason: string) => Promise<unknown>;
}

export function createOAuthProviderLogoutHandler(
  dependencies: OAuthProviderLogoutDependencies,
): (provider: OAuthProviderId, accountIdentity?: string | null) => Promise<void> {
  return async (provider, _accountIdentity) => {
    // PixCode does not have a built-in account-based Coding Plan provider. You only need to invalidate the account projection when exiting.
    await dependencies.refreshAccountProviders?.(`oauth-logout:${provider}`);
  };
}
