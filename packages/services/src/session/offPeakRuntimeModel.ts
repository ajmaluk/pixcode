/* eslint-disable max-lines -- Off-Peak credential parsing, support matrix and Request Auth share the same set of contracts. Splitting them will make the dual credential/Team identity boundary more difficult to track. */
/* When dispatched by the Host, the request-by-request authentication material is constructed based on the current ticket; Provider/Model static facts are provided by Built-in Config. */
import {
  OFFICIAL_MCP_AUTH_HEADER_NAMES,
  resolveOffPeakProviderId,
  buildRuntimePixCodeApiUrl,
  type OffPeakCodingPlanKind,
  type OffPeakCodingPlanSupport,
  type OffPeakCodingPlanUnsupportedReason,
  type PixCodeAccountAccess,
  type ProviderFamilyDomain,
} from "@pixcode/shared";
import { isOffPeakMockEnabled, startOffPeakMockGateway } from "./offPeakMockGateway.js";
import type { ServiceLogger } from "../logger/serviceLogger.js";
import { AccountRequestCredentialUnavailableError } from "../model-provider/accountProviderRequestAuthService.js";
import type { IAccountRequestAuthService } from "../model-provider/accountRequestAuthService.js";
import {
  isSameOAuthAccountMaterial,
  type OAuthAccountMaterial,
} from "#src/oauth/repo/oauthCredentialRepo.js";

/** Only used for deterministic configuration errors; the host data type output is permanent, and reliance on error text shunting is prohibited. */
export class OffPeakPermanentDispatchError extends Error {
  readonly failureKind = "permanent" as const;

  constructor(message: string) {
    super(message);
    this.name = "OffPeakPermanentDispatchError";
  }
}

/** Typed error when dual credential parsing fails (the UI can prompt to log in/configure the coding plan accordingly). */
export class OffPeakCredentialsUnavailableError extends OffPeakPermanentDispatchError {
  constructor(readonly missing: "jwt" | "codingPlanApiKey") {
    super(
      missing === "jwt"
        ? "off-peak requires pixcode login (jwt missing)"
        : "off-peak requires a coding plan provider api key",
    );
    this.name = "OffPeakCredentialsUnavailableError";
  }
}

/** The current provider family / selected connection is not part of the Off-Peak support matrix. */
export class OffPeakCodingPlanUnavailableError extends OffPeakPermanentDispatchError {
  constructor(readonly reason: OffPeakCodingPlanUnsupportedReason) {
    super(`off-peak selected coding plan unavailable: ${reason}`);
    this.name = "OffPeakCodingPlanUnavailableError";
  }
}

/** Type error in stopping empty consumption tickets when user resident model or idle plan model is missing. */
export class OffPeakModelUnavailableError extends OffPeakPermanentDispatchError {
  constructor(readonly scope: "idlePlan" | "workspaceUser") {
    super(
      scope === "idlePlan"
        ? "off-peak dispatch has no usable model (Built-in Provider models empty)"
        : "off-peak dispatch has no usable user workspace model",
    );
    this.name = "OffPeakModelUnavailableError";
  }
}

export interface OffPeakCredentialSnapshot {
  jwt: string;
  codingPlanApiKey: string;
  /** Business JWT for the same main session, only for internal callers using dual JWT contracts. */
  codingPlanAuthorization: string;
  accountScope?: string;
  pixcodeUserId?: string;
  kind: OffPeakCodingPlanKind;
  providerFamily: ProviderFamilyDomain;
  providerId: string;
  /** Team organization/project identity; only allowed to enter the request header if both exist at the same time. */
  organizationId?: string;
  projectId?: string;
  /** Only the in-process mock agent can actually select the Coding Plan upstream; it will not go through RPC or persistence. */
  providerBaseURL?: string;
}

