import type {
  ContributionSnapshot,
  ExtensionHostStatus,
  ExtensionLogEntry,
  ExtensionStaticTable,
  ExtensionViewInput,
  LocalizedText,
  SlotBadge,
  SlotValue,
  StaticSlotItem,
  StaticView,
  WorkspaceRef,
} from "@pixcode/shared/extension-host";
import type { ModelSelection, PixCodePluginMentionItem } from "@pixcode/shared";
import type { DraftPluginUiOpenRequest } from "@/plugin-ui/contract.js";

// Public contract for extension-slots (docs/plugins/extension-host.md §4, §6, §16.1).
// Renderer only holds the latest of three copies of data: static table (Window Host), contribution table snapshot (extended process: running status and dynamic values),
// Extended process status (Main). The slot entry is obtained by merging the three; the slot component only renders data, and the style is determined by the shell.

/** The three most recent data held by the Renderer; the merge function (domain/slotSelectors.ts) only reads them. */
export interface ExtensionSlotsSources {
  table: ExtensionStaticTable | null;
  snapshot: ContributionSnapshot | null;
  status: ExtensionHostStatus | null;
}

/** "Permissions" section of the plug-in details page (§17.7): Read the authorization status by plug-in id, and do not render if there is none. */
export interface ExtensionPermissionsSectionProps {
  pluginId: string;
}

/** Input to composer.mention (§16.6): The current scope of the input box and the query after `@`. */
export interface ComposerMentionSlotProps {
  workspacePath: string;
  workspaceIdentity?: string;
  /** Valid sessions: formal sessions, or draft warm-up sessions. The tool entry requires a session and will not be displayed if there is none. */
  sessionId: string | null;
  query: string;
  /** `@` is true when the panel is open. When closing, no query will be sent, and existing results will not be cleared (approval will close the panel, see §16.6). */
  enabled: boolean;
}

/** A plugin group in the `@` panel: a composer.mention entry. Undisplayed groups (old CLI, empty results) are not returned. */
export interface ComposerMentionGroup {
  /** Entry global id. */
  itemId: string;
  pluginId: string;
  pluginName: string;
  /** Group name: entry title → command title (command target) → plug-in name. */
  title: LocalizedText;
  /**
   * loading: no results yet; ready: the most recently adopted candidate (still displayed when a new query is in progress);
   * error: A row error (errorCode) in the group; stopped: The extension process has been stopped and the command entry is unavailable.
   */
  state: "loading" | "ready" | "error" | "stopped";
  items: PixCodePluginMentionItem[];
  errorCode?: string;
}

export interface ComposerStatusSlotProps {
  workspacePath: string | null | undefined;
  workspaceIdentity?: string | null;
  /**Draft is the warm-up session id; when there is no session, only the App and workspace scope values ​​are displayed. */
  sessionId: string | null | undefined;
}

/** A slot entry to render: static declaration ⊕ running state ⊕ dynamic value merged by scope. */
export interface ExtensionSlotEntry {
  item: StaticSlotItem;
  pluginName: string;
  value: SlotValue;
  /**
   * The target is in the extension process (view, command) and the extension process has stopped: the entry is not available and "Extension has stopped" is displayed.
   * Click Reload instead. Entries without expansion processes such as MCP Apps are always false.
   */
  hostStopped: boolean;
}

/** Startup page question line: Maximum one line per plug-in. invalid with field path. */
export interface ExtensionProblem {
  pluginId: string;
  name: string;
  version?: string;
  state: "failed" | "invalid" | "incompatible";
  reason: string;
  path?: string;
}

export interface ComposerStatusSlotModel {
  items: ExtensionSlotEntry[];
  /** Execute the command (command global id), the scope is the current session; failure will only be logged. */
  runCommand(commandId: string): void;
}

