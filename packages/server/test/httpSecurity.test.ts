import { generateKeyPairSync, sign } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceCollection } from "@pixcode/services";
import {
  DEFAULT_HTTP_SERVER_HOST,
  assertHttpServerSecurity,
  createHttpServer,
  isLoopbackBindHost,
  isSupabaseOwnerAllowed,
  parseOwnerList,
  resolveHttpServerBindHost,
} from "../src/http.js";

const SUPABASE_URL = "https://pixcode-test.supabase.co";
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const nodeFetch = globalThis.fetch;

type EcPrivateKey = ReturnType<typeof createKeypair>["privateKey"];

function createKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    privateKey,
    jwk: publicKey.export({ format: "jwk" }) as Record<string, unknown>,
  };
}

function signToken(privateKey: EcPrivateKey, sub: string, email?: string): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const encodedHeader = Buffer.from(
    JSON.stringify({ alg: "ES256", kid: "kid-1", typ: "JWT" }),
  ).toString("base64url");
  const encodedPayload = Buffer.from(
    JSON.stringify({
      sub,
      ...(email ? { email } : {}),
      aud: "authenticated",
      iss: ISSUER,
      role: "authenticated",
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  ).toString("base64url");
  const signature = sign("sha256", Buffer.from(`${encodedHeader}.${encodedPayload}`), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${encodedHeader}.${encodedPayload}.${signature.toString("base64url")}`;
}

function stubJwks(jwk: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      return new Response(JSON.stringify({ keys: [{ ...jwk, kid: "kid-1", alg: "ES256" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

async function listen(options: Parameters<typeof createHttpServer>[2] = {}) {
  const server = createHttpServer(new ServiceCollection(), 0, {
    host: "127.0.0.1",
    ...options,
  });
  if (!server.listening) {
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  }
  const address = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${address.port}` };
}

async function close(server: Server) {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("server bind host policy", () => {
  it("defaults unspecified and blank hosts to loopback", () => {
    expect(DEFAULT_HTTP_SERVER_HOST).toBe("127.0.0.1");
    expect(resolveHttpServerBindHost()).toBe("127.0.0.1");
    expect(resolveHttpServerBindHost("   ")).toBe("127.0.0.1");
    expect(resolveHttpServerBindHost(" 0.0.0.0 ")).toBe("0.0.0.0");
  });

  it("recognizes only loopback names and addresses", () => {
    for (const host of ["127.0.0.1", "127.1.2.3", "localhost", "LOCALHOST", "::1", "[::1]"]) {
      expect(isLoopbackBindHost(host), host).toBe(true);
    }
    for (const host of ["0.0.0.0", "::", "10.0.0.5", "example.internal", ""]) {
      expect(isLoopbackBindHost(host), host).toBe(false);
    }
  });

  it("fails closed for non-loopback binds without a credential verifier", () => {
    expect(() => assertHttpServerSecurity({}, "127.0.0.1")).not.toThrow();
    expect(() => assertHttpServerSecurity({}, "0.0.0.0")).toThrow(/without authentication/);
    expect(() => assertHttpServerSecurity({ authToken: "secret" }, "0.0.0.0")).not.toThrow();
  });

  it("requires an owner allowlist for non-loopback Supabase authentication", () => {
    const supabaseAuth = { supabaseUrl: SUPABASE_URL };
    expect(() => assertHttpServerSecurity({ supabaseAuth }, "0.0.0.0")).toThrow(/owner allowlist/);
    expect(() =>
      assertHttpServerSecurity(
        { supabaseAuth: { ...supabaseAuth, allowedSubjects: [] } },
        "0.0.0.0",
      ),
    ).toThrow(/owner allowlist/);
    expect(() =>
      assertHttpServerSecurity(
        { supabaseAuth: { ...supabaseAuth, allowedSubjects: ["owner-subject"] } },
        "0.0.0.0",
      ),
    ).not.toThrow();
    expect(() =>
      assertHttpServerSecurity({ authToken: "secret", supabaseAuth }, "0.0.0.0"),
    ).toThrow(/owner allowlist/);
    // Loopback development does not need an allowlist.
    expect(() => assertHttpServerSecurity({ supabaseAuth }, "127.0.0.1")).not.toThrow();
  });

  it("rejects non-loopback startup before listening", () => {
    expect(() => createHttpServer(new ServiceCollection(), 0, { host: "0.0.0.0" })).toThrow(
      /without authentication/,
    );
    expect(() =>
      createHttpServer(new ServiceCollection(), 0, {
        host: "0.0.0.0",
        supabaseAuth: { supabaseUrl: SUPABASE_URL },
      }),
    ).toThrow(/owner allowlist/);
  });

  it("binds the actual default listener to loopback", async () => {
    const server = createHttpServer(new ServiceCollection(), 0);
    if (!server.listening) {
      await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    }
    const address = server.address() as AddressInfo;
    expect(address.address).toBe("127.0.0.1");
    await close(server);
  });
});

describe("Supabase owner allowlist", () => {
  it("parses comma and whitespace separated owner entries", () => {
    expect(parseOwnerList(" owner-a, owner-b\nowner-c ")).toEqual([
      "owner-a",
      "owner-b",
      "owner-c",
    ]);
    expect(parseOwnerList(undefined)).toEqual([]);
    expect(parseOwnerList(" , ")).toEqual([]);
  });

  it("accepts only configured subjects or emails", () => {
    const allowlist = {
      subjects: ["owner-subject"],
      emails: ["owner@example.com"],
      required: true,
    };
    expect(isSupabaseOwnerAllowed({ sub: "owner-subject" }, allowlist)).toBe(true);
    expect(isSupabaseOwnerAllowed({ sub: "other", email: " OWNER@example.com " }, allowlist)).toBe(
      true,
    );
    expect(isSupabaseOwnerAllowed({ sub: "other", email: "other@example.com" }, allowlist)).toBe(
      false,
    );
    expect(isSupabaseOwnerAllowed({ sub: "other" }, allowlist)).toBe(false);
    // An empty allowlist is usable only for loopback development.
    expect(
      isSupabaseOwnerAllowed({ sub: "anyone" }, { subjects: [], emails: [], required: false }),
    ).toBe(true);
    expect(
      isSupabaseOwnerAllowed({ sub: "anyone" }, { subjects: [], emails: [], required: true }),
    ).toBe(false);
  });

  it("returns 401 for invalid tokens and 403 for verified non-owner identities", async () => {
    const { privateKey, jwk } = createKeypair();
    stubJwks(jwk);
    const { server, base } = await listen({
      supabaseAuth: {
        supabaseUrl: SUPABASE_URL,
        allowedSubjects: ["owner-subject"],
        allowedEmails: ["owner@example.com"],
      },
    });
    const authorizedServerInfo = (token?: string) =>
      nodeFetch(`${base}/api/server-info`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
    try {
      expect((await authorizedServerInfo()).status).toBe(401);
      expect((await authorizedServerInfo("not-a-jwt")).status).toBe(401);
      expect((await authorizedServerInfo(signToken(privateKey, "other-subject"))).status).toBe(403);
      expect((await authorizedServerInfo(signToken(privateKey, "owner-subject"))).status).toBe(200);
      expect(
        (await authorizedServerInfo(signToken(privateKey, "other-subject", "owner@example.com")))
          .status,
      ).toBe(200);
    } finally {
      await close(server);
    }
  });

  it("keeps loopback Supabase development usable without an allowlist", async () => {
    const { privateKey, jwk } = createKeypair();
    stubJwks(jwk);
    const { server, base } = await listen({
      supabaseAuth: { supabaseUrl: SUPABASE_URL },
    });
    try {
      const response = await nodeFetch(`${base}/api/server-info`, {
        headers: { authorization: `Bearer ${signToken(privateKey, "any-local-user")}` },
      });
      expect(response.status).toBe(200);
    } finally {
      await close(server);
    }
  });
});
