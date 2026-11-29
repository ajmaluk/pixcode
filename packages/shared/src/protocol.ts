import type { RemoteAssetInstallMode } from "./remoteAssetInstallMode.js";
import type { RemoteResourcePackageSelection } from "./remoteResourcePackages.js";
import type { ProviderFamilyDomain } from "./model-provider-family.js";
import type { ProviderFamilyConnectionSelectionSettings } from "./provider-family-connection-selection.js";
import type { PixCodeProvider } from "./pixcode-task-types-core.js";
import type { WorkspacePurpose } from "./workspacePurpose.js";
import type { DynamicWorkflowMode } from "./dynamic-workflow-feature.js";
import type { EmbeddedBrowserViewportPreference } from "./browser-use/command-metadata.js";
import type { AppToolSearchMode } from "./app-runtime-preferences.js";

// ── Domain types ──

export interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory";
  /** The old remote server may not return; the caller should handle this as false. */
  isSymbolicLink?: boolean;
}

export interface FileStat {
  path: string;
  type: "file" | "directory";
  /** The number of bytes in the file; the old remote server may not return it, and the caller needs to treat it as undefined. */
  size?: number;
  /** File last modified time; use this for shared chunked reads to detect concurrent writes during reads. */
  mtimeMs?: number;
}

/** File system change events (directory level granularity) */
export interface FileWatchEvent {
  /** The changed directory path */
  dirPath: string;
  /**
   * The full path to the change can be returned when confirmed by the underlying watcher.
   * Omitted when the old Host or platform does not return filename or the same anti-shake window contains multiple paths, the caller should refresh conservatively.
   */
  changedPath?: string;
}

export interface FileTextSlice {
  path: string;
  content: string;
  offset: number;
  bytesRead: number;
  totalBytes: number;
  truncated: boolean;
  isBinary: boolean;
}

export interface FileMediaPreview {
  path: string;
  mediaType: string;
  dataBase64: string;
  totalBytes: number;
}

export interface FileBinaryPreview {
  path: string;
  dataBase64: string;
  totalBytes: number;
}

export interface WorkspaceFileEntry {
  name: string;
  path: string;
  relativePath: string;
  type: "file" | "directory";
}

export interface SystemInfo {
  homedir: string;
  platform: string;
}

/**
 * Supported interface languages ​​(BCP-47). The order is to set the display order of the page drop-down.
 * For the steps to add a new language, see docs/i18n/ui-locales.md.
 */
export const SUPPORTED_LOCALES = ["zh-CN", "en-US", "ja-JP", "ru-RU", "ko-KR"] as const;

/** Supported languages */
export type Locale = (typeof SUPPORTED_LOCALES)[number];

/** Interface language preference; system means following the current running system language. */
export type LocalePreference = "system" | Locale;

/** Interactive behavior when continuing to input while PixCode is running */
export type PixCodeInteractionBehavior = "queue" | "guide";

/** Desktop Electron automatically updates the release channel. */
export type ElectronReleaseChannel = "stable" | "preview";

/** Integrated terminal shell dialect for use with Windows Bash tools. */
export type IntegratedTerminalShellDialect = "cmd" | "git-bash";

/** User selection of Windows Bash shell in settings page. */
export type IntegratedTerminalShellSelection =
  | { mode: "auto" }
  | {
      mode: "shell";
      dialect: IntegratedTerminalShellDialect;
      id: string;
      label: string;
      path: string;
    };

/** Windows shell options recognized by the current host. */
export interface IntegratedTerminalShellOption {
  dialect: IntegratedTerminalShellDialect;
  id: string;
  label: string;
  path: string;
  source: "system" | "path";
}

/** Default application locale */
export const DEFAULT_LOCALE: Locale = "en-US";

// ── Workspace / Tab ──

/** The unique identifier of the tab page */
export type TabId = string;

/** Status of a single tab page */
export interface TabState {
  id: TabId;
  /** workspace absolute path */
  workspacePath: string;
  /** Display name, usually the last segment of the path */
  label: string;
}

