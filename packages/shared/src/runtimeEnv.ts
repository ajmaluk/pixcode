export const PIXCODE_RUNTIME_ENV_KEY = "PIXCODE_RUNTIME_ENV";
export const PIXCODE_HTTP_PROXY_ENV_KEY = "PIXCODE_HTTP_PROXY";
export const PIXCODE_NO_PROXY_ENV_KEY = "PIXCODE_NO_PROXY";
/** Desktop Host only passes the network configuration once to the desktop-attached remote server. */
export const PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY =
  "PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY";
export const PIXCODE_REMOTE_HTTP_PROXY_ENV_KEY = "PIXCODE_REMOTE_HTTP_PROXY";
export const PIXCODE_REMOTE_NO_PROXY_ENV_KEY = "PIXCODE_REMOTE_NO_PROXY";
export const PIXCODE_AGENT_CA_CERT_ENV_KEY = "PIXCODE_AGENT_CA_CERT";
export const PIXCODE_TOOL_ENV_PASSTHROUGH_ENV_KEY = "PIXCODE_TOOL_ENV_PASSTHROUGH_JSON";
/** Desktop Main passes the single-function grayscale result determined by the server to the Local/Remote Host. */
export const PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED_ENV = "PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED";
export const PIXCODE_CUA_PRODUCT_HELPER_ENV_KEY = "PIXCODE_CUA_PRODUCT_HELPER";
export const PIXCODE_CUA_BROKER_SOCKET_ENV_KEY = "PIXCODE_CUA_PERMISSION_BROKER_SOCKET";
/** The socket sentinel value when the independent CLI self-signs the credential group: node_repl will run the broker in this process when it sees it. */
export const PIXCODE_CUA_IN_PROCESS_BROKER_SOCKET = "in-process";
// Official command endpoint (agent-side proxy, technical solution 5.8): address and session token are only injected by the agent per session
// Bash/tool ​​child process does not inherit the agent global env.
export const PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY = "PIXCODE_OFFICIAL_ENDPOINT";
export const PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY = "PIXCODE_OFFICIAL_ENDPOINT_TOKEN";
/** Shared node_repl host marker; unlike the broker bearer values it is not a secret. */
export const PIXCODE_CUA_NODE_REPL_HOST_ENV_KEY = "PIXCODE_CUA_NODE_REPL_HOST";
// One-knob local-development bundle. Setting PIXCODE_CUA_DEV_MODE implies the internal feature
// flag (below) plus the local-helper relaxations wired in packages/services (unsigned/
// unauthenticated local helper, dev install variant, "Dev.app" naming). It exists so a developer
// can launch the full local CUA loop with a single env var instead of the historical four-var
// incantation. These switches only take effect in unpackaged local builds; the official desktop/Helper bundle will be turned off at compile time and
// The main→host boundary is deleted and cannot be used for runtime override of signed release.
export const PIXCODE_CUA_DEV_MODE_ENV_KEY = "PIXCODE_CUA_DEV_MODE";

export type PixCodeRuntimeEnv = "development" | "production" | "test";

type EnvRecord = Record<string, string | undefined>;

export function isCuaDevModeRequested(env: EnvRecord = process.env): boolean {
  const explicit = env[PIXCODE_CUA_DEV_MODE_ENV_KEY]?.trim().toLowerCase();
  return explicit === "1" || explicit === "true" || explicit === "on";
}

export function isPixCodeCuaInternalFeatureEnabled(env: EnvRecord = process.env): boolean {
  // CUA is now packaged into the official version by default (plugin staged + Helper enabled), and the explicit env flag is no longer required.
  // DEV_MODE is still implied (development one-click), PRODUCT_HELPER=0/off/false can be turned off explicitly.
  if (isCuaDevModeRequested(env)) return true;
  const explicit = env[PIXCODE_CUA_PRODUCT_HELPER_ENV_KEY]?.trim().toLowerCase();
  if (explicit === "0" || explicit === "false" || explicit === "off") return false;
  return true;
}

