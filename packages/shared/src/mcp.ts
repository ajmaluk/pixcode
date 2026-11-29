/**
 * MCP (Model Context Protocol) types for PixCode
 * Based on the original Tauri implementation
 */

import type { SettingsDirectoryLocation } from "./settings-source.js";
import type { McpServerFailureKind, WorkspaceMcpTrustReview } from "./pixcode-protocol/index.js";

// CUA official plugin identity constants (ported from feat; shared by UI settings panel + bootstrap to prevent literal drift).
export const PIXCODE_CUA_OFFICIAL_PLUGIN_ID = "computer-use@pixcode-plugins-official";
// CUA server identity string (ported from feat mcp.ts): server key = model-visible tool prefix segment (intentionally without `pixcode-`);
// namespace name = official plugin runtime namespace `plugin:<pluginId>:<serverKey>`.
export const PIXCODE_CUA_OFFICIAL_MCP_NAMESPACE_NAME = "plugin:computer-use:computer-use";
// Plugin identity env key: authoritatively written from `loaded.id` by resolver (`adapters/src/plugins/mcp.ts`), unoverridable by manifest/user env.
// Shared by bootstrap + `cli/plugin-host-command.ts` to identify the official `pixcode-cua` plugin server without literal drift.
export const PIXCODE_PLUGIN_ID_ENV_KEY = "PIXCODE_PLUGIN_ID";

export type McpSource =
  | "mcp"
  | "zcodeagentmcp"
  | "claudeclimcp"
  | "geminiclimcp"
  | "codexclimcp"
  | "opencodemcp";
export type CliMcpSource = Exclude<McpSource, "mcp">;
export type McpScope = "common" | "user" | "workspace";
export type McpFileFormat = "json" | "toml";

// Single MCP server configuration
export interface McpServerConfig {
  type?: string; // Supports stdio, http, sse, streamableHttp, etc.
  url?: string; // HTTP/SSE server URL
  command?: string; // stdio server command
  args?: string[]; // stdio server arguments
  env?: Record<string, string>; // stdio server environment variables
  environment?: Record<string, string>; // Compatible with imported configs; normalized to `env` at runtime
  headers?: Record<string, string>; // HTTP/SSE server request headers
  http_headers?: Record<string, string>; // Compatible with legacy config fields; historical account provider MCP configs wrote auth headers here
  oauth?: McpOAuthConfig; // HTTP/SSE OAuth machine credential config
  // Linear specific fields
  apiKey?: string;
  projectId?: string;
  issueType?: string;
  // Figma specific fields
  personalAccessToken?: string;
  fileId?: string;
  nodeId?: string;
  // Sentry specific fields
  organizationName?: string;
  projectName?: string;
  dsn?: string;
  // Context7 specific fields
  apiEndpoint?: string;
  [key: string]: any;
}

export type McpServerStatus =
  | "connected"
  | "disconnected"
  | "error"
  | "connecting"
  | "unknown"
  | "untrusted";

export interface CliMcpConfig {
  mcpServers: Record<string, McpServerConfig>;
  projects: Record<string, Record<string, McpServerConfig>>;
}

export interface SaveCliMcpToUserDirectoryRequest {
  action: "upsert" | "delete" | "set-enabled";
  source: CliMcpSource;
  name: string;
  config?: McpServerConfig;
  enabled?: boolean;
  projectPath?: string;
  location?: SettingsDirectoryLocation;
}

export interface NativeMcpFileReference {
  format: McpFileFormat;
  filePath: string;
}

export interface NativeMcpServerRecord {
  source: McpSource;
  scope: McpScope;
  name: string;
  config: McpServerConfig;
  enabled?: boolean;
  projectPath?: string;
  location?: SettingsDirectoryLocation;
  file?: NativeMcpFileReference;
}

export interface LoadCliMcpFromUserDirectoryRequest {
  workspacePath?: string;
}

export interface LoadCliMcpFromUserDirectoryResult {
  servers: NativeMcpServerRecord[];
}

