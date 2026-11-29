import type {
  McpAppCspRelaxations,
  McpAppsResourcePermission,
  PluginSandboxHandle,
  PluginSandboxPlatformPort,
  PluginSandboxRegisterInput,
} from "@pixcode/shared/mcp-apps";
import { createHash } from "node:crypto";

/** privileged scheme and URL/partition derivation rules. */
export const PLUGIN_SANDBOX_SCHEME = "pixcode-sandbox";
export const PLUGIN_SANDBOX_SHELL_HOST_PREFIX = "shell-";
export const PLUGIN_SANDBOX_PLUGIN_HOST_PREFIX = "plugin-";
/**
 * `persist:` makes localStorage / IndexedDB persist across cards and restarts (the official page state mode of viewUUID + localStorage is established).
 * `v2` stabilizes the top-level shell and plug-in origin at the same time; v1 is retained until the user clears all data, and no implicit migration is performed.
 */
export const PLUGIN_SANDBOX_PARTITION_PREFIX = "persist:plugin-sandbox-v2-";

export function buildPluginSandboxShellUrl(sandboxId: string, appIdentity: string): string {
  return `${PLUGIN_SANDBOX_SCHEME}://${PLUGIN_SANDBOX_SHELL_HOST_PREFIX}${appIdentity}/instance/${sandboxId}/`;
}
export function buildPluginSandboxPluginOrigin(sandboxId: string): string {
  return `${PLUGIN_SANDBOX_SCHEME}://${PLUGIN_SANDBOX_PLUGIN_HOST_PREFIX}${sandboxId}`;
}
/** Agent trusted app identity already includes source, workspace, environment and known accounts; self-reported sources from pages are not accepted. */
export function buildPluginSandboxPartition(input: { appIdentity: string }): string {
  const hash = createHash("sha256").update(input.appIdentity).digest("hex");
  return `${PLUGIN_SANDBOX_PARTITION_PREFIX}${hash}`;
}

export type { PluginSandboxRegisterInput } from "@pixcode/shared/mcp-apps";

export interface PluginSandboxRecord extends PluginSandboxHandle {
  workspacePath?: string;
  workspaceIdentity?: string;
  ownerWebContentsId: number;
  /** Extension views do not have sessions (contentKind "extension"); other types do. */
  sessionId?: string;
  contentKind?: "gen-ui" | "extension";
  pluginId?: string;
  serverName?: string;
  scopeId: string;
  html: string;
  /** The full Content-Security-Policy header value derived from csp and cspRelaxations. */
  cspHeader: string;
  cspRelaxations?: McpAppCspRelaxations;
  /** Browser permissions for resource declarations; Permissions-Policy, iframe allow and permission gates are subject to it. */
  permissions?: McpAppsResourcePermission[];
  prefersBorder: boolean;
}

/**
 * Sandbox registry: the only owner of the sandbox content and life cycle in the main process.
 * `register` is idempotent with Agent token with complete ownership; the content of the same certificate is immutable, and repeated calls return the same sandboxId/initId.
 */
export interface PluginSandboxRegistryPort {
  /** When the capacity is full and all registered guests have live guests, a `PluginSandboxQuotaError` will be thrown and live instances will not be eliminated. */
  register(input: PluginSandboxRegisterInput): PluginSandboxHandle;
  get(sandboxId: string): PluginSandboxRecord | null;
  /** Do not release when initId is given and is inconsistent with the current registration (late dispose of the old controller). */
  dispose(sandboxId: string, initId?: number): void;
  /** Release all registrations under a host's webContents name (window close/crash). */
  disposeOwner(ownerWebContentsId: number): void;
  /** Guest mount +1, destroy -1; registrations with pinned > 0 do not participate in TTL and capacity elimination. */
  pin(sandboxId: string): void;
  unpin(sandboxId: string): void;
  /** Called by the guest policy when there is an input event from the guest; token TTL is 5 seconds. */
  markUserGesture(sandboxId: string): void;
  consumeUserGesture(sandboxId: string): boolean;
}

/** The renderer side port is mounted with `IPlatformService.pluginSandbox`; the type is defined in shared, and only aliases are reserved here. */
export type IPluginSandboxPlatform = PluginSandboxPlatformPort;

/** The registry capacity is full and all are live instances; the renderer stops in an error state and prompts after receiving it, and does not eliminate other cards. */
export class PluginSandboxQuotaError extends Error {
  readonly code = "sandbox_quota" as const;
  constructor(maxEntries: number) {
    super(
      `Plugin UI slot limit reached (${maxEntries}). Close other plugin cards or panels first.`,
    );
    this.name = "PluginSandboxQuotaError";
  }
}
