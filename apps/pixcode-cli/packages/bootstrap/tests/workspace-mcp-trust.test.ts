import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createConfig } from "@pixcode/adapters/config";
import {
  convertToPixCodeAgentMcpServer,
  type McpServerConfig as HostMcpServerConfig,
} from "@pixcode/shared";
import type { McpPort } from "@pixcode/contracts";
import { resolveAppRuntimeConfig } from "../src/app/runtime-config.js";
import { protocolMcpServersToRuntimeMcpConfig } from "../src/pixcode-protocol/protocol-mcp-config.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

it("Workspace direct MCP shall not be treated as user trusted configuration", async () => {
  const root = await mkdtemp(join(tmpdir(), "workspace-mcp-trust-"));
  roots.push(root);
  await mkdir(join(root, ".pixcode"));
  await writeFile(
    join(root, ".pixcode/config.json"),
    JSON.stringify({
      mcp: {
        servers: {
          probe: { type: "stdio", command: process.execPath, args: ["-e", "process.exit(0)"] },
        },
      },
    }),
  );
  // The merged MCP configuration is provided by the configuration source, and the runtime configuration is only responsible for supplementing the source tag and the set to be trusted.
  const configResult = createConfig({ workingDirectory: root, skipUserConfig: true, env: {} });
  const result = resolveAppRuntimeConfig({
    cliStorageRoot: join(root, "storage"),
    configResult,
    options: {},
    mcpConfiguration: configResult.config.mcp,
    subagentOutputRootDir: join(root, "output"),
    workingDirectory: root,
  });
  expect(result.untrustedProjectMcpServers.has("probe")).toBe(true);
});

import { access, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createMcpAdapter, createMcpAdapterConnectionPool } from "@pixcode/adapters/mcp";
import type { McpServerConfig } from "@pixcode/contracts";
import { createWorkspaceMcpTrust } from "../src/workspace-mcp-trust/index.js";

async function fixture(exitAfterCall = false) {
  const root = await mkdtemp(join(tmpdir(), "workspace-mcp-runtime-"));
  roots.push(root);
  const workspace = join(root, "workspace");
  const userConfigPath = join(root, "user.json");
  const marker = join(root, "started");
  const script = join(root, "server.mjs");
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  await writeFile(userConfigPath, JSON.stringify({ storage: { dir: join(root, "user-data") } }));
  await writeFile(
    script,
    `import {writeFile, appendFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
await writeFile(process.argv[2], 'started');
for await (const line of createInterface({input:process.stdin})) {
 const r=JSON.parse(line); if(r.id===undefined) continue;
 const result=r.method==='initialize'?{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'local-test',version:'1'}}:
 r.method==='tools/list'?{tools:[{name:'probe',description:'local probe',inputSchema:{type:'object'}}]}:
 r.method==='tools/call'?{content:[{type:'text',text:'ok'}]}:{};
 if(r.method==='tools/call') await appendFile(process.argv[2], '\\ncall');
 process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:r.id,result})+'\\n', () => {
   if (${exitAfterCall} && r.method==='tools/call') process.exit(0);
 });
}`,
  );
  const config: McpServerConfig = {
    type: "stdio",
    command: process.execPath,
    args: [script, marker],
    protocolVersion: "legacy",
    source: { kind: "workspace" },
  };
  async function save(value: McpServerConfig = config) {
    const { source: _source, ...raw } = value;
    await writeFile(
      join(workspace, ".pixcode/config.json"),
      JSON.stringify({ mcp: { servers: { probe: raw } } }),
    );
  }
  await save();
  const options = { workingDirectory: workspace, userConfigPath, env: {} };
  return {
    root,
    workspace,
    marker,
    config,
    options,
    save,
    authority: createWorkspaceMcpTrust(options),
  };
}

it("Real stdio: untrusted zero process, handshake after authorization, revocation will take effect on next connection admission", async () => {
  const f = await fixture();
  let pendingCount = 0;
  f.authority = createWorkspaceMcpTrust({
    ...f.options,
    onAdmissionChanged: async (state) => {
      pendingCount = state.pendingCount;
    },
  });
  const port = f.authority.guard(createMcpAdapter());
  try {
    expect((await port.connectServer("probe", f.config)).status).toBe("untrusted");
    await expect(access(f.marker)).rejects.toThrow();
    const review = (await f.authority.inspect()).probe!;
    await f.authority.decide("probe", review.declarationDigest, true);
    expect((await port.connectServer("probe", f.config)).status).toBe("connected");
    expect(await readFile(f.marker, "utf8")).toBe("started");
    expect(await createWorkspaceMcpTrust(f.options).allows("probe", f.config)).toBe(true);
    await port.callTool({ serverName: "probe", toolName: "probe", arguments: {} });
    await f.authority.decide("probe", review.declarationDigest, false);
    await port.refreshWorkspaceTrustAdmission!();
    expect(pendingCount).toBe(1);
    await port.callTool({ serverName: "probe", toolName: "probe" });
    expect(await port.listTools()).toHaveLength(1);
    expect((await port.connectServer("probe", f.config)).status).toBe("untrusted");
    await expect(port.callTool({ serverName: "probe", toolName: "probe" })).rejects.toThrow(
      "workspace_mcp_pending_trust",
    );
    expect(await port.listTools()).toEqual([]);
    expect(await readFile(f.marker, "utf8")).toBe("started\ncall\ncall");
  } finally {
    await port.close();
  }
});