export interface MigrateLegacyCommonMcpRequest {
  legacyStorageDir?: string;
}

export interface MigrateLegacyCommonMcpResult {
  servers: Record<string, McpServerConfig>;
  sourcePath?: string;
  /** Total number of MCP configs discovered in legacy data */
  totalCount: number;
  /** Number successfully imported */
  importedCount: number;
  /** Number skipped because they already existed */
  skippedCount: number;
}

export interface McpConfig {
  mcp: {
    mcpServers: Record<string, McpServerConfig>;
  };
  zcodeagentmcp: CliMcpConfig;
  claudeclimcp: CliMcpConfig;
  geminiclimcp: CliMcpConfig;
  codexclimcp: CliMcpConfig;
  opencodemcp: CliMcpConfig;
}

export interface PixCodeMcpServer {
  id: string;
  name: string;
  config: McpServerConfig;
  enabled: boolean;
  changed?: boolean;
  status?: McpServerStatus;
  lastConnected?: Date;
  error?: string;
  failureKind?: McpServerFailureKind;
  serverRequestId?: string;
  toolCount?: number;
  workspaceTrust?: WorkspaceMcpTrustReview;
  authorization?: {
    type: "oauth_authorization_code";
    authorizationUrl: string;
    startedAt: string;
  };
  source: McpSource;
  projectPath?: string;
  scope: McpScope;
  location?: SettingsDirectoryLocation;
  file?: NativeMcpFileReference;
}

export interface McpServerListItem {
  id: string;
  name: string;
  enabled: boolean;
  status: McpServerStatus;
  hasConfig: boolean;
  error?: string;
  toolCount?: number;
  source: McpSource;
  projectPath?: string;
  scope: McpScope;
  file?: NativeMcpFileReference;
}

export interface McpTestResult {
  success: boolean;
  error?: string;
  tools?: Array<{
    name: string;
    description?: string;
    input_schema?: any;
  }>;
  serverInfo?: {
    name: string;
    version: string;
  };
  response_time?: number;
}

export type PixCodeAgentMcpServer = { scope?: "user" | "workspace" } & (
  | {
      name: string;
      command: string;
      args: string[];
      env: Array<{ name: string; value: string }>;
      cwd?: string;
      alwaysLoad?: boolean;
      isolation?: "session" | "workspace";
      protocolVersion?: "legacy" | "auto" | "2026-07-28";
      timeoutMs?: number;
    }
  | {
      name: string;
      type: "http" | "sse";
      url: string;
      alwaysLoad?: boolean;
      isolation?: "session" | "workspace";
      protocolVersion?: "legacy" | "auto" | "2026-07-28";
      headers: Array<{ name: string; value: string }>;
      oauth?: McpOAuthConfig;
      timeoutMs?: number;
    }
);

export interface McpClientCredentialsOAuthConfig {
  type: "client_credentials";
  clientId: string;
  clientSecret: string;
  clientName?: string;
  scope?: string;
}

export interface McpAuthorizationCodeOAuthConfig {
  type: "authorization_code";
  clientId?: string;
  clientSecret?: string;
  clientName?: string;
  redirectPath?: string;
  scope?: string;
}

export type McpOAuthConfig = McpAuthorizationCodeOAuthConfig | McpClientCredentialsOAuthConfig;

export function getMcpServerRequestHeaders(
  config: McpServerConfig,
): Record<string, string> | undefined {
  return config.headers ?? config.http_headers;
}

// Single source of truth for identifying `pixcode-cua` MCP servers. Both the desktop product broker resolver
// (`mcpBrokerInjection` in `@pixcode/services`) and CLI bootstrap (`mcp-config` in `apps/pixcode-cli`) must use
// identical detection; otherwise the same MCP config behaves differently across entrypoints, potentially skipping
// product broker injection and letting Python/uvx hold macOS TCC permissions directly (violating fail-closed boundaries).
function pixcodeCuaArgLeaf(value: string): string {
  // Strip trailing path separators before taking the leaf: splitting `.../pixcode-cua/` directly produces an empty leaf -> false negative -> fail-open.
  return (
    value
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? value
  );
}

