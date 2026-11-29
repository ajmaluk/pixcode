import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import {
  createConfig,
  PixCodeConfigFileSchema,
  type ConfigFactoryOptions,
} from "@pixcode/adapters/config";
import { resolveWorkspaceHookTrustStorePath } from "@pixcode/adapters/storage";
import type {
  McpPort,
  McpServerConfig,
  McpServerStatus,
  WorkspaceMcpAdmissionUpdatedPayload,
} from "@pixcode/contracts";
import { sanitizeHookDisplayText } from "@pixcode/core";
import { normalizeMcpStdioCommand } from "@pixcode/shared";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import type { WorkspaceMcpTrustContract, WorkspaceMcpTrustReview } from "./contract.js";

export type { WorkspaceMcpTrustContract, WorkspaceMcpTrustReview } from "./contract.js";
const STORE_NAME = "workspace-mcp-trust-v1.json";
const recordSchema = z
  .object({
    workspaceIdentity: z.string().min(1),
    serverName: z.string().min(1),
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    grantedAt: z.string().datetime(),
  })
  .strict();
const storeSchema = z
  .object({ schemaVersion: z.literal(1), records: z.array(recordSchema) })
  .strict();
type TrustRecord = z.infer<typeof recordSchema>;
type Declaration = { config: McpServerConfig; sourcePaths: string[]; declarationDigest: string };