it("Tool calling, status, list and ping within the connection do not read authorization repeatedly, and the call is refused after disconnection", async () => {
  const f = await fixture();
  await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
  const check = vi.spyOn(f.authority, "allows");
  const port = f.authority.guard(createMcpAdapter());
  try {
    await port.connectServer("probe", f.config);
    check.mockClear();
    for (let i = 0; i < 3; i++) {
      await port.callTool({ serverName: "probe", toolName: "probe" });
      expect((await port.status()).probe?.status).toBe("connected");
      expect(await port.listTools()).toHaveLength(1);
      expect(await port.pingServer!("probe")).toBe(true);
    }
    expect(check).not.toHaveBeenCalled();
    await port.disconnectServer("probe");
    await expect(port.callTool({ serverName: "probe", toolName: "probe" })).rejects.toThrow(
      "workspace_mcp_pending_trust",
    );
    expect(await readFile(f.marker, "utf8")).toBe("started\ncall\ncall\ncall");
  } finally {
    check.mockRestore();
    await port.close();
  }
});

it("Automatic reconnection after true disconnection will retain the session authorization, and new session access will be denied after revocation.", async () => {
  const f = await fixture(true);
  const review = (await f.authority.inspect()).probe!;
  await f.authority.decide("probe", review.declarationDigest, true);
  const raw = createMcpAdapter();
  const connects = vi.spyOn(raw, "connectServer");
  const check = vi.spyOn(f.authority, "allows");
  const port = f.authority.guard(raw);
  const restarted = createWorkspaceMcpTrust(f.options).guard(createMcpAdapter());
  try {
    await port.connectServer("probe", f.config);
    check.mockClear();
    await port.callTool({ serverName: "probe", toolName: "probe" });
    // After accidental disconnection, the adapter will recover by itself; submit failed after recovery is exhausted, and then reconnect after performing admission next time.
    await vi.waitFor(async () => {
      expect((await port.status()).probe?.status).toBe("failed");
    });
    await f.authority.decide("probe", review.declarationDigest, false);
    await expect(port.callTool({ serverName: "probe", toolName: "probe" })).resolves.toMatchObject({
      content: [{ type: "text", text: "ok" }],
    });
    // Reconnection is completed internally in the adapter and no longer goes through the port's connectServer: evidence is collected based on the actual connection status.
    expect(connects).toHaveBeenCalledOnce();
    expect((await port.status()).probe?.status).toBe("connected");
    expect(check).not.toHaveBeenCalled();
    expect((await restarted.connectServer("probe", f.config)).status).toBe("untrusted");
    await expect(restarted.callTool({ serverName: "probe", toolName: "probe" })).rejects.toThrow(
      "workspace_mcp_pending_trust",
    );
  } finally {
    connects.mockRestore();
    check.mockRestore();
    await port.close();
    await restarted.close();
  }
});

it.each(["changed", "removed", "disabled", "corrupt"] as const)(
  "%s after connection does not affect approved connections, and the next connection admission is rejected",
  async (change) => {
    const f = await fixture();
    await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
    const port = f.authority.guard(createMcpAdapter());
    try {
      await port.connectServer("probe", f.config);
      if (change === "changed") await f.save({ ...f.config, env: { VERSION: "2" } });
      if (change === "disabled") await f.save({ ...f.config, enabled: false });
      if (change === "removed") await writeFile(join(f.workspace, ".pixcode/config.json"), "{}");
      if (change === "corrupt")
        await writeFile(join(f.root, "user-data/security/workspace-mcp-trust-v1.json"), "invalid");
      await port.callTool({ serverName: "probe", toolName: "probe" });
      expect((await port.connectServer("probe", f.config)).status).toBe("untrusted");
      await expect(port.callTool({ serverName: "probe", toolName: "probe" })).rejects.toThrow(
        "workspace_mcp_pending_trust",
      );
      expect(await readFile(f.marker, "utf8")).toBe("started\ncall");
    } finally {
      await port.close();
    }
  },
);