const SANITIZED_RUNTIME_ENV_KEYS = [
  "NODE_ENV",
  "ELECTRON_RUN_AS_NODE",
  "NODE_NO_WARNINGS",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "REQUESTS_CA_BUNDLE",
  "CURL_CA_BUNDLE",
  "GIT_SSL_CAINFO",
  PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY,
  PIXCODE_REMOTE_HTTP_PROXY_ENV_KEY,
  PIXCODE_REMOTE_NO_PROXY_ENV_KEY,
  // CUA broker socket is the connection material that should only be given to the target pixcode-cua MCP server (by desktop/CLI in
  // Directly inject its env when parsing the server). It must not be leaked to other MCP servers/Bash/tools along with the agent global env.
  // Child process - otherwise a malicious MCP in the same agent or a command triggered by prompt-injection can directly drive
  // Authorized Helper (confused-deputy). Here, the env of all child processes is uniformly eliminated; the orientation of pixcode-cua server
  // env injection is spread after buildMcpStdioEnv, so it is still available (see adapters/mcp StdioClientTransport).
  PIXCODE_CUA_BROKER_SOCKET_ENV_KEY,
  // Legacy bearer token: The current broker is in identity mode (socket + authority, no password, see
  // capturePixCodeCuaBrokerCredentials), this process will no longer generate or consume it. Still removed because the user machine
  // There may be older versions of Helper installed - those versions recognize the bearer token, once this variable is leaked to others with the agent global env
  // MCP server / Bash child process, the same confused-deputy is established again. Eliminating an unused key costs zero.
  "PIXCODE_CUA_PERMISSION_BROKER_TOKEN",
  "PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER",
  "PIXCODE_CUA_PLUGIN_AUTHORITY",
  // The address and token of the official command endpoint belong to a certain session and are directed by the agent; they are inherited from the parent process.
  // Values ​​(such as nested running agents) are all removed to prevent one session from holding the token of another session.
  PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY,
  PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
  // Agent OTLP Endpoint/Auth/Identity only belongs to CLI telemetry bootstrap and cannot be leaked to
  // Bash, MCP, or model tool subprocess. Before sanitize, the private map of this process will be captured for the Agent to start boundary reading.
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_EXPORTER_OTLP_HEADERS",
  "OTEL_EXPORTER_OTLP_TRACES_HEADERS",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_HEADERS",
  "OTEL_SERVICE_NAME",
  "OTEL_RESOURCE_ATTRIBUTES",
  "OTEL_EXPORTER_OTLP_COMPRESSION",
  "PIXCODE_MODEL_TELEMETRY_ENABLED",
  "PIXCODE_TELEMETRY_DEVICE_MID",
  // Historical identity variables are no longer supported, but must still be removed from all child process environments to prevent old configurations from
  // Or the hash can be forged and leaked to Host, Bash and MCP.
  "PIXCODE_TELEMETRY_USER_ID",
  "PIXCODE_TELEMETRY_USER_ID_HASH",
  "PIXCODE_TELEMETRY_USER_SUBJECT_ID",
  "PIXCODE_TELEMETRY_IDENTITY_STATE",
  "PIXCODE_TELEMETRY_RUNTIME_SURFACE",
  "PIXCODE_TELEMETRY_RUNTIME_DISTRIBUTION",
] as const;

const NON_TOOL_PASSTHROUGH_RUNTIME_ENV_KEYS = [
  "NODE_ENV",
  "ELECTRON_RUN_AS_NODE",
  "NODE_NO_WARNINGS",
  // CUA broker credentials must not be restored to the Bash/tool ​​child process via tool-env-passthrough (otherwise this would bypass the culling above).
  PIXCODE_CUA_BROKER_SOCKET_ENV_KEY,
  "PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER",
  "PIXCODE_CUA_PLUGIN_AUTHORITY",
  PIXCODE_OFFICIAL_ENDPOINT_ENV_KEY,
  PIXCODE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
  PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY,
  PIXCODE_REMOTE_HTTP_PROXY_ENV_KEY,
  PIXCODE_REMOTE_NO_PROXY_ENV_KEY,
] as const;

