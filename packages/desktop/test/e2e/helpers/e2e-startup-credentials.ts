import { isRequestSecuritySpec } from "./request-security-edition/index.js";
export interface E2EStartupCredentialSeedOptions {
  specs?: string[];
  remoteProfile?: boolean;
  accountMock?: boolean;
  legacyAuthToken: string;
  restoredOAuthCredentials: Record<string, string>;
}

export function createE2EStartupCredentialSeed(
  options: E2EStartupCredentialSeedOptions,
): Record<string, string> {
  // Root cause: the remote replay runner default fake OAuth triggers a real control-plane session-expired dialog that blocks the SSH entry.
  // Replay starts from an anonymous Personal Provider; live cases still import real credentials in their own steps.
  if (options.remoteProfile) return {};
  const requiresPixCodeJwt = options.specs?.some((spec) => {
    const fileName = spec.replaceAll("\\", "/").split("/").at(-1);
    return (
      // Marketing specs are split into marketing-touch-delivery*.test.ts; claim cases all need the local JWT.
      fileName?.startsWith("marketing-touch-delivery") ||
      fileName === "conversation-session-share-popover.test.ts" ||
      fileName === "marketing-touch-entitlement.test.ts" ||
      // Rewards specs use the local control plane and must verify both OAuth and JWT injection.
      fileName === "marketing-touch-rewards.test.ts" ||
      fileName === "jwt-401-auto-logout.test.ts" ||
      // Voice input only shows for signed-in users; ticket requests carry the PixCode JWT.
      fileName === "composer-voice-input.test.ts" ||
      isRequestSecuritySpec(fileName) ||
      fileName === "coding-plan-upgrade-webview-refresh-provider.test.ts" ||
      fileName === "start-plan-manual-claim-experience.test.ts" ||
      fileName === "provider-family-responsive.test.ts" ||
      fileName === "conversation-session-offpeak-subagent-model-inheritance.test.ts" ||
      // Team regressions only replace HTTP and still use real credential parsing; a missing JWT is rejected before creation.
      fileName === "conversation-session-off-peak-team-plan.test.ts" ||
      fileName === "conversation-session-off-peak-invalid-ticket.test.ts"
    );
  });
  // Bug cause: default fake OAuth reaches the real account control plane and triggers the expired-session dialog even without a JWT.
  // Default to empty credentials; only explicit account mocks or JWT specs use a synthetic identity.
  if (!options.accountMock && !requiresPixCodeJwt) return {};
  const restoredOAuthCredentials = { ...options.restoredOAuthCredentials };
  const pixCodeJwt =
    restoredOAuthCredentials.pixcodejwttoken ?? restoredOAuthCredentials.pixcodejwttoken;
  delete restoredOAuthCredentials.pixcodejwttoken;
  if (requiresPixCodeJwt && pixCodeJwt) {
    restoredOAuthCredentials.pixcodejwttoken = pixCodeJwt;
  } else {
    delete restoredOAuthCredentials.pixcodejwttoken;
  }
  return {
    auth_token: options.legacyAuthToken,
    ...restoredOAuthCredentials,
  };
}
