/* Read the calling quota of PixCode official Server MCP (`GET /api/v1/mcp/usage`).
 *
 * A single file carries all the details of the interface: paths, envelope parsing, total credit mapping. **Authentication is not implemented here**——
 * The identity header must use the same set of 5 headers as the server MCP endpoint, the only producer is
 * buildOfficialMcpAuthHeaders for `official-mcp/officialMcpCredentials.ts`.
 * This only accepts the injected credential parser, and will never spell, supplement, or change the prefix by itself, otherwise it will conflict with the server.
 * The read aperture fork of WithCodingPlan.
 */
import { z } from "zod";
import {
  MCP_USAGE_QUOTA_LIMIT_TYPE,
  type ProviderFamilyDomain,
  buildRuntimePixCodeApiUrl,
  type ApiClient,
  type UsageMcpQuotaScope,
  type UsageMcpQuotaSnapshot,
  type UsageQuotaLimit,
} from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import {
  buildOfficialMcpAuthHeaders,
  type OfficialMcpCredentialOutcome,
} from "#src/official-mcp/officialMcpCredentials.js";

const MCP_USAGE_PATH = "/api/v1/mcp/usage";
const REQUEST_TIMEOUT_MS = 15_000;
const log = createServiceLogger("usage-stats");

/**
 * Injected official MCP credentials source.
 *
 * Inject **credential resolution** instead of createOfficialMcpAuthHeadersResolver's resolveHeaders:
 * Attribution verification requires snapshot.providerFamily, but there is no family information in the identity header (only target-type /
 * organization/project). Identity headers are still constructed from the shared buildOfficialMcpAuthHeaders, maintaining single origin.
 */
export interface OfficialMcpCredentialSource {
  resolve(): Promise<OfficialMcpCredentialOutcome>;
}

const mcpUsageTotalSchema = z.object({
  used: z.number().finite(),
  limit: z.number().finite(),
  remaining: z.number().finite(),
});

const mcpUsageDataSchema = z.object({
  server_time: z.number().finite(),
  next_refresh_at: z.number().finite().optional(),
  level: z.string().optional(),
  /**
   * The total amount summarized by the server.
   *
   * Deliberately optional rather than required: missing fields when required will fall into the general warning of "structure does not meet expectations" and "the whole is broken"
   * Mix it up. A single branch can record a "response is missing total_usage", and it can be identified at a glance when the interface changes again - the origin of this line is
   * The last failure: the server changed the return value from the `buckets` array to total_usage, and the client schema verification failed.
   * mcpQuota is an optional data plane (silent downgrade if failed), which means the quota bar disappears silently.
   */
  total_usage: mcpUsageTotalSchema.optional(),
});

const mcpUsageEnvelopeSchema = z.object({
  code: z.number(),
  msg: z.string().optional(),
  data: mcpUsageDataSchema.optional().nullable(),
});

/** The connection ownership of this entitlement query is used for comparison with the certificate ownership. */
export interface McpQuotaRequestScope {
  providerFamily: ProviderFamilyDomain;
  organizationId?: string | null;
  projectId?: string | null;
}

/**
 * Whether the certificate ownership is consistent with this entitlement query.
 *
 * Credentials come from the currently selected connection in settings, while entitlement is queried separately by panel provider tab.
 * If you don't do this comparison, you will see an MCP amount that does not belong to it under another tab.
 */
export function matchesMcpQuotaScope(
  scope: UsageMcpQuotaScope,
  request: McpQuotaRequestScope,
): boolean {
  if (scope.providerFamily !== request.providerFamily) {
    return false;
  }
  const requestOrganizationId = request.organizationId?.trim() ?? "";
  const requestProjectId = request.projectId?.trim() ?? "";
  const requestIsTeam = Boolean(requestOrganizationId && requestProjectId);
  if (!requestIsTeam) {
    return scope.targetType === "PERSONAL";
  }
  if (scope.targetType !== "TEAM") return false;
  return (
    (scope.organizationId?.trim() ?? "") === requestOrganizationId &&
    (scope.projectId?.trim() ?? "") === requestProjectId
  );
}