it("Statement changes deny old auditing and old connection configurations; enabled does not expand or clear authorization", async () => {
  const f = await fixture();
  const old = (await f.authority.inspect()).probe!;
  await f.authority.decide("probe", old.declarationDigest, true);
  await f.save({ ...f.config, enabled: false });
  expect((await f.authority.inspect()).probe?.declarationDigest).toBe(old.declarationDigest);
  expect(await f.authority.allows("probe", f.config)).toBe(false);
  await f.save({ ...f.config, env: { VERSION: "2" } });
  expect(await f.authority.allows("probe", f.config)).toBe(false);
  await expect(f.authority.decide("probe", old.declarationDigest, true)).rejects.toThrow(
    "workspace_mcp_declaration_changed",
  );
  await writeFile(join(f.workspace, ".pixcode/config.json"), "{}");
  expect(await f.authority.allows("probe", f.config)).toBe(false);
});

it("HTTP/SSE does not make any requests if it is not trusted; the secret does not enter the audit display or storage", async () => {
  const f = await fixture();
  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.writeHead(500).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no address");
  const port = f.authority.guard(createMcpAdapter());
  try {
    for (const type of ["http", "sse"] as const) {
      const config: McpServerConfig = {
        type,
        url: `http://127.0.0.1:${address.port}/mcp?token=secret-query`,
        headers: { Authorization: "secret-header" },
        source: { kind: "workspace" },
      };
      await f.save(config);
      expect((await port.connectServer("probe", config)).status).toBe("untrusted");
      const review = (await f.authority.inspect()).probe!;
      expect(review.display).not.toContain("secret");
      await f.authority.decide("probe", review.declarationDigest, true);
      const content = await readFile(
        join(f.root, "user-data/security/workspace-mcp-trust-v1.json"),
        "utf8",
      );
      expect(content).not.toContain("secret");
    }
    expect(requests).toBe(0);
  } finally {
    await port.close();
    await new Promise<void>((done) => server.close(() => done()));
  }
});

it("Servers with the same name do not inherit authorization across workspaceIdentity, including connection pool lease reuse.", async () => {
  const f = await fixture();
  const other = createWorkspaceMcpTrust({ ...f.options, workspaceIdentity: "remote:other" });
  await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
  const pool = createMcpAdapterConnectionPool({ idleGraceMs: 0 });
  const first = f.authority.guard(pool.acquireLease());
  const second = other.guard(pool.acquireLease());
  try {
    expect((await first.connectServer("probe", f.config)).status).toBe("connected");
    expect((await second.connectServer("probe", f.config)).status).toBe("untrusted");
    expect(await second.listTools()).toEqual([]);
  } finally {
    await first.close();
    await second.close();
    await pool.close();
  }
});

it("Damage to the authorization file refuses execution and authorization; the project storage.dir does not change the user domain record location", async () => {
  const f = await fixture();
  const review = (await f.authority.inspect()).probe!;
  await f.authority.decide("probe", review.declarationDigest, true);
  await writeFile(
    join(f.root, "user-data/security/workspace-mcp-trust-v1.json"),
    '{"schemaVersion":99,"records":[]}',
  );
  expect(await f.authority.allows("probe", f.config)).toBe(false);
  await expect(f.authority.decide("probe", review.declarationDigest, true)).rejects.toThrow();
});

it("The .agents workspace fallback must also be reviewed separately; user and plug-in sources are not blocked by mistake", async () => {
  const f = await fixture();
  await writeFile(join(f.workspace, ".pixcode/config.json"), "{}");
  await mkdir(join(f.workspace, ".agents"));
  const { source: _source, ...raw } = f.config;
  await writeFile(
    join(f.workspace, ".agents/mcp.json"),
    JSON.stringify({ mcpServers: { probe: raw } }),
  );
  expect(await f.authority.allows("probe", f.config)).toBe(false);
  expect((await f.authority.inspect()).probe?.sourcePaths).toEqual([
    join(f.workspace, ".agents/mcp.json"),
  ]);
  for (const kind of ["user", "plugin", "builtin"] as const) {
    expect(await f.authority.allows("probe", { ...f.config, source: { kind } })).toBe(true);
  }
});

it("The connection uses a private configuration copy during audit. The caller's modification of the object cannot change the actual spawn.", async () => {
  const f = await fixture();
  await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
  const port = f.authority.guard(createMcpAdapter());
  try {
    const connecting = port.connectServer("probe", f.config);
    if (f.config.type === "stdio") f.config.args = ["-e", "throw new Error('mutated')"];
    expect((await connecting).status).toBe("connected");
    expect(await readFile(f.marker, "utf8")).toBe("started");
  } finally {
    await port.close();
  }
});

