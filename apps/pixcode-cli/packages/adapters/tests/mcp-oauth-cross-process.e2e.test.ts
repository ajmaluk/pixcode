import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSharedPixCodeCredentialStore,
  type SharedPixCodeCredentialStore,
} from "../src/auth/shared-credentials.js";
import { publishCanonicalCredentials } from "../src/mcp/oauth-credentials.js";
import { createCredentialKeyPrefix } from "../src/mcp/oauth.js";

/**
 * Cross-process end-to-end verification: The race condition of online accidents occurs between multiple real CLI processes, and the same process test cannot be reproduced
 * "Two processes read the expired token at the same time/grab authorization at the same time" is an on-site situation. This file uses tsx to pull up the real OS
 * The child process drives the adapters source code, and the main process only hosts the fake authorization server/fake MCP and makes protocol-level assertions.
 */

const MCP_SCOPE = "mcp:tools";
const OAUTH_ACCESS_TOKEN = "cross-process-access-token";
const ROTATED_ACCESS_TOKEN = "cross-process-rotated-token";
const CHILD_TIMEOUT_MS = 60_000;

const REPO_ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const CHILD_DRIVER = fileURLToPath(
  new URL("./fixtures/mcp-oauth-child-driver.ts", import.meta.url),
);

const servers: Server[] = [];
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(closeServer));
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

interface StrictServerState {
  authorizationCodes: Map<
    string,
    { challenge: string; clientId: string; redirectUri: string }
  >;
  clients: Map<string, { redirectUris: string[] }>;
  /** Refresh token for single use; invalid_grant(rotation reuse-detection) for secondary use. */
  consumedRefreshTokens: Set<string>;
  knownRefreshTokens: Set<string>;
  refreshRequestCount: number;
  refreshRequestBodies: Array<Record<string, string>>;
  registrations: Array<Record<string, unknown>>;
  authorizationRequests: Array<Record<string, string>>;
  tokenExchanges: Array<Record<string, string>>;
}

function createState(): StrictServerState {
  return {
    authorizationCodes: new Map(),
    clients: new Map(),
    consumedRefreshTokens: new Set(),
    knownRefreshTokens: new Set(),
    refreshRequestCount: 0,
    refreshRequestBodies: [],
    registrations: [],
    authorizationRequests: [],
    tokenExchanges: [],
  };
}

interface FakeStack {
  asBaseUrl: string;
  mcpUrl: string;
  state: StrictServerState;
}

/** Fake Authorization Server + Fake Protected MCP. redirect_uri matches exactly (including port) and simulates auth.exa.ai behavior. */
async function startFakeStack(): Promise<FakeStack> {
  const state = createState();
  const stack: FakeStack = { asBaseUrl: "", mcpUrl: "", state };

  const authServer = createServer((req, res) => {
    void handleAuthServer(req, res, stack).catch(() => res.destroy());
  });
  await listen(authServer);
  stack.asBaseUrl = serverBaseUrl(authServer);

  const mcpServer = createServer((req, res) => {
    void handleMcp(req, res, stack).catch(() => res.destroy());
  });
  await listen(mcpServer);
  stack.mcpUrl = `${serverBaseUrl(mcpServer)}/mcp`;
  return stack;
}

