/**
 * settings-scope contract: The settings page Scope menu is grouped by device (docs/remote/data-sync.md "Scope menu is grouped by device").
 * Scope key: `"user"` = local "user"; `source-user:<sourceServerId>` = remote device "user"; the rest are project keys.
 */
import type { IServiceAccessor } from "@pixcode/services";
import type { ConfigWorkspaceTarget } from "@/workspace-config-catalog/index.js";

export type { ConfigWorkspaceTarget, IServiceAccessor };

/** Manage the device projected by the snapshot: the name and online status are only taken from the local Source device record. */
export interface SettingsScopeDeviceState {
  sourceServerId: string;
  name: string;
  online: boolean;
}

export type SettingsScopeDevice =
  | { kind: "local" }
  | {
      kind: "remote";
      /** Group id: Source device is sourceServerId, and other remote ends (old format/Direct URL) are hostId. */
      id: string;
      sourceServerId: string | null;
      name: string | null;
    };

export interface SettingsScopeOption {
  key: string;
  kind: "user" | "workspace";
  target?: ConfigWorkspaceTarget;
}

export interface SettingsScopeGroup {
  device: SettingsScopeDevice;
  options: SettingsScopeOption[];
}

export interface SettingsScopeContext {
  targets: readonly ConfigWorkspaceTarget[];
  devices: readonly SettingsScopeDeviceState[];
  /** Only platforms (desktop) that can apply for source-settings attachment provide remote "users". */
  remoteUserAvailable: boolean;
}

export type SettingsScopeResolution =
  | {
      status: "ready";
      key: string;
      kind: "user";
      device: SettingsScopeDevice;
    }
  | {
      status: "ready";
      key: string;
      kind: "workspace";
      device: SettingsScopeDevice;
      target: ConfigWorkspaceTarget;
    }
  /** The selected device is offline: Reading and writing of this page will fail and prompt will be displayed. It will not fall back to the local machine and old snapshots will not be displayed. */
  | { status: "offline"; key: string; device: Extract<SettingsScopeDevice, { kind: "remote" }> }
  /** The selected item is closed (the device is still online or local): fall back to the "user" of the same device. */
  | { status: "missing"; key: string; fallbackKey: string };

/** Select the "user" target of the device: when ready, the partition uses this set of services and anchor paths to read and write the user-level configuration of the device. */
export type SettingsUserScope =
  | {
      status: "ready";
      target: ConfigWorkspaceTarget;
      /** Explicit service: The local machine is base services, and the remote side is the source-settings attachment of the device. */
      unscopedServices: IServiceAccessor;
      /** The renderer cache authority of the remote "user"; the local machine uses the original project cache key (undefined). */
      cacheAuthorityKey?: string;
    }
  /** The attachment or home directory is not ready yet. */
  | { status: "connecting" }
  /** The device is offline or cannot be connected: fail-closed, no service is provided. */
  | { status: "offline" }
  /** There is no "user" for this device (old format remote, Direct URL, or platform cannot apply for source-settings attachment). */
  | { status: "unavailable" };

export interface SettingsScopeState {
  groups: SettingsScopeGroup[];
  selectedScopeKey: string;
  setSelectedScopeKey(key: string): void;
  resolution: SettingsScopeResolution;
  /** The device where the selected item is located; only this device is listed in the form menu. */
  device: SettingsScopeDevice;
  /** Select optional items on the device (used for parsing items in form menus and partitions). */
  deviceTargets: ConfigWorkspaceTarget[];
  /** The "User" target of the selected device (also provided when an item is selected, the form can switch back to the "User" of the same device). */
  user: SettingsUserScope;
  /** When the "User" of an online remote device is selected, its sourceServerId: the synchronization buttons on the skills, MCP, and plug-in pages are only displayed at this time. */
  syncSourceServerId: string | null;
  /** Check whether the selected device is the device where the current workspace is located (entries such as plug-in stores that only affect the current workspace are displayed accordingly). */
  isActiveWorkspaceDevice: boolean;
  /** Page key ↔ Device key: "User" in the device is uniformly written as `"user"`, and partitions and forms follow the original judgment. */
  toLocalScopeKey(pageKey: string): string;
  toPageScopeKey(localKey: string): string;
}
