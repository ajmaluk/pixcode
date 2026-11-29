// Unified parsing tool for remote workspace identity (Workspace Identity Constraints: Construction and Parsing
// Unified tools must be reused, and handwritten splicing/disassembly rules for business code are prohibited).
// Construct side (dual): packages/ui/src/lib/remoteWorkspaceHistory.ts
// buildRemoteWorkspaceIdentity - format contract:
//   remote:ssh:<host>:<port>:<username>:<posixPath>
//   remote:wsl:<distro>[:<user>]:<posixPath>
//   remote:docker:<container>:<posixPath>
// The path segments are normalized by normalizeWorkspacePathForIdentity (separator → "/", remove the trailing slash,
// Empty → "/"), so it always starts with "/"; each authority section does not contain "/" (host is lowercase, port is a number,
// The legal character sets of docker container name/wsl distribution name do not contain ":" and "/").
// Consumer: workspaceId of CLI v4 createSession (workspaceKey = in remote pane
// identity) needs to restore the real workspacePath as the session workingDirectory.
import type { RemoteTarget } from "./remoteTarget.js";

export type RemoteWorkspaceIdentityKind = "ssh" | "wsl" | "docker" | "server";

export interface ParsedRemoteWorkspaceIdentity {
  kind: RemoteWorkspaceIdentityKind;
  /** Stable Source Server id when kind=server. */
  sourceServerId?: string;
  /** Remote real path (posix normalized form). */
  workspacePath: string;
}

const REMOTE_IDENTITY_PREFIX = "remote:";

/** Required number of segments for authority (excluding kind): ssh = host/port/username, other remote types = single segment. */
const AUTHORITY_SEGMENTS: Record<RemoteWorkspaceIdentityKind, number> = {
  ssh: 3,
  wsl: 1,
  docker: 1,
  server: 1,
};

function isRemoteWorkspaceIdentityKind(value: string): value is RemoteWorkspaceIdentityKind {
  return value === "ssh" || value === "wsl" || value === "docker" || value === "server";
}

function normalizeWorkspacePathForIdentity(workspacePath: string): string {
  const normalized = workspacePath.replace(/\\/g, "/").replace(/\/+/g, "/");
  const trimmed = normalized.replace(/^\/+|\/+$/g, "");
  return `/${trimmed}`;
}

function resolveServerIdentityId(target: Extract<RemoteTarget, { kind: "server" }>): string {
  const explicit = target.serverId?.trim() || target.name?.trim();
  if (explicit) {
    return explicit;
  }
  try {
    return new URL(target.url.trim()).host;
  } catch {
    return target.url.trim();
  }
}

function normalizeServerIdForIdentity(serverId: string): string {
  const normalized = serverId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) {
    throw new Error("serverId must contain at least one identity-safe character");
  }
  return normalized;
}

export interface BuildServerRemoteWorkspaceIdentityOptions {
  serverId: string;
  workspacePath: string;
}

export function buildServerRemoteWorkspaceIdentity(
  options: BuildServerRemoteWorkspaceIdentityOptions,
): string {
  const serverId = normalizeServerIdForIdentity(options.serverId);
  const workspacePath = normalizeWorkspacePathForIdentity(options.workspacePath);
  return `${REMOTE_IDENTITY_PREFIX}server:${serverId}:${workspacePath}`;
}

/**
 * Unify the construction of remote workspace identity. Host, Main and UI are prohibited from splicing authority by themselves;
 * `workspacePath` only enters the identity key after normalization here, and the actual IO still uses the original path of the caller.
 */
export function buildRemoteWorkspaceIdentity(workspacePath: string, target: RemoteTarget): string {
  const normalizedPath = normalizeWorkspacePathForIdentity(workspacePath);
  switch (target.kind) {
    case "ssh":
      return `remote:ssh:${target.host.trim().toLowerCase()}:${target.port ?? 22}:${target.username.trim()}:${normalizedPath}`;
    case "wsl": {
      const distro = target.distro?.trim() || "default";
      const user = target.user?.trim();
      return user
        ? `remote:wsl:${distro}:${user}:${normalizedPath}`
        : `remote:wsl:${distro}:${normalizedPath}`;
    }
    case "docker":
      return `remote:docker:${target.container}:${normalizedPath}`;
    case "server":
      return buildServerRemoteWorkspaceIdentity({
        serverId: resolveServerIdentityId(target),
        workspacePath: normalizedPath,
      });
  }
}

/**
 * Resolve remote workspace identity; illegal/non-remote identity returns null (caller falls back
 * "Processed by local workspacePath"). Extract only workspacePath - authority details
 * (host/port, etc.) is meaningless to the consumer (CLI running on the remote machine) and is not exposed.
 */
