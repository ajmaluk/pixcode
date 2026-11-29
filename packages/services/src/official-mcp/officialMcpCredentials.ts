/*
 * Credential parsing and identity header construction of PixCode official Server MCP.
 *
 * This file is **logically equivalent but completely independent** to Off-Peak's offPeakRuntimeModel.ts:
 * Do not reuse its functions or modify its behavior. The reason is that the package threshold, Team support scope and voucher channel of the two are expected to evolve independently.
 * Sharing helpers makes adjustments on either side into changes that need to be evaluated for impact on both sides.
 *
 * Intentional differences from Off-Peak:
 *   1. There is no mock credential branch (the official MCP does not have a mock gateway, and the source is replaced by dependency injection for testing);
 *   2. Use the official_* classification for failure reasons and do not reuse the Off-Peak reason string.
 *
 * Credential channel: Coding Plan credentials use a dedicated authorization header + login JWT, and the API Key header is no longer sent.
 */
import {
  OFFICIAL_MCP_AUTH_HEADER_NAMES,
  pixcodeProviderAccountAccessSchema,
  type OfficialAuthConsumerKind,
  type OfficialMcpAuthFailureReason,
  type PixCodeAccountAccess,
  type PixCodeProviderAccountAccess,
  type ProviderFamilyDomain,
} from "@pixcode/shared";
import {
  isSameOAuthAccountMaterial,
  type OAuthAccountMaterial,
  type OAuthIdentityMaterial,
} from "#src/oauth/repo/oauthCredentialRepo.js";
import type { ModelSelectionView } from "@pixcode/provider";
import { createServiceLogger } from "#src/logger/serviceLogger.js";

const log = createServiceLogger("official-mcp");

/**
 * Calculate the JWT's remaining validity in seconds for logs only. **Does not participate in any control flow**, returns undefined if parsing fails.
 *
 * Reason for existence: MaaS JWT does not refresh the link, and the performance of the server after expiration is queryCodingPlan upstream 401,
 * However, the client received a copy such as "Coding Plan Required" - the real reason did not match the prompt. With this value,
 * "Mysterious 403" can be seen at a glance as "the token has expired long ago". Only remember the numbers, never the token itself.
 */
function readJwtExpiresInSeconds(token: string): number | undefined {
  const payload = token.split(".")[1];
  if (!payload) return undefined;
  try {
    const normalized = payload.replaceAll("-", "+").replaceAll("_", "/");
    const decoded: unknown = JSON.parse(Buffer.from(normalized, "base64").toString("utf8"));
    if (typeof decoded !== "object" || decoded === null) return undefined;
    const exp = (decoded as { exp?: unknown }).exp;
    if (typeof exp !== "number" || !Number.isFinite(exp)) return undefined;
    return Math.round(exp - Date.now() / 1000);
  } catch {
    return undefined;
  }
}

/** Bucket granularity (seconds) of the validity period of the credential parsing info log; there are no duplicate records in the bucket, see createCredentialResolvedLogKey. */
const CREDENTIAL_RESOLVED_LOG_BUCKET_SECONDS = 3600;

/**
 * The deduplication key of the certificate parsing success log (exported only for single test, no other consumers).
 *
 * The production log retains the JWT validity period and buckets to help distinguish between expired credentials and unavailable packages. The original text of the credentials is not recorded.
 * The resolver only merges the requests being executed and does not cache time; therefore, it can deduplicate the requests by hour to avoid deduplication every time.
 * MCP calls all generate info logs. The credentials are re-recorded when the validity period crosses buckets, enters expired, or switches package types.
 */
export function createCredentialResolvedLogKey(input: {
  providerFamily: ProviderFamilyDomain;
  planTargetType: string | null;
  maasJwtExpiresInSeconds: number | undefined;
}): string {
  const expires = input.maasJwtExpiresInSeconds;
  const expiryBucket =
    expires === undefined
      ? "unparsable"
      : expires <= 0
        ? "expired"
        : `t${Math.floor(expires / CREDENTIAL_RESOLVED_LOG_BUCKET_SECONDS)}`;
  return `${input.providerFamily}|${input.planTargetType ?? "none"}|${expiryBucket}`;
}

let lastCredentialResolvedLogKey: string | undefined;

