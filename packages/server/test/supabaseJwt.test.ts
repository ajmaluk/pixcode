import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createSupabaseJwtVerifier } from "../src/auth/supabaseJwt.js";

const SUPABASE_URL = "https://pixcode-test.supabase.co";
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const NOW = 1_760_000_000_000;

function createKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    privateKey,
    jwk: publicKey.export({ format: "jwk" }) as Record<string, unknown>,
  };
}

function signToken(
  privateKey: ReturnType<typeof createKeypair>["privateKey"],
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = sign("sha256", Buffer.from(`${encodedHeader}.${encodedPayload}`), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${encodedHeader}.${encodedPayload}.${signature.toString("base64url")}`;
}

function createJwksFetch(jwks: { keys: Record<string, unknown>[] }) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    calls.push(String(input));
    return new Response(JSON.stringify(jwks), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function buildVerifier(jwksFetch: ReturnType<typeof createJwksFetch>) {
  return createSupabaseJwtVerifier({
    supabaseUrl: SUPABASE_URL,
    fetchImpl: jwksFetch.fetchImpl,
    now: () => NOW,
  });
}

function validPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sub: "6f1d0c3e-2a26-4a1d-9f8e-6a1f0c2d3b4a",
    aud: "authenticated",
    iss: ISSUER,
    role: "authenticated",
    email: "user@example.com",
    iat: Math.floor(NOW / 1000),
    exp: Math.floor(NOW / 1000) + 3600,
    ...overrides,
  };
}

describe("supabase access token verifier", () => {
  it("Accept tokens signed by ES256 and with valid claims", async () => {
    const { privateKey, jwk } = createKeypair();
    const jwksFetch = createJwksFetch({ keys: [{ ...jwk, kid: "kid-1", alg: "ES256" }] });
    const token = signToken(privateKey, { alg: "ES256", kid: "kid-1", typ: "JWT" }, validPayload());
    const claims = await buildVerifier(jwksFetch).verify(token);
    expect(claims?.sub).toBe("6f1d0c3e-2a26-4a1d-9f8e-6a1f0c2d3b4a");
    expect(jwksFetch.calls[0]).toBe(`${ISSUER}/.well-known/jwks.json`);
  });

  it("Reject tokens with mismatched audience, expired tokens, or tokens with tampered signatures", async () => {
    const { privateKey, jwk } = createKeypair();
    const jwksFetch = createJwksFetch({ keys: [{ ...jwk, kid: "kid-1", alg: "ES256" }] });
    const verifier = buildVerifier(jwksFetch);
    const header = { alg: "ES256", kid: "kid-1", typ: "JWT" };

    expect(
      await verifier.verify(signToken(privateKey, header, validPayload({ aud: "anon" }))),
    ).toBeNull();
    expect(
      await verifier.verify(
        signToken(privateKey, header, validPayload({ exp: Math.floor(NOW / 1000) - 3600 })),
      ),
    ).toBeNull();

    const token = signToken(privateKey, header, validPayload());
    const tampered = `${token.slice(0, -3)}abc`;
    expect(await verifier.verify(tampered)).toBeNull();
  });

  it("Reject HS256 and unknown kid, unknown kid only refreshes JWKS within limited frequency", async () => {
    const first = createKeypair();
    const rotated = createKeypair();
    const jwksFetch = createJwksFetch({ keys: [{ ...first.jwk, kid: "kid-1", alg: "ES256" }] });
    const verifier = buildVerifier(jwksFetch);

    const hsToken = signToken(
      first.privateKey,
      { alg: "HS256", kid: "kid-1", typ: "JWT" },
      validPayload(),
    );
    expect(await verifier.verify(hsToken)).toBeNull();

    const unknownKid = signToken(
      rotated.privateKey,
      { alg: "ES256", kid: "kid-2", typ: "JWT" },
      validPayload(),
    );
    expect(await verifier.verify(unknownKid)).toBeNull();
    expect(jwksFetch.calls).toHaveLength(1);
  });

  it("fail closed when JWKS pull fails", async () => {
    const failingFetch = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    const verifier = createSupabaseJwtVerifier({
      supabaseUrl: SUPABASE_URL,
      fetchImpl: failingFetch,
      now: () => NOW,
    });
    expect(await verifier.verify("a.b.c")).toBeNull();
  });
});