export interface SSHRemoteTargetSnapshot {
  kind: "ssh";
  host: string;
  port?: number;
  username: string;
  /** The SSH config Host alias selected by the user when establishing a connection is only used for UI display. */
  sshConfigAlias?: string;
  privateKeyPath?: string;
  assetInstallMode?: RemoteAssetInstallMode;
  resourcePackages?: RemoteResourcePackageSelection;
  /**
   * SSH password is not written to setting.json.
   * Only the key name of the credentialService is saved here, and the real password is read from the secure storage during recovery.
   */
  passwordCredentialKey?: string;
  /**
   * The private key password is not written to setting.json.
   * Only the key name of the credentialService is saved here, and the real password is read from the secure storage during recovery.
   */
  privateKeyPassphraseCredentialKey?: string;
}

export interface WSLRemoteTargetSnapshot {
  kind: "wsl";
  distro?: string;
  user?: string;
}

export interface DockerRemoteTargetSnapshot {
  kind: "docker";
  container: string;
}

export interface ServerRemoteTargetSnapshot {
  kind: "server";
  url: string;
  name?: string;
  workspacePath?: string;
  serverId?: string;
  /**
   * Server token is not written to setting.json.
   * Only the key name of credentialService is saved here, and the real token is read during recovery.
   */
  tokenCredentialKey?: string;
}

export type RemoteTargetSnapshot =
  | SSHRemoteTargetSnapshot
  | WSLRemoteTargetSnapshot
  | DockerRemoteTargetSnapshot
  | ServerRemoteTargetSnapshot;

export interface RemoteWorkspaceSessionSnapshot {
  /** The real absolute path of the remote workspace */
  workspacePath: string;
  /** User-visible workspace classification; when the old remote snapshot is missing, it is read according to project compatibility. */
  workspacePurpose?: WorkspacePurpose;
  /** The local workspace path when initiating a remote connection, only used for MCP filesystem path rewriting. */
  localWorkspacePath?: string;
  /** The stable identity key (authority + canonicalPath) of the remote workspace. */
  workspaceIdentity?: string;
  /** Recoverable snapshots of remote connection targets */
  target: RemoteTargetSnapshot;
  /** The timestamp of the last time the workspace was successfully opened */
  lastOpenedAt: number;
  /** The latest recovery/reconnection result */
  lastConnectionStatus: "connected" | "failed";
  /** Reason for the latest failure; cleared after success */
  lastConnectionError?: string;
  /** The error code of the latest failure is written the same as lastConnectionError; the waiting point is also written as failure. It is difficult to distinguish between the two categories just by looking at the copy. */
  lastConnectionErrorCode?: string;
}

export interface LocalWorkspaceSessionEntry {
  kind: "local";
  workspacePath: string;
  /** Project display classification; old data defaults to project, and conversation still uses the real workspacePath as cwd/key. */
  workspacePurpose?: WorkspacePurpose;
}

export interface RemoteWorkspaceSessionEntry extends RemoteWorkspaceSessionSnapshot {
  kind: "remote";
}

export type PersistedWorkspaceSessionEntry =
  | LocalWorkspaceSessionEntry
  | RemoteWorkspaceSessionEntry;

// ── Process Monitor ──

/** Resource manager categories: basic services/task processes/built-in plug-ins/community plug-ins */
export type ResourceUsageCategory = "base" | "task" | "builtin-plugin" | "community-plugin";

/**Basic service grouping key; plug-in grouping key is plug-in name or MCP server name */
export type ResourceUsageBaseGroupKey = "main" | "gpu" | "renderer" | "host" | "cli" | "utility";

/** A process line in the resource manager (CPU is a normalized percentage of the entire machine, memory is bytes) */
export interface ResourceUsageProcess {
  pid: number;
  /** Process display name, such as pixcode-main/pixcode-agent-pixcode-demo/node_repl */
  name: string;
  category: ResourceUsageCategory;
  groupKey: string;
  groupLabel: string;
  cpuPercent: number;
  memoryBytes: number;
  /** false means only the topology is known, and the indicators have not been collected yet (displayed as —) */
  sampled: boolean;
}

/** External process lines (Agent/MCP/Terminal, etc.) sampled on the Host side are merged into snapshots by main */
export type HostResourceUsageProcess = Omit<ResourceUsageProcess, "sampled">;

/** A complete snapshot of the resource manager, returned by the main process after merging Electron indicators, total system volume and Host sampling */
export interface ResourceUsageSnapshot {
  sampledAt: number;
  logicalCpuCount: number;
  system: {
    cpuPercent: number;
    memoryTotalBytes: number;
    memoryUsedBytes: number;
  };
  app: {
    cpuPercent: number;
    memoryBytes: number;
  };
  processes: ResourceUsageProcess[];
}