export interface OfficialMcpCredentialResolveOptions {
  /**
   * Packages are optional (plug-in command process, technical solution 5.8): plan_required will not be returned when the selected connection does not have a valid package.
   * Only the PixCode login identity is given, and the server handles it as a free file. Incomplete login status (missing MaaS JWT, cross-family)
   * Still press unavailable to return and never reduce paid users to free.
   */
  planOptional?: boolean;
}

export interface OfficialMcpCredentialResolverDeps {
  accountRequestAuthService: {
    resolveAccessCurrent(
      access: PixCodeProviderAccountAccess,
    ): Promise<PixCodeAccountAccess | null>;
  };
  getRegistryRevision(): number | null;
  loadOAuthIdentityMaterial(): Promise<OAuthIdentityMaterial | null>;
  loadOAuthAccountMaterial(family: ProviderFamilyDomain): Promise<OAuthAccountMaterial | null>;
  modelSelectionService: {
    getView(): Promise<ModelSelectionView>;
  };
}

export type OfficialMcpPlanScope =
  | { targetType: "PERSONAL" }
  | { targetType: "TEAM"; organizationId: string; projectId: string };

export type OfficialMcpWireScope = OfficialMcpPlanScope | null;

/** Credential snapshot after successful parsing. Only survives within the host/service process and allows RPC after desensitization. */
export interface OfficialMcpCredentialSnapshot {
  jwt: string;
  /**
   * MaaS login JWT (original text of `oauth:<family>:access_token`, **without Bearer prefix**).
   * The prefix is ​​added in buildOfficialMcpAuthHeaders, consistent with the existing convention for the reset / usage channel.
   */
  codingPlanAuthorization?: string;
  providerFamily: ProviderFamilyDomain;
  /** The currently selected connected product/credit is attributed; it is null when the deformed old Team key cannot be accurately attributed. */
  planScope: OfficialMcpPlanScope | null;
  /** The scope of the identity header actually sent to Server MCP. */
  wireScope: OfficialMcpWireScope;
}

export type OfficialMcpCredentialOutcome =
  | { ok: true; snapshot: OfficialMcpCredentialSnapshot }
  | { ok: false; reason: OfficialMcpAuthFailureReason };

type SelectedPlan = {
  providerFamily: ProviderFamilyDomain;
  providerId: string;
  planScope: OfficialMcpPlanScope | null;
  wireScope: OfficialMcpWireScope;
};

type SelectedProvider = {
  providerId: string;
  access: PixCodeProviderAccountAccess;
};

function fail(reason: OfficialMcpAuthFailureReason): {
  ok: false;
  reason: OfficialMcpAuthFailureReason;
} {
  return { ok: false, reason };
}

/**
 * The currently enabled Coding Plan Provider is determined from the Registry; the dynamic plan and Team scope are then resolved by the account service.
 * Disables reading or forging the current Team scope from static Provider Config.
 */
function resolveSelectedProvider(
  registry: ModelSelectionView,
): { ok: true; provider: SelectedProvider } | { ok: false; reason: OfficialMcpAuthFailureReason } {
  const candidates = registry.providers.flatMap((provider) => {
    const parsed = pixcodeProviderAccountAccessSchema.safeParse(provider.config.access);
    return parsed.success &&
      (parsed.data.mode === "individual-coding-plan" || parsed.data.mode === "team-coding-plan")
      ? [{ providerId: provider.providerId, access: parsed.data }]
      : [];
  });
  if (candidates.length !== 1) {
    return fail("official_auth_plan_required");
  }
  return { ok: true, provider: candidates[0]! };
}

function resolveSelectedPlan(
  selectedProvider: SelectedProvider,
  access: PixCodeAccountAccess | null,
): { ok: true; plan: SelectedPlan } | { ok: false; reason: OfficialMcpAuthFailureReason } {
  if (
    !access ||
    access.family !== selectedProvider.access.accountType ||
    (selectedProvider.access.mode === "team-coding-plan"
      ? access.planKind !== "team-coding-plan"
      : access.planKind !== "individual-coding-plan")
  ) {
    return fail("official_auth_plan_required");
  }
  const { providerId } = selectedProvider;
  const providerFamily = access.family;
  if (access.planKind === "team-coding-plan") {
    const teamScope: OfficialMcpPlanScope = {
      organizationId: access.organizationId,
      projectId: access.projectId,
      targetType: "TEAM",
    };
    return {
      ok: true,
      plan: {
        providerFamily,
        providerId,
        planScope: teamScope,
        wireScope: teamScope,
      },
    };
  }
  return {
    ok: true,
    plan: {
      providerFamily,
      providerId,
      planScope: { targetType: "PERSONAL" },
      wireScope: { targetType: "PERSONAL" },
    },
  };
}