/** The user storage of the same Host is the only authorized owner; the project storage.dir cannot choose to trust the file. */
export function createWorkspaceMcpTrust(
  options: ConfigFactoryOptions & {
    workingDirectory: string;
    workspaceIdentity?: string;
    onAdmissionChanged?: (state: WorkspaceMcpAdmissionUpdatedPayload) => Promise<void>;
  },
): WorkspaceMcpTrustContract {
  const workingDirectory = resolve(options.workingDirectory);
  const workspaceIdentity = options.workspaceIdentity?.trim() || workingDirectory;
  const requiredNames = new Set<string>();
  const storePath = async () =>
    join(
      dirname(
        await resolveWorkspaceHookTrustStorePath({
          userConfigPath: options.userConfigPath,
        }),
      ),
      STORE_NAME,
    );
  const digest = (name: string, config: McpServerConfig, sourcePaths: string[]) =>
    hash({
      version: 1,
      workspaceIdentity,
      workingDirectory,
      serverName: name,
      sourcePaths,
      config: executionConfig(config, workingDirectory),
    });
  async function discover(): Promise<Record<string, Declaration>> {
    const result = createConfig({ ...options, workingDirectory });
    if (result.sources.project.diagnostics.some((item) => item.severity === "error")) {
      throw new Error("workspace_mcp_config_unreadable");
    }
    const declarations: Record<string, Declaration> = {};
    for (const [name, config] of Object.entries(result.config.mcp.servers)) {
      if (result.sources.mcp.serverSources[name] !== "project") continue;
      const sourcePaths = result.sources.project.paths;
      declarations[name] = {
        config,
        sourcePaths,
        declarationDigest: digest(name, config, sourcePaths),
      };
    }
    // Set the directory to select the source based on the number of entries; an empty map will also fall back, but fallback cannot be used to replace project entries that fail verification.
    if (
      result.sources.project.mcpServerNames.length === 0 &&
      !result.sources.project.diagnostics.some((item) => item.code === "config_mcp_server_invalid")
    ) {
      const path = join(workingDirectory, ".agents", "mcp.json");
      const raw = await readJson(path);
      if (raw !== undefined) {
        const object = z
          .object({ mcpServers: z.record(z.string(), z.unknown()).optional() })
          .parse(raw);
        for (const [name, value] of Object.entries(object.mcpServers ?? {})) {
          const source = result.sources.mcp.serverSources[name];
          if (source && source !== "project") continue;
          // Bad neighbors must not bring down the list; workspace origins must still be remembered and validation failures must not be mistaken for user-trusted configurations.
          requiredNames.add(name);
          const parsed = PixCodeConfigFileSchema.safeParse({ mcp: { servers: { [name]: value } } });
          if (!parsed.success) continue;
          const config = parsed.data.mcp!.servers![name]!;
          const sourcePaths = [path];
          declarations[name] = {
            config,
            sourcePaths,
            declarationDigest: digest(name, config, sourcePaths),
          };
        }
      }
    }
    for (const name of Object.keys(declarations)) requiredNames.add(name);
    return declarations;
  }
  async function records(path?: string): Promise<TrustRecord[]> {
    const raw = await readJson(path ?? (await storePath()));
    return raw === undefined ? [] : storeSchema.parse(raw).records;
  }
  const matches = (record: TrustRecord, name: string, value: string) =>
    record.workspaceIdentity === workspaceIdentity &&
    record.serverName === name &&
    record.declarationDigest === value;
  async function inspect(): Promise<Record<string, WorkspaceMcpTrustReview>> {
    let declarations: Record<string, Declaration>;
    try {
      declarations = await discover();
    } catch {
      // The read failed without an approvable statement; executing the gate still refused and could not break the user/plugin MCP list with it.
      return {};
    }
    if (Object.keys(declarations).length === 0) return {};
    let trusted: TrustRecord[] = [];
    try {
      trusted = await records();
    } catch {
      /* Corrupted storage cannot present existing claims as credible. */
    }
    return Object.fromEntries(
      Object.entries(declarations).map(([name, entry]) => [
        name,
        {
          declarationDigest: entry.declarationDigest,
          configuredEnabled: entry.config.enabled !== false,
          transport: entry.config.type,
          sourcePaths: entry.sourcePaths,
          display: displayConfig(entry.config, workingDirectory),
          trusted: trusted.some((record) => matches(record, name, entry.declarationDigest)),
        },
      ]),
    );
  }
  async function allows(name: string, config: McpServerConfig): Promise<boolean> {
    // Only direct workspace configuration is processed. Plug-ins and Host built-in MCPs do not inherit project declarations with the same name.
    if (
      config.source?.kind === "plugin" ||
      config.source?.kind === "builtin" ||
      config.source?.kind === "user"
    )
      return true;
    try {
      const entry = (await discover())[name];
      if (!entry) return config.source?.kind !== "workspace" && !requiredNames.has(name);
      if (
        entry.config.enabled === false ||
        digest(name, config, entry.sourcePaths) !== entry.declarationDigest
      )
        return false;
      return (await records()).some((record) => matches(record, name, entry.declarationDigest));
    } catch {
      return false;
    }
  }
  const authority: WorkspaceMcpTrustContract = {
    inspect,
    allows,
    async decide(name, declarationDigest, trusted) {
      const path = await storePath();
      await withFileLock(path, async () => {
        const entry = (await discover())[name];
        if (!entry || entry.declarationDigest !== declarationDigest)
          throw new Error("workspace_mcp_declaration_changed");
        const current = await records(path);
        const next = current.filter((record) => !matches(record, name, declarationDigest));
        if (trusted)
          next.push({
            workspaceIdentity,
            serverName: name,
            declarationDigest,
            grantedAt: new Date().toISOString(),
          });
        await atomicWritePrivateTextFile(path, JSON.stringify({ schemaVersion: 1, records: next }));
      });
    },
    guard: (port, signal) =>
      guardPort(
        port,
        authority,
        { workingDirectory, workspaceIdentity },
        signal,
        options.onAdmissionChanged,
      ),
  };
  return authority;
}