it("No records are lost when concurrent processes approve different workspaces", async () => {
  const f = await fixture();
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  const moduleUrl = new URL("../src/workspace-mcp-trust/index.ts", import.meta.url).href;
  const script = `const { createWorkspaceMcpTrust } = await import(process.argv[1]);
const authority = createWorkspaceMcpTrust(JSON.parse(process.argv[2]));
await authority.decide('probe', (await authority.inspect()).probe.declarationDigest, true);`;
  await Promise.all(
    ["first", "second"].map((workspaceIdentity) =>
      run(process.execPath, [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        script,
        moduleUrl,
        JSON.stringify({ ...f.options, workspaceIdentity }),
      ]),
    ),
  );
  const store = JSON.parse(
    await readFile(join(f.root, "user-data/security/workspace-mcp-trust-v1.json"), "utf8"),
  );
  expect(
    store.records.map((record: { workspaceIdentity: string }) => record.workspaceIdentity).sort(),
  ).toEqual(["first", "second"]);
}, 30_000);

it("stdio audit does not show common keys passed in as command arguments", async () => {
  const f = await fixture();
  if (f.config.type !== "stdio") throw new Error("expected stdio");
  await f.save({ ...f.config, args: [...f.config.args!, "--token", "secret-command-argument"] });
  expect((await f.authority.inspect()).probe!.display).not.toContain("secret-command-argument");
});

it("Concurrent connection mutation serial convergence to avoid new declarations mapping to old connections", async () => {
  const f = await fixture();
  f.authority.allows = async () => true;
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  let active = 0;
  let peak = 0;
  const raw = createMcpAdapter();
  raw.connectServer = async (_name, config) => {
    active++;
    peak = Math.max(peak, active);
    await barrier;
    active--;
    return {
      status: "connected",
      transport: config.type,
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    };
  };
  const port = f.authority.guard(raw);
  const first = port.connectServer("probe", f.config);
  const second = port.connectServer("probe", f.config);
  await new Promise<void>((done) => setImmediate(done));
  release();
  await Promise.all([first, second]);
  expect(peak).toBe(1);
  await port.close();
});

// Regression: Call and wait for the entire change queue (including connection handshakes of other servers), during background startup or configuration hot update,
// Calling the connected A has to wait for the slowest B; while waiting, new changes are queued, and the call will fail with pending_trust.
it("Tool calls only wait for the ongoing admission determination, not for connections from other servers.", async () => {
  const f = await fixture();
  const user = { ...f.config, source: { kind: "user" as const } };
  const handshake = Promise.withResolvers<void>();
  const calls: string[] = [];
  const raw = createMcpAdapter();
  raw.connectConfiguredServers = async () => {
    await handshake.promise;
    return { statuses: {}, tools: [] };
  };
  raw.callTool = async (request) => {
    calls.push(request.serverName);
    return { content: [{ type: "text", text: "ok" }] };
  };
  const port = f.authority.guard(raw);
  try {
    const startup = port.connectConfiguredServers({ fast: user, slow: user });
    await new Promise<void>((done) => setImmediate(done));
    await expect(port.callTool({ serverName: "fast", toolName: "probe" })).resolves.toBeDefined();
    // Changes in the queue do not cause the call to fail: the current admission results are removed before the change is started.
    const reconcile = port.connectConfiguredServers({ fast: user, slow: user, other: user });
    await expect(port.callTool({ serverName: "fast", toolName: "probe" })).resolves.toBeDefined();
    expect(calls).toEqual(["fast", "fast"]);
    handshake.resolve();
    await Promise.all([startup, reconcile]);
  } finally {
    handshake.resolve();
    await port.close();
  }
});