/** Non-secret selection fingerprint, used for comparison before and after analysis to prevent the two generations of credentials before and after the switch from being combined into the same request. */
function createSelectionFingerprint(registry: ModelSelectionView): string {
  return JSON.stringify({ revision: registry.revision, providers: registry.providers });
}

type OfficialMcpIdentitySnapshot = {
  activeProvider: ProviderFamilyDomain;
  userId: string;
  sessionRevision: string | null;
  jwt: string;
  registry: ModelSelectionView;
  selectionFingerprint: string;
  registryRevision: number | null;
};

async function readIdentitySnapshot(
  deps: OfficialMcpCredentialResolverDeps,
): Promise<
  | { ok: true; snapshot: OfficialMcpIdentitySnapshot }
  | { ok: false; reason: OfficialMcpAuthFailureReason }
> {
  const registryRevision = deps.getRegistryRevision();
  const registry = await deps.modelSelectionService.getView();
  const identity = await deps.loadOAuthIdentityMaterial();
  // The package Registry may have switched during identity reading; there is no longer await after synchronizing the version check.
  if (deps.getRegistryRevision() !== registryRevision) return fail("official_auth_unavailable");
  if (!identity) return fail("official_auth_unavailable");
  const activeProvider = identity.loginProvider;
  if (!activeProvider) return fail("official_auth_unavailable");
  return {
    ok: true,
    snapshot: {
      activeProvider,
      userId: identity.pixcodeUserId,
      sessionRevision: identity.sessionRevision,
      jwt: identity.pixcodeJwtToken,
      registry,
      registryRevision,
      selectionFingerprint: createSelectionFingerprint(registry),
    },
  };
}

function isSameIdentitySnapshot(
  before: OfficialMcpIdentitySnapshot,
  after: OfficialMcpIdentitySnapshot,
): boolean {
  return (
    before.activeProvider === after.activeProvider &&
    before.userId === after.userId &&
    before.sessionRevision === after.sessionRevision &&
    before.jwt === after.jwt &&
    before.registryRevision === after.registryRevision &&
    before.selectionFingerprint === after.selectionFingerprint
  );
}

function identityOnlyOutcome(identity: OfficialMcpIdentitySnapshot): OfficialMcpCredentialOutcome {
  log.debug("official mcp identity-only credentials resolved", {
    providerFamily: identity.activeProvider,
    reason: "official_auth_plan_required",
  });
  return {
    ok: true,
    snapshot: {
      jwt: identity.jwt,
      planScope: null,
      providerFamily: identity.activeProvider,
      wireScope: null,
    },
  };
}

/**
 * Resolve the official MCP credentials for the currently selected connection.
 *
 * Anti-race status: Registry, dynamic Account Access, active provider, pixcode JWT and MaaS JWT
 * All may change during parsing. The login channel does not determine the package family; the main identity and related materials must match the same
 * user ID, revision and business JWT. Compare the selection and related materials before and after analysis. If it is still unstable after two rounds, it will return to unavailable.
 */
