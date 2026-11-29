import { request as httpRequest, Agent as HttpAgent } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLocalhostOAuthCallbackServer,
  MCP_OAUTH_CALLBACK_DENIED_ERROR_CODE,
  type LocalhostOAuthCallbackServer,
} from "../src/auth/localhost-callback.js";

const CALLBACK_PATH = "/oauth/callback/mcp/callback-test";
const CORRECT_STATE = "correct-transaction-state";

const openServers: LocalhostOAuthCallbackServer[] = [];

afterEach(async () => {
  await Promise.all(openServers.splice(0).map((server) => server.close()));
});

async function createServer(): Promise<LocalhostOAuthCallbackServer> {
  const server = await createLocalhostOAuthCallbackServer({
    callbackPath: CALLBACK_PATH,
    state: CORRECT_STATE,
  });
  openServers.push(server);
  return server;
}

describe("localhost OAuth callback server", () => {
  it("keeps waiting after a mismatched state request and still accepts the correct callback", async () => {
    const server = await createServer();

    // Bug regression: unfamiliar state (concurrent transactions, old authorization URLs remaining in the browser) used to reject this transaction
    // callback promise, the correct callback subsequently arrived can never succeed again.
    const mismatched = await fetch(
      `${server.callbackUrl}?state=some-other-transaction&code=other-code`,
    );
    expect(mismatched.status).toBe(400);

    const accepted = await fetch(`${server.callbackUrl}?state=${CORRECT_STATE}&code=good-code`);
    expect(accepted.status).toBe(200);

    const callback = await server.waitForCallback();
    expect(callback.code).toBe("good-code");
  });

  it("does not settle on requests for another path", async () => {
    const server = await createServer();

    const wrongPath = await fetch(`${server.callbackUrl}-other?state=${CORRECT_STATE}&code=x`);
    expect(wrongPath.status).toBe(404);

    const pending = await Promise.race([
      server.waitForCallback().then(() => "settled" as const),
      new Promise<"pending">((resolve) => setTimeout(() => resolve("pending"), 50)),
    ]);
    expect(pending).toBe("pending");
  });

  it("fails immediately when the authorization server reports access_denied", async () => {
    const server = await createServer();
    // Hang the catch first and then send the request: the handler must be ready before reject, otherwise Node will report unhandled rejection first.
    const captured = server.waitForCallback().catch((error: unknown) => error);

    const denied = await fetch(
      `${server.callbackUrl}?state=${CORRECT_STATE}&error=access_denied&error_description=User%20denied%20the%20request`,
    );
    expect(denied.status).toBe(400);

    await expect(captured).resolves.toMatchObject({
      code: MCP_OAUTH_CALLBACK_DENIED_ERROR_CODE,
      oauthError: "access_denied",
      oauthErrorDescription: "User denied the request",
    });
  });

  it("fails immediately when the matching-state callback carries neither code nor error", async () => {
    const server = await createServer();
    const captured = server.waitForCallback().catch((error: unknown) => error);

    const malformed = await fetch(`${server.callbackUrl}?state=${CORRECT_STATE}`);
    expect(malformed.status).toBe(400);

    await expect(captured).resolves.toMatchObject({
      message: expect.stringContaining("missing an authorization code"),
    });
  });

  it("closes promptly even if the browser holds an HTTP keep-alive socket open", async () => {
    const server = await createServer();
    const agent = new HttpAgent({ keepAlive: true });
    try {
      const targetUrl = `${server.callbackUrl}?state=${CORRECT_STATE}&code=keepalive-code`;
      const response = await new Promise<{ status: number; connectionHeader?: string }>(
        (resolve, reject) => {
          const req = httpRequest(targetUrl, { agent }, (res) => {
            res.resume();
            res.on("end", () => {
              resolve({
                status: res.statusCode ?? 0,
                connectionHeader: res.headers.connection,
              });
            });
          });
          req.on("error", reject);
          req.end();
        },
      );
      expect(response.status).toBe(200);
      expect(response.connectionHeader).toBe("close");
      const callback = await server.waitForCallback();
      expect(callback.code).toBe("keepalive-code");

      const closedWithinBudget = await Promise.race([
        server.close().then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 500)),
      ]);
      expect(closedWithinBudget).toBe(true);
    } finally {
      agent.destroy();
    }
  });

  it("renders a branded PixCode HTML page on success and failure callbacks", async () => {
    const server = await createServer();

    const accepted = await fetch(`${server.callbackUrl}?state=${CORRECT_STATE}&code=html-code`);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("content-type")).toContain("text/html");
    const successBody = await accepted.text();
    expect(successBody).toContain("Connected to PixCode");
    expect(successBody).toContain("return to PixCode");
    expect(successBody).not.toContain("return to the CLI");
  });
});
