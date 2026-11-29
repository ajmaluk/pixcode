import { remoteHostIdFromWorkspaceIdentity } from "@pixcode/shared";
import { getWorkspaceSourceServerId } from "@/conversation-workspace-target/sourceIdentity.js";
import { formatRemoteDeviceName } from "@/lib/remoteConnectionPresentation.js";
import { getWorkspaceKey } from "@/lib/workspaceKey.js";
import type {
  ConfigWorkspaceTarget,
  SettingsScopeContext,
  SettingsScopeDevice,
  SettingsScopeDeviceState,
  SettingsScopeGroup,
  SettingsScopeOption,
  SettingsScopeResolution,
} from "@/settings-scope/contract.js";

/**
 * Pure model of the settings page Scope: grouping by device, default selection and selected item parsing (docs/remote/data-sync.md "Scope menu grouping by device").
 *
 * Scope key is a page-level global key:
 * - `"user"`: local "user" (the old value is used, E2E and plug-in store returns rely on it);
 * - `source-user:<sourceServerId>`: The "user" of the remote device, read and written through the source-settings attachment of the device;
 * - Others: project key (`getWorkspaceKey(path, identity)`), the identity of the remote project comes with its own device.
 */
export const LOCAL_USER_SCOPE_KEY = "user";
const REMOTE_USER_SCOPE_PREFIX = "source-user:";

export function remoteUserScopeKey(sourceServerId: string): string {
  return `${REMOTE_USER_SCOPE_PREFIX}${sourceServerId}`;
}

export function parseRemoteUserScopeKey(key: string): string | null {
  return key.startsWith(REMOTE_USER_SCOPE_PREFIX)
    ? key.slice(REMOTE_USER_SCOPE_PREFIX.length) || null
    : null;
}

export function isUserScopeKey(key: string): boolean {
  return key === LOCAL_USER_SCOPE_KEY || parseRemoteUserScopeKey(key) !== null;
}

export function getPluginWorkspaceKey(tab: ConfigWorkspaceTarget): string {
  return getWorkspaceKey(tab.workspacePath, tab.workspaceIdentity);
}

function isRemoteScopeTarget(tab: ConfigWorkspaceTarget): boolean {
  return Boolean(tab.workspaceIdentity?.trim() || tab.remoteTarget || tab.remoteSessionId);
}

export function isPluginScopeWorkspaceConnected(tab: ConfigWorkspaceTarget): boolean {
  // Root cause of the bug: Persistent tabs will retain disconnected remote projects and expired local directories; if Scope continues to be displayed,
  // The user selects an item for which no service target is available. The remote end must have a current session, and the local end must still be available.
  if (tab.configOnline !== undefined) return tab.configOnline;
  if (tab.availability === "unavailable-local-directory") return false;
  if (!isRemoteScopeTarget(tab)) return true;
  return Boolean(tab.remoteSessionId);
}

function remoteDeviceOf(
  target: Pick<ConfigWorkspaceTarget, "workspacePath" | "workspaceIdentity" | "remoteTarget"> & {
    hostId?: string;
  },
  devices: readonly SettingsScopeDeviceState[],
): Extract<SettingsScopeDevice, { kind: "remote" }> {
  const sourceServerId = getWorkspaceSourceServerId(target);
  const record = sourceServerId
    ? devices.find((device) => device.sourceServerId === sourceServerId)
    : undefined;
  const identity = target.workspaceIdentity?.trim() ?? "";
  return {
    kind: "remote",
    id:
      sourceServerId ??
      target.hostId ??
      remoteHostIdFromWorkspaceIdentity(identity) ??
      (identity || target.workspacePath),
    sourceServerId,
    name: record?.name ?? formatRemoteDeviceName(target.remoteTarget) ?? null,
  };
}

/**
 * Menu grouping: local machine ("User" + local machine items) at the front, followed by a group for each online device ("User" + items of the device).
 * The data comes from the configuration directory table; the online status of the Source device only looks at the management snapshot, and the entire group of offline devices is not listed.
 * Remotes without device records (old format identity, Direct URL) only list online items and do not provide "users".
 */
