import {
  isSameOAuthAccountMaterial,
  type OAuthAccountMaterial,
  type OAuthStartPlanMaterial,
} from "#src/oauth/repo/oauthCredentialRepo.js";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type {
  AccountProviderUnavailableReason,
  AccountProviderConnectionResolver,
  AccountProviderConnectionResult,
  ProviderConfigSnapshot,
  ProviderSource,
} from "@pixcode/provider";
import { AccountProviderService, createAccountProviderConfigResolver } from "@pixcode/provider";
import {
  resolveStartPlanFamilyFromOAuthProvider,
  type ApiClient,
  type ProviderFamilyConnectionSelectionSettings,
  type ProviderFamilyDomain,
  type PixCodeAccountAccess,
  type PixCodeProviderAccountAccess,
} from "@pixcode/shared";
import type {
  CodingPlanAvailabilityProvider,
  CodingPlanAvailabilityResult,
  CodingPlanUnavailableReason,
} from "#src/model-provider/codingPlanProviderAvailability.js";
import { validateFamilyAccountProviders } from "#src/model-provider/codingPlanProviderAvailability.js";
import { MODEL_PROVIDER_FAMILY_SPECS } from "@pixcode/shared";

export interface AccountProviderConnectionSettings {
  readonly providerFamilyDomain: ProviderFamilyDomain | null;
  readonly selections: ProviderFamilyConnectionSelectionSettings;
  /** Host old connection import cannot yet determine identity; only runtime facts, no configuration or protocols are written. */
  readonly unresolvedFamilies?: readonly ProviderFamilyDomain[];
}

export interface AccountProviderFamilyAvailabilityInput {
  readonly family: ProviderFamilyDomain;
  readonly providers: readonly CodingPlanAvailabilityProvider[];
  readonly selections: ProviderFamilyConnectionSelectionSettings;
}

export type AccountProviderFamilyAvailabilityResolver = (
  input: AccountProviderFamilyAvailabilityInput,
) => Promise<Partial<Record<string, CodingPlanAvailabilityResult>>>;

export interface AccountProviderConnectionResolverOptions {
  readonly loadSessionRevision: () => Promise<string | null>;
  readonly readSettings: () => Promise<AccountProviderConnectionSettings>;
  readonly loadCodingPlanApiKey: (
    providerId: string,
    family: ProviderFamilyDomain,
    accountIdentity: string,
    forceRefresh: boolean,
  ) => Promise<string | null>;
  readonly loadAccountIdentity: (family: ProviderFamilyDomain) => Promise<string | null>;
  /** Start status is separate from paid packages: Domestic unlinked accounts only have Start materials. */
  readonly loadStartPlanMaterial: (
    family: ProviderFamilyDomain,
  ) => Promise<OAuthStartPlanMaterial | null>;
  readonly resolveFamilyAvailability: AccountProviderFamilyAvailabilityResolver;
}

export interface CodingPlanFamilyAvailabilityResolverOptions {
  readonly apiClient: ApiClient;
  readonly loadOAuthAccountMaterial: (
    family: ProviderFamilyDomain,
  ) => Promise<OAuthAccountMaterial | null>;
  readonly loadStartPlanMaterial: (
    family: ProviderFamilyDomain,
  ) => Promise<OAuthStartPlanMaterial | null>;
  readonly credentialService?: {
    load(key: string): Promise<string | null>;
  };
}

export interface AccountProviderConfigSourceOptions extends AccountProviderConnectionResolverOptions {
  readonly configSource: ProviderSource<ProviderConfigSnapshot>;
}

/**
 * Both off-peak and highspeed are not independent packages, but are derived from the "Connected Personal/Team Coding Plan"
 * Execution entry: The request period authentication comes from the ticket and the accelerator card JWT respectively, and there is no verifiable package key.
 * Therefore, they neither enter Coding Plan availability verification nor direct comparison mode according to selection.kind.
 */
function isCodingPlanDerivedMode(mode: string | undefined): mode is "off-peak" | "highspeed" {
  return mode === "off-peak" || mode === "highspeed";
}

/** Whether Start belongs to the current account access context. ProviderFamilyDomain is still pressed when the family has been initialized. */
function isStartPlanFamilyCurrent(
  providerFamilyDomain: ProviderFamilyDomain | null,
  family: ProviderFamilyDomain,
  material: OAuthStartPlanMaterial | null,
): boolean {
  if (!material?.accountIdentity.trim()) return false;
  return (
    (providerFamilyDomain ?? resolveStartPlanFamilyFromOAuthProvider(material.loginProvider)) ===
    family
  );
}