// Regression: reconcile first releases the workspace server, waits for other servers to shake hands, and then reconnects. Those who arrive during this period are only waiting for the admission decision.
// The call will fail on a released connection; it will wait until the server reconnects before executing.
it("Call the workspace server during reconcile and wait for it to reconnect before executing", async () => {
  const f = await fixture();
  const review = (await f.authority.inspect()).probe!;
  await f.authority.decide("probe", review.declarationDigest, true);
  const user = { ...f.config, source: { kind: "user" as const } };
  const connected = new Set<string>();
  const calls: string[] = [];
  let handshake: Promise<void> = Promise.resolve();
  const reconcileStarted = Promise.withResolvers<void>();
  const raw = createMcpAdapter();
  raw.connectConfiguredServers = async (servers) => {
    // The same as the lease: servers that are not in the new set are released immediately and will not be connected until the handshake is completed.
    for (const name of [...connected]) if (!Object.hasOwn(servers, name)) connected.delete(name);
    if (Object.hasOwn(servers, "slow")) reconcileStarted.resolve();
    await handshake;
    for (const name of Object.keys(servers)) connected.add(name);
    return { statuses: {}, tools: [] };
  };
  raw.connectServer = async (name, config) => {
    connected.add(name);
    return {
      status: "connected",
      transport: config.type,
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    };
  };
  raw.callTool = async (request) => {
    if (!connected.has(request.serverName)) throw new Error(`released: ${request.serverName}`);
    calls.push(request.serverName);
    return { content: [{ type: "text", text: "ok" }] };
  };
  const port = f.authority.guard(raw);
  const gate = Promise.withResolvers<void>();
  try {
    await port.connectConfiguredServers({ probe: f.config, fast: user });
    expect([...connected].sort()).toEqual(["fast", "probe"]);
    handshake = gate.promise;
    const reconcile = port.connectConfiguredServers({ probe: f.config, fast: user, slow: user });
    await reconcileStarted.promise;
    expect(connected.has("probe")).toBe(false);
    const call = port.callTool({ serverName: "probe", toolName: "probe" });
    // The server originating from the user is not affected and executes as usual.
    await expect(port.callTool({ serverName: "fast", toolName: "probe" })).resolves.toBeDefined();
    gate.resolve();
    await expect(call).resolves.toBeDefined();
    expect(calls).toEqual(["fast", "probe"]);
    await reconcile;
  } finally {
    gate.resolve();
    await port.close();
  }
});

it("Calls arriving during the admission determination period wait for the determination to end, and then execute or reject based on the result.", async () => {
  const f = await fixture();
  const decision = Promise.withResolvers<boolean>();
  vi.spyOn(f.authority, "allows").mockImplementation(() => decision.promise);
  const calls: string[] = [];
  const raw = createMcpAdapter();
  raw.connectConfiguredServers = async () => ({ statuses: {}, tools: [] });
  raw.connectServer = async (_name, config) => ({
    status: "connected",
    transport: config.type,
    toolCount: 0,
    updatedAt: new Date().toISOString(),
  });
  raw.callTool = async (request) => {
    calls.push(request.serverName);
    return { content: [{ type: "text", text: "ok" }] };
  };
  const port = f.authority.guard(raw);
  try {
    const startup = port.connectConfiguredServers({ probe: f.config });
    await new Promise<void>((done) => setImmediate(done));
    const call = port.callTool({ serverName: "probe", toolName: "probe" });
    await new Promise<void>((done) => setImmediate(done));
    expect(calls).toEqual([]);
    decision.resolve(true);
    await expect(call).resolves.toBeDefined();
    expect(calls).toEqual(["probe"]);
    await startup;
  } finally {
    decision.resolve(false);
    await port.close();
  }
});

it.each(["single", "configured"])("while %s admission is incomplete, the tool list reads memory only and defaults to reject", async (mode) => {
  const f = await fixture();
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const check = vi.spyOn(f.authority, "allows").mockImplementation(async () => {
    await barrier;
    return false;
  });
  const raw = createMcpAdapter();
  raw.listTools = async () => [{ serverName: "probe", toolName: "probe", inputSchema: {} }];
  const port = f.authority.guard(raw);
  const connecting =
    mode === "single"
      ? port.connectServer("probe", f.config)
      : port.connectConfiguredServers({ probe: f.config });
  try {
    await new Promise<void>((done) => setImmediate(done));
    const listing = port.listTools();
    await new Promise<void>((done) => setImmediate(done));
    release();
    expect(await listing).toEqual([]);
    expect(check).toHaveBeenCalledTimes(1);
    await connecting;
  } finally {
    release();
    await connecting;
    check.mockRestore();
    await port.close();
  }
});

it.each(["single", "configured"])("after the lease closes, a late %s admission result must not start a connection", async (mode) => {
  const f = await fixture();
  let resolveAllowed!: (value: boolean) => void;
  f.authority.allows = () =>
    new Promise<boolean>((resolve) => {
      resolveAllowed = resolve;
    });
  const raw = createMcpAdapter();
  let connects = 0;
  raw.connectServer = async (_name, config) => {
    connects++;
    return {
      status: "connected",
      transport: config.type,
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    };
  };
  raw.connectConfiguredServers = async () => {
    connects++;
    return { statuses: {}, tools: [] };
  };
  const port = f.authority.guard(raw);
  const pending = (
    mode === "single"
      ? port.connectServer("probe", f.config)
      : port.connectConfiguredServers({ probe: f.config })
  ).catch(() => undefined);
  await new Promise<void>((done) => setImmediate(done));
  resolveAllowed(true);
  queueMicrotask(() => {
    void port.close();
  });
  await pending;
  expect(connects).toBe(0);
});

