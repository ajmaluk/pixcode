import type { ModelSelection } from "./model-selection.js";
import type { BuiltInSubagentName } from "./subagents-types.js";
import type { WorkspaceHookDefinition, WorkspaceHookEventName } from "./workspace-hook-config.js";

export interface RemoteSyncWriteAccessResult {
  ok: boolean;
  path: string;
  error?: string;
}

/**
 * Data synchronization (docs/remote/data-sync.md) is a service form common to all categories.
 * Both ends implement the same set of methods, and Renderer is dispatched by category; the comparison logic is completed in the Renderer pure function.
 */

/** The reason why the entry cannot participate in synchronization. exportBlockedReason is determined by the source end, and overwriteBlockedReason is determined by the target end. */
export type DataSyncBlockedReason =
  | "size-limit"
  | "contains-symlink"
  | "target-symlink"
  | "compat-directory"
  /** The inline plug-in with the same name on the target side is not under `~/.pixcode/plugins` (such as checkout during development). */
  | "external-directory"
  /** The entire class on the target side cannot be imported: what actually takes effect on the remote side is the `~/.agents` compatible configuration (MCP), and pushing it will invalidate it. */
  | "target-compat-config"
  /** marketplace plugin: Native sources removed (Orphaned Installed Plugin). */
  | "source-removed"
  /** marketplace plug-in: The latest version from the remote source is inconsistent with the local version and cannot be updated. */
  | "remote-latest-mismatch"
  /** marketplace plugin: Local directory source images do not support cross-marketplace dependencies. */
  | "cross-marketplace-dependency"
  /** marketplace plugin: Source types (such as npm) do not support sync. */
  | "unsupported-source";

/** Lightweight signature: number of files + total bytes. If they are different, the content is judged to be different, and the full hash is calculated only when they are the same. */
export interface DataSyncItemSignature {
  fileCount: number;
  totalBytes: number;
}

/**
 * Subagent classification: Dependencies referenced by name in frontmatter (only string forms supported by runtime; MCP in object form are configured inline and do not depend on the target).
 * The pop-up window uses the target list of the MCP/skill category in the same pop-up window to determine if it is missing, and the name is matched according to the alignment rules of each category (trim + lowercase).
 */
export interface DataSyncItemDependencies {
  mcpServers?: string[];
  skills?: string[];
}

/** Sub-agent classification: display information covered by the built-in agent model. Alignment and comparison still rely on key and contentHash. */
export interface DataSyncModelOverrideSummary {
  modelId: string;
  reasoningLevel?: string;
}

export interface DataSyncListItem {
  /** Align key, if both ends are the same, they are considered the same item. */
  key: string;
  name: string;
  description?: string;
  /** Plug-in classification: Plugin id (`name@marketplace`, keep case). */
  pluginId?: string;
  /** Only entries with reliable version sources are available (e.g. store install metadata). */
  version?: string;
  /** Compare only by version (marketplace plug-in): If the version is the same, it has been synchronized, and the content hash is not calculated. */
  versionOnly?: boolean;
  /** When used as a target: the source of this entry is the latest version that can currently be installed (the marketplace plug-in takes the version in the catalog on that end). */
  latestVersion?: string;
  signature?: DataSyncItemSignature;
  /** JSON class entry hashes are cheap and can be returned directly in the list; directory classes are left empty and contentHashes is called on demand. */
  contentHash?: string;
  enabled: boolean;
  /** The reason why it cannot be exported as a source. */
  exportBlockedReason?: DataSyncBlockedReason;
  /** The reason why it cannot be overwritten when used as a target. */
  overwriteBlockedReason?: DataSyncBlockedReason;
  /** Sub-agent classification: referenced MCP server and skills (only used for in-line prompts, does not affect line status and check). */
  dependencies?: DataSyncItemDependencies;
  /** Sub-agent classification: The model coverage line of the built-in agent, and the pop-up window displays the description line accordingly (docs/remote/data-sync.md "Sub-Agent"). */
  builtInModelOverride?: DataSyncModelOverrideSummary;
  /**
   * Skill classification: Within the same terminal, the directory contains the key of the most recent skill in this entry directory.
   * When the parent and child skills are pushed at the same time, the pop-up window will put the child skills and the top selected superior into the same batch (the child skills are written together with the parent directory).
   */
  parentKey?: string;
}

