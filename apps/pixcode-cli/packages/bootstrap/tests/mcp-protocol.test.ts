import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { McpPort } from "@pixcode/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  pixcodeMcpListResultSchema,
  pixcodeMcpListParamsSchema,
  pixcodeProtocolMethods,
  pixcodeProtocolSessionMethodContracts,
} from "@pixcode/shared";
import { listMcpServers } from "../src/pixcode-protocol/mcp.js";
import { createMcpAdapter } from "@pixcode/adapters/mcp";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

describe("mcp protocol contracts", () => {
  it("registers mcp/list", () => {
    expect(pixcodeProtocolMethods.mcpList).toBe("mcp/list");
    expect(pixcodeProtocolSessionMethodContracts[pixcodeProtocolMethods.mcpList]).toBeDefined();
  });

  it("parses an MCP status snapshot", () => {
    const parsed = pixcodeMcpListResultSchema.parse({
      statuses: {
        filesystem: {
          status: "disconnected",
          transport: "stdio",
          toolCount: 0,
          updatedAt: "2026-06-23T00:00:00.000Z",
        },
      },
    });

    expect(parsed.statuses.filesystem?.status).toBe("disconnected");
  });

  it("defaults mcp/list mode to connect and accepts status-only mode", () => {
    expect(
      pixcodeMcpListParamsSchema.parse({
        workspace: {
          workspaceKey: "/tmp/project",
          workspacePath: "/tmp/project",
        },
      }).mode,
    ).toBe("connect");

    expect(
      pixcodeMcpListParamsSchema.parse({
        workspace: {
          workspaceKey: "/tmp/project",
          workspacePath: "/tmp/project",
        },
        mode: "status",
      }).mode,
    ).toBe("status");
  });

  it("rejects invalid MCP status values", () => {
    expect(() =>
      pixcodeMcpListResultSchema.parse({
        statuses: {
          broken: {
            status: "unknown",
            transport: "stdio",
            toolCount: 0,
            updatedAt: "2026-06-23T00:00:00.000Z",
          },
        },
      }),
    ).toThrow();
  });

  it("parses HTTP MCP OAuth client credentials in protocol params", () => {
    const parsed = pixcodeMcpListParamsSchema.parse({
      workspace: {
        workspaceKey: "/tmp/project",
        workspacePath: "/tmp/project",
      },
      mcpServers: [
        {
          name: "protected",
          type: "http",
          url: "https://mcp.example.test/mcp",
          headers: [],
          oauth: {
            type: "client_credentials",
            clientId: "pixcode-client",
            clientSecret: "secret",
            scope: "mcp:tools",
          },
        },
      ],
    });

    expect(parsed.mcpServers?.[0]).toMatchObject({
      name: "protected",
      oauth: {
        type: "client_credentials",
        clientId: "pixcode-client",
      },
    });
  });

  it("parses HTTP MCP OAuth authorization code in protocol params", () => {
    const parsed = pixcodeMcpListParamsSchema.parse({
      workspace: {
        workspaceKey: "/tmp/project",
        workspacePath: "/tmp/project",
      },
      mcpServers: [
        {
          name: "figma",
          type: "http",
          url: "https://mcp.figma.com/mcp",
          headers: [],
          oauth: {
            type: "authorization_code",
            clientName: "PixCode",
            redirectPath: "/oauth/callback/mcp/figma",
            scope: "mcp:connect",
          },
        },
      ],
    });

    expect(parsed.mcpServers?.[0]).toMatchObject({
      name: "figma",
      oauth: {
        type: "authorization_code",
        clientName: "PixCode",
        redirectPath: "/oauth/callback/mcp/figma",
        scope: "mcp:connect",
      },
    });
  });
});