// Whether a single candidate string is a `pixcode-cua` package spec. PyPI treats `_` and `-` as equivalent, so normalize underscores to hyphens (`pixcode_cua` ->
// `pixcode-cua`); covers uv/npm `@version`, pip `==version`, extras `[...]`, git `.git`/`.git@`, and `python -m pixcode_cua.server` (`pixcode-cua.<submodule>`).
// Fail-closed boundary prefers false positives over false negatives, while still not matching `pixcode-cua-proxy` (hyphen continuation, not `.`/`@`/`[`/`==`).
function matchesPixCodeCuaSpec(candidate: string): boolean {
  const c = candidate.replace(/_/g, "-");
  return (
    c === "pixcode-cua" ||
    c.startsWith("pixcode-cua[") ||
    c.startsWith("pixcode-cua@") ||
    c.startsWith("pixcode-cua==") ||
    // `.` branch covers both `pixcode-cua.git` / `pixcode-cua.git@v1` and Python submodules like `pixcode-cua.server`.
    c.startsWith("pixcode-cua.")
  );
}

/**
 * Whether an MCP server `command` points to `pixcode-cua`. Uses the same package-spec matching as `args` (plus path leaf comparison),
 * covering `command: "pixcode-cua"`, `/opt/bin/pixcode-cua`, and package specs used directly as commands (`pixcode-cua@1.2.3`, etc.).
 */
export function isPixCodeCuaMcpCommand(command: string): boolean {
  return matchesPixCodeCuaSpec(command) || matchesPixCodeCuaSpec(pixcodeCuaArgLeaf(command));
}

/**
 * Whether a single `arg` is a `pixcode-cua` package spec. Covers `pixcode-cua`, `pixcode-cua[macos]`, `pixcode-cua@1.2.3`,
 * `pixcode-cua==1.2.3`, `pixcode_cua`, and git/local path forms (`.../pixcode-cua`, `pixcode-cua.git`,
 * `git+https://.../pixcode-cua.git@v1`). Checks both raw value and path leaf to cover `--from <path>` and `--from <git-url>`.
 */
export function isPixCodeCuaMcpPackageArg(value: string): boolean {
  return matchesPixCodeCuaSpec(value) || matchesPixCodeCuaSpec(pixcodeCuaArgLeaf(value));
}

/** Review summary and Host DTO share Windows command normalization so `npx` is not rejected after approving `cmd /c`. */
export function normalizeMcpStdioCommand(command: string, args: string[] = []) {
  const isWin32 =
    (typeof process !== "undefined" && process.platform === "win32") ||
    (typeof navigator !== "undefined" && /win/i.test(navigator.platform));
  const lowerCmd = command.toLowerCase();
  const unwrappedCommand = args[1];
  if (
    isWin32 &&
    (lowerCmd === "cmd" || lowerCmd === "cmd.exe") &&
    args[0] === "/c" &&
    unwrappedCommand
  ) {
    return { command: unwrappedCommand, args: args.slice(2) };
  }
  return { command, args };
}