export interface DataSyncListResult {
  items: DataSyncListItem[];
  homeDir: string;
  /** The reason why the entire category cannot be imported when used as a target; when there is a value, all rows of this category are not selectable. */
  importBlockedReason?: DataSyncBlockedReason;
}

/**
 * Incoming workspace mapping for portals with project context (Connection Wizard, Header, Sidebar Project Menu): local project path → remote project path.
 * When comparing the categories (MCP) that require path rewriting, do the workspace rewriting first and then the home rewriting when pushing; other categories are ignored. The settings page entry is not uploaded.
 */
export interface DataSyncWorkspaceMapping {
  sourceWorkspacePath: string;
  targetWorkspacePath: string;
}

export interface DataSyncContentHashesResult {
  /** Only contains keys that still exist and can be calculated. */
  hashes: Record<string, string>;
}

export type DataSyncImportMode = "createOnly" | "overwrite";

export interface DataSyncImportItem {
  key: string;
  mode: DataSyncImportMode;
  /** Required when overwriting: The content hash of the target item when the list is loaded will be recalculated before importing. If inconsistent, conflict will be returned. */
  expectedTargetHash?: string;
}

export type DataSyncImportStatus = "created" | "updated" | "skipped" | "conflict" | "failed";

export interface DataSyncImportResultItem {
  key: string;
  status: DataSyncImportStatus;
  error?: string;
}

export interface DataSyncImportResult {
  results: DataSyncImportResultItem[];
}

/** Write the local device synchronization status after each push. */
export type DeviceSyncResult = "success" | "partial" | "failed";

export interface DeviceSyncState {
  lastSyncAt: number;
  lastResult: DeviceSyncResult;
}

/**
 * The user configuration synchronization channel (`user-config-sync`) is classified by category: sub-agents, commands, and hooks share this channel.
 * The new category has an id appended here and the payload type is registered in UserConfigSyncPayloadMap.
 */
export type UserConfigSyncCategory = "subagents" | "commands" | "hooks";

/** The result of sub-agent export is also the input of import. Transmitted by the original file bytes without form serialization. */
export interface SubagentDataSyncPayload {
  sourceHomeDir: string;
  items: Array<{
    /** Convert name to lower case. */
    key: string;
    name: string;
    /** The file name in the root directory of the source user agents; it will be used when the target is created. */
    fileName: string;
    /** The file bytes after the source side completes markdown migration. */
    content: Uint8Array;
    enabled: boolean;
  }>;
  /** The selected built-in agent model is overwritten;key is the state of the built-in agent ID(`built-in:built-in:<name lower case>`). */
  builtInModelOverrides: Array<{
    key: string;
    name: BuiltInSubagentName;
    modelSelection: ModelSelection;
  }>;
}

/** The result of the export command is also the input of import. Transmit bytes of the original file without going through the form save interface. */
export interface CommandDataSyncPayload {
  sourceHomeDir: string;
  items: Array<{
    /** Remove the relative path of `.md` and convert it to lowercase, for example `/git/commit`. */
    key: string;
    /** Preserve case of command names, such as `/Git/commit`. */
    name: string;
    /** The path relative to the command root directory is separated by `/` (for example, `git/commit.md`); it will be used when the target is created. */
    relativePath: string;
    content: Uint8Array;
    enabled: boolean;
  }>;
}

/** The result of hook export is also the input of import. Each hook definition counts as one item and is transmitted according to the original definition object (including transparent transmission fields). */
export interface HookDataSyncPayload {
  sourceHomeDir: string;
  /** `hooks.enabled === true` of `config.json` on the source side; the target side only turns on the root-level switch based on this and never turns it off. */
  rootEnabled: boolean;
  items: Array<{
    /** The normalized hash of "event + matcher + type + command" (process plus args, command plus shell). */
    key: string;
    event: WorkspaceHookEventName;
    /** The matcher of the group; groups without matcher do not have this field. */
    matcher?: string;
    definition: WorkspaceHookDefinition;
  }>;
}

export interface UserConfigSyncPayloadMap {
  subagents: SubagentDataSyncPayload;
  commands: CommandDataSyncPayload;
  hooks: HookDataSyncPayload;
}
