import type { IServiceAccessor } from "@pixcode/services";
import type { AccountProviderState } from "@pixcode/provider";
import type {
  AppSettings,
  OAuthAccountAvailability,
  OAuthProviderId,
  UsageEntitlementSnapshot,
  PixCodeAccountAccess,
  PixCodeProviderAccountAccess,
} from "@pixcode/shared";
import {
  getModelProviderFamilySpec,
  resolveStartPlanFamilyFromOAuthProvider,
} from "@pixcode/shared";
import { logger } from "@/logger.js";
import { resolveAccountProviderInspectionAccess } from "@/lib/accountProviderAccess.js";
import {
  type ModelProviderFamilyConnectionSelection,
  resolveAutomaticModelProviderFamilyConnectionSelection,
} from "@/lib/modelProviderFamilyConnectionSelection.js";

import { getEnterprisePricingProductsOrEmpty } from "@/root/oauthTeamPricing.js";

/**
 * Correct the providerFamilyDomain that cannot be used by the current account and return the corrected settings; return them as they are if no correction is needed.
 * When the account available family does not include the current domain and no connection selection has been saved under this domain,
 * It is regarded as the legacy value before login and is changed to the account's own family. It is only judged based on local session snapshots and does not rely on the network;
 * Write inheritance setting CAS, and do not clear it to null to prevent logged-in users from being sent back to the login page by the login portal guard.
 */
async function correctUnusableProviderFamilyDomain(
  services: IServiceAccessor,
  settings: AppSettings,
  availability: OAuthAccountAvailability,
): Promise<AppSettings> {
  const current = settings.providerFamilyDomain;
  if (!current || !availability.loginProvider) return settings;
  const startFamily = resolveStartPlanFamilyFromOAuthProvider(availability.loginProvider);
  if (availability.families.includes(current) || current === startFamily) return settings;
  // The saved selections under this domain are the user’s clear intention (for example, the association of the selected associated package has expired), pressing spec only prompts,
  // No automatic switching. Automatic exit does not clear the domain, so it cannot be used as a legacy value before login when the login is completed.
  if (settings.providerFamilyConnectionSelections?.[current]) return settings;
  const next = availability.families[0] ?? startFamily;
  if (!next) return settings;
  try {
    await services.settingService.update(
      {
        providerFamilyDomain: next,
        providerFamilyDomainUpdatedAt: Date.now(),
        providerFamilyDomainMigrated: true,
      },
      {
        providerFamilyDomain: current,
        providerFamilyConnectionSelections: settings.providerFamilyConnectionSelections,
        providerFamilyDomainUpdatedAt: settings.providerFamilyDomainUpdatedAt ?? 0,
      },
    );
  } catch (error) {
    // A CAS conflict means that the other writing party (user switching, exit) has changed the settings first; it will not overwrite it and continue with the latest settings.
    logger.warn(
      "[Root] The settings have changed when correcting the provider family. Continue with the latest settings.",
      {
        name: error instanceof Error ? error.name : "unknown",
      },
    );
    return services.settingService.get();
  }
  logger.info("[Root] Corrected provider family that is unavailable for current account", {
    loginProvider: availability.loginProvider,
    from: current,
    to: next,
  });
  return services.settingService.get();
}

async function getUsageEntitlementSnapshotOrNull(params: {
  services: IServiceAccessor;
  providerId: string;
  accountAccess?: PixCodeProviderAccountAccess | PixCodeAccountAccess;
}): Promise<UsageEntitlementSnapshot | null> {
  try {
    return await params.services.usageStatsService.getEntitlementSnapshot({
      includeSubscription: true,
      preferredProviderId: params.providerId,
      accountAccess: params.accountAccess,
      allowDisabledPreferredProvider: true,
      requirePreferredProvider: true,
      allowEnvApiKey: false,
    });
  } catch (error) {
    logger.warn("[Root] Equity snapshot failed after refreshing login", {
      providerId: params.providerId,
      error,
    });
    return null;
  }
}