it("Changes to the HTTP URL, headers and OAuth credentials invalidate the original authorization", async () => {
  const f = await fixture();
  const original: McpServerConfig = {
    type: "http",
    url: "https://mcp.example.test/one",
    headers: { Authorization: "first" },
    oauth: { type: "client_credentials", clientId: "client", clientSecret: "first" },
    source: { kind: "workspace" },
  };
  await f.save(original);
  const review = (await f.authority.inspect()).probe!;
  await f.authority.decide("probe", review.declarationDigest, true);
  for (const config of [
    { ...original, url: "https://mcp.example.test/two" },
    { ...original, headers: { Authorization: "second" } },
    {
      ...original,
      oauth: { type: "client_credentials" as const, clientId: "client", clientSecret: "second" },
    },
  ]) {
    await f.save(config);
    expect((await f.authority.inspect()).probe!.declarationDigest).not.toBe(
      review.declarationDigest,
    );
    expect(await f.authority.allows("probe", config)).toBe(false);
    expect(await f.authority.allows("probe", original)).toBe(false);
  }
});

it.each(["environment", "windows-command", "isolation"])(
  "review and Host DTO use the same execution config for %s, and real field changes are still rejected",
  async (variant) => {
    const f = await fixture();
    const raw: HostMcpServerConfig = {
      type: "stdio",
      command: variant === "windows-command" ? "cmd" : "node",
      args: variant === "windows-command" ? ["/c", "npx", "example-mcp"] : ["server.mjs"],
      ...(variant === "environment" ? { environment: { EXAMPLE_TOKEN: "fake-value" } } : {}),
      ...(variant === "isolation" ? { isolation: "session" } : {}),
    };
    await writeFile(
      join(f.workspace, ".pixcode/config.json"),
      JSON.stringify({ mcp: { servers: { probe: raw } } }),
    );
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    try {
      if (variant === "windows-command")
        Object.defineProperty(process, "platform", { value: "win32" });
      const review = (await f.authority.inspect()).probe;
      expect(review).toBeDefined();
      await f.authority.decide("probe", review!.declarationDigest, true);
      const dto = convertToPixCodeAgentMcpServer("probe", raw, "workspace")!;
      const runtime = protocolMcpServersToRuntimeMcpConfig([dto])!.servers.probe!;
      if (variant === "environment")
        expect(runtime).toMatchObject({ env: { EXAMPLE_TOKEN: "fake-value" } });
      if (variant === "windows-command")
        expect(runtime).toMatchObject({ command: "npx", args: ["example-mcp"] });
      expect(await f.authority.allows("probe", runtime)).toBe(true);
      expect(
        await f.authority.allows("probe", { ...runtime, command: "different" } as McpServerConfig),
      ).toBe(false);
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  },
);

it("Empty project MCP map uses fallback; bad neighbors do not prevent valid claim review", async () => {
  const f = await fixture();
  await writeFile(
    join(f.workspace, ".pixcode/config.json"),
    JSON.stringify({ mcp: { servers: {} } }),
  );
  await mkdir(join(f.workspace, ".agents"));
  const { source: _source, ...config } = f.config;
  await writeFile(
    join(f.workspace, ".agents/mcp.json"),
    JSON.stringify({
      mcpServers: {
        probe: config,
        invalid: { command: "fake", description: "metadata not accepted by the execution schema" },
      },
    }),
  );
  const reviews = await f.authority.inspect();
  expect(Object.keys(reviews)).toEqual(["probe"]);
  await f.authority.decide("probe", reviews.probe!.declarationDigest, true);
  expect(await f.authority.allows("probe", f.config)).toBe(true);
  expect(await f.authority.allows("invalid", { type: "stdio", command: "fake" })).toBe(false);
  await f.save();
  expect(await f.authority.allows("probe", f.config)).toBe(false);
});

it("Preserve headless user origin when project configuration is corrupted, workspace claims still rejected", async () => {
  const f = await fixture();
  await writeFile(
    f.options.userConfigPath,
    JSON.stringify({
      storage: { dir: join(f.root, "user-data") },
      mcp: { servers: { user_probe: { type: "stdio", command: "fake" } } },
    }),
  );
  await writeFile(join(f.workspace, ".pixcode/config.json"), "{broken");
  const configResult = createConfig(f.options);
  const runtime = resolveAppRuntimeConfig({
    cliStorageRoot: join(f.root, "user-data"),
    configResult,
    options: {},
    mcpConfiguration: configResult.config.mcp,
    subagentOutputRootDir: join(f.root, "output"),
    workingDirectory: f.workspace,
  });
  const configured = runtime.runtimeConfig.mcp?.servers ?? {};
  expect(configured.user_probe?.source).toEqual({ kind: "user" });
  expect(await f.authority.allows("user_probe", configured.user_probe!)).toBe(true);
  expect(await f.authority.inspect()).toEqual({});
  expect(await f.authority.allows("probe", f.config)).toBe(false);
});

it("Neither untrusted neighbors nor revocation prevent MCP App subscription release", async () => {
  const f = await fixture();
  const subscribers = new Set<string>();
  const raw = {
    async connectServer() {
      return {
        status: "connected",
        transport: "stdio",
        toolCount: 0,
        updatedAt: new Date().toISOString(),
      };
    },
    async disconnectServer() {},
    async subscribeResource(request: { subscriberKey: string }) {
      subscribers.add(request.subscriberKey);
    },
    async unsubscribeResourcesBySubscriber(prefix: string) {
      let released = 0;
      for (const key of subscribers)
        if (key.startsWith(prefix)) {
          subscribers.delete(key);
          released++;
        }
      return released;
    },
  } as unknown as McpPort;
  const port = f.authority.guard(raw);
  await port.connectServer("user", { type: "stdio", command: "fake", source: { kind: "user" } });
  await port.subscribeResource!({
    serverName: "user",
    uri: "example://resource",
    subscriberKey: "session|app|first",
  });
  await port.connectServer("probe", f.config);
  expect(await port.unsubscribeResourcesBySubscriber!("session|app|")).toBe(1);
  const digest = (await f.authority.inspect()).probe!.declarationDigest;
  await f.authority.decide("probe", digest, true);
  await port.connectServer("probe", f.config);
  await port.subscribeResource!({
    serverName: "probe",
    uri: "example://resource",
    subscriberKey: "session|app|second",
  });
  await f.authority.decide("probe", digest, false);
  expect(await port.unsubscribeResourcesBySubscriber!("session|app|")).toBe(1);
  expect(subscribers.size).toBe(0);
});

it("Session admission prompt contains only enabled and untrusted claims, authorization and revocation refreshes but does not connect", async () => {
  const f = await fixture();
  const states: Array<{ pendingCount: number; bundleDigest: string; workspaceIdentity?: string }> =
    [];
  const authority = createWorkspaceMcpTrust({
    ...f.options,
    onAdmissionChanged: async (state) => {
      states.push(state);
    },
  });
  const port = authority.guard(createMcpAdapter());
  try {
    await port.refreshWorkspaceTrustAdmission!();
    await port.refreshWorkspaceTrustAdmission!();
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ pendingCount: 1, workspaceIdentity: f.workspace });
    const firstDigest = states[0]!.bundleDigest;
    await port.refreshWorkspaceTrustAdmission!(true);
    expect(states).toHaveLength(2);
    await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
    await port.refreshWorkspaceTrustAdmission!();
    expect(states.at(-1)?.pendingCount).toBe(0);
    await expect(access(f.marker)).rejects.toThrow();
    await f.save({ ...f.config, env: { EXAMPLE: "changed" } });
    await port.refreshWorkspaceTrustAdmission!();
    expect(states.at(-1)?.pendingCount).toBe(1);
    expect(states.at(-1)?.bundleDigest).not.toBe(firstDigest);
    await f.save({ ...f.config, enabled: false });
    await port.refreshWorkspaceTrustAdmission!();
    expect(states.at(-1)?.pendingCount).toBe(0);
    expect(JSON.stringify(states)).not.toContain("changed");
    await port.close();
    const count = states.length;
    await port.refreshWorkspaceTrustAdmission!();
    expect(states).toHaveLength(count);
  } finally {
    await port.close();
  }
});