export function parseRemoteWorkspaceIdentity(
  identity: string,
): ParsedRemoteWorkspaceIdentity | null {
  if (!identity.startsWith(REMOTE_IDENTITY_PREFIX)) {
    return null;
  }
  const rest = identity.slice(REMOTE_IDENTITY_PREFIX.length);
  const kindEnd = rest.indexOf(":");
  if (kindEnd <= 0) {
    return null;
  }
  const kind = rest.slice(0, kindEnd);
  if (!isRemoteWorkspaceIdentityKind(kind)) {
    return null;
  }
  // Consume authority segment by segment; the path segment may contain ":" (theoretically posix paths allow it),
  // Therefore, it cannot be split as a whole - after advancing by segment, the remaining entire segment is taken as path.
  let cursor = kindEnd + 1;
  let sourceServerId: string | undefined;
  for (let i = 0; i < AUTHORITY_SEGMENTS[kind]; i++) {
    // SSH usernames may contain colons; truncation by a single colon causes connection admission and directory status reading to falsely report an invalid identity.
    // The third paragraph ends with ":/" before the absolute path, retaining the original identity string and user name, without changing the credentials or storage keys.
    const separator = kind === "ssh" && i === 2 ? ":/" : ":";
    const next = rest.indexOf(separator, cursor);
    if (next <= cursor) {
      return null;
    }
    if (kind === "server" && i === 0) sourceServerId = rest.slice(cursor, next);
    cursor = next + 1;
  }
  // WSL identity adds optional user section to distinguish default users from explicit users, old parser
  // Still only consumes distro, causing user to be misjudged as a path and causing identity to fail to resolve as a whole. remote path
  // Must start with "/" so that legacy userless format can be distinguished unambiguously from explicit user format.
  if (kind === "wsl" && rest[cursor] !== "/") {
    const userEnd = rest.indexOf(":", cursor);
    if (userEnd <= cursor) {
      return null;
    }
    cursor = userEnd + 1;
  }
  const workspacePath = rest.slice(cursor);
  if (!workspacePath.startsWith("/")) {
    return null;
  }
  return { kind, workspacePath, ...(sourceServerId ? { sourceServerId } : {}) };
}

/**
 * The remote identity used in the scenario of identity authorization (Hook Trust): retain the host namespace of the caller's remote identity,
 * The path always takes the actual execution directory workspacePath. An identity without the `remote:` prefix returns null and is handled by the caller according to local rules.
 *
 * Reason for repair (CR-01): When the identity path was inconsistent with the execution directory, the local bare path was returned, and the remote request could hit the local
 * With authorization, different servers will also fall to the same key. The remote identity can never enter the local namespace;
 * After the path is changed to the execution directory, non-standard writing methods such as `..` in identity will no longer affect the results.
 * An identity prefixed with `remote:` that fails to resolve is returned unchanged (third round CR-01): it also cannot fall into the local namespace;
 * The original string cannot be equal to a valid remote key or local path, and will only hit its own record, consistent with the handling of non-empty identities before the fix.
 */
export function remoteWorkspaceTrustIdentity(
  identity: string,
  workspacePath: string,
): string | null {
  if (!identity.startsWith(REMOTE_IDENTITY_PREFIX)) return null;
  const hostId = remoteHostIdFromWorkspaceIdentity(identity);
  return hostId === null ? identity : buildRemoteHostWorkspaceIdentity(hostId, workspacePath);
}

/** Is the identity a remote workspace identity (can be parsed by parseRemoteWorkspaceIdentity). */
export function isRemoteWorkspaceIdentity(identity: string): boolean {
  return parseRemoteWorkspaceIdentity(identity) !== null;
}

/** The host identity of the virtual project; only cut the path in the unified identity module, and the business layer must not dismantle the authority by itself. */
export function remoteHostIdFromWorkspaceIdentity(identity: string): string | null {
  const parsed = parseRemoteWorkspaceIdentity(identity);
  return parsed ? identity.slice(0, -(parsed.workspacePath.length + 1)) : null;
}

/** Construct the directory identity from the registered Host identity; do not let the business module splice or parse the authority. */
export function buildRemoteHostWorkspaceIdentity(hostId: string, workspacePath: string): string {
  const identity = `${hostId}:${normalizeWorkspacePathForIdentity(workspacePath)}`;
  if (remoteHostIdFromWorkspaceIdentity(identity) !== hostId)
    throw new Error("Invalid remote host identity");
  return identity;
}