export async function resolveOfficialMcpCredentials(
  deps: OfficialMcpCredentialResolverDeps,
  options: OfficialMcpCredentialResolveOptions = {},
): Promise<OfficialMcpCredentialOutcome> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const identity = await readIdentitySnapshot(deps);
    if (!identity.ok) {
      if (attempt === 0) continue;
      return identity;
    }
    const selectedProvider = resolveSelectedProvider(identity.snapshot.registry);
    if (!selectedProvider.ok) {
      const latestIdentity = await readIdentitySnapshot(deps);
      if (
        !latestIdentity.ok ||
        !isSameIdentitySnapshot(identity.snapshot, latestIdentity.snapshot)
      ) {
        continue;
      }
      return identityOnlyOutcome(identity.snapshot);
    }
    const accountAccess = await deps.accountRequestAuthService.resolveAccessCurrent(
      selectedProvider.provider.access,
    );
    const selected = resolveSelectedPlan(selectedProvider.provider, accountAccess);
    if (!selected.ok) {
      if (!options.planOptional || selected.reason !== "official_auth_plan_required") {
        return selected;
      }
      // Optional package: The selected Coding Plan connection currently does not have a valid package (expired, type does not match), and will be processed as only logged in identity.
      // As with "No package selected" above, first confirm that the identity has not changed during the parsing process.
      const latestIdentity = await readIdentitySnapshot(deps);
      if (
        !latestIdentity.ok ||
        !isSameIdentitySnapshot(identity.snapshot, latestIdentity.snapshot)
      ) {
        continue;
      }
      return identityOnlyOutcome(identity.snapshot);
    }

    const material = await deps.loadOAuthAccountMaterial(selected.plan.providerFamily);
    // Login channels and package families can be different; only the same associated material bound to the primary identity can be accepted.
    if (
      !material ||
      material.loginProvider !== identity.snapshot.activeProvider ||
      material.pixcodeUserId !== identity.snapshot.userId ||
      material.sessionRevision !== identity.snapshot.sessionRevision ||
      material.pixcodeJwtToken !== identity.snapshot.jwt
    )
      continue;
    const codingPlanAuthorization = material.accessToken.trim();
    if (!codingPlanAuthorization) return fail("official_auth_unavailable");
    const latestAccountAccess = await deps.accountRequestAuthService.resolveAccessCurrent(
      selectedProvider.provider.access,
    );
    const latestMaterial = await deps.loadOAuthAccountMaterial(selected.plan.providerFamily);
    // The last IO item reads the primary identity and Registry, and cannot still assemble the previous package header after changing the number.
    const latestIdentity = await readIdentitySnapshot(deps);
    if (
      !latestIdentity.ok ||
      !isSameIdentitySnapshot(identity.snapshot, latestIdentity.snapshot) ||
      JSON.stringify(accountAccess) !== JSON.stringify(latestAccountAccess) ||
      !isSameOAuthAccountMaterial(material, latestMaterial)
    )
      continue;

    // The provider entry only serves as a threshold for "this Coding Plan connection actually exists". The business key itself is no longer a credential
    // (switched to the MaaS JWT channel), so it is no longer required to have a value - otherwise the business key is being refreshed transiently
    // A call that could have been successful will be judged as "no package". The real "no package" is blocked by the above two thresholds:
    // The API Key mode is connected to the selected Start Plan, neither of which depends on the business key.
    const provider = identity.snapshot.registry.providers.find(
      (candidate) => candidate.providerId === selected.plan.providerId,
    );
    if (!provider) return fail("official_auth_plan_required");

    // info instead of debug: the production build debug is not released, and the remaining validity period of MaaS JWT is a key clue for troubleshooting
    // (See the description of createCredentialResolvedLogKey). Only the remaining seconds are recorded, never the token itself.
    // Deduplication keys are recorded across buckets to avoid the log volume being of the same order of magnitude as the number of official MCP requests.
    const maasJwtExpiresInSeconds = readJwtExpiresInSeconds(codingPlanAuthorization);
    const logKey = createCredentialResolvedLogKey({
      providerFamily: selected.plan.providerFamily,
      planTargetType: selected.plan.planScope?.targetType ?? null,
      maasJwtExpiresInSeconds,
    });
    if (logKey !== lastCredentialResolvedLogKey) {
      lastCredentialResolvedLogKey = logKey;
      log.info("official mcp credentials resolved", {
        maasJwtExpiresInSeconds,
        providerFamily: selected.plan.providerFamily,
        planTargetType: selected.plan.planScope?.targetType ?? null,
        wireTargetType: selected.plan.wireScope?.targetType ?? null,
      });
    }

    return {
      ok: true,
      snapshot: {
        codingPlanAuthorization,
        jwt: identity.snapshot.jwt,
        planScope: selected.plan.planScope,
        providerFamily: selected.plan.providerFamily,
        wireScope: selected.plan.wireScope,
      },
    };
  }

  return fail("official_auth_unavailable");
}