/**
 * Unify the existing account domain, connection mode and package rights into a domain layer Connection Result.
 *
 * The adapter does not save credentials. The physical source of the Personal Coding Plan Key is determined by the injection end;
 * Dynamic credentials for Start/Team continue to be read on request by existing availability dependencies.
 */
export function createAccountProviderConnectionResolver(
  options: AccountProviderConnectionResolverOptions,
): AccountProviderConnectionResolver {
  let previousScopes = new Map<string, string>();
  return async ({ configuredProviders, reasons = [] }) => {
    const sessionRevision = await options.loadSessionRevision();
    const settings = structuredClone(await options.readSettings());
    const forceCredentialRefresh = reasons.some(isCredentialRefreshReason);
    const accountIdentityByFamily = new Map<ProviderFamilyDomain, Promise<string | null>>();
    const loadAccountIdentity = (family: ProviderFamilyDomain) => {
      const existing = accountIdentityByFamily.get(family);
      if (existing) return existing;
      const pending = options.loadAccountIdentity(family).then((identity) => {
        const normalized = identity?.trim() ?? "";
        return normalized || null;
      });
      accountIdentityByFamily.set(family, pending);
      return pending;
    };
    const startPlanMaterialByFamily = new Map<
      ProviderFamilyDomain,
      Promise<OAuthStartPlanMaterial | null>
    >();
    const loadStartPlanMaterial = (family: ProviderFamilyDomain) => {
      const existing = startPlanMaterialByFamily.get(family);
      if (existing) return existing;
      const pending = options.loadStartPlanMaterial(family);
      startPlanMaterialByFamily.set(family, pending);
      return pending;
    };
    const availabilityByProviderId = new Map<string, CodingPlanAvailabilityResult>();

    for (const { id: family } of MODEL_PROVIDER_FAMILY_SPECS) {
      const configured = configuredProviders
        .entries()
        .flatMap(([providerId, config]) =>
          config.access?.type === "account" &&
          config.access.accountType === family &&
          config.access.mode &&
          !isCodingPlanDerivedMode(config.access.mode)
            ? [{ providerId, config, planKind: config.access.mode }]
            : [],
        );
      if (configured.length === 0) continue;

      // Old team identity completion only limits paid access, and Start only relies on the current login account.
      const queryable = configured.filter(({ providerId, planKind }) => {
        if (settings.unresolvedFamilies?.includes(family) && planKind !== "start-plan") {
          availabilityByProviderId.set(providerId, { kind: "unknown" });
          return false;
        }
        return true;
      });
      if (queryable.length === 0) continue;

      const accountIdentity = await loadAccountIdentity(family);
      const startPlanIdentity =
        (await loadStartPlanMaterial(family))?.accountIdentity.trim() || null;
      // Start only looks at your own material; paid packages still require direct access or related materials.
      const identityOf = (planKind: string) =>
        planKind === "start-plan" ? startPlanIdentity : accountIdentity;
      const connected = queryable.filter(({ planKind }) => identityOf(planKind));
      for (const { providerId, planKind } of queryable) {
        if (identityOf(planKind)) continue;
        availabilityByProviderId.set(providerId, {
          kind: "unavailable",
          reason: "coding_plan_not_connected",
        });
      }
      if (connected.length === 0) continue;

      const availabilityProviders = await Promise.all(
        connected.map(async ({ providerId, planKind }) => ({
          providerId,
          family,
          planKind,
          apiKey:
            planKind !== "team-coding-plan" && accountIdentity
              ? await options
                  .loadCodingPlanApiKey(providerId, family, accountIdentity, forceCredentialRefresh)
                  .catch(() => null)
              : null,
        })),
      );
      const resolved = await options.resolveFamilyAvailability({
        family,
        providers: availabilityProviders,
        selections: settings.selections,
      });
      for (const { providerId } of connected) {
        availabilityByProviderId.set(providerId, resolved[providerId] ?? { kind: "unknown" });
      }
    }

    const connections: AccountProviderConnectionResult[] = [];
    const scopes = new Map<string, string>();
    for (const [providerId, config] of configuredProviders.entries()) {
      const access = config.access;
      if (access?.type !== "account") continue;
      if (!access.accountType || !access.mode) {
        connections.push({ providerId, status: "unavailable" });
        continue;
      }
      const selection = settings.selections[access.accountType];
      const startPlanMaterial =
        access.mode === "start-plan" ? await loadStartPlanMaterial(access.accountType) : null;
      // Start's scope and connection key use the Start identity, and two new accounts cannot share the scope.
      const identity =
        access.mode === "start-plan"
          ? (startPlanMaterial?.accountIdentity ?? null)
          : await loadAccountIdentity(access.accountType);
      // last-known-good is only true for the same account and the same Team identity. If the network fails after switching the account, the old rights cannot be restored.
      const scope = JSON.stringify([
        identity,
        // The derived entry follows the current package; its last-known-good scope must also contain the full Team identity.
        // Otherwise, the parent body will fail-closed after cutting Team, but the derived entry may continue to use the old Team rights.
        (access.mode === "team-coding-plan" || isCodingPlanDerivedMode(access.mode)) &&
        selection?.kind === "team-coding-plan"
          ? [selection.organizationId, selection.projectId, selection.productId]
          : null,
      ]);
      scopes.set(providerId, scope);
      const resetPrevious =
        previousScopes.has(providerId) && previousScopes.get(providerId) !== scope;
      if (isCodingPlanDerivedMode(access.mode)) {
        const selectedPlanKind = selection?.kind;
        const entitlementSource =
          settings.providerFamilyDomain === access.accountType &&
          (selectedPlanKind === "individual-coding-plan" || selectedPlanKind === "team-coding-plan")
            ? configuredProviders
                .entries()
                .find(
                  ([, candidate]) =>
                    candidate.access?.type === "account" &&
                    candidate.access.accountType === access.accountType &&
                    candidate.access.mode === selectedPlanKind,
                )
            : undefined;
        const sourceProviderId = entitlementSource?.[0];
        const availability = sourceProviderId
          ? (availabilityByProviderId.get(sourceProviderId) ?? { kind: "unknown" as const })
          : undefined;
        connections.push({
          providerId,
          status: availability?.kind ?? "unavailable",
          ...(sourceProviderId ? { entitlementSourceProviderId: sourceProviderId } : {}),
          ...(resetPrevious ? { resetPrevious: true } : {}),
        });
        continue;
      }
      const availability = availabilityByProviderId.get(providerId) ?? {
        kind: "unknown" as const,
      };
      connections.push({
        providerId,
        status: availability.kind,
        // The reason must be published with the connection results. When the UI cannot get the reason, it can only display "Logged in but no package"
        // Also displayed as "Not Connected".
        ...(availability.kind === "unavailable"
          ? {
              unavailableReason: resolveAccountUnavailableReason(availability.reason),
            }
          : {}),
        // Start follows the login identity, and the paid package follows the connection selection; both can be current at the same time without changing the rights or configuration.
        current:
          access.mode === "start-plan"
            ? isStartPlanFamilyCurrent(
                settings.providerFamilyDomain,
                access.accountType,
                startPlanMaterial,
              )
            : settings.providerFamilyDomain === access.accountType &&
              selection?.kind === access.mode,
        // Two Teams share a Provider ID, and observers must compare by full identity in the same snapshot.
        // Do not mistake manually changing packages/accounts as the original package has expired. It only goes into Account State, not Config.
        connectionKey: createHash("sha256")
          .update(
            JSON.stringify([
              identity,
              access.accountType,
              access.mode === "start-plan" ? { kind: "start-plan" } : (selection ?? null),
            ]),
          )
          .digest("hex"),
        ...("models" in availability ? { models: availability.models } : {}),
        ...("effectiveAt" in availability ? { effectiveAt: availability.effectiveAt } : {}),
        ...(resetPrevious ? { resetPrevious: true } : {}),
      });
    }
    // Rights query may span all accounts/packages, and old settings and new identities will be combined into publishable results.
    // Check the scope of this round before publishing; if it fails, you cannot advance the previousScopes, otherwise the scope of the current round will be
    // Unpublished accounts were mistaken for last-known-good. Retries continue to be driven by existing refresh events.
    const identitiesUnchanged = await Promise.all(
      [...accountIdentityByFamily].map(
        async ([family, captured]) =>
          (await captured) === ((await options.loadAccountIdentity(family))?.trim() || null),
      ),
    );
    const startPlanMaterialsUnchanged = await Promise.all(
      [...startPlanMaterialByFamily].map(async ([family, captured]) =>
        isSameOAuthAccountMaterial(await captured, await options.loadStartPlanMaterial(family)),
      ),
    );
    const latestSettings = await options.readSettings();
    const latestSessionRevision = await options.loadSessionRevision();
    if (
      sessionRevision !== latestSessionRevision ||
      identitiesUnchanged.some((unchanged) => !unchanged) ||
      startPlanMaterialsUnchanged.some((unchanged) => !unchanged) ||
      !isDeepStrictEqual(settings, latestSettings)
    ) {
      throw new Error(
        "The connection or identity changed during the account query; discarding the stale result",
      );
    }
    previousScopes = scopes;
    return Object.freeze(connections);
  };
}