interface OffPeakCredentialResolverDeps {
  loadOAuthAccountMaterial(family: ProviderFamilyDomain): Promise<OAuthAccountMaterial | null>;
  getRegistryRevision(): number | null;
  accountRequestAuthService: IAccountRequestAuthService;
  resolveAccountProvider(): Promise<{
    readonly providerId: string;
    readonly access: PixCodeAccountAccess;
    readonly baseURL?: string;
  } | null>;
  env?: NodeJS.ProcessEnv;
}

type SelectedOffPeakCodingPlan = Pick<
  OffPeakCredentialSnapshot,
  "kind" | "providerFamily" | "providerId" | "organizationId" | "projectId"
>;

function resolveSelectedOffPeakCodingPlan(
  provider: Awaited<ReturnType<OffPeakCredentialResolverDeps["resolveAccountProvider"]>>,
): SelectedOffPeakCodingPlan {
  if (!provider) {
    throw new OffPeakCodingPlanUnavailableError("connection_unavailable");
  }
  const { access, providerId } = provider;
  if (access.planKind === "start-plan") {
    throw new OffPeakCodingPlanUnavailableError("start_plan_not_supported");
  }
  if (access.planKind === "individual-coding-plan") {
    return {
      kind: "personal",
      providerFamily: access.family,
      providerId,
    };
  }
  if (access.planKind !== "team-coding-plan") {
    throw new OffPeakCodingPlanUnavailableError("connection_unavailable");
  }
  return {
    kind: "team",
    providerFamily: access.family,
    providerId,
    organizationId: access.organizationId,
    projectId: access.projectId,
  };
}

function createOffPeakSelectionFingerprint(
  provider: Awaited<ReturnType<OffPeakCredentialResolverDeps["resolveAccountProvider"]>>,
): string {
  return JSON.stringify(provider ?? null);
}

/**
 * Parse the Off-Peak dual credentials of the current selected connection.
 *
 * The distribution credentials must be consistent with the Coding Plan selected in the UI to avoid misuse of personal keys by Team tasks.
 * Use the family + selectedKey of settings as the only selection source, and then use the authentication source injected by the execution entry
 * Parse dynamic credentials.
 * Team key continues to reuse the org/project resolver of Account Request Auth, and will never fall back to the personal key when it fails.
 */