export function buildSettingsScopeGroups(context: SettingsScopeContext): SettingsScopeGroup[] {
  const local: SettingsScopeGroup = {
    device: { kind: "local" },
    options: [{ key: LOCAL_USER_SCOPE_KEY, kind: "user" }],
  };
  const remote = new Map<string, SettingsScopeGroup>();
  for (const device of context.devices) {
    if (!device.online) continue;
    remote.set(device.sourceServerId, {
      device: {
        kind: "remote",
        id: device.sourceServerId,
        sourceServerId: device.sourceServerId,
        name: device.name,
      },
      options: context.remoteUserAvailable
        ? [{ key: remoteUserScopeKey(device.sourceServerId), kind: "user" }]
        : [],
    });
  }
  for (const target of context.targets) {
    if (!isPluginScopeWorkspaceConnected(target)) continue;
    const option: SettingsScopeOption = {
      key: getPluginWorkspaceKey(target),
      kind: "workspace",
      target,
    };
    if (!isRemoteScopeTarget(target)) {
      local.options.push(option);
      continue;
    }
    const device = remoteDeviceOf(target, context.devices);
    const known = device.sourceServerId
      ? context.devices.find((item) => item.sourceServerId === device.sourceServerId)
      : undefined;
    if (known && !known.online) continue;
    const group = remote.get(device.id) ?? { device, options: [] };
    group.options.push(option);
    remote.set(device.id, group);
  }
  return [local, ...[...remote.values()].filter((group) => group.options.length > 0)];
}

function remoteUserDevice(
  sourceServerId: string,
  devices: readonly SettingsScopeDeviceState[],
): Extract<SettingsScopeDevice, { kind: "remote" }> {
  return {
    kind: "remote",
    id: sourceServerId,
    sourceServerId,
    name: devices.find((device) => device.sourceServerId === sourceServerId)?.name ?? null,
  };
}

export function resolveSettingsScope(
  key: string,
  context: SettingsScopeContext,
): SettingsScopeResolution {
  if (key === LOCAL_USER_SCOPE_KEY) {
    return { status: "ready", key, kind: "user", device: { kind: "local" } };
  }
  const remoteUserId = parseRemoteUserScopeKey(key);
  if (remoteUserId) {
    if (!context.remoteUserAvailable) {
      return { status: "missing", key, fallbackKey: LOCAL_USER_SCOPE_KEY };
    }
    const device = remoteUserDevice(remoteUserId, context.devices);
    const online = context.devices.some(
      (item) => item.sourceServerId === remoteUserId && item.online,
    );
    return online
      ? { status: "ready", key, kind: "user", device }
      : { status: "offline", key, device };
  }
  const target = context.targets.find((candidate) => getPluginWorkspaceKey(candidate) === key);
  const owner = target ?? { workspacePath: key, workspaceIdentity: key };
  if (!target && !remoteHostIdFromWorkspaceIdentity(key)) {
    return { status: "missing", key, fallbackKey: LOCAL_USER_SCOPE_KEY };
  }
  if (target && !isRemoteScopeTarget(target)) {
    return isPluginScopeWorkspaceConnected(target)
      ? { status: "ready", key, kind: "workspace", device: { kind: "local" }, target }
      : { status: "missing", key, fallbackKey: LOCAL_USER_SCOPE_KEY };
  }
  const device = remoteDeviceOf(owner, context.devices);
  const known = device.sourceServerId
    ? context.devices.find((item) => item.sourceServerId === device.sourceServerId)
    : undefined;
  if (known && !known.online) return { status: "offline", key, device };
  if (target && isPluginScopeWorkspaceConnected(target)) {
    return { status: "ready", key, kind: "workspace", device, target };
  }
  return {
    status: "missing",
    key,
    fallbackKey:
      known && context.remoteUserAvailable
        ? remoteUserScopeKey(known.sourceServerId)
        : LOCAL_USER_SCOPE_KEY,
  };
}

/**
 * The "User" of the device where the current workspace is located is selected by default: the local tab is "Local · User", and the remote tab is "This Device · User".
 * The platform cannot apply for source-settings attachment (Web/Mobile) when there is no remote "user", and instead selects the current remote project itself.
 */
export function resolveDefaultSettingsScopeKey(params: {
  workspacePath?: string | null;
  workspaceIdentity?: string | null;
  remoteTarget?: ConfigWorkspaceTarget["remoteTarget"];
  remoteUserAvailable: boolean;
}): string {
  const identity = params.workspaceIdentity?.trim();
  if (!identity || !params.workspacePath) return LOCAL_USER_SCOPE_KEY;
  const sourceServerId = getWorkspaceSourceServerId({
    workspacePath: params.workspacePath,
    workspaceIdentity: identity,
    remoteTarget: params.remoteTarget,
  });
  if (sourceServerId && params.remoteUserAvailable) return remoteUserScopeKey(sourceServerId);
  return getWorkspaceKey(params.workspacePath, identity);
}