function isCredentialRefreshReason(reason: string): boolean {
  // ProviderSettingsFacade will add the settings: prefix to the login refresh reason; missing matches will be
  // Log in again with the same account and continue to reuse the expired Key. Exact matching according to the last segment of the reason, normal refresh still reuses the cache.
  return (
    reason.includes("oauth-callback") || reason.split(":").at(-1) === "oauth-login-entitlement"
  );
}

/**
 * Project Coding Plan availability reasons to account domain reasons.
 * Account State is a common fact across families and does not directly follow the internal enumeration of Coding Plan;
 * The UI only relies on the stable semantics here and does not understand the package query implementation.
 */
function resolveAccountUnavailableReason(
  reason: CodingPlanUnavailableReason,
): AccountProviderUnavailableReason {
  switch (reason) {
    case "coding_plan_not_authenticated":
      return "not-authenticated";
    case "coding_plan_not_connected":
      return "not-connected";
    case "coding_plan_auth_failed":
      return "credential-failed";
    case "coding_plan_not_entitled":
      return "not-entitled";
  }
}

/** Assemble Config, account connection analysis and third-layer Account Provider Config Source. */
export function createAccountProviderConfigSource(
  options: AccountProviderConfigSourceOptions,
): AccountProviderService {
  return new AccountProviderService({
    configSource: options.configSource,
    resolve: createAccountProviderConfigResolver(createAccountProviderConnectionResolver(options)),
  });
}