const SANITIZED_PACKAGE_MANAGER_ENV_PATTERN =
  /^(npm_config|yarn|pnpm)_(http_proxy|https_proxy|proxy|all_proxy|no_proxy|cafile|ca)$/i;

export function normalizePixCodeRuntimeEnv(
  value: string | undefined,
): PixCodeRuntimeEnv | undefined {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "development" || normalized === "production" || normalized === "test") {
    return normalized;
  }
  return undefined;
}

export function resolvePixCodeRuntimeEnv(
  env: Record<string, string | undefined>,
  fallback: PixCodeRuntimeEnv = "production",
): PixCodeRuntimeEnv {
  return normalizePixCodeRuntimeEnv(env[PIXCODE_RUNTIME_ENV_KEY]) ?? fallback;
}

// Exported so services/node.ts can inject the Helper's plugin authority into the agent spawn env
// (mirrors feat; the agent-side plugin host verifies the broker authority via this env var).
export const PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY = "PIXCODE_CUA_PLUGIN_AUTHORITY";

interface CapturedCuaBrokerCredentials {
  socket: string;
  pluginAuthority: string;
  refreshMarker?: string;
}

let capturedCuaBrokerCredentials: Readonly<CapturedCuaBrokerCredentials> | undefined;
const capturedPixCodeAgentTelemetryEnv: Record<string, string> = {};

// The CUA broker socket will be removed from the child process env by the above sanitize (confused-deputy protection - cannot let
// Other MCP server/Bash/tool ​​child processes directly drive the authorized Helper). But the CLI entry is in bootstrap
// Before parsing the `pixcode-cua` server in the global ~/.pixcode/cli/config.json, it will first sanitize process.env, resulting in
// Credentials cannot be read during directed injection → Global pixcode-cua falls back to `--backend auto` to make Python/uvx the TCC subject
// (fail-open, violating "Python/uvx must never become the implicit permission owner"). Therefore, before eliminating
// Credentials are captured into the private storage of this process and are only exposed to the bootstrap direction via getCapturedPixCodeCuaBrokerCredentials()
// Inject the path and never write back any child process env.
function capturePixCodeCuaBrokerCredentials(env: Record<string, string | undefined>): void {
  const socket = env[PIXCODE_CUA_BROKER_SOCKET_ENV_KEY]?.trim();
  const pluginAuthority = env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]?.trim();
  const refreshMarker = env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"]?.trim();
  // The connection has no password: socket + authority (config-provenance random number) appear in the same batch to form a valid credential group;
  // A half group indicates that the upstream injection is incomplete or rotating.
  if (socket && pluginAuthority) {
    capturedCuaBrokerCredentials = Object.freeze({
      socket,
      pluginAuthority,
      ...(refreshMarker ? { refreshMarker } : {}),
    });
    return;
  }
  if (socket || pluginAuthority) {
    // The discovery of half a set of credentials indicates that the upstream injection is incomplete or is being rotated; the old snapshot is cleared and fail-closed, and the other half cannot be reused.
    capturedCuaBrokerCredentials = undefined;
  }
}

function capturePixCodeAgentTelemetryEnv(env: Record<string, string | undefined>): void {
  Object.assign(capturedPixCodeAgentTelemetryEnv, readPixCodeAgentTelemetryEnv(env));
}

/**
 * Extract only the configuration used by Agent telemetry bootstrap. The host can be cleaned by universal env.
 * Directly pass this set of values ​​to the host/Agent; it must not be merged into the Bash/MCP tool env.
 */
export function readPixCodeAgentTelemetryEnv(
  env: Record<string, string | undefined>,
): Record<string, string> {
  const telemetryEnv: Record<string, string> = {};
  for (const key of SANITIZED_RUNTIME_ENV_KEYS) {
    if (!isPixCodeAgentTelemetryEnvKey(key)) continue;
    const value = env[key]?.trim();
    if (value) telemetryEnv[key] = value;
  }
  return telemetryEnv;
}

export function getCapturedPixCodeAgentTelemetryEnv(): Record<string, string> {
  return { ...capturedPixCodeAgentTelemetryEnv };
}