async function refreshAccountProviderAccesses(params: {
  services: IServiceAccessor;
  providerIds: readonly string[];
  reason: string;
}): Promise<{
  accesses: ReadonlyMap<string, PixCodeProviderAccountAccess | PixCodeAccountAccess>;
  states: ReadonlyMap<string, AccountProviderState>;
  refreshed: boolean;
  error?: unknown;
}> {
  const providerSettingsService = params.services.providerSettingsService;

  try {
    const view = await providerSettingsService.refresh(params.reason);
    const accesses = new Map(
      params.providerIds.flatMap((providerId) => {
        const resolved = resolveAccountProviderInspectionAccess(view, providerId);
        if (!resolved) return [];
        const access = resolved.access;
        // The login/startup check is a package read-only query. Static mode will be resolved by current during execution.
        // Treat the unselected or pending Start as the current Coding query; the package itself must be explicitly queried here.
        const query: PixCodeProviderAccountAccess | PixCodeAccountAccess =
          access.mode === "start-plan" || access.mode === "individual-coding-plan"
            ? { type: "account", family: access.accountType, planKind: access.mode }
            : access;
        return [[providerId, query] as const];
      }),
    );
    return {
      refreshed: true,
      accesses,
      states: new Map(
        view.providers.flatMap((provider) =>
          provider.accountState ? [[provider.providerId, provider.accountState] as const] : [],
        ),
      ),
    };
  } catch (error) {
    logger.warn("[Root] Failed to refresh Account Provider access identity", {
      providerIds: params.providerIds,
      error,
    });
    return { refreshed: false, accesses: new Map(), states: new Map(), error };
  }
}

export async function refreshLatestModelProviderFamilySelectionAfterLogin(params: {
  provider: OAuthProviderId;
  services: IServiceAccessor;
}): Promise<ModelProviderFamilyConnectionSelection | null> {
  const availability = await params.services.oauthService.getAccountAvailability();
  const currentSettings = await correctUnusableProviderFamilyDomain(
    params.services,
    await params.services.settingService.get(),
    availability,
  );
  const domain = currentSettings.providerFamilyDomain ?? availability.families[0] ?? null;
  if (!domain) return null;
  const saved = currentSettings.providerFamilyConnectionSelections?.[domain];
  // The saved selection represents the user's intention; if the association is lost, it cannot automatically switch to another plan.
  if (saved) {
    // Exiting retains the selection of each family but clears the current family; logging in again only restores the available families and does not overwrite the original selection.
    if (!currentSettings.providerFamilyDomain && availability.families.includes(domain)) {
      await params.services.settingService.update(
        {
          providerFamilyDomain: domain,
          providerFamilyDomainUpdatedAt: Date.now(),
          providerFamilyDomainMigrated: true,
        },
        {
          providerFamilyDomain: currentSettings.providerFamilyDomain,
          providerFamilyConnectionSelections: currentSettings.providerFamilyConnectionSelections,
          providerFamilyDomainUpdatedAt: currentSettings.providerFamilyDomainUpdatedAt ?? 0,
        },
      );
    }
    return saved;
  }
  if (!availability.families.includes(domain)) return null;
  const familySpec = getModelProviderFamilySpec(domain);
  if (!familySpec) return null;
  const expectedAccountSettings = {
    providerFamilyDomain: currentSettings.providerFamilyDomain,
    providerFamilyConnectionSelections: currentSettings.providerFamilyConnectionSelections,
    // Reason: Re-election with the same identity will not change the mapping, and late operations must still be rejected according to the locked version.
    providerFamilyDomainUpdatedAt: currentSettings.providerFamilyDomainUpdatedAt ?? 0,
  };
  const codingPlanProviderId = familySpec.individualCodingPlanProviderId;
  const startPlanProviderId = familySpec.startPlanProviderId;
  const codingPlanProviderIds = [
    familySpec.individualCodingPlanProviderId,
    familySpec.startPlanProviderId,
    familySpec.teamCodingPlanProviderId,
  ];
  const { accesses, states, refreshed } = await refreshAccountProviderAccesses({
    services: params.services,
    providerIds: codingPlanProviderIds,
    reason: "oauth-login-entitlement",
  });
  if (!refreshed) return null;
  // It's also possible that a post-login refresh is still waiting for the old Team to reorganize; unknown is not a first-time connection that can be sorted and reselected.
  if (
    !currentSettings.providerFamilyConnectionSelections?.[domain] &&
    codingPlanProviderIds.every((id) => states.get(id)?.availability === "unknown")
  )
    return null;

  const [codingPlanEntitlement, startPlanEntitlement, teamProducts] = await Promise.all([
    getUsageEntitlementSnapshotOrNull({
      services: params.services,
      providerId: codingPlanProviderId,
      accountAccess: accesses.get(codingPlanProviderId),
    }),
    getUsageEntitlementSnapshotOrNull({
      services: params.services,
      providerId: startPlanProviderId,
      accountAccess: accesses.get(startPlanProviderId),
    }),
    getEnterprisePricingProductsOrEmpty(params.services, domain),
  ]);
  // The old Start connection is only retained for reading and will not be deleted or automatically replaced with a paid connection due to expiration of rights.
  const selection = resolveAutomaticModelProviderFamilyConnectionSelection({
    providerFamilyDomain: domain,
    codingPlanEntitlement,
    startPlanEntitlement,
    teamProducts,
    codingPlanAvailable: states.has(codingPlanProviderId)
      ? states.get(codingPlanProviderId)!.availability === "available"
      : undefined,
    startPlanAvailable: states.has(startPlanProviderId)
      ? states.get(startPlanProviderId)!.availability === "available"
      : undefined,
  });
  if (!selection) {
    return null;
  }

  const currentAccount = await params.services.oauthService.getAccountAvailability();
  if (
    currentAccount.userId !== availability.userId ||
    currentAccount.sessionRevision !== availability.sessionRevision
  )
    return null;
  await params.services.settingService.update(
    {
      providerFamilyDomain: domain,
      providerFamilyDomainUpdatedAt: Date.now(),
      providerFamilyDomainMigrated: true,
      providerFamilyConnectionSelections: {
        ...currentSettings.providerFamilyConnectionSelections,
        [domain]: selection,
      },
    },
    expectedAccountSettings,
  );
  return selection;
}