// Bugfix regression: mcp/list for setting page refresh must have revalidate, otherwise process-level `protocol-settings` lease
// Will hit the old entry in the connection pool and play back the old snapshot (uniformly verified and restored by the adapter).
describe("mcp/list connection revalidation", () => {
  it.each([undefined, "404"])(
    "projects internal diagnostics out of strict status responses: %s",
    async (errorCode) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-mcp-status-projection-"));
      const adapter = createMcpAdapter();
      await adapter.connectServer("disabled", { type: "stdio", command: "node", enabled: false });
      const statuses = await adapter.status();
      // Use the state shape of the real adapter, including internal keys whose value is undefined but actually exist.
      statuses.disabled!.errorCode = errorCode;
      const context = {
        deps: {
          env: { ...process.env, PIXCODE_STORAGE_DIR: join(root, "cli") },
          mcpPort: {
            status: async () => statuses,
            listTools: () => adapter.listTools(),
            connectConfiguredServers: async () => ({ statuses, tools: [] }),
            // Settings page reads will go through the workspace trust guard: intercepted statements are disconnected at the connection admission.
            disconnectServer: async () => undefined,
          },
        },
      } as unknown as PixCodeProtocolAgentServerContext;
      try {
        for (const mode of ["connect", "status"] as const) {
          const result = await listMcpServers(context, {
            workspace: { workspaceKey: root, workspacePath: root },
            mcpServers: [],
            mode,
          });
          expect(result.statuses.disabled).toMatchObject({
            status: "disabled",
            transport: "stdio",
            toolCount: 0,
          });
          expect(result.statuses.disabled).not.toHaveProperty("errorCode");
        }
        const connecting = Promise.withResolvers<{ statuses: typeof statuses; tools: [] }>();
        context.deps.mcpPort!.connectConfiguredServers = () => connecting.promise;
        statuses.disabled!.status = "connecting";
        statuses.disabled!.authorization = {
          type: "oauth_authorization_code",
          authorizationUrl: "https://auth.example.test/authorize",
          startedAt: new Date().toISOString(),
        };
        try {
          const pending = await listMcpServers(context, {
            workspace: { workspaceKey: root, workspacePath: root },
            mcpServers: [],
            mode: "connect",
          });
          expect(pending.statuses.disabled).toMatchObject({
            status: "connecting",
            authorization: statuses.disabled!.authorization,
          });
          expect(pending.statuses.disabled).not.toHaveProperty("errorCode");
        } finally {
          connecting.resolve({ statuses, tools: [] });
        }
      } finally {
        await adapter.close();
        await rm(root, { force: true, recursive: true });
      }
    },
  );

  it("asks the pool to revalidate on the default connect mode and skips it for status mode", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-mcp-list-revalidate-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "cli");
    const connectConfiguredServers = vi.fn(async () => ({ statuses: {}, tools: [] }));
    const status = vi.fn(async () => ({}));
    const mcpPort = {
      callTool: vi.fn(),
      close: vi.fn(async () => undefined),
      connectConfiguredServers,
      connectServer: vi.fn(),
      disconnectServer: vi.fn(),
      listTools: vi.fn(async () => []),
      status,
    } as unknown as McpPort;
    const context = {
      deps: { env: process.env, mcpPort },
    } as unknown as PixCodeProtocolAgentServerContext;
    const params = {
      mcpServers: [],
      workspace: { workspaceKey: root, workspacePath: root },
    };

    try {
      await listMcpServers(context, params);
      expect(connectConfiguredServers).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          oauthAuthorizationTimeoutMs: 5_000,
          returnOnAuthorizationRequired: true,
          revalidate: true,
        }),
      );

      connectConfiguredServers.mockClear();
      await listMcpServers(context, { ...params, mode: "status" });
      expect(connectConfiguredServers).not.toHaveBeenCalled();
    } finally {
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });
});

import { convertToPixCodeAgentMcpServer, pixcodeProtocolMcpServerSchema } from "@pixcode/shared";
import { protocolMcpServersToRuntimeMcpConfig } from "../src/pixcode-protocol/protocol-mcp-config.js";

it("preserves workspace provenance and cwd from Host DTO to runtime; rejects arbitrary runtime source", () => {
  const dto = convertToPixCodeAgentMcpServer(
    "probe",
    { type: "stdio", command: "node", cwd: "tools", args: ["server.mjs"], env: { TEST: "1" } },
    "workspace",
  );
  const parsed = pixcodeProtocolMcpServerSchema.parse(dto);
  expect(protocolMcpServersToRuntimeMcpConfig([parsed])?.servers.probe).toMatchObject({
    source: { kind: "workspace" },
    cwd: "tools",
    env: { TEST: "1" },
  });
  expect(pixcodeProtocolMcpServerSchema.safeParse({ ...dto, source: { kind: "user" } }).success).toBe(
    false,
  );
});

it("waits briefly for non-auth connecting servers to settle before returning a pending OAuth snapshot", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-mcp-oauth-settle-"));
  const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
  process.env.PIXCODE_STORAGE_DIR = join(root, "cli");
  const connecting = Promise.withResolvers<{ statuses: Record<string, McpServerStatus>; tools: [] }>();
  const statuses: Record<string, McpServerStatus> = {
    canva: {
      status: "connecting",
      transport: "http",
      toolCount: 0,
      updatedAt: new Date().toISOString(),
      authorization: {
        type: "oauth_authorization_code",
        authorizationUrl: "https://auth.example.test/authorize",
        startedAt: new Date().toISOString(),
      },
    },
    localStdio: {
      status: "connecting",
      transport: "stdio",
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    },
  };
  let statusCalls = 0;
  const mcpPort = {
    callTool: vi.fn(),
    close: vi.fn(async () => undefined),
    connectConfiguredServers: vi.fn(() => connecting.promise),
    connectServer: vi.fn(),
    disconnectServer: vi.fn(),
    listTools: vi.fn(async () => []),
    status: vi.fn(async () => {
      statusCalls += 1;
      if (statusCalls >= 2) {
        statuses.localStdio = {
          status: "connected",
          transport: "stdio",
          toolCount: 3,
          updatedAt: new Date().toISOString(),
        };
      }
      return statuses;
    }),
  } as unknown as McpPort;
  const context = {
    deps: { env: process.env, mcpPort },
  } as unknown as PixCodeProtocolAgentServerContext;
  try {
    const result = await listMcpServers(context, {
      workspace: { workspaceKey: root, workspacePath: root },
      mcpServers: [],
      mode: "connect",
    });
    expect(statusCalls).toBeGreaterThanOrEqual(2);
    expect(result.statuses.localStdio).toMatchObject({ status: "connected", toolCount: 3 });
    expect(result.statuses.canva?.authorization?.authorizationUrl).toBe(
      "https://auth.example.test/authorize",
    );
  } finally {
    connecting.resolve({ statuses, tools: [] });
    if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
    else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
    await rm(root, { force: true, recursive: true });
  }
});
