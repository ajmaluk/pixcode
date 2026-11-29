import type { SitesFailureReason, SitesResult } from "../contract.ts";

/**
 * The identity result that the host attaches to each message sent to stdio's official MCP, with the key `@pixcode/shared`
 * OFFICIAL_MCP_AUTH_META_KEY consistent (cross-process protocol constants, single test comparison). The main entrance of shared is not imported here.
 * Avoid typing the entire shared into server.mjs.
 */
export const OFFICIAL_MCP_AUTH_META_KEY = "com.pixcode/official-mcp-auth";

const AUTH_REASONS = new Set<SitesFailureReason>([
  "official_auth_unavailable",
  "official_auth_plan_required",
  "official_mcp_origin_untrusted",
]);

type AuthResult =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; reason: SitesFailureReason };

/** Read the identity header; if it is missing or has the wrong shape, it will be treated as "Official authentication is not available", and anonymous requests will not be made. */
export function readOfficialAuth(meta: unknown): AuthResult {
  const value = isRecord(meta) ? meta[OFFICIAL_MCP_AUTH_META_KEY] : undefined;
  if (!isRecord(value))
    return { ok: false, reason: "official_auth_unavailable" };
  if (value.ok === true && isRecord(value.headers)) {
    const headers: Record<string, string> = {};
    for (const [name, header] of Object.entries(value.headers))
      if (typeof header === "string") headers[name] = header;
    if (Object.keys(headers).length) return { ok: true, headers };
  }
  const reason = value.reason as SitesFailureReason;
  return {
    ok: false,
    reason: AUTH_REASONS.has(reason) ? reason : "official_auth_unavailable",
  };
}

export interface SitesApiOptions {
  /** pixcode-server origin, the same caliber as when the host parses the official MCP target. */
  origin: string;
  /** X-PixCode-App-Version required by the control plane; returns 3001 if missing, 3609 if old. */
  appVersion: string;
  fetch: typeof globalThis.fetch;
  timeoutMs: number;
}

export type SitesApi = (
  authMeta: unknown,
  method: "GET" | "PATCH" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
) => Promise<SitesResult>;

/**
 * The identity header is fetched every time the request is made, without caching, writing to disk, or writing logs. 401 No retry: The next message from the host will carry the refreshed header.
 * The redirect is set to manual, and 3xx is processed as a bad response to prevent the identity header from being taken to other origins.
 */
export function createSitesApi(options: SitesApiOptions): SitesApi {
  return async (authMeta, method, path, body) => {
    const auth = readOfficialAuth(authMeta);
    if (!auth.ok) return { error: { reason: auth.reason } };
    let response: Response;
    try {
      response = await options.fetch(options.origin + path, {
        method,
        headers: {
          ...auth.headers,
          Accept: "application/json",
          "X-PixCode-App-Version": options.appVersion,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "manual",
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch {
      return { error: { reason: "network" } };
    }
    if (response.status === 401)
      return { error: { reason: "unauthenticated" } };
    let envelope: unknown;
    try {
      envelope = await response.json();
    } catch {
      return { error: { reason: "bad_response" } };
    }
    if (!isRecord(envelope) || typeof envelope.code !== "number")
      return { error: { reason: "bad_response" } };
    const logid =
      typeof envelope.logid === "string" && envelope.logid
        ? envelope.logid
        : undefined;
    if (envelope.code !== 0)
      return { error: { code: envelope.code, ...(logid ? { logid } : {}) } };
    // Omit data when deleteSite is successful; unify it as null to avoid losing the data key after JSON serialization and preventing the page from recognizing success.
    return { data: envelope.data ?? null };
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
