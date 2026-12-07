import { describe, expect, it } from "vitest";
import type { ApiClient, ApiRequestInit } from "@pixcode/shared";
import { isOAuthSessionAuthenticationError } from "../src/oauth/oauthService.js";
import { SupabaseProviderAdapter } from "../src/oauth/providers/supabaseProviderAdapter.js";
import { createSupabaseProviderRuntimeConfig } from "../src/oauth/providers/supabaseProviderConfig.js";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("Supabase OAuth provider", () => {
  it("treats a consumed refresh token as a terminal authentication error", () => {
    expect(
      isOAuthSessionAuthenticationError(new Error("Invalid Refresh Token: Already Used")),
    ).toBe(true);
    expect(isOAuthSessionAuthenticationError(new Error("HTTP 401 Unauthorized"))).toBe(true);
    expect(isOAuthSessionAuthenticationError(new Error("network unavailable"))).toBe(false);
    expect(isOAuthSessionAuthenticationError(new Error("HTTP 500"))).toBe(false);
  });

  it("uses PixCode defaults and parses desktop fragment callbacks", async () => {
    const config = createSupabaseProviderRuntimeConfig({});
    expect(config.id).toBe("supabase");
    expect(config.displayName).toBe("PixCode");
    expect(config.authorizeUrl).toBe("https://pixcode.uthakkan.in/account");
    expect(config.redirectUri).toBe("pixcode://auth-callback");

    const requests: Array<{ input: string; init?: ApiRequestInit }> = [];
    const apiClient: ApiClient = {
      async request(input, init) {
        requests.push({ input: String(input), init });
        if (String(input).includes("grant_type=refresh_token")) {
          return jsonResponse({
            access_token: "next-access",
            refresh_token: "next-refresh",
            expires_in: 120,
          });
        }
        return jsonResponse({
          id: "user-1",
          email: "alice@example.com",
          user_metadata: { full_name: "Alice", avatar_url: "https://example.com/a.png" },
        });
      },
    };
    const adapter = new SupabaseProviderAdapter(config, apiClient);
    const context = {
      providerId: adapter.providerId,
      state: "state-1",
      redirectUri: adapter.redirectUri,
      now: () => 1_000,
    };

    expect(adapter.buildAuthorizeUrl(context)).toBe(
      "https://pixcode.uthakkan.in/account?state=state-1",
    );
    const callback = adapter.parseCallbackParams(
      "pixcode://auth-callback#state=state-1&access_token=access&refresh_token=refresh&expires_in=60&token_type=bearer",
    );
    expect(callback.session).toEqual({
      accessToken: "access",
      refreshToken: "refresh",
      expiresIn: 60,
      tokenType: "bearer",
    });
    await expect(adapter.exchangeToken(callback, context)).resolves.toEqual({
      accessToken: "access",
      pixcodeJwtToken: "access",
      refreshToken: "refresh",
      expiresAt: 61_000,
    });
    await expect(
      adapter.fetchUserInfo({ accessToken: "access", refreshToken: "refresh" }),
    ).resolves.toMatchObject({
      id: "user-1",
      username: "alice@example.com",
      displayName: "Alice",
      avatarUrl: "https://example.com/a.png",
    });
    expect(requests[0]?.init?.headers).toMatchObject({
      apikey: config.appId,
      Authorization: "Bearer access",
    });
    await expect(
      adapter.refreshToken({ accessToken: "access", refreshToken: "refresh" }, context),
    ).resolves.toEqual({
      accessToken: "next-access",
      pixcodeJwtToken: "next-access",
      refreshToken: "next-refresh",
      expiresAt: 121_000,
    });
  });
});
