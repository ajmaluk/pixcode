import {
  PIXCODE_AGENT_CA_CERT_ENV_KEY,
  PIXCODE_HTTP_PROXY_ENV_KEY,
  PIXCODE_NO_PROXY_ENV_KEY,
  PIXCODE_WORKSPACE_IDENTITY_ENV,
} from "@pixcode/shared";

// Translate the HTTP proxy, No Proxy and custom CA settings page into environment variable patches for the agent sub-process.
// Agent is a child process and inherits the host process.env; here, the agent and certificate are injected when spawning, so "start the agent next time" will take effect.
//
// Proxy: Set the uppercase standard three-piece set to ensure that the settings page takes precedence over inherited shell variables of the same name (model registry by HTTPS_PROXY →
// HTTP_PROXY → ... matches uppercase first); additionally set PIXCODE_HTTP_PROXY to allow the Bash tool subprocess to get the highest priority via subprocess-env.
//
// No Proxy: Only bypass rules explicitly filled in on the settings page are accepted. Additional setting PIXCODE_NO_PROXY allows provider/http adapter
// The same set of rules can be reused without reading the user shell NO_PROXY.
//
// Custom certificate: Only accept PEM paths explicitly filled in on the settings page. Inject NODE_EXTRA_CA_CERTS to let the agent (including model provider request)
// Trust Node when it starts, and use PIXCODE_AGENT_CA_CERT to complete cross-runtime CA variables for adapter and tool subprocesses.

const PROXY_ENV_KEYS = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  PIXCODE_HTTP_PROXY_ENV_KEY,
] as const;
const NO_PROXY_ENV_KEYS = ["NO_PROXY", "no_proxy", PIXCODE_NO_PROXY_ENV_KEY] as const;

export function buildAgentProxyEnv(httpProxy: string | undefined): Record<string, string> {
  const normalized = normalizeProxyValue(httpProxy);
  if (!normalized) {
    return {};
  }
  const env: Record<string, string> = {};
  for (const key of PROXY_ENV_KEYS) {
    env[key] = normalized;
  }
  return env;
}

export function buildAgentCaCertEnv(caCertPath: string | undefined): Record<string, string> {
  const trimmed = caCertPath?.trim();
  if (!trimmed) {
    return {};
  }
  return {
    // NODE_EXTRA_CA_CERTS must exist before the Node process is started; PIXCODE_AGENT_CA_CERT is configured for runtime.
    // Provider fetch and tool sub-processes are used to avoid losing the certificate path explicitly injected by the app after cleaning the standard CA environment.
    NODE_EXTRA_CA_CERTS: trimmed,
    [PIXCODE_AGENT_CA_CERT_ENV_KEY]: trimmed,
  };
}

export function buildAgentNoProxyEnv(noProxy: string | undefined): Record<string, string> {
  const normalized = normalizeNoProxyValue(noProxy);
  if (!normalized) {
    return {};
  }
  const env: Record<string, string> = {};
  for (const key of NO_PROXY_ENV_KEYS) {
    env[key] = normalized;
  }
  return env;
}

/**
 * Runtime env patch for one-time resolution when spawning agent: Proxy + No Proxy + Custom CA.
 * These values ​​only come from explicit configuration in AppSettings; the standard proxy/certificate variables in the user shell have been sanitized upstream.
 */
export function buildAgentRuntimeEnv(input: {
  httpProxy: string | undefined;
  noProxy?: string | undefined;
  caCertPath?: string | undefined;
}): Record<string, string> {
  const proxyEnv = buildAgentProxyEnv(input.httpProxy);
  return {
    ...proxyEnv,
    ...buildAgentNoProxyEnv(input.noProxy),
    ...buildAgentCaCertEnv(input.caCertPath),
  };
}

/**
 * Send the **authoritative PixCode API origin** parsed by the host to the agent child process.
 *
 * The official MCP trust decisions on both sides share the same implementation of `@pixcode/shared`, but **input**
 * Once forked - host uses `resolveRuntimePixCodeEndpointOrigin(env, { overrideOrigin: settings
 * .pixcodeEndpointOrigin })` while the agent only has `resolveRuntimePixCodeEndpointOrigin(env)`, and settings
 * Override values ​​are never delivered to child processes. When `PIXCODE_ENV=test` and the user configures a custom endpoint on the settings page, the two sides are calculated
 * Origin is bound to be different. The official MCP of any origin will be rejected by fail closed on one side, but the log performance is exactly the same.
 * The plugin url is mismatched. A single-source implementation cannot save bifurcated inputs, so the inputs must also be unified.
 *
 * Why inject `PIXCODE_BASE_URL` instead of just adding parameters to the trust determination: there are 4 calls on the agent side
 * `resolveRuntimePixCodeEndpointOrigin` (trust determination, provider routing source header, model-config,
 * auth-login), they all read the same env, and they can all be aligned with one injection; only repairing the trust judgment will leave the other three forks.
 *
 * Idempotence: What is passed in is the final value of host **parsed**. agent inherits host's process.env, from which env is derived
 * The result is equal to the env derived result of the host, and the override is added to the value here; the host is ignored under production
 * Override, the injected value is equal to the env derived value, and the behavior remains unchanged.
 *
 * Timeliness: The same semantics as agent/CA - read when spawning, "the next time the agent is started" will take effect. When changing settings mid-session, host immediately
 * During the update, the agent will still have the old value and will not be realigned until the agent is restarted; during this period, inconsistency on both sides will only fail closed and does not constitute release.
 */
export function buildAgentEndpointOriginEnv(
  endpointOrigin: string | undefined,
): Record<string, string> {
  const trimmed = endpointOrigin?.trim();
  if (!trimmed) {
    return {};
  }
  // PIXCODE_BASE_URL is the highest priority key for resolveRuntimePixCodeEndpointOrigin to read envBaseOrigin,
  // Therefore, it can also override the inherited PIXCODE_ENDPOINT_ORIGIN.
  return { PIXCODE_BASE_URL: trimmed };
}

/** Inject the remote workspace identity known to the Host into the corresponding Agent; the local workspace maintains the path fallback. */
export function buildAgentWorkspaceIdentityEnv(
  workspaceIdentity: string | undefined,
): Record<string, string> {
  const trimmed = workspaceIdentity?.trim();
  return trimmed ? { [PIXCODE_WORKSPACE_IDENTITY_ENV]: trimmed } : {};
}

function normalizeProxyValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  // Already brought scheme(http://,socks5:// etc.) left as is; naked host:port repair http://.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function normalizeNoProxyValue(value: string | undefined): string | undefined {
  const tokens = value
    ?.split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  return tokens && tokens.length > 0 ? tokens.join(",") : undefined;
}