/** Implement production Family Availability Port with currently stable Plan query. */
export function createCodingPlanFamilyAvailabilityResolver(
  options: CodingPlanFamilyAvailabilityResolverOptions,
): AccountProviderFamilyAvailabilityResolver {
  return async ({ family, providers, selections }) => {
    const accountMaterial = await options.loadOAuthAccountMaterial(family);
    const startPlanMaterial = await options.loadStartPlanMaterial(family);
    const context = {
      apiClient: options.apiClient,
      credentialService: options.credentialService,
      accountMaterial,
      startPlanMaterial,
      providerFamilyConnectionSelections: selections,
    };
    const result = await validateFamilyAccountProviders({ family, providers, context });
    if (
      !isSameOAuthAccountMaterial(
        accountMaterial,
        await options.loadOAuthAccountMaterial(family),
      ) ||
      !isSameOAuthAccountMaterial(startPlanMaterial, await options.loadStartPlanMaterial(family))
    )
      throw new Error("project_token_scope_invalidated");
    return result;
  };
}

/**
 * Project the static Access constraints of the Active Model to the current account connection.
 *
 * Team scope and account version cannot be frozen into the Model: the old Model will be invalidated by mistake after the account is switched.
 * The current selection is re-read on each request; dynamic access facts are returned only if family is compatible with mode.
 */
export async function resolveCurrentAccountAccess(input: {
  readonly access: PixCodeProviderAccountAccess;
  readonly readSettings: () => Promise<AccountProviderConnectionSettings>;
  readonly loadAccountIdentity: (family: ProviderFamilyDomain) => Promise<string | null>;
  readonly loadStartPlanMaterial: (
    family: ProviderFamilyDomain,
  ) => Promise<OAuthStartPlanMaterial | null>;
}): Promise<PixCodeAccountAccess | null> {
  const settings = await input.readSettings();
  const { accountType, mode } = input.access;
  if (mode === "start-plan") {
    // With the same determination as Account State's current, model call and limit query will not diverge from the settings page.
    if (
      !isStartPlanFamilyCurrent(
        settings.providerFamilyDomain,
        accountType,
        await input.loadStartPlanMaterial(accountType),
      )
    )
      return null;
    return { type: "account", family: accountType, planKind: "start-plan" };
  }
  if (settings.providerFamilyDomain !== accountType) return null;
  const selection = settings.selections[accountType];
  if (!selection) return null;
  if (isCodingPlanDerivedMode(mode)) {
    if (selection.kind !== "individual-coding-plan" && selection.kind !== "team-coding-plan") {
      return null;
    }
  } else if (selection.kind !== mode) {
    return null;
  }
  if (!(await input.loadAccountIdentity(accountType))?.trim()) return null;
  if (selection.kind === "team-coding-plan") {
    return {
      type: "account",
      family: accountType,
      planKind: selection.kind,
      productId: selection.productId,
      organizationId: selection.organizationId,
      projectId: selection.projectId,
    };
  }
  return {
    type: "account",
    family: accountType,
    planKind: selection.kind,
  };
}