export interface ExtensionLauncherModel {
  /** View entry for sidePane.launcher (dynamic values ​​merged by scope and filtered with visible=false). */
  views: ExtensionLauncherViewItem[];
  /** Open view label; null if not within a provider. */
  openView: OpenExtensionView | null;
  /** Manifest issues (extension illegal, incompatible, entry unavailable) and activation failure. */
  problems: ExtensionProblem[];
  /** The extension process has stopped (crash budget exhausted). */
  stopped: boolean;
  /** Reload the extension; null if there is no extension facade. */
  reload: (() => void) | null;
  /**
   * Open the entry for the "Extension log" line (§16.8): When there is a plug-in with extension in the static table (any manifest status) or the extension process has stopped
   * only; otherwise null (only the supervisor's rows are in the buffer without expansion).
   */
  openLogs: OpenExtensionLogs | null;
  /** Plug-ins that are waiting for activation confirmation after being installed from the plug-in store (§17.7): one line per "requires confirmation". */
  pendingActivations: Array<{ pluginId: string; name: string }>;
}

export interface ExtensionLauncherViewItem {
  /** Entry global id. */
  itemId: string;
  /** View global id. */
  viewId: string;
  title: LocalizedText;
  icon?: string;
  /** The plug-in name of the extension is used as a description of the startup page line. */
  pluginName: string;
  /** Hover description for dynamic values. */
  tooltip?: string;
  /** The extension process has stopped: The line displays "Extension has stopped" and the operation is changed to reloading. */
  hostStopped: boolean;
}

export interface ExtensionLauncherSectionProps {
  /** Current workspace: Dynamic values ​​of sidePane.launcher are merged by workspace scope. */
  workspacePath?: string | null;
  workspaceIdentity?: string | null;
}

/**
 * Extension view tab (docs/plugins/extension-host.md §8): workspace level, visible rules are the same as developer-tools,
 * Drafts send the first message and keep it after switching sessions. The id is derived from the global id of the view, and only one of the same view can be opened in a sidebar;
 * Files opened by file.viewer also have relative paths (`extension-view:<viewId>:file:<path>`), one for each file (§16.5).
 * In-memory only (same as other sidebar tabs), title and icon are taken from a static table when opened (the title of a file tab is the file name).
 */
export interface ExtensionViewSidePaneTab {
  id: `extension-view:${string}`;
  type: "extension-view";
  viewId: string;
  title: LocalizedText;
  icon?: string;
  /** Open object: file.viewer When opening a file, it is passed to view.input of the view instance. */
  input?: ExtensionViewInput;
  /**
   * The view declares scope: "app" (§18.1 H5): Note it as a static table when opening. Such labels move with the current workspace.
   * Switching workspaces does not uninstall or rebuild the instance. The file tag of file.viewer does not take it.
   */
  appScoped?: true;
  ownerTaskId?: string | null;
  workspaceKey?: string | null;
  openedAt?: number;
}

/** Current target of the sidebar: the session of the focus pane (draft is the warm-up session), the scope of the view instance is determined by it. */
export interface ExtensionViewTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  sessionId: string | null;
}

/** A dialog pane reports the screen session to the Window Host (③ Renderer report). */
export interface WorkbenchPaneReport {
  paneId: string;
  /** Valid session: official session id, or draft warm-up session id; not reported yet. */
  sessionId: string | null;
  workspacePath: string;
  workspaceIdentity?: string;
  isDraft: boolean;
  focused: boolean;
  /** Selected model for draft (only in Renderer), not for official session. */
  draftModel?: ModelSelection;
}

export interface ExtensionViewPaneProps {
  tab: ExtensionViewSidePaneTab;
  /** The tab page is visible (the sidebar is expanded and is the current tab). */
  visible: boolean;
  target: ExtensionViewTarget;
  /** ui/open-link of the page (only http(s) is allowed). */
  onOpenExternal?: (url: string) => void;
}

/** Open extended view tag: Start page entry shared with capability views.open. Returns false if there is no such view. */
export type OpenExtensionView = (viewId: string) => boolean;

/**
 * The capability workbench.startDraft (docs/plugins/extension-host.md §18.1 H2) is executed by the App layer: opens a new draft with pre-filled text,
 * Follow Root's new task (the same path as "Trial" in the plug-in market), and it will not be sent automatically. Returning false indicates that this window cannot create a new draft.
 * (For example, the current workspace is read-only and no workspace is specified); if the draft preparation fails, the user will be prompted by Root and will not be returned here.
 */