export async function refreshRestoredOAuthProviderFamilyAfterStartup(params: {
  activeProvider: OAuthProviderId | null;
  services: IServiceAccessor;
  refreshAppSettings?: () => Promise<void>;
}): Promise<ModelProviderFamilyConnectionSelection | null> {
  if (!params.activeProvider) return null;
  const availability = await params.services.oauthService.getAccountAvailability();
  const storedSettings = await params.services.settingService.get();
  const settings = await correctUnusableProviderFamilyDomain(
    params.services,
    storedSettings,
    availability,
  );
  // Root's setting cache is only updated when explicitly refreshed; it must be synchronized after correction, otherwise the interface will still be displayed according to the old domain.
  if (settings !== storedSettings) await params.refreshAppSettings?.();
  const domain = settings.providerFamilyDomain ?? availability.families[0] ?? null;
  if (!domain) return null;
  const saved = settings.providerFamilyConnectionSelections?.[domain];
  if (saved) {
    if (!settings.providerFamilyDomain) {
      await refreshLatestModelProviderFamilySelectionAfterLogin({
        provider: params.activeProvider,
        services: params.services,
      });
      await params.refreshAppSettings?.();
    }
    // Reason: The unavailability at startup is not a failure that occurred during this run, and the saved connection cannot be replaced for the user.
    // Refreshing the account will still be performed as usual; only the click action of the subsequent real invalidation prompt allows the selection of an alternative package.
    try {
      await params.services.providerSettingsService.refresh("oauth-restore-entitlement");
    } catch (error) {
      logger.warn("[Root] Failed to start account refresh and keep the original connection.", {
        error,
      });
    }
    return saved;
  }
  try {
    // The first initialization is only used if there is really no choice; this entry retains unknown protection and conditional writing of old connections pending migration.
    const selection = await refreshLatestModelProviderFamilySelectionAfterLogin({
      provider: params.activeProvider,
      services: params.services,
    });
    if (selection) await params.refreshAppSettings?.();
    return selection;
  } catch (error) {
    logger.warn("[Root] Failed to start initialization connection", { error });
    return null;
  }
}
