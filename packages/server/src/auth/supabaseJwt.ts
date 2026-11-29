import { createPublicKey, verify as verifySignature } from "node:crypto";
import type { KeyObject } from "node:crypto";

/**
 * Supabase (GoTrue) JWT verifier.
 *
 * PixCode no longer uses an official PixCode gateway account: the server only trusts
 * either a local static token or an access token signed by Supabase with ES256.
 * It does not rely on a shared secret; public keys come from the project's JWKS
 * endpoint, so it can be used safely on a self-hosted server.
 */

export interface SupabaseJwtClaims {
  sub: string;
  email?: string;
  role?: string;
  aud: string | string[];
  iss: string;
  exp: number;
  iat?: number;
  session_id?: string;
  [claim: string]: unknown;
}

export interface SupabaseJwtVerifierOptions {
  /** Project root URL, e.g. https://project.supabase.co */
  supabaseUrl: string;
  /** Expected aud; Supabase issues "authenticated" by default */
  audience?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** JWKS cache TTL in ms; defaults to 5 minutes */
  jwksTtlMs?: number;
  /** Allowed clock skew in seconds; defaults to 30 seconds */
  clockSkewSeconds?: number;
}

export interface SupabaseJwtVerifier {
  verify(token: string): Promise<SupabaseJwtClaims | null>;
}

interface JwksDocument {
  keys?: unknown;
}

const DEFAULT_JWKS_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CLOCK_SKEW_SECONDS = 30;
const FORCED_REFRESH_MIN_INTERVAL_MS = 30 * 1000;

function normalizeSupabaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/u, "");
}

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  try {
    const decoded = Buffer.from(segment, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function matchesAudience(audience: unknown, expected: string): boolean {
  if (typeof audience === "string") {
    return audience === expected;
  }
  return Array.isArray(audience) && audience.includes(expected);
}

function readNumericClaim(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Only accept ES256 (Supabase default asymmetric signature); HS256 shared-secret mode is unsupported. */
function toPublicKey(jwk: Record<string, unknown>): KeyObject | null {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256") {
    return null;
  }
  try {
    // Node's JsonWebKey type comes from the DOM lib, which server tsconfig omits; assert per runtime contract.
    return createPublicKey({ key: jwk as never, format: "jwk" });
  } catch {
    return null;
  }
}

export function createSupabaseJwtVerifier(
  options: SupabaseJwtVerifierOptions,
): SupabaseJwtVerifier {
  const supabaseUrl = normalizeSupabaseUrl(options.supabaseUrl);
  const issuer = `${supabaseUrl}/auth/v1`;
  const jwksUrl = `${issuer}/.well-known/jwks.json`;
  const audience = options.audience ?? "authenticated";
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const jwksTtlMs = options.jwksTtlMs ?? DEFAULT_JWKS_TTL_MS;
  const clockSkewMs = (options.clockSkewSeconds ?? DEFAULT_CLOCK_SKEW_SECONDS) * 1000;

  let keys = new Map<string, KeyObject>();
  let fetchedAt = 0;
  let inflight: Promise<void> | null = null;

  async function loadJwks(): Promise<void> {
    const response = await fetchImpl(jwksUrl, { headers: { accept: "application/json" } });
    if (!response.ok) {
      throw new Error(`JWKS request failed: ${response.status}`);
    }
    const document = (await response.json()) as JwksDocument;
    const next = new Map<string, KeyObject>();
    if (Array.isArray(document.keys)) {
      for (const entry of document.keys) {
        if (!entry || typeof entry !== "object") {
          continue;
        }
        const jwk = entry as Record<string, unknown>;
        const kid = typeof jwk.kid === "string" ? jwk.kid : "";
        const key = toPublicKey(jwk);
        if (kid && key) {
          next.set(kid, key);
        }
      }
    }
    if (next.size === 0) {
      throw new Error("JWKS response has no usable P-256 keys");
    }
    keys = next;
    fetchedAt = now();
  }

  async function refreshIfStale(force: boolean): Promise<void> {
    const age = now() - fetchedAt;
    const stale = keys.size === 0 || age > jwksTtlMs;
    const forcedAllowed = force && age > FORCED_REFRESH_MIN_INTERVAL_MS;
    if (!stale && !forcedAllowed) {
      return;
    }
    if (inflight) {
      await inflight;
      return;
    }
    inflight = loadJwks().finally(() => {
      inflight = null;
    });
    await inflight;
  }

  return {
    async verify(token: string): Promise<SupabaseJwtClaims | null> {
      const parts = token.split(".");
      if (parts.length !== 3) {
        return null;
      }
      const [headerSegment, payloadSegment, signatureSegment] = parts as [string, string, string];
      const header = decodeJsonSegment(headerSegment);
      const payload = decodeJsonSegment(payloadSegment);
      if (!header || !payload) {
        return null;
      }
      // Only accept asymmetric ES256 to prevent alg confusion from downgrading verification to a shared secret.
      if (header.alg !== "ES256" || typeof header.kid !== "string" || header.kid === "") {
        return null;
      }
      if (payload.iss !== issuer) {
        return null;
      }
      if (!matchesAudience(payload.aud, audience)) {
        return null;
      }
      const expiresAt = readNumericClaim(payload.exp);
      if (expiresAt === null || expiresAt * 1000 + clockSkewMs < now()) {
        return null;
      }
      const notBefore = readNumericClaim(payload.nbf);
      if (notBefore !== null && notBefore * 1000 - clockSkewMs > now()) {
        return null;
      }
      if (typeof payload.sub !== "string" || payload.sub === "") {
        return null;
      }

      try {
        await refreshIfStale(false);
        let key = keys.get(header.kid);
        if (!key) {
          await refreshIfStale(true);
          key = keys.get(header.kid);
        }
        if (!key) {
          return null;
        }
        let signature: Buffer;
        try {
          signature = Buffer.from(signatureSegment, "base64url");
        } catch {
          return null;
        }
        const valid = verifySignature(
          "sha256",
          Buffer.from(`${headerSegment}.${payloadSegment}`, "utf8"),
          { key, dsaEncoding: "ieee-p1363" },
          signature,
        );
        return valid ? (payload as unknown as SupabaseJwtClaims) : null;
      } catch {
        return null;
      }
    },
  };
}