function executionConfig(config: McpServerConfig, workingDirectory: string): unknown {
  const { enabled: _enabled, source: _source, ...execution } = config;
  return config.type === "stdio"
    ? {
        ...execution,
        ...normalizeMcpStdioCommand(config.command, config.args),
        env: config.env ?? {},
        cwd: config.cwd
          ? isAbsolute(config.cwd)
            ? config.cwd
            : resolve(workingDirectory, config.cwd)
          : workingDirectory,
      }
    : { ...execution, headers: config.headers ?? {} };
}
function hash(value: unknown): string {
  return createHash("sha256")
    .update(
      JSON.stringify(value, (_key, item) => {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          return Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          );
        }
        return item;
      }),
    )
    .digest("hex");
}
function displayConfig(config: McpServerConfig, workingDirectory: string): string {
  if (config.type === "stdio")
    return sanitizeHookDisplayText(
      JSON.stringify(
        {
          command: sanitizeHookDisplayText([config.command, ...(config.args ?? [])].join(" ")),
          cwd: config.cwd ?? workingDirectory,
          env: Object.keys(config.env ?? {}),
        },
        null,
        2,
      ),
    );
  const url = new URL(config.url);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return JSON.stringify(
    {
      type: config.type,
      url: url.toString(),
      headers: Object.keys(config.headers ?? {}),
      oauth: config.oauth?.type,
    },
    null,
    2,
  );
}
async function readJson(path: string): Promise<unknown | undefined> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
}

