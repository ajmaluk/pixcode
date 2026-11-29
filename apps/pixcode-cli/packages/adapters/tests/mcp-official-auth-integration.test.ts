/* fake official Plugin + end-to-end verification of fake Streamable HTTP MCP.
 *
 * Cover the real link: Plugin analysis -> provenance -> trusted Origin verification -> tools/call dynamic identity header injection ->
 * Anonymous initialize / tools/list with the actual request headers of protected tools/call and verify that the official auth path is not created
 * OAuth session (spec §6.3.1).
 *
 * fake fixture only exists in the test directory and does not enter OFFICIAL_PLUGIN_DEFINITIONS/SEA asset/
 * desktop bundle / remote prebuild manifest.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  McpServerConfig,
  OfficialMcpAuthHeadersPort,
  OfficialMcpTrustedOriginRegistry,
} from "@pixcode/contracts";
import { createMcpAdapter } from "../src/mcp/index.js";
import { createNodePluginAdapter } from "../src/plugins/index.js";

const PLUGIN_NAME = "pixcode-official-http-mcp";
const MCP_KEY = "fake-official-search";
const TOOL_NAME = "fake_search";

const IDENTITY_HEADERS = {
  Authorization: "Bearer fake-jwt",
  "Account-Organization": "org-1",
  "Account-Project": "project-1",
  "Account-Target-Type": "TEAM",
  "X-Account-Authorization": "Bearer fake-maas-jwt",
};

interface ReceivedRequest {
  headers: Record<string, string | string[] | undefined>;
  method: string;
  rpcMethod?: string;
}

let server: Server;
let origin: string;
let requests: ReceivedRequest[];
let tempDir: string;
/** The x-request-id returned by each response from the server is recorded according to the rpc method for assertion comparison. */
let emittedRequestIds: Array<{ requestId: string; rpcMethod?: string }>;
/** When set to true, tools/call returns in-band failure (HTTP 200 + isError), simulating quota exhaustion. */
let toolCallReturnsInBandError: boolean;

/** Minimal Streamable HTTP MCP server: only implements the four protocol actions required for this test. */
function createFakeMcpServer(): Server {
  return createServer((request, response) => {
    if (request.method === "GET") {
      // The official MCP does not enable server-side push streaming in the first phase: GET returns 405, and the SDK continues normally as "push streaming is not supported".
      requests.push({ headers: request.headers, method: "GET" });
      response.writeHead(405).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const message = raw ? (JSON.parse(raw) as { id?: unknown; method?: string }) : {};
      requests.push({
        headers: request.headers,
        method: "POST",
        ...(message.method ? { rpcMethod: message.method } : {}),
      });

      if (message.method === "notifications/initialized") {
        // Returning 202 is the MCP convention, and it is also the trigger point for the SDK to try to enable GET push streaming.
        response.writeHead(202).end();
        return;
      }

      const result =
        message.method === "initialize"
          ? {
              capabilities: { tools: {} },
              protocolVersion: "2025-06-18",
              serverInfo: { name: "fake-official-mcp", version: "0.0.1" },
            }
          : message.method === "tools/list"
            ? {
                tools: [
                  {
                    description: "fake official search",
                    inputSchema: { properties: {}, type: "object" },
                    name: TOOL_NAME,
                  },
                ],
              }
            : message.method === "tools/call"
              ? request.headers.authorization === undefined
                ? {
                    content: [
                      {
                        text: '{"error_code":"coding_plan_required","message":"coding plan required"}',
                        type: "text",
                      },
                    ],
                    isError: true,
                  }
                : toolCallReturnsInBandError
                  ? {
                      content: [
                        {
                          text: '{"error_code":"quota_exceeded","message":"daily quota exceeded"}',
                          type: "text",
                        },
                      ],
                      isError: true,
                    }
                  : { content: [{ text: "fake result", type: "text" }] }
              : {};

      // The real server is generated and brought back by logx.RequestID(), and the client can only read from the response header.
      const requestId = `req-${emittedRequestIds.length + 1}`;
      emittedRequestIds.push({
        requestId,
        ...(message.method ? { rpcMethod: message.method } : {}),
      });
      response.writeHead(200, { "content-type": "application/json", "x-request-id": requestId });
      response.end(JSON.stringify({ id: message.id ?? null, jsonrpc: "2.0", result }));
    });
  });
}

beforeEach(async () => {
  requests = [];
  emittedRequestIds = [];
  toolCallReturnsInBandError = false;
  server = createFakeMcpServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  tempDir = await mkdtemp(join(tmpdir(), "pixcode-official-mcp-e2e-"));
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(tempDir, { force: true, recursive: true });
});