export type StartExtensionDraft = (request: { text: string; workspace?: WorkspaceRef }) => boolean;

/** The part of the nav.primary slot (§16.4) provided by the Shell: passed to NavPrimarySlot via sidebar props. */
export interface NavPrimarySlotHost {
  /** The current task id of the Shell (null for draft): press it to find the session when the focus pane has no registered session (same as usePluginUiPaneTarget). */
  sessionId: string | null;
  /** When there is no session, first root the draft and then open the MCP App page (Shell's handleOpenDraftPluginUi). */
  onOpenDraftUi?: (request: DraftPluginUiOpenRequest) => void;
  /** Return to the conversation first when the main view is not a conversation: the right panel is only displayed in the conversation main view. */
  onShowChat?: () => void;
}

export interface NavPrimarySlotProps extends NavPrimarySlotHost {
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
}

/** A navigation item: static declaration ⊕ dynamic value of App scope. */
export interface NavPrimaryItem {
  /** Entry global id. */
  itemId: string;
  pluginId: string;
  pluginName: string;
  /** Entry title; by default, the view title (view target) is taken, and by default, the plug-in name is taken. */
  title: LocalizedText;
  icon?: string;
  tooltip?: string;
  /** Unread flag for extended settings (§18.1 H11): unread or "dot". */
  badge?: SlotBadge;
  /** view is the global id of the view, and surface is `ui.surfaces[].id`. */
  target: { kind: "view" | "surface"; id: string };
  /** view target and the extension process has stopped: "Extension has stopped" is displayed, click to change to reload. */
  hostStopped: boolean;
}

export interface NavPrimarySlotModel {
  /** Sort by the title of the current language (by plug-in id if the same); label is the parsed title. */
  items: Array<NavPrimaryItem & { label: string }>;
  open(item: NavPrimaryItem): void;
}

/** Open the MCP App page (surface target, §16.3). */
export interface SlotSurfaceTarget {
  /** Global ID of the entry initiated to open (for logs). */
  itemId: string;
  pluginId: string;
  surfaceId: string;
}

/** file.viewer The viewer selected for a file (§16.5). */
export interface FileViewerRoute {
  itemId: string;
  pluginId: string;
  /** view is the view global id, surface is `ui.surfaces[].id`. */
  target: { kind: "view" | "surface"; id: string };
  /** The view declaration for the view target (the label's icon). */
  view?: StaticView;
}

/** Find the plug-in viewer by file path; return null if no viewer is available (use the built-in preview). */
export type FileViewerRouter = (path: string) => FileViewerRoute | null;

/**
 * Extension log tab (docs/plugins/extension-host.md §16.8): workspace level, visible rules are the same as developer-tools,
 * One per sidebar (fixed id). The owner of the log buffer is Main, and the label only displays the projection of the Renderer log store.
 */
export interface ExtensionLogsSidePaneTab {
  id: "extension-logs";
  type: "extension-logs";
  ownerTaskId?: string | null;
  workspaceKey?: string | null;
  openedAt?: number;
}

/** Open (or focus) the Extended Log tab: the "Extended Log" line on the startup page is shared with the Command Center. */
export type OpenExtensionLogs = () => void;

/** Source filtering: All, extension process (rows without plugin id) or a certain plugin. */
export type ExtensionLogSourceFilter = "all" | "host" | `plugin:${string}`;
/** Level filtering: All, Warnings and above, Errors only. */
export type ExtensionLogLevelFilter = "all" | "warn" | "error";

/** Rendering model of log tag: the latest copy of the Renderer log store (up to 2000 entries, excluding the cleared part). */
export interface ExtensionLogsModel {
  entries: ExtensionLogEntry[];
  /** The first snapshot has arrived. */
  loaded: boolean;
  /** Clear view only: Only updated entries will be displayed thereafter. Does not affect Main's buffering and log files. */
  clear(): void;
}

export interface ExtensionLogsPaneProps {
  /** When the tab page is visible (the sidebar is expanded and is the current tab): scroll to the bottom as needed when it is visible. */
  visible: boolean;
}
