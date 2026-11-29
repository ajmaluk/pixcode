/* PixCode official Server MCP authentication shared constants and types.
   It is placed in shared because the header collection has two consumers and belong to different packages:
   - `packages/services` side produces identity header;
   - `apps/pixcode-cli/packages/adapters` side (Plugin parser + MCP adapter) intercepts reserved headers.
   Both sides must have the same source, otherwise the blacklist will be missed when adding the identity header, and a gap will appear where the static header covers the credentials. */

/** The only legal value for `auth.type` in `.mcp.json`; case sensitive, does not accept aliases. */
export const PIXCODE_OFFICIAL_MCP_AUTH_TYPE = "pixcode_official" as const;

/** The only legal provider in the first stage. Subsequent addition of short-term Token should add a provider value without changing the semantics of this value. */
export const PIXCODE_OFFICIAL_MCP_AUTH_PROVIDER_JWT_TOKEN = "jwt_token" as const;

/**
 * The official MCP uses two independent sets of credentials: user identity and package identity.
 * codingPlanAuthorization must carry MaaS login JWT; Coding Plan business API key cannot be used
 * replace. The server verifies its association with the current user based on the customer_id in the JWT.
 */
export const OFFICIAL_MCP_AUTH_HEADER_NAMES = {
  authorization: "Authorization",
  codingPlanAuthorization: "X-Account-Authorization",
  targetType: "Account-Target-Type",
  organization: "Account-Organization",
  project: "Account-Project",
} as const;

/**
 * stdio The key used in the `params._meta` of the official MCP's identity header on all outbound requests and notifications.
 *
 * This is a **cross-language protocol constant** with the plug-in process - Plugin side (such as the plug-in's Python server)
 * Read by the same string. Changing the name will break all published plug-ins, which is equivalent to a protocol breaking change.
 * The namespace prefix continues to be `com.pixcode/`, which is consistent with the existing `com.pixcode/request-context`.
 */
export const OFFICIAL_MCP_AUTH_META_KEY = "com.pixcode/official-mcp-auth" as const;

/**
 * Reserved headers that are prohibited from appearing in static Plugin `headers` (lowercase, comparison is not case-sensitive).
 *
 * Identity header section: Prevent Plugin static configuration from forging or overwriting credentials.
 * Protocol header part (mcp-session-id / mcp-protocol-version): When the SDK assembles the request header
 * `requestInit.headers` has a higher priority than protocol headers. Static configuration can override session id, so it is prohibited together.
 *
 * `x-coding-plan-api-key` is no longer sent by the client (switched to the MaaS JWT channel), but MUST remain in
 * ** in the blacklist: The channel on the server is still valid (`credential := cmp.Or(Authorization, APIKey)`),
 * Letting go is equivalent to allowing the Plugin to use a static header to bring its own Coding Plan certificate to impersonate the official endpoint.
 * It is listed here explicitly rather than deduced from the first name list, precisely because it is no longer in the list.
 */
export const OFFICIAL_MCP_RESERVED_HEADER_NAMES: readonly string[] = [
  ...Object.values(OFFICIAL_MCP_AUTH_HEADER_NAMES).map((name) => name.toLowerCase()),
  "x-coding-plan-api-key",
  "mcp-session-id",
  "mcp-protocol-version",
];

const RESERVED_HEADER_SET = new Set(OFFICIAL_MCP_RESERVED_HEADER_NAMES);

/** Determine whether a reserved header is case-insensitive. */
export function isOfficialMcpReservedHeaderName(name: string): boolean {
  return RESERVED_HEADER_SET.has(name.trim().toLowerCase());
}

/** Returns the reserved header hit in the static header record (lowercase, deduplication and stable sorting), and an empty array when there is no hit. */
export function findOfficialMcpReservedHeaders(
  headers: Record<string, string> | undefined,
): string[] {
  if (!headers) return [];
  const hits = new Set<string>();
  for (const name of Object.keys(headers)) {
    const normalized = name.trim().toLowerCase();
    if (RESERVED_HEADER_SET.has(normalized)) hits.add(normalized);
  }
  return [...hits].sort();
}

/** The value of the server-side Target-Type header. */
export type OfficialMcpTargetType = "PERSONAL" | "TEAM";

/**
 * Failure classification of the port/protocol layer (two categories of "no request").
 * Network layer failures (401/403/3xx) are classified by the MCP adapter itself after receiving the response and do not go through this enumeration.
 */