/** Write out the fake official Plugin fixture, and inject the URL into the loopback endpoint through the template variable. */
async function discoverFakeOfficialPlugin(): Promise<{
  config: McpServerConfig;
  runtimeName: string;
}> {
  const pluginRoot = join(tempDir, PLUGIN_NAME);
  await mkdir(join(pluginRoot, ".pixcode-plugin"), { recursive: true });
  await writeFile(
    join(pluginRoot, ".pixcode-plugin", "plugin.json"),
    JSON.stringify({ name: PLUGIN_NAME }),
  );
  await writeFile(
    join(pluginRoot, ".mcp.json"),
    JSON.stringify({
      mcpServers: {
        [MCP_KEY]: {
          auth: { provider: "jwt_token", type: "pixcode_official" },
          timeoutMs: 30_000,
          type: "http",
          url: "${PIXCODE_FAKE_OFFICIAL_MCP_URL}",
        },
      },
    }),
  );

  const outcome = await createNodePluginAdapter({
    storageRoot: join(tempDir, "plugins"),
  }).discoverPlugins({
    config: { dirs: [pluginRoot], enabled: true, enabledPlugins: {}, options: {} },
    env: { PIXCODE_FAKE_OFFICIAL_MCP_URL: `${origin}/mcp` },
    storageRoot: join(tempDir, "plugins"),
    workingDirectory: tempDir,
  });

  const runtimeName = `plugin:${PLUGIN_NAME}:${MCP_KEY}`;
  const config = outcome.mcpServers[runtimeName];
  if (!config) {
    throw new Error(
      `fixture plugin did not produce an MCP config; diagnostics: ${JSON.stringify(outcome.diagnostics)}`,
    );
  }
  return { config, runtimeName };
}

function authPort(): OfficialMcpAuthHeadersPort & { calls: number } {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    resolveHeaders: async () => {
      calls += 1;
      return { headers: IDENTITY_HEADERS, ok: true };
    },
  };
}

function loopbackRegistry(pluginId: string): OfficialMcpTrustedOriginRegistry {
  // Loopback exceptions are only provided through dependency injection in tests and are not written into the official manifest.
  return {
    isTrusted: async (input) => ({
      trusted: input.pluginId === pluginId && input.mcpKey === MCP_KEY && input.origin === origin,
    }),
  };
}