/**
 * The identity header of this request is constructed from the credential snapshot.
 * Team identity pairwise atomicity: organization/project neither will be sent if either is missing.
 */
export function buildOfficialMcpAuthHeaders(
  snapshot: OfficialMcpCredentialSnapshot,
): Record<string, string> {
  const headers: Record<string, string> = {
    [OFFICIAL_MCP_AUTH_HEADER_NAMES.authorization]: `Bearer ${snapshot.jwt}`,
  };
  if (snapshot.codingPlanAuthorization) {
    // The server will CutPrefix("Bearer"), and bare tokens will also be accepted; here the Bearer form is sent according to the MCP interface document.
    headers[OFFICIAL_MCP_AUTH_HEADER_NAMES.codingPlanAuthorization] =
      `Bearer ${snapshot.codingPlanAuthorization}`;
  }
  const scope = snapshot.wireScope;
  if (scope) {
    headers[OFFICIAL_MCP_AUTH_HEADER_NAMES.targetType] = scope.targetType;
    if (scope.targetType === "TEAM") {
      headers[OFFICIAL_MCP_AUTH_HEADER_NAMES.organization] = scope.organizationId;
      headers[OFFICIAL_MCP_AUTH_HEADER_NAMES.project] = scope.projectId;
    }
  }
  return headers;
}

/** Host handler transparently transmits request context; does not participate in credential selection. */
export interface OfficialMcpAuthHeadersRequestContext {
  consumer: OfficialAuthConsumerKind;
  mcpKey: string;
  pluginId: string;
  targetOrigin: string;
  workspace: { workspaceIdentity?: string; workspaceKey: string; workspacePath: string };
}

export type OfficialMcpAuthHeadersOutcome =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; reason: OfficialMcpAuthFailureReason };

/**
 * Identity header parsing entry, with in-flight deduplication.
 *
 * Only merge **concurrent** requests: the same Promise is reused by those who have parsed it in flight; discarded immediately after settling.
 * The next request will be fully parsed again. No time dimension caching is done, so there is no "reading old credentials that have been replaced" window.
 * The scope is host global - the certificate is a global state, and bucketing by plugin/mcpKey/workspace will only weaken deduplication and not increase isolation.
 */
export function createOfficialMcpAuthHeadersResolver(deps: OfficialMcpCredentialResolverDeps): {
  resolveHeaders(
    request?: OfficialMcpAuthHeadersRequestContext,
  ): Promise<OfficialMcpAuthHeadersOutcome>;
} {
  // The parsing results of the two consumers are different (package optional or not), and the requests on the fly are merged separately according to the mode.
  const pending = new Map<
    "plan-required" | "plan-optional",
    Promise<OfficialMcpAuthHeadersOutcome>
  >();

  return {
    // request is only used to select the parsing mode (the host handler has completed trust verification before this, see pixcodeAgentService);
    // Credentials are host global state, not bucketed by plugin/mcpKey/workspace - bucketing will only weaken in-flight
    // Remove weight without adding isolation.
    resolveHeaders(request?: OfficialMcpAuthHeadersRequestContext) {
      const mode = request?.consumer === "plugin-command" ? "plan-optional" : "plan-required";
      const existing = pending.get(mode);
      if (existing) return existing;
      const inFlight = (async (): Promise<OfficialMcpAuthHeadersOutcome> => {
        const outcome = await resolveOfficialMcpCredentials(deps, {
          planOptional: mode === "plan-optional",
        });
        if (!outcome.ok) return { ok: false, reason: outcome.reason };
        return { ok: true, headers: buildOfficialMcpAuthHeaders(outcome.snapshot) };
      })();
      pending.set(mode, inFlight);
      // Use double-handler then instead of finally: finally will derive a promise that is also rejected.
      // The caller only awaits inFlight, and the derived promise will become an unhandled rejection if no one handles it.
      // The slot must also be cleared when parsing an error, otherwise subsequent requests will permanently reuse the failed Promise.
      const clear = (): void => {
        if (pending.get(mode) === inFlight) pending.delete(mode);
      };
      inFlight.then(clear, clear);
      return inFlight;
    },
  };
}