export function convertToPixCodeAgentMcpServer(
  name: string,
  config: McpServerConfig,
  scope?: "user" | "workspace",
): PixCodeAgentMcpServer | null {
  let inferredType = config.type;
  if (!inferredType) {
    if (config.command) inferredType = "stdio";
    else if (config.url) inferredType = "http";
  }

  const isStdio = inferredType === "stdio";
  if (isStdio && config.command) {
    // On Windows, agents usually spawn subprocesses with `shell: true`;
    // `"cmd /c npx ..."` gets double-wrapped as `"cmd.exe /c cmd /c npx ..."` and fails to connect.
    // Unwrap the `cmd /c` wrapper here to invoke the inner command directly.
    const { command, args } = normalizeMcpStdioCommand(config.command, config.args);
    // File parsing supports `environment`; DTO must not omit it, otherwise review and runtime env diverge.
    const env = config.env ?? config.environment;
    return {
      name,
      ...(scope ? { scope } : {}),
      command,
      args,
      ...(typeof config.cwd === "string" ? { cwd: config.cwd } : {}),
      env: env
        ? Object.entries(env).map(([key, value]) => ({
            name: key,
            value,
          }))
        : [],
      // Fix reason: field-by-field DTO reconstruction previously dropped `alwaysLoad`; forward only booleans, preserving explicit `false`.
      ...(typeof config.alwaysLoad === "boolean" ? { alwaysLoad: config.alwaysLoad } : {}),
      // MCP settings page writes `timeoutMs` into config; when `session/create` uses the protocol DTO,
      // forward only positive integers so strict protocol schemas do not turn legacy invalid configs from "ignored" into "create failed".
      ...(isValidMcpTimeoutMs(config.timeoutMs) ? { timeoutMs: config.timeoutMs } : {}),
      ...(isMcpIsolation(config.isolation) ? { isolation: config.isolation } : {}),
      ...(isMcpProtocolVersion(config.protocolVersion)
        ? { protocolVersion: config.protocolVersion }
        : {}),
    };
  } else if (config.url && inferredType) {
    const normalizedType: "http" | "sse" = inferredType === "sse" ? "sse" : "http";
    const headers = getMcpServerRequestHeaders(config);
    return {
      name,
      ...(scope ? { scope } : {}),
      type: normalizedType,
      url: config.url,
      headers: headers
        ? Object.entries(headers).map(([key, value]) => ({
            name: key,
            value,
          }))
        : [],
      ...(isValidMcpOAuthConfig(config.oauth) ? { oauth: config.oauth } : {}),
      // HTTP/SSE follows the same rule as stdio so config is not lost before reaching Agent.
      ...(typeof config.alwaysLoad === "boolean" ? { alwaysLoad: config.alwaysLoad } : {}),
      // HTTP/SSE MCP preserves timeout config just like stdio so UI-saved fields are not dropped on real sessions.
      ...(isValidMcpTimeoutMs(config.timeoutMs) ? { timeoutMs: config.timeoutMs } : {}),
      ...(isMcpIsolation(config.isolation) ? { isolation: config.isolation } : {}),
      ...(isMcpProtocolVersion(config.protocolVersion)
        ? { protocolVersion: config.protocolVersion }
        : {}),
    };
  }
  return null;
}

function isValidMcpTimeoutMs(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isMcpIsolation(value: unknown): value is "session" | "workspace" {
  return value === "session" || value === "workspace";
}

function isMcpProtocolVersion(value: unknown): value is "legacy" | "auto" | "2026-07-28" {
  return value === "legacy" || value === "auto" || value === "2026-07-28";
}

function isValidMcpOAuthConfig(value: unknown): value is McpOAuthConfig {
  if (!isRecord(value)) return false;
  if (
    value.type === "client_credentials" &&
    typeof value.clientId === "string" &&
    value.clientId.trim().length > 0 &&
    typeof value.clientSecret === "string" &&
    value.clientSecret.trim().length > 0
  ) {
    return (
      (value.clientName === undefined || typeof value.clientName === "string") &&
      (value.scope === undefined || typeof value.scope === "string")
    );
  }
  if (value.type === "authorization_code") {
    return (
      (value.clientId === undefined || typeof value.clientId === "string") &&
      (value.clientSecret === undefined || typeof value.clientSecret === "string") &&
      (value.clientName === undefined || typeof value.clientName === "string") &&
      (value.redirectPath === undefined || typeof value.redirectPath === "string") &&
      (value.scope === undefined || typeof value.scope === "string")
    );
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface WorkspaceMcpTrustDecision {
  workspacePath: string;
  workspaceIdentity?: string;
  serverName: string;
  declarationDigest: string;
  trusted: boolean;
}