describe("official mcp end-to-end over a fake plugin and fake HTTP MCP", () => {
  it("OMCP-CALL-001: carries identity on discovery, listing, probes, and tools/call", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    const port = authPort();
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        authHeadersPort: port,
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      const status = await adapter.connectServer(runtimeName, config);
      expect(status.status).toBe("connected");

      const tools = await adapter.listTools();
      expect(tools.map((tool) => tool.toolName)).toContain(TOOL_NAME);
      // SG-02: The results of the http official MCP come from the PixCode backend that has verified the origin, so the results can be endorsed
      // (The UI will display the quota exhaustion/no package prompt accordingly). stdio is not set, see stdio-meta use case.
      expect(tools[0]?.official).toBe(true);

      const result = await adapter.callTool({ serverName: runtimeName, toolName: TOOL_NAME });
      expect(result.isError).not.toBe(true);

      const posts = requests.filter((entry) => entry.method === "POST");
      expect(posts.length).toBeGreaterThanOrEqual(3);
      const rpcMethods = posts.map((entry) => entry.rpcMethod);
      expect(rpcMethods).toContain("initialize");
      expect(rpcMethods).toContain("tools/call");

      expect(requests.filter((entry) => entry.rpcMethod === "tools/call")).toHaveLength(1);
      for (const entry of requests) {
        expect(entry.headers["authorization"]).toBe("Bearer fake-jwt");
        expect(entry.headers["x-account-authorization"]).toBe("Bearer fake-maas-jwt");
        expect(entry.headers["x-coding-plan-api-key"]).toBeUndefined();
        expect(entry.headers["account-target-type"]).toBe("TEAM");
        expect(entry.headers["account-organization"]).toBe("org-1");
        expect(entry.headers["account-project"]).toBe("project-1");
      }
      expect(port.calls).toBe(requests.length);

      // Fact check for §6.3.4: SDK will indeed try GET push after initialized receives 202,
      // Server-side 405 lets it give up safely without affecting the connection (connected was asserted above).
      // The fact of §6.3.4 is solidified: after initialized receives 202, SDK will try to open GET push stream exactly once.
      // The server 405 allows it to safely give up without retrying (connected has been asserted above). This is how "disable push streaming" is implemented.
      expect(requests.filter((entry) => entry.method === "GET").length).toBe(1);
    } finally {
      await adapter.close();
    }
  });

  it("OMCP-013: creates no OAuth session and reports no authorization prompt", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    let authorizationRequired = 0;
    let openedAuthorizationUrl = 0;
    const adapter = createMcpAdapter({
      mcpOAuth: {
        onAuthorizationRequired: () => {
          authorizationRequired += 1;
        },
        openAuthorizationUrl: async () => {
          openedAuthorizationUrl += 1;
        },
      },
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      const status = await adapter.connectServer(runtimeName, config);
      expect(status.status).toBe("connected");
      // The official authentication path must completely bypass OAuth: no authorization callback, no authorizationUrl
      expect(status.authorization).toBeUndefined();
      expect(authorizationRequired).toBe(0);
      expect(openedAuthorizationUrl).toBe(0);
    } finally {
      await adapter.close();
    }
  });

  it("OMCP-014: fails closed on 401 without falling back to an OAuth prompt", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    // Have the fake server return 401 for all POSTs
    await new Promise<void>((resolve) => server.close(() => resolve()));
    server = createServer((request, response) => {
      requests.push({ headers: request.headers, method: request.method ?? "" });
      response.writeHead(401, { "x-request-id": "req-auth-rejected" }).end();
    });
    await new Promise<void>((resolve) =>
      server.listen(Number(new URL(origin).port), "127.0.0.1", resolve),
    );

    let authorizationRequired = 0;
    const adapter = createMcpAdapter({
      mcpOAuth: {
        onAuthorizationRequired: () => {
          authorizationRequired += 1;
        },
      },
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      const status = await adapter.connectServer(runtimeName, config);
      expect(status.status).toBe("failed");
      expect(status.error).toBe(
        "Version negotiation probe failed: official MCP rejected the current credential - req-auth-rejected",
      );
      expect(status.authorization).toBeUndefined();
      expect(authorizationRequired).toBe(0);
      // 401 Retry at most once: No spin
      expect(requests.filter((entry) => entry.method === "POST").length).toBeLessThanOrEqual(2);
    } finally {
      await adapter.close();
    }
  });

  it("OMCP-003: fails closed when the endpoint origin is not in the trusted registry", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: { isTrusted: async () => ({ trusted: false }) },
      },
      workingDirectory: tempDir,
    });

    try {
      const status = await adapter.connectServer(runtimeName, config);
      expect(status.status).toBe("failed");
      expect(requests).toHaveLength(0);
    } finally {
      await adapter.close();
    }
  });

  it("projects connection-stage server diagnostics into the failed status", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    server = createServer((request, response) => {
      requests.push({ headers: request.headers, method: request.method ?? "" });
      response
        .writeHead(400, {
          "content-type": "application/json",
          "x-request-id": "req-settings-3001",
        })
        .end(JSON.stringify({ code: 3001, msg: "parameter error" }));
    });
    await new Promise<void>((resolve) =>
      server.listen(Number(new URL(origin).port), "127.0.0.1", resolve),
    );
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      await expect(adapter.connectServer(runtimeName, config)).resolves.toMatchObject({
        failureKind: "server_not_found",
        serverRequestId: "req-settings-3001",
        status: "failed",
      });
    } finally {
      await adapter.close();
    }
  });

  it("records the stable failure kind in the failure log, not only the message", async () => {
    // The categories specified in spec §6.3.3 must be available in grep:message text. Most categories do not appear in the text.
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const logs: Array<{ context?: Record<string, unknown>; message: string }> = [];
    const logger = {
      child: () => logger,
      debug: () => {},
      error: () => {},
      info: () => {},
      warn: (message: string, context?: Record<string, unknown>) => {
        logs.push({ ...(context ? { context } : {}), message });
      },
    };
    const adapter = createMcpAdapter({
      logger: logger as unknown as Parameters<typeof createMcpAdapter>[0]["logger"],
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: { isTrusted: async () => ({ trusted: false }) },
      },
      workingDirectory: tempDir,
    });
    try {
      await adapter.connectServer(runtimeName, config);
      const failure = logs.find((entry) => entry.context?.["event"] === "mcp.server.failed");
      // The message is packaged by the SDK as "Version negotiation probe failed: ...", the classification must still be grep
      expect(failure?.context?.["officialAuthKind"]).toBe("official_mcp_origin_untrusted");
    } finally {
      await adapter.close();
    }
  });

  it("records official_auth_rejected when the backend keeps returning 401", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    server = createServer((request, response) => {
      requests.push({ headers: request.headers, method: request.method ?? "" });
      response.writeHead(401).end();
    });
    await new Promise<void>((resolve) =>
      server.listen(Number(new URL(origin).port), "127.0.0.1", resolve),
    );

    const logs: Array<{ context?: Record<string, unknown>; message: string }> = [];
    const logger = {
      child: () => logger,
      debug: () => {},
      error: () => {},
      info: () => {},
      warn: (message: string, context?: Record<string, unknown>) => {
        logs.push({ ...(context ? { context } : {}), message });
      },
    };
    const adapter = createMcpAdapter({
      logger: logger as unknown as Parameters<typeof createMcpAdapter>[0]["logger"],
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });
    try {
      await adapter.connectServer(runtimeName, config);
      const failure = logs.find((entry) => entry.context?.["event"] === "mcp.server.failed");
      expect(failure?.context?.["officialAuthKind"]).toBe("official_auth_rejected");
    } finally {
      await adapter.close();
    }
  });

  it("carries the server request id into an in-band tool failure result and log", async () => {
    // in-band Failure (quota exhausted, no package) Yes HTTP 200 + isError:wrapper of non 2xx warn Not covered,
    // The request id can only be seen by the wrapper, so it must be associated back to the tool result by span.
    toolCallReturnsInBandError = true;
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    const logs: Array<{ context?: Record<string, unknown>; message: string }> = [];
    const logger = {
      child: () => logger,
      debug: () => {},
      error: () => {},
      info: () => {},
      warn: (message: string, context?: Record<string, unknown>) => {
        logs.push({ ...(context ? { context } : {}), message });
      },
    };
    const adapter = createMcpAdapter({
      logger: logger as unknown as Parameters<typeof createMcpAdapter>[0]["logger"],
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      expect((await adapter.connectServer(runtimeName, config)).status).toBe("connected");
      const result = await adapter.callTool({
        serverName: runtimeName,
        toolName: TOOL_NAME,
        trace: { spanId: "span-quota-1", traceId: "trace-session-1" },
      });

      expect(result.isError).toBe(true);
      const expected = emittedRequestIds.find((entry) => entry.rpcMethod === "tools/call");
      expect(expected?.requestId).toBeTruthy();
      expect(result._meta?.["pixcode/officialMcpServerRequestId"]).toBe(expected?.requestId);

      // The production log level is Info, so this must be warn, not just debug.
      const failure = logs.find((entry) => entry.context?.["event"] === "mcp.tool.call");
      expect(failure?.context).toMatchObject({
        isError: true,
        serverRequestId: expected?.requestId,
        status: "failed",
      });
    } finally {
      await adapter.close();
    }
  });

  it("omits the request id when the call succeeds or cannot be correlated", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        authHeadersPort: authPort(),
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      await adapter.connectServer(runtimeName, config);

      // Success path: id is not included in the result to avoid filling _meta with troubleshooting fields every time it is called.
      const ok = await adapter.callTool({
        serverName: runtimeName,
        toolName: TOOL_NAME,
        trace: { spanId: "span-ok", traceId: "trace-session-1" },
      });
      expect(ok._meta?.["pixcode/officialMcpServerRequestId"]).toBeUndefined();

      // If there is no span that can be associated, Ningque will not guess: never post the id of the "last response".
      toolCallReturnsInBandError = true;
      const failed = await adapter.callTool({ serverName: runtimeName, toolName: TOOL_NAME });
      expect(failed.isError).toBe(true);
      expect(failed._meta?.["pixcode/officialMcpServerRequestId"]).toBeUndefined();
    } finally {
      await adapter.close();
    }
  });

  it("OMCP-CALL-002: connects and lists tools when no official auth port is injected", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });
    try {
      const status = await adapter.connectServer(runtimeName, config);
      expect(status.status).toBe("connected");
      expect((await adapter.listTools()).map((tool) => tool.toolName)).toContain(TOOL_NAME);

      const result = await adapter.callTool({ serverName: runtimeName, toolName: TOOL_NAME });
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([
        expect.objectContaining({ text: expect.stringContaining("coding_plan_required") }),
      ]);
      expect((await adapter.status())[runtimeName]?.status).toBe("connected");
    } finally {
      await adapter.close();
    }
  });

  it("re-resolves credentials after login without reconnecting", async () => {
    const { config, runtimeName } = await discoverFakeOfficialPlugin();
    const official = (config as { official: { pluginId: string } }).official;
    let loggedIn = false;
    const adapter = createMcpAdapter({
      officialMcpAuth: {
        authHeadersPort: {
          resolveHeaders: async () =>
            loggedIn
              ? { headers: IDENTITY_HEADERS, ok: true as const }
              : { ok: false as const, reason: "official_auth_unavailable" as const },
        },
        trustedOrigins: loopbackRegistry(official.pluginId),
      },
      workingDirectory: tempDir,
    });

    try {
      expect((await adapter.connectServer(runtimeName, config)).status).toBe("connected");
      const denied = await adapter.callTool({ serverName: runtimeName, toolName: TOOL_NAME });
      expect(denied.isError).toBe(true);

      loggedIn = true;
      const allowed = await adapter.callTool({ serverName: runtimeName, toolName: TOOL_NAME });
      expect(allowed.isError).not.toBe(true);
      expect((await adapter.status())[runtimeName]?.status).toBe("connected");
    } finally {
      await adapter.close();
    }
  });
});