export function mintStandalonePixCodeCuaBrokerCredentials(): boolean {
  if (capturedCuaBrokerCredentials) return false;
  capturedCuaBrokerCredentials = Object.freeze({
    socket: PIXCODE_CUA_IN_PROCESS_BROKER_SOCKET,
    pluginAuthority: globalThis.crypto.randomUUID().replaceAll("-", ""),
  });
  return true;
}

export function getCapturedPixCodeCuaBrokerCredentials(): {
  socket: string | undefined;
  pluginAuthority: string | undefined;
  refreshMarker?: string;
} {
  return capturedCuaBrokerCredentials
    ? { ...capturedCuaBrokerCredentials }
    : { socket: undefined, pluginAuthority: undefined };
}

// Reset in-process capture state for testing only.
export function resetCapturedPixCodeCuaBrokerCredentialsForTest(): void {
  capturedCuaBrokerCredentials = undefined;
}

export function resetCapturedPixCodeAgentTelemetryEnvForTest(): void {
  for (const key of Object.keys(capturedPixCodeAgentTelemetryEnv)) {
    delete capturedPixCodeAgentTelemetryEnv[key];
  }
}

export function sanitizePixCodeRuntimeEnv<T extends Record<string, string | undefined>>(
  env: T,
): Record<string, string> {
  capturePixCodeCuaBrokerCredentials(env);
  capturePixCodeAgentTelemetryEnv(env);
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || shouldSanitizePixCodeRuntimeEnvKey(key)) {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

export function buildPixCodeToolEnvPassthroughEnv(env: EnvRecord): Record<string, string> {
  const captured = readPixCodeToolEnvPassthroughEnv(env);

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || !shouldCapturePixCodeToolEnvPassthroughKey(key)) {
      continue;
    }
    captured[key] = value;
  }

  return stringifyPixCodeToolEnvPassthroughEnv(captured);
}

export function readPixCodeToolEnvPassthroughEnv(env: EnvRecord): Record<string, string> {
  const raw = env[PIXCODE_TOOL_ENV_PASSTHROUGH_ENV_KEY];
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const captured: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        typeof value === "string" &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) &&
        shouldCapturePixCodeToolEnvPassthroughKey(key)
      ) {
        captured[key] = value;
      }
    }
    return captured;
  } catch {
    return {};
  }
}

export function sanitizePixCodeRuntimeEnvInPlace(env: Record<string, string | undefined>): void {
  capturePixCodeCuaBrokerCredentials(env);
  capturePixCodeAgentTelemetryEnv(env);
  for (const key of Object.keys(env)) {
    if (shouldSanitizePixCodeRuntimeEnvKey(key)) {
      delete env[key];
    }
  }
}

function isPixCodeAgentTelemetryEnvKey(key: string): boolean {
  return (
    key.startsWith("OTEL_") ||
    key.startsWith("PIXCODE_TELEMETRY_") ||
    key === "PIXCODE_MODEL_TELEMETRY_ENABLED"
  );
}

export function shouldSanitizePixCodeRuntimeEnvKey(key: string): boolean {
  const upperKey = key.toUpperCase();
  return (
    SANITIZED_RUNTIME_ENV_KEYS.some((candidate) => candidate === upperKey) ||
    SANITIZED_PACKAGE_MANAGER_ENV_PATTERN.test(key)
  );
}

export function shouldCapturePixCodeToolEnvPassthroughKey(key: string): boolean {
  const upperKey = key.toUpperCase();
  if (isPixCodeAgentTelemetryEnvKey(upperKey)) {
    return false;
  }
  if (NON_TOOL_PASSTHROUGH_RUNTIME_ENV_KEYS.some((candidate) => candidate === upperKey)) {
    return false;
  }
  return shouldSanitizePixCodeRuntimeEnvKey(key);
}

function stringifyPixCodeToolEnvPassthroughEnv(
  captured: Record<string, string>,
): Record<string, string> {
  const entries = Object.entries(captured).sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) {
    return {};
  }
  return {
    [PIXCODE_TOOL_ENV_PASSTHROUGH_ENV_KEY]: JSON.stringify(Object.fromEntries(entries)),
  };
}