export interface AppSettings {
  /** True once the user skipped the optional PixCode login entry; BYOK users are not asked again on launch. */
  loginEntrySkipped?: boolean;
  /** The current App/Host will no longer display the pre-submission experience package recommendations; the model selection of any entrance will not be changed. */
  startPlanRecommendationDismissed?: boolean;
  recentProjects: string[]; // List of recent projects, up to 10 kept
  locale: Locale; // interface language
  /**
   * User-overridden shortcut key bindings (command ID → binding string array, see shortcutCommands.ts for the format).
   * Only user overrides are saved: Uncovered commands are not written to disk, and are merged with the default binding of SHORTCUT_COMMANDS when read;
   * The override semantics are the entire set of replacements (for example, the dual default bindings of openCommandCenter will be invalidated simultaneously when overridden).
   */
  shortcutBindings?: Record<string, string[]>;
  /** Interface language preference; locale saves the actual language after preference parsing, for use in non-browser contexts such as main/menu/remote control. */
  localePreference?: LocalePreference;
  /** Whether to inherit the system terminal profile, shell environment and fonts as much as possible */
  terminalInheritSystemProfile?: boolean;
  /** Terminal font explicitly overridden by the user; automatically detected from the system terminal configuration when empty */
  terminalFontFamily?: string;
  /** The native shell used by the Bash tool under Windows; automatically selected when not configured. */
  integratedTerminalShell?: IntegratedTerminalShellSelection;
  /** HTTP/HTTPS Export agents, e.g. http://127.0.0.1:7890; Direct connection when empty. Start next time app/agent Take effect. */
  httpProxy?: string;
  /** Proxy bypass rules, such as localhost,127.0.0.1,.example.com; only affect the renderer when httpProxy exists, agent/tool ​​is still used according to the explicit environment. */
  httpProxyNoProxy?: string;
  /** Customize the PEM root certificate path; used for renderer verification and agent NODE_EXTRA_CA_CERTS when starting app/agent next time. */
  httpProxyCaCertPath?: string;
  /** Automatic preparation preferences for native preinstalled tools; written by the preinstalled tools process. */
  preinstalledToolsAutoInstall?: boolean;
  /** Agent disables pre-installed versions of tools; all are enabled by default and are only written by the local pre-installation process. */
  preinstalledToolsAgentDisabled?: string[];
  /**
   * The built-in browser ignores HTTPS certificate verification errors (self-signed, expired, domain name mismatch, etc.) and is used to access the intranet test site.
   * It only affects the built-in browser export and does not affect PixCode's own requests to the backend and model API. It is turned off by default and will take effect after restarting.
   */
  embeddedBrowserAllowInsecureCertificates?: boolean;
  /** When clicking a local .html file in the file tree, it will be opened in the built-in browser (default false: use source code preview). Right-click "Open" to always preview the source code. */
  fileTreeHtmlClickOpensBrowser?: boolean;
  /** One-time display preference when a human user actively opens the Browser tab; Agent Browser Use does not read or write. */
  embeddedBrowserViewportPreference?: EmbeddedBrowserViewportPreference;
  /**
   * The user has turned off the "Computer Action" button of the input box on the settings page (internal hidden state).
   * Use hidden semantics instead of visible: undefined is displayed by default, and old users do not need to migrate data.
   * After closing, the button will no longer render and will not recover due to restart or version update. It can only be reopened on the settings page.
   */
  computerUseComposerEntryHidden?: boolean;
  /** Master switch for automatic archiving of old sessions */
  taskAutoArchiveEnabled?: boolean;
  /** A one-time shutdown mark after automatic archiving repair; it is only used to set up migration and does not participate in archiving judgment. */
  taskAutoArchiveResetVersion?: 1;
  /** Automatic archiving threshold; tasks are allowed to be archived when the last update time is earlier than this number of days */
  taskAutoArchiveOlderThanDays?: number;
  /** Hide to the tray when the window is closed on the desktop (Windows/Linux; spec: docs/desktop/linux-close-to-tray.md) */
  closeToTrayOnWindows?: boolean;
  /** Prevent the system from idle sleep when there are idle tasks being executed (manual switch cannot prevent closing the lid). */
  keepAwakeWhileRunning?: boolean;
  /** The native offline push reporting switch is considered enabled by default (spec: docs/web-remote-control/mobile-event-push.md 6.4). */
  mobilePushEnabled?: boolean;
  /** The default value of Windows closing to the tray is whether a one-time migration has been performed; it is only used to set up the migration and does not participate in business judgment. */
  closeToTrayOnWindowsMigrationInitialized?: boolean;
  /**
   * Linux shutdown to tray default (Off) if a one-time homing migration has been performed.
   * Shared migration has no platform concept and has classified existing Linux users as true. However, Linux has no setting entry before.
   * The main process bootstrap uses this mark to reset the Linux user who starts for the first time to the default level at once.
   */
  closeToTrayLinuxMigrationInitialized?: boolean;
  /** Global page zoom level on the desktop; used to restore interface zoom after restart, ignored on the Web/mobile version. */
  desktopZoomLevel?: number;
  /** The last non-maximized width, height and maximized state of the desktop main window; ignored by the web/mobile version. */
  desktopWindowSize?: {
    width: number;
    height: number;
    maximized: boolean;
  };
  /** Chromium hardware acceleration switch on the desktop; it only takes effect early in the next start of the main process and is ignored on the Web/mobile version. */
  desktopChromiumHardwareAccelerationEnabled?: boolean;
  /** Whether to display the model thinking process in the message flow */
  messageStreamShowReasoning?: boolean;
  // TODO (settings-schema-version): After this migration can be proven that all supported upgrade paths have been performed, use the unified settings schema version and delete this marker, migration function and persistence judgment together.
  /** Shows whether the default value of the model thinking process has been migrated once; it is only used to set the migration and does not participate in message rendering judgment. */
  messageStreamShowReasoningMigrationInitialized?: boolean;
  /** Whether to display todo tool rendering in the message flow; does not affect the todo in the summary panel */
  messageStreamShowTodos?: boolean;
  /** When PixCode continues to input while it is running, should it be queued to the next round or guided to run after the next tool call? */
  pixcodeInteractionBehavior?: PixCodeInteractionBehavior;
  /** Agent asks whether to allow automatic continuation when no one answers for five minutes; if missing, press to enable compatibility with old configurations. */
  askUserQuestionAutoResolutionEnabled?: boolean;
  /** Off by default, controls plug-in discovery and recommendation in the conversation; manual installation remains available in the settings page. */
  pluginAutoRecommendationEnabled?: boolean;
  /** Whether to retain Model I/O completely; after turning it on, there will be no rotation, quota reset, compression or cropping, and the authentication information will still be desensitized. */
  modelIoFullRetentionEnabled?: boolean;
  /**
   * The user's choice of dynamic workflow mode (docs/dynamic-workflow/launch.md "The user's choice"). Absent = follow server
   * Provided mode; only takes effect if the feature is provided. This field is removed when selecting back to the provided mode, and the unmodified installation continues to follow server-side rollover.
   */
  dynamicWorkflowMode?: DynamicWorkflowMode;
  /** The built-in Agent CLI has been enabled; the UI is still displayed as "Install" to the outside world, and the underlying semantics remain to enable built-in capabilities. */
  enabledBuiltinAgentCliProviders?: PixCodeProvider[];
  /** The current unique structured connection selection for each Provider Family in the settings page. */
  providerFamilyConnectionSelections?: ProviderFamilyConnectionSelectionSettings;
  /** User-confirmed provider family operating domain. */
  providerFamilyDomain?: ProviderFamilyDomain;
  /** The time when providerFamilyDomain was last set or cleared. */
  providerFamilyDomainUpdatedAt?: number;
  /** Whether old oauth/provider state has been attempted to be migrated to providerFamilyDomain. */
  providerFamilyDomainMigrated?: boolean;
  /** Whether to inject bfs/ugrep enhancements for Bash in new or cold recovery Sessions; enabled by default. */
  nativeSearchEnhancementsEnabled?: boolean;
  /** Read when creating a new file or cold recovery; existing Runtime keeps the original policy. */
  toolSearchMode?: AppToolSearchMode;
  /** Token budget reminder; read when creating a new one or cold recovery, existing Runtime will keep its original value. Off by default. */
  totalTokensReminderEnabled?: boolean;
  /** Whether the Agent always runs in the background; it is read during new creation or cold recovery, and the existing Runtime remains at its original value. Enabled by default. */
  agentAlwaysBackgroundEnabled?: boolean;
  /** Whether to enable Memory when creating a new or cold recovery Session; it is turned off by default. */
  memoryEnabled?: boolean;
  /** Agent reply language (free text, follows conversational language when not set); only written by Main, see docs/i18n/agent-reply-language.md. */
  replyLanguage?: string;
  onboardingOccupation?:
    | "office"
    | "developer"
    | "independent"
    | "infrastructure"
    | "product"
    | "design"
    | "student"
    | "creator"
    | "operations"
    | "marketing"
    | "finance"
    | "accounting"
    | "legal"
    | "other"
    | null;
  proactiveSuggestionsEnabled?: boolean;
  /** The new version only saves the active execution directory; does not express project/connection members, and null means clearing it explicitly. */
  lastActiveWorkspace?: PersistedWorkspaceSessionEntry | null;
  /** Host is derived from the project/local portal and can be read by downgrading the old version; the new version will not be used as the actual portal. */
  lastWorkspaceSession?: PersistedWorkspaceSessionEntry[];
  /** Resolved canonical conversation backing workspace per Source Server. */
  remoteConversationWorkspaceBySourceServerId?: Record<
    string,
    {
      workspacePath: string;
      lastResolvedAt: number;
    }
  >;
  /** The Source Server recognized by the R3 control end; the running state is still provided authoritatively by the remote server. */
  sourceServers?: import("./source-server/contracts.js").SourceServerRecord[];
  /** R3 reaches the source server line; only saves the credential key, not the secret. */
  connectionProfiles?: import("./source-server/contracts.js").ConnectionProfile[];
  /** R3 workspace opening history; connection lines are separated from the workspace entity. */
  sourceServerWorkspaceHistory?: import("./source-server/contracts.js").SourceServerWorkspaceHistoryEntry[];
  /** Whether to perform silent reconnection of the Source Server when starting the desktop; if missing, press true to be compatible with old settings. */
  remoteStartupAutoReconnectEnabled?: boolean;
  sourceServerDirectoryMigrationVersion?: 1;
  /** The old client only accepts 2; retains rollback compatibility, and the new introduction does not use this field to determine read. */
  remoteBoundaryOnboardingVersion?: 2;
  /** Only indicates explicit confirmation by the user to continue running the introduction. */
  remoteBoundaryIntroAcknowledgedVersion?: 1;
  /** The tab index that was active when it was last closed */
  lastActiveTabIndex?: number;
  /** The last active taskId of each workspace, and automatic recovery will be enabled next time */
  lastActiveTaskByWorkspace?: Record<string, string>;
  /** The root path of the data directory (replacing homedir), the default is os.homedir(); the .pixcode/v2 suffix remains unchanged */
  dataBaseDir?: string;
  /** After the automatic update installation is completed, wait for the version instructions displayed on the first startup */
  pendingPostUpdateReleaseNotes?: {
    version: string;
    title: string;
    markdown: string;
    releaseDate?: string;
    releaseNotesByLocale?: Partial<Record<Locale, { title: string; markdown: string }>>;
  };
  /** Setting page "Receive preview automatic updates" preference; only desktop automatic updates are read. */
  receivePreviewUpdates?: boolean;
  /** Settings page/update pop-up window "Automatically download and install updates in the future" preference; only desktop automatic updates are read. */
  autoDownloadAndInstallUpdates?: boolean;
  /** Electron versions skipped by users are automatically updated; isolated by channel to avoid stable / preview blocking each other. */
  skippedElectronUpdateVersions?: Partial<Record<ElectronReleaseChannel, string>>;
  /** When starting the settings synchronization for the first time, you will be prompted whether it has been consumed; this only means that the pop-up window will no longer appear, but it does not mean that the import was successful. */
  settingsSyncFirstRunPromptHandled?: boolean;
  /** Non-sensitive device identity of external web remote control relay; passHash must store credentialService. */
  /** V2 non-sensitive registration identities; JWT and one-time tokens are not persisted in AppSettings. */
  webRemoteControlRelayV2Device?: {
    deviceSid: string;
    userId: string;
    endpointOrigin: string;
  };
  webRemoteControlExternalRelayDevice?: {
    deviceSid: string;
  };
  /** The target when Web remote control was successfully opened last time; missing means the user has explicitly closed it and will not automatically restore it. */
  webRemoteControlLastEnabledContext?: {
    workspacePath: string;
    workspaceIdentity?: string;
    initialTaskId?: string;
  };
  /** Temporary endpoint override in settings page; official/test default base url is managed by PIXCODE_BASE_URL env. */
  pixcodeEndpointOrigin?: string;
}