/**
 * The total quota summarized by the server is mapped to an equivalent UsageQuotaLimit, directly reusing the display logic of the existing quota bar/limit card.
 *
 * Percentage follows the quota interface semantics (**used** percentage), and is uniformly reversed to remaining on the display side.
 */
export function buildMcpQuotaAggregateLimit(params: {
  totalUsage: { used: number; limit: number; remaining: number };
  nextResetTime?: number;
}): UsageQuotaLimit | null {
  const limit = Math.max(0, params.totalUsage.limit);
  if (limit <= 0) {
    // Do not render an empty 0% bar when there is no available credit.
    return null;
  }
  // The remaining value on the server side has been set to 0, and the upper bound is clamped again: abnormal data (remaining > limit) will calculate a negative
  // The used ratio will allow the display side to exceed 100% after reversal.
  const remaining = Math.min(Math.max(0, params.totalUsage.remaining), limit);
  const used = Math.max(0, params.totalUsage.used);

  const usedPercentage = Math.max(0, Math.min(100, 100 - (remaining / limit) * 100));
  return {
    type: MCP_USAGE_QUOTA_LIMIT_TYPE,
    currentValue: used,
    usage: used,
    remaining,
    percentage: usedPercentage,
    ...(params.nextResetTime === undefined ? {} : { nextResetTime: params.nextResetTime }),
    // Leave usageDetails blank: This field is rendered as a model name in StatusCards, and the amount dimension is not suitable for that display path.
    usageDetails: [],
  };
}

function readScopeFromCredentialSnapshot(
  snapshot: Extract<OfficialMcpCredentialOutcome, { ok: true }>["snapshot"],
): UsageMcpQuotaScope | null {
  const scope = snapshot.planScope;
  if (!scope || !snapshot.providerFamily) return null;
  return scope.targetType === "TEAM"
    ? {
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        providerFamily: snapshot.providerFamily,
        targetType: "TEAM",
      }
    : { providerFamily: snapshot.providerFamily, targetType: "PERSONAL" };
}

function readRequestId(headers: Headers): string | null {
  return headers.get("x-request-id")?.trim() || null;
}

/** Response body truncation length. A normal response is only one or two hundred bytes, truncated just to cover the error page (such as gateway HTML). */
const MAX_LOGGED_BODY_CHARS = 512;

/**
 * The response body can be entered into the log as it is: the data of this interface is only server_time / next_refresh_at / level / total_usage.
 * All are non-sensitive counts and **do not contain any credentials**. On the other hand, not remembering it is the direct reason for the slow troubleshooting this time——
 * The server changed the field name, but the client only reported "The structure does not meet expectations" and could not tell what it actually received.
 */
function truncateForLog(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > MAX_LOGGED_BODY_CHARS
    ? `${trimmed.slice(0, MAX_LOGGED_BODY_CHARS)}…(${trimmed.length} chars)`
    : trimmed;
}

/**
 * Read the MCP limit once. Optional data side: any failure returns null and just warns,
 * In no way affects the success and downgrade semantics of the entitlement snapshot itself.
 */