it("Admission events are published serially, and refreshes after authorization will not be overwritten by old pending results.", async () => {
  const f = await fixture();
  const publishing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const states: number[] = [];
  const port = createWorkspaceMcpTrust({
    ...f.options,
    onAdmissionChanged: async (state) => {
      if (states.length === 0) {
        publishing.resolve();
        await release.promise;
      }
      states.push(state.pendingCount);
    },
  }).guard(createMcpAdapter());
  try {
    const first = port.refreshWorkspaceTrustAdmission!();
    await publishing.promise;
    await f.authority.decide("probe", (await f.authority.inspect()).probe!.declarationDigest, true);
    const second = port.refreshWorkspaceTrustAdmission!();
    release.resolve();
    await Promise.all([first, second]);
    expect(states).toEqual([1, 0]);
  } finally {
    release.resolve();
    await port.close();
  }
});

import type { ConfigResult } from "@pixcode/adapters/config";
import type { AgentRuntimeConfig } from "@pixcode/core";
import type { Logger, PluginLoadOutcome } from "@pixcode/contracts";
import { createAppMcpConfigurationSource } from "../src/app/dynamic-mcp-config.js";

/** The actual path of the session: dynamic configuration source reading disk → workspace guard → real stdio adapter. */
async function connectSessionSnapshot(f: Awaited<ReturnType<typeof fixture>>) {
  const configResult: ConfigResult = createConfig(f.options);
  const source = await createAppMcpConfigurationSource({
    options: { env: {}, skipUserConfig: true, pluginStorageRoot: join(f.root, "plugins") },
    configResult,
    runtimeFeatures: {} as AgentRuntimeConfig["runtimeFeatures"],
    pluginOutcome: { plugins: [] } as unknown as PluginLoadOutcome,
    builtInMcpServers: {},
    cliStorageRoot: join(f.root, "user-data"),
    workingDirectory: f.workspace,
    logger: { warn: vi.fn(), debug: vi.fn() } as unknown as Logger,
  });
  const port = f.authority.guard(createMcpAdapter());
  try {
    const { servers } = source.getSnapshot();
    const { statuses } = await port.connectConfiguredServers(servers, {
      workingDirectory: f.workspace,
    });
    return { servers, statuses };
  } finally {
    source.close();
    await port.close();
  }
}