export const OFFICIAL_MCP_AUTH_FAILURE_REASONS = [
  "official_auth_unavailable",
  "official_auth_plan_required",
] as const;

export type OfficialMcpAuthFailureReason = (typeof OFFICIAL_MCP_AUTH_FAILURE_REASONS)[number];

export const OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS = [
  ...OFFICIAL_MCP_AUTH_FAILURE_REASONS,
  "official_mcp_origin_untrusted",
] as const;

export type OfficialMcpAuthPortFailureReason =
  (typeof OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS)[number];

/**
 * The consumer type of the identity header. `mcp-server` is the official MCP (default, older versions of agents do not have this field);
 * `plugin-command` is the command process of the official plug-in and accesses pixcode-server through the agent-side proxy endpoint (Technical Solution 5.8).
 */
export const OFFICIAL_AUTH_CONSUMER_KINDS = ["mcp-server", "plugin-command"] as const;

export type OfficialAuthConsumerKind = (typeof OFFICIAL_AUTH_CONSUMER_KINDS)[number];

/** Complete failure classification on the MCP adapter side, including network layer results. Only used for record status and logs. */
export type OfficialMcpAuthFailureKind =
  | OfficialMcpAuthFailureReason
  | "official_mcp_origin_untrusted"
  | "official_auth_rejected"
  | "official_auth_forbidden"
  | "official_auth_redirect_blocked";

// ──Official MCP trust judgment──
// Put it in shared instead of CLI bootstrap because there are two consumers and they belong to mutually invisible packages:
//   - apps/pixcode-cli/packages/adapters: local verification before request is sent;
//   - packages/services (host): secondary verification of identity authority boundaries (only relies on @pixcode/shared,
//     Unable to import CLI side packages).
// Single source is a hard requirement: bifurcation at two locations will allow one side to allow it and the other side to reject it.

/**
 * Normalized origin: must be https, no username/password, and the URL itself is in origin form.
 * URLs with credentials are rejected because the origin of `https://user:pass@a.example` is `https://a.example`,
 * Only origin will let it pass.
 */