/** Admission wraps the lease, not the UI; subagent, old connections, and resource reads must also pass through the same permission boundary. */
function guardPort(
  port: McpPort,
  authority: WorkspaceMcpTrustContract,
  target: {
    workingDirectory: string;
    workspaceIdentity: string;
  },
  signal?: AbortSignal,
  onAdmissionChanged?: (state: WorkspaceMcpAdmissionUpdatedPayload) => Promise<void>,
): McpPort {
  const configurations = new Map<string, McpServerConfig>();
  const blocked = new Map<string, McpServerStatus>();
  let mutationTail: Promise<unknown> = Promise.resolve();
  let closed = false;
  const isClosed = () => closed || signal?.aborted === true;
  let admissionTail = Promise.resolve();
  let publishedAdmission: string | undefined;
  const refreshWorkspaceTrustAdmission = (reannounce = false): Promise<void> => {
    if (!onAdmissionChanged || isClosed()) return Promise.resolve();
    // Rereading and publishing share the same order to avoid clearing after setting authorization from being overwritten by earlier pending reads.
    const next = admissionTail.then(async () => {
      if (isClosed()) return;
      const pending = Object.entries(await authority.inspect())
        .filter(([, review]) => review.configuredEnabled && !review.trusted)
        .map(([name, review]) => [name, review.declarationDigest] as const)
        .sort(([left], [right]) => left.localeCompare(right));
      if (!reannounce && publishedAdmission === undefined && pending.length === 0) return;
      const state = {
        pendingCount: pending.length,
        bundleDigest: hash(pending),
        workspaceIdentity: target.workspaceIdentity,
      };
      const serialized = JSON.stringify(state);
      if (isClosed() || (!reannounce && publishedAdmission === serialized)) return;
      await onAdmissionChanged(state);
      publishedAdmission = serialized;
    });
    admissionTail = next.catch(() => undefined);
    return next;
  };
  // The admission determination section of ongoing changes (reading trust records, writing configurations/blocked); requests only wait for this section.
  let deciding: Promise<void> = Promise.resolve();
  // Connection replacement has only one owner; configuration A's late handshake cannot override configuration B's execution map.
  // Each change first registers its own judgment segment synchronously, calls decided when the judgment is completed, and then waits for the connection handshake.
  const mutate = <T>(operation: (decided: () => void) => Promise<T>): Promise<T> => {
    const result = mutationTail.then(async () => {
      if (isClosed()) throw new Error("MCP port is closed");
      const decision = Promise.withResolvers<void>();
      deciding = decision.promise;
      try {
        return await operation(decision.resolve);
      } finally {
        decision.resolve();
      }
    });
    mutationTail = result.catch(() => undefined);
    return result;
  };
  const waitForAdmissionSettlement = async (): Promise<void> => {
    for (let current = deciding; ; current = deciding) {
      await current;
      if (current === deciding) return;
    }
  };
  const disconnectGenerations = new Map<string, number>();
  // Reconcile first releases the workspace server, waits for other servers to shake hands, and then reconnects; requests to it during this period wait for it to reconnect.
  const reconnecting = new Map<string, Promise<void>>();
  // Reason for repair: The request used to wait for the entire change queue (including the connection handshake of other servers), during background startup and configuration hot update,
  // Calling the connected A will have to wait for the slowest B, and it will fail with pending_trust while waiting for new changes to be queued. Now just waiting for the ongoing
  // The judgment section ends; the configurations/blocked in the judgment section will be cleared and rebuilt, and the intermediate state cannot be read. The target server is
  // When reconnecting in reconcile, you have to wait for it to connect, otherwise the request will fail on the released connection.
  const settledAdmission = async (name: string): Promise<void> => {
    for (let current = deciding; ; current = deciding) {
      await current;
      const pending = reconnecting.get(name);
      if (pending) await pending;
      else if (current === deciding) return;
    }
  };
  const blockedStatus = (config: McpServerConfig): McpServerStatus => ({
    status: config.enabled === false ? "disabled" : "untrusted",
    transport: config.type,
    toolCount: 0,
    updatedAt: new Date().toISOString(),
  });
  // Authorization changes are allowed to be delayed until the next connection admission; only the existing results are checked within the connection to avoid reading the configuration synchronously one after another.
  const isAdmitted = (name: string) =>
    !isClosed() && configurations.has(name) && !blocked.has(name);
  async function admitted(name: string): Promise<boolean> {
    const config = configurations.get(name);
    if (!config) return false;
    const allowed = config.enabled !== false && (await authority.allows(name, config));
    if (isClosed() || configurations.get(name) !== config) return false;
    if (allowed) {
      blocked.delete(name);
      return true;
    }
    blocked.set(name, blockedStatus(config));
    return false;
  }
  const requestMethods = new Set([
    "callTool",
    "readResource",
    "listResources",
    "listResourceTemplates",
    "subscribeResource",
    "unsubscribeResource",
  ]);
  return new Proxy(port, {
    get(raw, key) {
      if (key === "refreshWorkspaceTrustAdmission") return refreshWorkspaceTrustAdmission;
      if (key === "close")
        return async () => {
          closed = true;
          configurations.clear();
          blocked.clear();
          await raw.close();
        };
      if (key === "disconnectServer")
        return async (name: string) => {
          // Reason for fix: disconnectServer used to be queued on mutationTail; when the previous connectConfiguredServers
          // Because the OAuth/slow handshake has not ended, the connection cancellation request will be blocked in the same queue and the protocol serial queue will also be blocked.
          // To disconnect, you only need to wait for the end of the current admission determination period at the millisecond level, that is, the configuration is revoked and immediately transparently transmitted to the underlying layer for disconnection.
          await waitForAdmissionSettlement();
          disconnectGenerations.set(name, (disconnectGenerations.get(name) ?? 0) + 1);
          configurations.delete(name);
          blocked.delete(name);
          return await raw.disconnectServer(name);
        };
      if (key === "connectServer")
        return async (name: string, config: McpServerConfig, options = {}) => {
          // The same immutable copy is used for review, digest and transmission. The caller cannot approve A and then execute B after modifying the original object.
          const frozen = JSON.parse(JSON.stringify(config)) as McpServerConfig;
          return mutate(async (decided) => {
            const startGeneration = disconnectGenerations.get(name) ?? 0;
            configurations.set(name, frozen);
            // Deny by default until workspace declaration checking is complete; explicit user/plugin origins retain original admission semantics.
            if (frozen.enabled === false || !frozen.source || frozen.source.kind === "workspace")
              blocked.set(name, blockedStatus(frozen));
            else blocked.delete(name);
            const allowed = await admitted(name);
            decided();
            if ((disconnectGenerations.get(name) ?? 0) !== startGeneration || !allowed || isClosed()) {
              if (isClosed()) throw new Error("MCP port is closed");
              await raw.disconnectServer(name);
              return blocked.get(name) ?? {
                status: "disconnected",
                transport: frozen.type,
                toolCount: 0,
                updatedAt: new Date().toISOString(),
              };
            }
            return raw.connectServer(name, frozen, { ...options, ...target });
          });
        };
      if (key === "connectConfiguredServers")
        return async (servers: Record<string, McpServerConfig>, options = {}) => {
          const frozen = JSON.parse(JSON.stringify(servers)) as Record<string, McpServerConfig>;
          return mutate(async (decided) => {
            const startGenerations = new Map(
              Object.keys(frozen).map((name) => [name, disconnectGenerations.get(name) ?? 0]),
            );
            configurations.clear();
            blocked.clear();
            for (const [name, config] of Object.entries(frozen)) {
              configurations.set(name, config);
              if (config.enabled === false || !config.source || config.source.kind === "workspace")
                blocked.set(name, blockedStatus(config));
            }
            const accepted: Record<string, McpServerConfig> = {};
            const workspaceServers: Record<string, McpServerConfig> = {};
            for (const [name, config] of Object.entries(frozen)) {
              if (!(await admitted(name))) continue;
              if ((disconnectGenerations.get(name) ?? 0) !== startGenerations.get(name)) continue;
              if (
                config.source?.kind === "workspace" ||
                (!config.source && (await authority.inspect())[name])
              )
                workspaceServers[name] = config;
              else accepted[name] = config;
            }
            const reconnected = Promise.withResolvers<void>();
            for (const name of Object.keys(workspaceServers))
              reconnecting.set(name, reconnected.promise);
            decided();
            try {
              if (isClosed()) throw new Error("MCP port is closed");
              await raw.connectConfiguredServers(accepted, { ...options, ...target });
              // Normal MCP's slow handshake does not allow workspace authorization checks to be checked in advance; it is checked again before each actual connection, and entries that are explicitly disconnected during the period are skipped.
              await Promise.all(
                Object.entries(workspaceServers).map(async ([name, config]) => {
                  if (
                    (disconnectGenerations.get(name) ?? 0) === startGenerations.get(name) &&
                    (await admitted(name)) &&
                    !isClosed()
                  )
                    await raw.connectServer(name, config, { ...options, ...target });
                }),
              );
              const statuses = { ...(await raw.status()), ...Object.fromEntries(blocked) };
              const tools = (await raw.listTools()).filter(
                (tool) => !blocked.has(tool.serverName) && configurations.has(tool.serverName),
              );
              return { statuses, tools };
            } finally {
              for (const name of Object.keys(workspaceServers))
                if (reconnecting.get(name) === reconnected.promise) reconnecting.delete(name);
              reconnected.resolve();
            }
          });
        };
      if (key === "status")
        return async () => {
          return { ...(await raw.status()), ...Object.fromEntries(blocked) };
        };
      if (key === "listTools")
        return async () => {
          const allowed = new Set<string>();
          for (const name of configurations.keys()) if (isAdmitted(name)) allowed.add(name);
          return (await raw.listTools()).filter((tool) => allowed.has(tool.serverName));
        };
      const method = Reflect.get(raw, key, raw);
      if (typeof method !== "function") return method;
      if (requestMethods.has(String(key)))
        return async (request: { serverName: string }, ...args: unknown[]) => {
          await settledAdmission(request.serverName);
          if (!isAdmitted(request.serverName)) throw new Error("workspace_mcp_pending_trust");
          return method.call(raw, request, ...args);
        };
      if (key === "pingServer")
        return async (name: string, ...args: unknown[]) => {
          await settledAdmission(name);
          return isAdmitted(name) ? method.call(raw, name, ...args) : false;
        };
      if (key === "appConnectionSnapshot")
        return (name: string) => (blocked.has(name) ? null : method.call(raw, name));
      if (key === "waitForAppConnection")
        return async (name: string) => (isAdmitted(name) ? method.call(raw, name) : null);
      // Release by subscriber only cleans up existing subscriptions; failure to perform authorization cannot prevent the end of the MCP App life cycle.
      return method.bind(raw);
    },
  });
}