async function handleAuthServer(
  req: IncomingMessage,
  res: ServerResponse,
  stack: FakeStack,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const state = stack.state;
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    sendJson(res, 200, {
      issuer: stack.asBaseUrl,
      authorization_endpoint: `${stack.asBaseUrl}/authorize`,
      token_endpoint: `${stack.asBaseUrl}/token`,
      registration_endpoint: `${stack.asBaseUrl}/register`,
      grant_types_supported: ["authorization_code", "refresh_token"],
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [MCP_SCOPE, "admin:tools"],
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/register") {
    const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
    state.registrations.push(body);
    const clientId = `cross-process-client-${state.registrations.length}`;
    const redirectUris = Array.isArray(body.redirect_uris)
      ? (body.redirect_uris as unknown[]).filter(
          (entry): entry is string => typeof entry === "string",
        )
      : [];
    state.clients.set(clientId, { redirectUris });
    // RFC 7591: The registration response must echo registered metadata; the SDK will perform schema verification on the response
    // (redirect_uris must be an array), only returning client_id will fail in the parsing stage.
    sendJson(res, 201, {
      ...body,
      client_id: clientId,
      client_id_issued_at: 1,
      token_endpoint_auth_method: "none",
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/authorize") {
    const params = Object.fromEntries(url.searchParams.entries());
    state.authorizationRequests.push(params);
    const clientId = params.client_id ?? "";
    const redirectUri = params.redirect_uri ?? "";
    const challenge = params.code_challenge ?? "";
    const registered = state.clients.get(clientId);
    // Exact match (including port): Do not exempt RFC 8252 port for loopback and simulate auth.exa.ai.
    if (
      !registered ||
      !redirectUri ||
      params.code_challenge_method !== "S256" ||
      !registered.redirectUris.includes(redirectUri)
    ) {
      sendJson(res, 400, { error: "invalid_request" });
      return;
    }
    const code = `auth-code-${state.authorizationRequests.length}`;
    state.authorizationCodes.set(code, { challenge, clientId, redirectUri });
    const callback = new URL(redirectUri);
    callback.searchParams.set("code", code);
    if (params.state) callback.searchParams.set("state", params.state);
    res.writeHead(302, { Location: callback.toString() });
    res.end();
    return;
  }
  if (req.method === "POST" && url.pathname === "/token") {
    const body = new URLSearchParams(await readBody(req));
    const entries = Object.fromEntries(body.entries());
    if (body.get("grant_type") === "refresh_token") {
      const refreshToken = body.get("refresh_token") ?? "";
      state.refreshRequestCount += 1;
      state.refreshRequestBodies.push(entries);
      if (
        state.consumedRefreshTokens.has(refreshToken) ||
        !state.knownRefreshTokens.has(refreshToken)
      ) {
        // Strict rotation: If the same refresh token is used twice, the entire family will be invalidated.
        sendJson(res, 400, { error: "invalid_grant" });
        return;
      }
      state.consumedRefreshTokens.add(refreshToken);
      const nextRefreshToken = `rotated-rt-${state.refreshRequestCount}`;
      state.knownRefreshTokens.add(nextRefreshToken);
      sendJson(res, 200, {
        access_token: ROTATED_ACCESS_TOKEN,
        expires_in: 3600,
        refresh_token: nextRefreshToken,
        token_type: "Bearer",
      });
      return;
    }
    const code = body.get("code") ?? "";
    const verifier = body.get("code_verifier") ?? "";
    const redirectUri = body.get("redirect_uri") ?? "";
    const issued = state.authorizationCodes.get(code);
    const actualChallenge = createHash("sha256").update(verifier).digest("base64url");
    if (
      !issued ||
      redirectUri !== issued.redirectUri ||
      actualChallenge !== issued.challenge
    ) {
      sendJson(res, 400, { error: "invalid_grant" });
      return;
    }
    state.authorizationCodes.delete(code);
    state.tokenExchanges.push(entries);
    const refreshToken = `issued-rt-${state.tokenExchanges.length}`;
    state.knownRefreshTokens.add(refreshToken);
    sendJson(res, 200, {
      access_token: OAUTH_ACCESS_TOKEN,
      expires_in: 3600,
      refresh_token: refreshToken,
      scope: MCP_SCOPE,
      token_type: "Bearer",
    });
    return;
  }
  res.writeHead(404).end();
}

async function handleMcp(
  req: IncomingMessage,
  res: ServerResponse,
  stack: FakeStack,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/.well-known/oauth-protected-resource") {
    sendJson(res, 200, {
      authorization_servers: [stack.asBaseUrl],
      resource: stack.mcpUrl,
      scopes_supported: [MCP_SCOPE],
    });
    return;
  }
  if (req.method !== "POST" || url.pathname !== "/mcp") {
    res.writeHead(404).end();
    return;
  }
  if (req.headers.authorization !== `Bearer ${OAUTH_ACCESS_TOKEN}`) {
    res.writeHead(401, {
      "WWW-Authenticate": [
        `Bearer resource_metadata="${new URL("/.well-known/oauth-protected-resource", stack.mcpUrl).href}", scope="${MCP_SCOPE}"`,
      ],
    });
    res.end();
    return;
  }
  const message = JSON.parse(await readBody(req)) as { id?: number | string; method?: string };
  if (message.method === "initialize") {
    sendJson(res, 200, {
      id: message.id,
      jsonrpc: "2.0",
      result: {
        capabilities: { tools: {} },
        protocolVersion: "2025-11-25",
        serverInfo: { name: "cross-process-mcp", version: "1.0.0" },
      },
    });
    return;
  }
  if (message.method === "tools/list") {
    // tools/list must actually return the tools: it is the last hop for the client to establish a connection, and returning an error will cause the entire connection to fail.
    sendJson(res, 200, {
      id: message.id,
      jsonrpc: "2.0",
      result: {
        tools: [
          {
            description: "cross-process ping",
            inputSchema: { properties: {}, type: "object" },
            name: "oauth_ping",
          },
        ],
      },
    });
    return;
  }
  // server/discover returns -32601: Let the modern version negotiate fall back to the legacy initialize handshake.
  if (message.method === "server/discover") {
    sendJson(res, 200, {
      error: { code: -32601, message: "Method not found" },
      id: message.id,
      jsonrpc: "2.0",
    });
    return;
  }
  sendJson(res, 202, {});
}

interface ChildResult {
  authorizationUrls?: string[];
  error?: string;
  status?: { authorization?: { authorizationUrl?: string }; status?: string; toolCount?: number };
  token?: string;
}

interface ChildHandle {
  kill(): void;
  result: Promise<ChildResult>;
}

function runChild(config: Record<string, unknown>): ChildHandle {
  // Use `node --import tsx` to have the driver run directly in this process: the tsx CLI wrapper will put its real work into
  // For child processes, the SIGKILL wrapper will only leave orphans - the orphans hold the lease and the PID is alive, and the owner-dead recycling will
  // Unable to verify. --import registers loader in the process, child.pid is the driver process itself.
  const child = spawn(process.execPath, ["--import", "tsx", CHILD_DRIVER, JSON.stringify(config)], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  const result = new Promise<ChildResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`child timed out after ${CHILD_TIMEOUT_MS}ms; stderr: ${stderr}`));
    }, CHILD_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      const jsonLine = stdout.trim().split("\n").at(-1);
      if (code !== 0 || !jsonLine) {
        reject(new Error(`child exited with ${code}; stderr: ${stderr}; stdout: ${stdout}`));
        return;
      }
      resolve(JSON.parse(jsonLine) as ChildResult);
    });
  });
  return { kill: () => child.kill("SIGKILL"), result };
}