function normalizeHttpsOrigin(candidate: string): string | undefined {
  try {
    const url = new URL(candidate);
    if (url.username !== "" || url.password !== "") return undefined;
    return url.protocol === "https:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function normalizeLoopbackOrigin(candidate: string): string | undefined {
  try {
    const url = new URL(candidate);
    if (url.username !== "" || url.password !== "") return undefined;
    const loopback =
      url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]";
    return url.protocol === "http:" && loopback ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export const OFFICIAL_MCP_DEV_TRUSTED_ORIGINS_ENV = "PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS";

/** The real workspace identity injected by Host when spawning; only used for isolation/auditing, not for file execution. */
export const PIXCODE_WORKSPACE_IDENTITY_ENV = "PIXCODE_WORKSPACE_IDENTITY";

/** Security log summary of the identity header: only contains header name, Team pairing and TargetType, without any value. */
export function summarizeOfficialMcpIdentityHeaders(
  headers: Record<string, string>,
): Record<string, unknown> {
  const lower = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const organization = lower.has(OFFICIAL_MCP_AUTH_HEADER_NAMES.organization.toLowerCase());
  const project = lower.has(OFFICIAL_MCP_AUTH_HEADER_NAMES.project.toLowerCase());
  return {
    identityHeaderNames: [...lower.keys()].sort(),
    identityOrganizationPresent: organization,
    identityProjectPresent: project,
    identityTeamPaired: organization === project,
    ...(lower.get(OFFICIAL_MCP_AUTH_HEADER_NAMES.targetType.toLowerCase())
      ? { identityTargetType: lower.get(OFFICIAL_MCP_AUTH_HEADER_NAMES.targetType.toLowerCase()) }
      : {}),
  };
}

export interface OfficialMcpTrustResult {
  trusted: boolean;
  /** Readable reason for rejection, only used for logging, not for process offloading. */
  detail: "ok" | "invalid_input" | "origin_mismatch" | "pixcode_origin_unresolved";
}

export interface IsOfficialMcpOriginTrustedInput {
  /** Raw value for the local self-test switch (usually from env), only letting the http loopback go. */
  devTrustedOriginsRaw?: string | undefined;
  origin: string;
  /**
   * Claims the plugin id of this MCP. **Not involved in trust determination**, only used for log and credential parsing
   * Attribution identification. It is kept in the input parameters so that the log can answer "which plug-in is asking for credentials".
   */
  pluginId: string;
  /** The current PixCode API origin is passed in after being parsed by the caller according to their respective calibers. */
  pixcodeApiOrigin: string | undefined;
}

/**
 * Verify official MCP's credential target: requires the HTTPS origin to be equal to the runtime PixCode API origin,
 * And the URL does not carry username/password. Development configuration only allows explicitly listed HTTP loopback origins.
 *
 * The pluginId is used for attribution and logs, and is not an authorization filter condition; any loaded plugin can request official authentication.
 * Destination verification cannot replace per-interface user permission, package, and quota verification, nor does it provide per-plugin authorization confirmation.
 * Plugins that use stdio authentication will hold credentials and should be managed as trusted executable code.
 */
export function isOfficialMcpOriginTrusted(
  input: IsOfficialMcpOriginTrustedInput,
): OfficialMcpTrustResult {
  const origin = input.origin.trim();
  if (!origin) {
    return { detail: "invalid_input", trusted: false };
  }

  // Local self-test switch: only accepts http loopback, so credentials cannot be directed to the remote end.
  // You must first confirm that the target origin itself is a loopback: otherwise normalize will get undefined on both sides.
  // `undefined === undefined` will cause the switch to release any origin (including https remote sites).
  const loopbackOrigin = normalizeLoopbackOrigin(origin);
  if (loopbackOrigin) {
    for (const candidate of parseDevTrustedOrigins(input.devTrustedOriginsRaw)) {
      if (normalizeLoopbackOrigin(candidate) === loopbackOrigin) {
        return { detail: "ok", trusted: true };
      }
    }
  }

  const expected = input.pixcodeApiOrigin
    ? normalizeHttpsOrigin(input.pixcodeApiOrigin)
    : undefined;
  if (!expected) return { detail: "pixcode_origin_unresolved", trusted: false };
  if (normalizeHttpsOrigin(origin) !== expected) {
    return { detail: "origin_mismatch", trusted: false };
  }
  return { detail: "ok", trusted: true };
}

/**
 * Local self-test switch, the value is a comma separated loopback origin, for example `http://127.0.0.1:3999`.
 * Only effective for http loopback: the worst case scenario is to send your own JWT to the local process, and any local program can originally
 * Reading the same certificate does not constitute a new expansion of trust. When not set, the behavior is exactly the same as when this switch is not implemented.
 */
function parseDevTrustedOrigins(raw: string | undefined): string[] {
  const value = raw?.trim();
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Trust judge. Keep the DI shape of `isTrusted` unchanged so that adapter and host can share the same implementation.
 * Asynchronous is to allow the host to overwrite and parse the origin according to settings (the same caliber as the idle task) to avoid problems.
 * The split between "I can connect to missions in my spare time, but I can't connect to the official MCP".
 */
export interface OfficialMcpTrustedOriginRegistry {
  isTrusted(input: {
    mcpKey: string;
    origin: string;
    pluginId: string;
  }): Promise<OfficialMcpTrustResult>;
}

export interface CreateOfficialMcpTrustedOriginRegistryOptions {
  /** Local self-test switch origin values ​​(comma separated loopback origins), usually from env. */
  devTrustedOriginsRaw?: string | undefined;
  /** The parser of the current PixCode API origin; both sides must use equivalent calibers, otherwise one side will be allowed and the other will be rejected. */
  resolvePixCodeApiOrigin: () => string | undefined | Promise<string | undefined>;
}

export function createOfficialMcpTrustedOriginRegistry(
  options: CreateOfficialMcpTrustedOriginRegistryOptions,
): OfficialMcpTrustedOriginRegistry {
  return {
    async isTrusted({ origin, pluginId }) {
      let pixcodeApiOrigin: string | undefined;
      try {
        pixcodeApiOrigin = await options.resolvePixCodeApiOrigin();
      } catch {
        // If the parsing fails, it will be treated as untrustworthy and will never be released just because the origin cannot be obtained.
        return { detail: "pixcode_origin_unresolved", trusted: false };
      }
      return isOfficialMcpOriginTrusted({
        devTrustedOriginsRaw: options.devTrustedOriginsRaw,
        origin,
        pluginId,
        pixcodeApiOrigin,
      });
    },
  };
}
