import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";

const FAST_CLOCK_OFFSET_MS = 394_000;

export async function prepareOAuthCompletionRaceFixture(
  specs: string[],
): Promise<(() => Promise<void>) | null> {
  const credentialRecovery = specs.some((spec) =>
    spec.endsWith("credential-store-recovery.test.ts"),
  );
  // The logout gate disable instance reuses the same synthetic OAuth control plane to complete the real UI login.
  const usesFixture = specs.some(
    (spec) =>
      spec.endsWith("oauth-completion-race.test.ts") ||
      spec.endsWith("logout-relaunch-login-gate.test.ts"),
  );
  if (!credentialRecovery && !usesFixture) return null;
  let tokenResponse: ServerResponse | undefined;
  let tokenRequests = 0;
  let readyResponses = 0;
  let pollingEnabled = credentialRecovery;
  let clockMode: "backward" | "forward" | "fast-clock" | "expired-init" | null = null;
  let pollRequests = 0;
  let failPolling = false;
  let activeProvider = "zai";
  let cnReady = false;
  let businessExchanges = 0;
  let profileMode = "valid";
  let profileRequests = 0;
  let clientScenesRequests = 0;
  let profileHeld = false;
  let globalSubjectProbe = false;
  let shortExpiry = false;
  let flowExpiresAtMs = 0;
  const profileWaiters: Array<() => void> = [];
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://fixture").pathname;
    response.setHeader("content-type", "application/json");
    if (path === "/__e2e/status") {
      response.end(
        JSON.stringify({
          tokenRequests,
          readyResponses,
          pollRequests,
          activeProvider,
          businessExchanges,
          profileRequests,
          clientScenesRequests,
        }),
      );
    } else if (path === "/__e2e/global-subject-probe") {
      globalSubjectProbe =
        new URL(request.url!, "http://fixture").searchParams.get("enabled") === "true";
      response.end("{}");
    } else if (path === "/__e2e/short-expiry") {
      shortExpiry = new URL(request.url!, "http://fixture").searchParams.get("enabled") === "true";
      response.end("{}");
    } else if (path === "/__e2e/profile-hold") {
      profileHeld = new URL(request.url!, "http://fixture").searchParams.get("held") === "true";
      if (!profileHeld) profileWaiters.splice(0).forEach((release) => release());
      response.end("{}");
    } else if (path === "/__e2e/profile-mode") {
      profileMode = new URL(request.url!, "http://fixture").searchParams.get("mode") ?? "valid";
      response.end("{}");
    } else if (path === "/api/v1/oauth/profile") {
      profileRequests++;
      if (profileHeld) await new Promise<void>((resolve) => profileWaiters.push(resolve));
      if (profileMode === "unauthorized") {
        response.writeHead(401);
        response.end(JSON.stringify({ code: 401 }));
      } else {
        response.end(
          JSON.stringify({
            code: 0,
            data: {
              ...(profileMode.startsWith("linked")
                ? {
                    "account-provider": {
                      customer_id: "e2e-profile-customer",
                      access_token: "e2e-profile-linked-secret",
                    },
                  }
                : {}),
              user: {
                user_id: profileMode === "mismatch" ? "different-user" : "e2e-cn-pixcode-user",
                name: "CN User",
              },
            },
          }),
        );
      }
    } else if (path === "/__e2e/cn-ready") {
      cnReady = new URL(request.url!, "http://fixture").searchParams.get("ready") !== "false";
      response.end("{}");
    } else if (path === "/__e2e/hold-poll") {
      pollingEnabled = false;
      response.end("{}");
    } else if (path.startsWith("/__e2e/clock/")) {
      const mode = path.split("/").at(-1);
      clockMode =
        mode === "backward" ||
        mode === "forward" ||
        mode === "fast-clock" ||
        mode === "expired-init"
          ? mode
          : null;
      response.end("{}");
    } else if (path === "/__e2e/enable-poll") {
      pollingEnabled = true;
      response.end("{}");
    } else if (path === "/__e2e/disable-poll") {
      pollingEnabled = false;
      failPolling = false;
      response.end("{}");
    } else if (path === "/__e2e/fail-poll") {
      pollingEnabled = true;
      failPolling = true;
      response.end("{}");
    } else if (path === "/__e2e/complete-token") {
      tokenResponse?.end(
        JSON.stringify({
          code: 0,
          data: {
            token: "cancelled-jwt",
            user: { user_id: "e2e-exchange-user", name: "Exchange User" },
            zai: { access_token: "cancelled-zai-oauth" },
            // Neither new correlation fields nor future extensions can be leaked via the response log. Only synthetic credentials are used here.
            "account-provider": {
              customer_id: "e2e-associated-customer",
              access_token: "e2e-associated-account-provider-secret",
            },
            extension: { secret: "e2e-response-extension-secret" },
          },
        }),
      );
      tokenResponse = undefined;
      response.end("{}");
    } else if (path === "/__e2e/fail-token") {
      tokenResponse?.writeHead(500);
      tokenResponse?.end('{"code":500,"msg":"controlled exchange failure"}');
      tokenResponse = undefined;
      response.end("{}");
    } else if (path === "/api/v1/oauth/cli/init") {
      let body = "";
      for await (const chunk of request) body += chunk;
      activeProvider = JSON.parse(body).provider;
      tokenRequests = 0;
      readyResponses = 0;
      pollRequests = 0;
      const serverTime = Math.floor(Date.now() / 1000);
      const expiresAt = serverTime + (clockMode === "expired-init" ? -1 : shortExpiry ? 4 : 300);
      flowExpiresAtMs = expiresAt * 1000;
      // The local clock is 394 seconds too fast (live Windows instance): Host's Date.now is moved forward when init arrives, and server_time remains unchanged.
      if (clockMode === "fast-clock")
        response.setHeader("x-e2e-clock-offset-ms", FAST_CLOCK_OFFSET_MS);
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            authorize_url:
              activeProvider === "zai_cn"
                ? "https://example.com/cn/authorize?state=e2e-race&client_id=e2e-cn-client&response_type=code&redirect_uri=https%3A%2F%2Fexample.com%2Fcallback%2Fzai_cn"
                : "https://example.com/authorize?state=e2e-race&channel_id=desktop-launch",
            expires_at: expiresAt,
            server_time: serverTime,
            flow_id: "e2e-race",
            poll_interval_sec: 1,
          },
        }),
      );
    } else if (path === "/api/v1/oauth/token") {
      tokenRequests++;
      tokenResponse = response;
    } else if (path === "/api/auth/z/login") {
      businessExchanges++;
      // The PixCode polling results are first converted into business tokens, and the token returned by /api/auth/z/login is placed on the desktop.
      response.end(JSON.stringify({ code: 0, data: { access_token: "e2e-race-business" } }));
    } else if (path === "/api/oauth/userinfo") {
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            sub: globalSubjectProbe ? "global-upstream-subject" : "e2e-race-user",
            name: globalSubjectProbe ? "Updated Global Display" : "Race User",
          },
        }),
      );
    } else if (path === "/api/v1/client/scenes") {
      // Reason for the bug: The hidden data of the unknown path is an object, and the recommended area of ​​the draft page reads scenes as an array.
      // The workspace partially crashes with "e.find is not a function". Here an empty scene list is returned by interface contract.
      clientScenesRequests++;
      response.end('{"code":0,"msg":"","data":[]}');
    } else if (path === "/api/v1/oauth/cli/poll/e2e-race") {
      pollRequests++;
      if (shortExpiry && pollRequests === 1) {
        // The first query is suspended until the expiration date before returning, ensuring that the Host's local expiration timer clears the flow first.
        // The remaining life is calculated in whole seconds of server_time, the timer is at most about 1 second later than flowExpiresAtMs, and the suspension margin is 2.5 seconds.
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, flowExpiresAtMs + 2_500 - Date.now())),
        );
        response.end('{"code":0,"data":{"status":"pending"}}');
        return;
      }
      if (clockMode) {
        if (pollRequests === 1) {
          if (clockMode !== "fast-clock")
            response.setHeader(
              "x-e2e-clock-offset-ms",
              clockMode === "backward" ? -172800000 : 172800000,
            );
          response.end('{"code":0,"data":{"status":"pending"}}');
        } else {
          response.end(
            JSON.stringify({
              code: 0,
              data: {
                status: "ready",
                token: "e2e-clock-jwt",
                user: { user_id: "e2e-clock-user", name: "Clock User" },
                zai: { access_token: `e2e-clock-zai-${clockMode}` },
                // The old account provider main login fixture has no associated identity; partition login verifies customer_id according to the associated account contract.
                "account-provider": {
                  customer_id: "e2e-clock-customer",
                  access_token: `e2e-clock-business-${clockMode}`,
                },
              },
            }),
          );
        }
        return;
      }
      if (activeProvider === "zai_cn") {
        response.end(
          JSON.stringify({
            code: 0,
            data: cnReady
              ? {
                  status: "ready",
                  token: "e2e-cn-pixcode-jwt",
                  user: { user_id: "e2e-cn-pixcode-user", name: "CN User" },
                  zai: { user_id: "e2e-zai-user", access_token: "e30.eyJleHAiOjF9.signature" },
                  "account-provider": {
                    customer_id: "e2e-linked-customer",
                    access_token: "e2e-linked-jwt-secret",
                  },
                }
              : { status: "pending" },
          }),
        );
      } else if (!pollingEnabled || (!tokenRequests && !credentialRecovery))
        response.end('{"code":0,"data":{"status":"pending"}}');
      else if (failPolling) {
        readyResponses++;
        response.end('{"code":0,"data":{"status":"failed"}}');
      } else {
        readyResponses++;
        response.end(
          JSON.stringify({
            code: 0,
            data: {
              status: "ready",
              token: "e2e-race-jwt",
              user: { user_id: "e2e-race-user", name: "Race User" },
              zai: { access_token: "e2e-race-zai-oauth" },
            },
          }),
        );
      }
    } else {
      response.end(
        JSON.stringify({
          code: 0,
          data: { configs: {}, builtinModels: [], config_version: "oauth-race" },
        }),
      );
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("OAuth race fixture is missing a port");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const envPatch = {
    PIXCODE_E2E_OAUTH_RACE_URL: baseUrl,
    PIXCODE_CREDENTIAL_SECRET: "oauth-completion-race-fixture",
    PIXCODE_BASE_URL: baseUrl,
    PIXCODE_TEST_BASE_URL: baseUrl,
    PIXCODE_ENDPOINT_ORIGIN: baseUrl,
    // Successful login will trigger a package refresh; only covering the certificate replacement URL will still send the synthetic token to the real business domain.
    PixCode_BUSINESS_BASE_URL: baseUrl,
    PixCode_BUSINESS_LOGIN_URL: `${baseUrl}/api/auth/z/login`,
    PixCode_OAUTH_USERINFO_URL: `${baseUrl}/api/oauth/userinfo`,
  };
  const previous = Object.fromEntries(Object.keys(envPatch).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envPatch);
  return async () => {
    profileWaiters.splice(0).forEach((release) => release());
    tokenResponse?.destroy();
    const closed = new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    server.closeAllConnections();
    await closed;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