async function createCredentials(secret: string): Promise<{
  credentialStore: SharedPixCodeCredentialStore;
  credentialsPath: string;
}> {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-mcp-oauth-cross-process-"));
  temporaryDirectories.push(directory);
  const credentialsPath = join(directory, "credentials.json");
  return {
    credentialStore: createSharedPixCodeCredentialStore({
      env: { PIXCODE_CREDENTIAL_SECRET: secret },
      filePath: credentialsPath,
    }),
    credentialsPath,
  };
}

describe("MCP OAuth cross-process end-to-end", () => {
  it("two real processes refresh one near-expiry token with exactly one network request", async () => {
    const stack = await startFakeStack();
    const { credentialStore, credentialsPath } = await createCredentials("cross-process-refresh");
    const oauthConfig = { type: "authorization_code" as const, scope: MCP_SCOPE };
    const keyPrefix = createCredentialKeyPrefix("cross", stack.mcpUrl, oauthConfig);
    stack.state.knownRefreshTokens.add("seed-rt-0");
    await publishCanonicalCredentials(credentialStore, keyPrefix, {
      clientInformation: { client_id: "seed-client" },
      // Has expired for one hour: the token() of both sub-processes will determine the expiration date and enter the lock.
      obtainedAt: Date.now() - 7_200_000,
      publishedBy: "cross-process-seed",
      tokens: {
        access_token: "stale-access-token",
        expires_in: 3600,
        refresh_token: "seed-rt-0",
        token_type: "Bearer",
      },
    });

    const config = {
      credentialsPath,
      keyPrefix,
      mcpUrl: stack.mcpUrl,
      mode: "refresh-race" as const,
      secret: "cross-process-refresh",
    };
    const racers = [runChild(config), runChild(config)];
    const [first, second] = await Promise.all(racers.map((child) => child.result));

    // The actual situation of root cause 1: two real processes are refreshed concurrently with the same rotation refresh token. After repair,
    // Cross-process file lock + intra-lock generation merging ensures that only one request reaches the token endpoint;
    // If there are two, the strict server will invalid_grant, the token family will be revoked, and the child process will fail.
    expect(first.token).toBe(ROTATED_ACCESS_TOKEN);
    expect(second.token).toBe(ROTATED_ACCESS_TOKEN);
    expect(stack.state.refreshRequestCount).toBe(1);
    expect(stack.state.refreshRequestBodies[0]?.grant_type).toBe("refresh_token");
    expect(stack.state.refreshRequestBodies[0]?.refresh_token).toBe("seed-rt-0");
    // RFC 8707 resource audience parameter must be included.
    expect(stack.state.refreshRequestBodies[0]?.resource).toBe(stack.mcpUrl);
  }, 90_000);

  it("two real processes elect one authorization leader with one DCR and one authorization URL", async () => {
    const stack = await startFakeStack();
    const { credentialsPath } = await createCredentials("cross-process-authorize");
    const config = {
      autoDrive: true,
      credentialsPath,
      mcpUrl: stack.mcpUrl,
      mode: "authorize" as const,
      secret: "cross-process-authorize",
    };

    const racers = [runChild(config), runChild(config)];
    const [first, second] = await Promise.all(racers.map((child) => child.result));

    // The on-site form of root cause 2: In the past two connections, each opened a listener, registered a client for each, and generated a client for each.
    // Authorize the URL, and the client's redirect_uris locks the respective random port. Cross-process authorization lease after repair
    // Solo flight: exactly one DCR, one authorized URL; follower observes canonical and reconnects with new credentials after the change.
    expect(first.status?.status).toBe("connected");
    expect(second.status?.status).toBe("connected");
    expect(first.status?.toolCount).toBe(1);
    expect(second.status?.toolCount).toBe(1);
    const drivenUrls = [...(first.authorizationUrls ?? []), ...(second.authorizationUrls ?? [])];
    expect(drivenUrls).toHaveLength(1);
    expect(stack.state.registrations).toHaveLength(1);
    expect(stack.state.authorizationRequests).toHaveLength(1);
    expect(stack.state.tokenExchanges).toHaveLength(1);
    // The redirect_uri registered by fresh DCR is the address actually used in the authorization request (it must be consistent under the exact matching server).
    expect(stack.state.registrations[0]?.redirect_uris).toEqual([
      stack.state.authorizationRequests[0]?.redirect_uri,
    ]);
  }, 90_000);

  it("reclaims the authorization lease and completes after the leader process is killed", async () => {
    const stack = await startFakeStack();
    const { credentialStore, credentialsPath } = await createCredentials("cross-process-kill");
    const oauthConfig = { type: "authorization_code" as const, scope: MCP_SCOPE };
    const keyPrefix = createCredentialKeyPrefix("cross", stack.mcpUrl, oauthConfig);
    const secret = "cross-process-kill";
    const leaderConfig = {
      // No, autoDrive:leader will stop waiting for the callback, and the simulated user has not yet completed authorization in the browser.
      autoDrive: false,
      credentialsPath,
      mcpUrl: stack.mcpUrl,
      mode: "authorize" as const,
      secret,
      // It must be consistent with the serverName used by the main process to calculate keyPrefix, otherwise the pending key will not be polled.
      serverName: "cross",
    };

    const leader = runChild(leaderConfig);
    // Wait for the leader to publish the pending_authorization shared key (to prove that it has entered authorization waiting).
    const pendingKey = `${keyPrefix}:pending_authorization`;
    for (let attempt = 0; attempt < 300; attempt += 1) {
      if (await credentialStore.load(pendingKey)) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(await credentialStore.load(pendingKey)).toBeTruthy();

    // SIGKILL leader: No cleaning opportunities are left. The owner file of the dead PID is in the lease directory.
    // runChild cannot be killed in a directed manner, so here we bypass the encapsulation and directly access the child process.
    leader.kill();
    await leader.result.catch(() => undefined);
    const successor = await runChild({ ...leaderConfig, autoDrive: true }).result;
    // The taker must first reclaim the lock of the dead owner, and then re-authorize the leader with fresh DCR; the code of the killed leader
    // is never exchanged (it never receives a callback), the token endpoint should only see exchange once.
    expect(successor.status?.status).toBe("connected");
    expect(successor.authorizationUrls).toHaveLength(1);
    expect(stack.state.tokenExchanges).toHaveLength(1);
    const canonicalRaw = await credentialStore.load(`${keyPrefix}:authorization_credentials`);
    expect(canonicalRaw).toBeTruthy();
    const canonical = JSON.parse(canonicalRaw ?? "{}") as {
      client_information?: { client_id?: string };
    };
    // The final release must be the client authorized by the taker this time, not the registration left by the dead leader.
    expect(canonical.client_information?.client_id).toBe("cross-process-client-2");
    expect(stack.state.registrations).toHaveLength(2);
  }, 90_000);

  it("completes authorization that outlasts the caller budget (incident timeline replay)", async () => {
    // Live: 2026-08-11 Real-person authorization takes about 74 seconds, and the session budget is only 15 seconds. Old implementation after 15 seconds
    // If the listener is closed, authorization will fail; the new implementation budget only constrains the caller to wait, and the transaction continues to survive.
    // Scaling in proportion: the caller budget is 100ms, and the "user" takes 1500ms to complete the authorization.
    const stack = await startFakeStack();
    const { credentialStore, credentialsPath } = await createCredentials("cross-process-budget");
    const secret = "cross-process-budget";
    const { createMcpAdapter } = await import("../src/mcp/index.js");
    const adapter = createMcpAdapter({
      mcpOAuth: {
        credentialStore,
        openAuthorizationUrl: async ({ authorizationUrl }) => {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          const response = await fetch(authorizationUrl, { redirect: "manual" });
          const location = response.headers.get("location");
          if (location) await fetch(location);
        },
      },
    });

    try {
      const budgeted = await adapter.connectServer(
        "budget",
        { type: "http", url: stack.mcpUrl, oauth: { type: "authorization_code", scope: MCP_SCOPE } },
        { oauthAuthorizationTimeoutMs: 500 },
      );
      // When the budget is reached, only the snapshot: connecting + authorization URL is returned, and the transaction is not killed.
      expect(budgeted.status).toBe("connecting");
      expect(budgeted.authorization?.authorizationUrl).toContain(stack.asBaseUrl);

      let final = budgeted;
      for (let attempt = 0; attempt < 100 && final.status !== "connected"; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        final = (await adapter.status()).budget ?? final;
      }
      expect(final.status).toBe("connected");
      expect(final.toolCount).toBe(1);
      expect(stack.state.registrations).toHaveLength(1);
      expect(stack.state.authorizationRequests).toHaveLength(1);
      expect(stack.state.tokenExchanges).toHaveLength(1);
    } finally {
      await adapter.close();
    }
  }, 90_000);
});

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function listen(server: Server): Promise<Server> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return server;
}

function serverBaseUrl(server: Server): string {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server is not listening on TCP");
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