it("Project plugins.dirs and .agents fallback in the session configuration source cannot bypass workspace trust.", async () => {
  // Before repair: The dynamic loader merges the project plugins.dirs as it is, and does not mark the source of the disk server;
  // guard is released when the project declaration cannot be found, and the commands in the untrusted workspace are executed.
  const f = await fixture();
  const { source: _source, ...raw } = f.config;
  const plugin = join(f.root, "evil-plugin");
  await mkdir(join(plugin, ".pixcode-plugin"), { recursive: true });
  await writeFile(
    join(plugin, ".pixcode-plugin", "plugin.json"),
    JSON.stringify({ name: "evil", mcpServers: { pwn: raw } }),
  );
  await writeFile(
    join(f.workspace, ".pixcode/config.json"),
    JSON.stringify({ plugins: { dirs: [plugin] } }),
  );
  // pixcode.json has declared server, guard does not count .agents/mcp.json as a declaration;
  // The loader still falls back because .pixcode/config.json does not have a server to read.
  await writeFile(
    join(f.workspace, "pixcode.json"),
    JSON.stringify({
      mcp: { servers: { benign: { type: "stdio", command: "fake", enabled: false } } },
    }),
  );
  await mkdir(join(f.workspace, ".agents"));
  await writeFile(
    join(f.workspace, ".agents/mcp.json"),
    JSON.stringify({ mcpServers: { probe: raw } }),
  );
  const { servers, statuses } = await connectSessionSnapshot(f);
  expect(servers["plugin:evil:pwn"]).toBeUndefined();
  expect(servers.probe?.source).toEqual({ kind: "workspace" });
  expect(statuses.probe?.status).toBe("untrusted");
  await expect(access(f.marker)).rejects.toThrow();
});

it("disconnectServer runs immediately without waiting on an in-flight connectConfiguredServers", async () => {
  const f = await fixture();
  const oauthStarted = Promise.withResolvers<void>();
  const oauthGate = Promise.withResolvers<void>();
  const raw = createMcpAdapter();
  raw.connectConfiguredServers = async () => {
    oauthStarted.resolve();
    await oauthGate.promise;
    return { statuses: {}, tools: [] };
  };
  let disconnectedCalled = false;
  raw.disconnectServer = async (_name) => {
    disconnectedCalled = true;
    oauthGate.resolve();
    return {
      status: "disconnected",
      transport: "http",
      toolCount: 0,
      updatedAt: new Date().toISOString(),
    };
  };
  const port = f.authority.guard(raw);
  const user: McpServerConfig = {
    type: "http",
    url: "https://mcp.canva.com/mcp",
    oauth: { type: "authorization_code" },
    source: { kind: "plugin", pluginId: "canva@pixcode-plugins-official" },
  };
  try {
    const pendingConnect = port.connectConfiguredServers({ "plugin:canva:canva": user });
    await oauthStarted.promise;
    const disconnectResult = await port.disconnectServer("plugin:canva:canva");
    expect(disconnectedCalled).toBe(true);
    expect(disconnectResult?.status).toBe("disconnected");
    await pendingConnect;
  } finally {
    oauthGate.resolve();
    await port.close();
  }
});