export async function resolveOffPeakCredentials(
  deps: OffPeakCredentialResolverDeps,
  options: { allowMockCredentials?: boolean } = {},
): Promise<OffPeakCredentialSnapshot> {
  const env = deps.env ?? process.env;
  if (options.allowMockCredentials !== false && env["PIXCODE_OFFPEAK_MOCK"] === "1") {
    if (env["PIXCODE_OFFPEAK_MOCK_NO_PLAN"] === "1") {
      throw new OffPeakCodingPlanUnavailableError("connection_unavailable");
    }
    // The mock gateway does not verify credentials; use deterministic metadata so that the UI and ticket/runtime still share the same support shape.
    return {
      jwt: "offpeak-mock-jwt",
      codingPlanApiKey: "offpeak-mock-key",
      codingPlanAuthorization: "offpeak-mock-business-jwt",
      kind: "personal",
      providerFamily: "mock",
      providerId: "offpeak-mock-provider",
    };
  }

  // settings may be switched during account provider resolution. If the fingerprints before and after are inconsistent, read it again and splicing the two generations of credentials is prohibited.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const registryRevision = deps.getRegistryRevision();
    const provider = await deps.resolveAccountProvider();
    const selection = resolveSelectedOffPeakCodingPlan(provider);
    // Login channels are not equal to package families; associated materials must be provided in one go by the main session owner.
    const account = await deps.loadOAuthAccountMaterial(selection.providerFamily);
    if (!account) throw new OffPeakCodingPlanUnavailableError("connection_unavailable");
    const jwt = account.pixcodeJwtToken?.trim();
    if (!jwt || !account.accessToken.trim()) {
      throw new OffPeakCredentialsUnavailableError("jwt");
    }

    if (
      !provider ||
      provider.access.family !== selection.providerFamily ||
      (selection.kind === "team"
        ? provider.access.planKind !== "team-coding-plan"
        : provider.access.planKind !== "individual-coding-plan")
    ) {
      throw new OffPeakCodingPlanUnavailableError("connection_unavailable");
    }
    let codingPlanApiKey = "";
    let accountScope: string | undefined;
    try {
      const auth = await deps.accountRequestAuthService.resolveCurrent({
        providerId: selection.providerId,
        modelId: resolveOffPeakProviderId(selection.providerFamily),
        accountAccess: provider.access,
        reason: "off-peak",
      });
      codingPlanApiKey = auth.apiKey?.trim() ?? "";
      accountScope = auth.accountScope;
    } catch (error) {
      if (error instanceof AccountRequestCredentialUnavailableError) {
        throw new OffPeakCredentialsUnavailableError("codingPlanApiKey");
      }
      throw error;
    }
    if (!codingPlanApiKey) {
      throw new OffPeakCredentialsUnavailableError("codingPlanApiKey");
    }
    const latestProvider = await deps.resolveAccountProvider();
    const latestAccount = await deps.loadOAuthAccountMaterial(selection.providerFamily);
    // PAT issuance and current connection resolution are both asynchronous steps; a final synchronous version check prevents registry switching while waiting.
    if (
      createOffPeakSelectionFingerprint(provider) !==
        createOffPeakSelectionFingerprint(latestProvider) ||
      !isSameOAuthAccountMaterial(account, latestAccount) ||
      deps.getRegistryRevision() !== registryRevision
    )
      continue;
    return {
      ...selection,
      jwt,
      codingPlanApiKey,
      codingPlanAuthorization: account.accessToken.trim(),
      pixcodeUserId: account.pixcodeUserId,
      ...(accountScope ? { accountScope } : {}),
      ...(provider.baseURL ? { providerBaseURL: provider.baseURL } : {}),
    };
  }

  throw new OffPeakCodingPlanUnavailableError("selection_changed");
}

/**
 * Team's organization/project must come from the same selected connection resolution as the authentication credentials.
 *
 * In the past, Off-Peak only transmitted JWT and Coding Plan key, and the server did not have access key.
 * Unable to check Team Plan's organization/project. The old version connection key may only have projectId,
 * At this time, it is forbidden to send half a set of identity headers to prevent the server from organizing the ownership verification by mistake.
 */
export function buildOffPeakPlanIdentityHeaders(
  credentials: OffPeakCredentialSnapshot,
): Record<string, string> {
  if (credentials.kind !== "team") {
    return {};
  }
  const organizationId = credentials.organizationId?.trim() ?? "";
  const projectId = credentials.projectId?.trim() ?? "";
  if (!organizationId || !projectId) {
    return {};
  }
  return {
    [OFFICIAL_MCP_AUTH_HEADER_NAMES.organization]: organizationId,
    [OFFICIAL_MCP_AUTH_HEADER_NAMES.project]: projectId,
  };
}

/**
 * Construct a dynamic authentication material that is executed at leisure. Static fact grounds such as endpoints, model capabilities, and reasoning
 * Built-in Provider / Model Config is provided and is prohibited from being distributed with a single distribution.
 */
export function buildOffPeakRequestAuth(params: {
  credentials: OffPeakCredentialSnapshot;
  ticketId: string;
}): { apiKey: string; headers: Record<string, string>; accountScope?: string } {
  return {
    // Anthropic-compatible clients will send x-api-key; servers still use Authorization and Plan Key to decide.
    apiKey: params.credentials.jwt,
    ...(params.credentials.accountScope ? { accountScope: params.credentials.accountScope } : {}),
    headers: {
      Authorization: `Bearer ${params.credentials.jwt}`,
      "X-Coding-Plan-Api-Key": params.credentials.codingPlanApiKey,
      "X-Off-Peak-Ticket-ID": params.ticketId,
      ...buildOffPeakPlanIdentityHeaders(params.credentials),
    },
  };
}