export async function fetchMcpQuotaSnapshot(params: {
  apiClient: ApiClient;
  credentialSource: OfficialMcpCredentialSource;
  env: NodeJS.ProcessEnv;
  requestScope: McpQuotaRequestScope;
}): Promise<UsageMcpQuotaSnapshot | null> {
  let outcome: OfficialMcpCredentialOutcome;
  try {
    outcome = await params.credentialSource.resolve();
  } catch (error) {
    log.warn(undefined, "Failed to read official MCP quota certificate, skip the quota", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
  if (!outcome.ok) {
    // official_auth_plan_required (no Coding Plan / Start Plan / API Key mode) and
    // Official_auth_unavailable (not logged in, missing credentials, race selection state) does not send a request.
    log.info(undefined, "Official MCP quota is not available, request skipped", {
      reason: outcome.reason,
    });
    return null;
  }

  const scope = readScopeFromCredentialSnapshot(outcome.snapshot);
  if (!scope) {
    log.info(
      undefined,
      "The official MCP quota lacks a package scope that can be accurately attributed, and the request is skipped",
      {
        credentialFamily: outcome.snapshot.providerFamily,
      },
    );
    return null;
  }
  if (!matchesMcpQuotaScope(scope, params.requestScope)) {
    log.info(
      undefined,
      "The official MCP quota attribution is inconsistent with this query, so the request is skipped.",
      {
        credentialFamily: scope.providerFamily,
        credentialTargetType: scope.targetType ?? null,
        requestFamily: params.requestScope.providerFamily,
        requestOrganizationId: params.requestScope.organizationId ?? null,
        requestProjectId: params.requestScope.projectId ?? null,
      },
    );
    return null;
  }

  const url = buildRuntimePixCodeApiUrl(params.env, MCP_USAGE_PATH);
  const headers = buildOfficialMcpAuthHeaders(outcome.snapshot);
  let payload: unknown;
  let requestId: string | null = null;
  let body = "";
  // Each request and response record an info (not debug): the lowest level of the production build is Info, and only remembering debug equals when a problem occurs.
  // Nothing can be seen. This interface is triggered based on the entitlement's TTL cache, which is in the single digits per session and does not constitute log bloat.
  // Only remember the header name, never the value - it contains the JWT and Coding Plan credentials.
  log.info(undefined, "Official MCP quota request", {
    credentialFamily: scope.providerFamily,
    credentialTargetType: scope.targetType ?? null,
    headerNames: Object.keys(headers).sort(),
    method: "GET",
    timeoutMs: REQUEST_TIMEOUT_MS,
    url,
  });
  const startedAt = Date.now();
  try {
    const response = await params.apiClient.request(url, {
      method: "GET",
      timeoutMs: REQUEST_TIMEOUT_MS,
      // The identity header uses the shared construction result as it is: none of the 5 headers is changed, supplemented, or prefixed.
      headers,
    });
    requestId = readRequestId(response.headers);
    const text = await response.text();
    body = truncateForLog(text);
    log.info(undefined, "Official MCP quota response", {
      body,
      durationMs: Date.now() - startedAt,
      status: response.status,
      url,
      "x-request-id": requestId,
    });
    if (!response.ok) {
      log.warn(undefined, "Official MCP quota request failed", {
        body,
        status: response.status,
        url,
        "x-request-id": requestId,
      });
      return null;
    }
    payload = JSON.parse(text) as unknown;
  } catch (error) {
    log.warn(undefined, "Official MCP quota request exception", {
      body,
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      url,
      "x-request-id": requestId,
    });
    return null;
  }

  const envelope = mcpUsageEnvelopeSchema.safeParse(payload);
  if (!envelope.success) {
    // The issue path with the response body and zod: When only "structure does not meet expectations" is reported, it is not possible to see which field has been changed by the server.
    log.warn(undefined, "The official MCP quota response structure does not meet expectations", {
      body,
      issues: envelope.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.code}`,
      ),
      url,
      "x-request-id": requestId,
    });
    return null;
  }
  if (envelope.data.code !== 0 || !envelope.data.data) {
    // In case of business failure (such as 1000 usage storage failure), only the quota will be cleared and will not be thrown up.
    log.warn(undefined, "Official MCP quota business failed", {
      code: envelope.data.code,
      msg: envelope.data.msg ?? null,
      "x-request-id": requestId,
    });
    return null;
  }

  const data = envelope.data.data;
  if (!data.total_usage) {
    // Note separately from "The structure does not meet expectations": This specifically refers to the interface changing the name/position of the total amount field.
    log.warn(undefined, "Official MCP quota response is missing total_usage", {
      body,
      url,
      "x-request-id": requestId,
    });
    return null;
  }
  const aggregate = buildMcpQuotaAggregateLimit({
    totalUsage: data.total_usage,
    // Interfaces are in Unix seconds; client nextResetTime is in milliseconds across the link.
    ...(data.next_refresh_at === undefined ? {} : { nextResetTime: data.next_refresh_at * 1000 }),
  });
  if (!aggregate) {
    return null;
  }

  return {
    aggregate,
    level: data.level?.trim() || null,
    scope,
    serverTime: data.server_time * 1000,
  };
}