/** Renderer-visible desensitization supports snapshots; the original text of the certificate always remains in the host/service memory. */
export async function resolveOffPeakCodingPlanSupport(
  deps: OffPeakCredentialResolverDeps,
): Promise<OffPeakCodingPlanSupport> {
  try {
    const snapshot = await resolveOffPeakCredentials(deps);
    return {
      supported: true,
      kind: snapshot.kind,
      providerFamily: snapshot.providerFamily,
      providerId: snapshot.providerId,
    };
  } catch (error) {
    if (error instanceof OffPeakCodingPlanUnavailableError) {
      return { supported: false, reason: error.reason };
    }
    if (error instanceof OffPeakCredentialsUnavailableError) {
      return {
        supported: false,
        reason: error.missing === "jwt" ? "jwt_missing" : "connection_unavailable",
      };
    }
    throw error;
  }
}

/**
 * Upstream parsing of the mock gateway: proxy the admitted messages to the anthropic of the user's coding plan
 * Compatible endpoints (real model, user's own key, development/demo only).
 */
export async function resolveOffPeakMockUpstream(deps: {
  loadOAuthAccountMaterial: OffPeakCredentialResolverDeps["loadOAuthAccountMaterial"];
  getRegistryRevision: OffPeakCredentialResolverDeps["getRegistryRevision"];
  accountRequestAuthService: OffPeakCredentialResolverDeps["accountRequestAuthService"];
  resolveAccountProvider: OffPeakCredentialResolverDeps["resolveAccountProvider"];
  env?: NodeJS.ProcessEnv;
}): Promise<{ url: string; headers: Record<string, string> }> {
  const credentials = await resolveOffPeakCredentials(deps, {
    // The mock's own placeholder cannot be used to proxy the upstream; here it is forced to parse the real selected connection.
    allowMockCredentials: false,
  });
  if (!credentials.providerBaseURL) {
    throw new Error("off-peak mock upstream requires a selected coding plan provider endpoint");
  }
  return {
    url: `${credentials.providerBaseURL.replace(/\/$/, "")}/v1/messages`,
    headers: {
      "x-api-key": credentials.codingPlanApiKey,
      authorization: `Bearer ${credentials.codingPlanApiKey}`,
    },
  };
}

/**
 * origin parser (memoized): mock mode lazily starts the in-process gateway (fixed port, multiple instances via EADDRINUSE
 * Reuse the same ticket status), the real mode points to the pixcode API origin. Node service assembly and host dispatch both sides
 * It is also safe to hold a resolver each - whoever binds first holds the gateway, and the other party can reuse it externally.
 */
export function createOffPeakOriginResolver(deps: {
  logger: ServiceLogger;
  resolveUpstream: () => Promise<{ url: string; headers: Record<string, string> }>;
  env?: NodeJS.ProcessEnv;
}): { resolveOrigin: () => Promise<string>; close: () => Promise<void> } {
  const env = deps.env ?? process.env;
  let originPromise: Promise<string> | null = null;
  let closeGateway: (() => Promise<void>) | null = null;
  return {
    resolveOrigin: () => {
      if (!originPromise) {
        originPromise = (async () => {
          if (!isOffPeakMockEnabled(env)) {
            return new URL(buildRuntimePixCodeApiUrl(env, "/")).origin;
          }
          const gateway = await startOffPeakMockGateway({
            logger: deps.logger,
            resolveUpstream: deps.resolveUpstream,
          });
          if (!gateway.external) closeGateway = gateway.close;
          return gateway.origin;
        })().catch((error) => {
          originPromise = null; // Allow retry after failure (if the port is temporarily occupied)
          throw error;
        });
      }
      return originPromise;
    },
    close: async () => {
      const close = closeGateway;
      closeGateway = null;
      if (close) await close();
    },
  };
}
