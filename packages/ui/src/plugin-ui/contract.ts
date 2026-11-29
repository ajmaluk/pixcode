import type {
  McpAppsAppToolCallRequest,
  McpAppsDisplayMode,
  McpToolUiCsp,
  PluginSandboxHandle,
  PluginUiScopeRef,
} from "@pixcode/shared/mcp-apps";
import { buildPluginSandboxScopeId } from "@pixcode/shared/mcp-apps";
import type { AttachmentRef, ConversationInputSource } from "@pixcode/shared/pixcode-protocol-v4";
import type { ReactNode } from "react";
import type { PluginUiImageBlock } from "./domain/pluginUiImageBlocks.js";

/**
 * Plug-in UI rendering information read from ToolCallRow.display.ui; isomorphic to the agent side `display.ui` schema,
 * Parsed by `readPluginUiPresentation`, if parsing fails, null is returned and falls back to the normal McpToolCallBlock.
 */
export interface PluginUiPresentation {
  /** display.serverName: the namespaced server when calling back the UI, and the ownership is verified by the agent side. */
  serverName: string;
  pluginId: string;
  resourceUri: string;
  preferredDisplayMode?: McpAppsDisplayMode;
  prefersBorder?: boolean;
  csp?: McpToolUiCsp;
  structuredContent?: string;
  widgetMeta?: string;
  /** JSON text of the original content array; tool-result returns tool output to plain text by default. */
  content?: string;
  truncated?: boolean;
  truncatedBytes?: number;
  /** MCP result isError (v4 line is still success); tool-result has isError, and the panel does not use it to overwrite the success snapshot. */
  isError?: true;
  /** Tool-level forced resident (display.ui.showInline). */
  showInline?: true;
  /** The panel id to which the tool results belong; when a panel tab opened in the same session is hit, the results are routed to the panel. */
  surface?: string;
}

/**
 * A request to open the sidebar plugin-ui tab; the tool card is given to toolCallId, and the panel entry (launcher/surface route) is given to surfaceId + serverName.
 * It's exactly one of the two.
 */
export type PluginUiOpenTarget =
  | { toolCallId: string; surfaceId?: never; serverName?: string }
  | { surfaceId: string; serverName: string; toolCallId?: never };

export type OpenPluginUiSideTabRequest = PluginUiOpenTarget & {
  /** Manually created document window identity; remains unchanged when restoring tabs. */
  instanceId?: string;
  parentSessionId: string;
  pluginId: string;
  resourceUri: string;
  title: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
};

/** Select the surface in the main navigation first, then fill in the real session after the root draft is ready. */
export type DraftPluginUiOpenRequest = Omit<
  OpenPluginUiSideTabRequest,
  "parentSessionId" | "toolCallId" | "surfaceId" | "serverName"
> & {
  surfaceId: string;
  serverName: string;
};

/**
 * Sidebar tab; tool card id is `plugin-ui:<ws>:<session>:<pluginId>:<toolCallId>`, panel is `plugin-ui:<ws>:<session>:<pluginId>:surface:<surfaceId>`;
 * Visible scoped by parentSessionId.
 */
export interface PluginUiSidePaneTab {
  instanceId?: string;
  id: string;
  type: "plugin-ui";
  ownerTaskId?: string | null;
  workspaceKey?: string | null;
  openedAt?: number;
  parentSessionId: string;
  toolCallId?: string;
  surfaceId?: string;
  serverName?: string;
  pluginId: string;
  resourceUri: string;
  title: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
}

export const PLUGIN_UI_CARD_DEFAULT_HEIGHT_PX = 240;
/** The DOM position belongs to the view, and the page instance belongs to the window owner; cross-container movement can only go through the keep-alive bearer layer. */
export interface SandboxPagePlacement {
  node: HTMLElement;
  kind: "flow" | "inline" | "sidebar";
  container?: HTMLElement;
  layer?: number;
}
export const PLUGIN_UI_CARD_MIN_HEIGHT_PX = 80;
export const PLUGIN_UI_CARD_MAX_HEIGHT_PX = 1200;
/**
 * Sidebar panel header (TabsList of AnimatedSidePanePanel, `!h-12` = 48px). fullscreen via hostContext.titleBar
 * Tells the plug-in the height above the page viewport occupied by the host; the page viewport itself does not overlap with it, so inset is all 0.
 */
export const PLUGIN_UI_SIDE_PANE_TITLE_BAR = {
  height: 48,
  leftInset: 0,
  viewportLeftInset: 0,
} as const;

/** Request / tab scope: surfaceId takes precedence, otherwise toolCallId; both are missing as an illegal request. */
export function readPluginUiScopeRef(
  input: Pick<OpenPluginUiSideTabRequest, "toolCallId" | "surfaceId" | "instanceId">,
): PluginUiScopeRef | null {
  if (input.surfaceId)
    return {
      kind: "surface",
      surfaceId: input.instanceId
        ? `${input.surfaceId}:instance:${input.instanceId}`
        : input.surfaceId,
    };
  if (input.toolCallId) return { kind: "toolCall", toolCallId: input.toolCallId };
  return null;
}

/** All host bindings use the same workspace identity; paths are used for execution and display only. */
export interface PluginUiSessionScope {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  sessionId: string;
}

/**
 * SessionPane Registers the session action to the plug-in UI. From 4a-0 onwards only subsequent messages are sent: widgetState is host memory
 * (`app/pluginUiWidgetStateStore`), no longer persisted through session commands.
 */
export interface PluginUiSessionActions {
  /** images are first changed to AttachmentRef through the attachment upload entry of the session, and then sent with sendText. */
  sendFollowUp(input: {
    prompt: string;
    source: ConversationInputSource;
    images?: readonly PluginUiImageBlock[];
  }): Promise<void>;
}

/** Adapt the existing SessionPane sending entry without re-implementing admission / owner / ACK. */
export interface PluginUiSessionCommandPort {
  sendText(
    prompt: string,
    options: { source: ConversationInputSource; attachments?: AttachmentRef[] },
  ): Promise<"sent" | "blocked" | "confirmationRequired" | undefined>;
  /** Inline image → session attachment reference (take v4 attachmentPut, the same link as composer paste screenshot). */
  uploadAttachment(input: {
    fileName: string;
    mime: string;
    dataBase64: string;
  }): Promise<AttachmentRef>;
}

export type PluginUiOpenSurfaceRequest = PluginUiOpenTarget & {
  pluginId: string;
  resourceUri: string;
  title: string;
};

export interface PluginUiToolBinding {
  scope: PluginUiSessionScope & { toolCallId: string };
  onOpenSidePane?: (request: PluginUiOpenSurfaceRequest) => void;
}

export function buildPluginUiSessionKey(target: PluginUiSessionScope): string {
  return JSON.stringify([
    target.workspaceIdentity?.trim() || target.workspacePath,
    target.sessionId,
  ]);
}

export function buildPluginUiSurfaceKey(
  target: PluginUiSessionScope & { pluginId: string; serverName?: string; resourceUri?: string },
  scope: PluginUiScopeRef,
): string {
  // Fix: surfaceId is named by the plugin itself and must be isolated from workspace, session and plugin at the same time.
  return JSON.stringify([
    buildPluginUiSessionKey(target),
    target.pluginId,
    target.serverName ?? "",
    target.resourceUri ?? "",
    buildPluginSandboxScopeId(scope),
  ]);
}

export function buildPluginUiSidePaneTabId(request: OpenPluginUiSideTabRequest): string {
  const scope = readPluginUiScopeRef(request);
  if (!scope) throw new Error("plugin-ui side tab needs toolCallId or surfaceId");
  return [
    "plugin-ui",
    request.workspaceIdentity?.trim() || request.workspacePath,
    request.parentSessionId,
    request.pluginId,
    request.serverName ?? "",
    request.resourceUri,
    ...(scope.kind === "toolCall" ? [scope.toolCallId] : ["surface", scope.surfaceId]),
  ]
    .map(encodeURIComponent)
    .join(":");
}

export interface PluginUiSidePaneViewProps {
  /** Derived from the host page, sidebar expanded state and current label, not replaced by the geometric intersection of the kept-alive DOM. */
  visible: boolean;
  scopeRef: PluginUiScopeRef;
  host: {
    pageKey: string;
    handle: PluginSandboxHandle | null;
    phase: "idle" | "preparing" | "mounted" | "running" | "error" | "disposed";
    height: number;
    error: string | null;
    /** Error state "reload". */
    reload(): void;
  };
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
  onWidthChange(width: number): void;
}

export interface PluginUiToolCallViewProps {
  supported: boolean;
  fallback: ReactNode;
  surface?: string;
  preferredDisplayMode: McpAppsDisplayMode;
  sidePaneActive: boolean;
  inlineAllowed: boolean;
  pluginId: string;
  pluginName: string;
  pluginIcon?: string;
  host: PluginUiSidePaneViewProps["host"];
  prefersBorder: boolean;
  /** Replaced by newer successful results of the same logical UI; only ordinary tool results remain, without building a sandbox or automatically opening a sidebar. */
  superseded: boolean;
  /** Manual pin/fold (undefined according to default rules); by default, no button is displayed when there is no entry. */
  pinned?: boolean;
  pinLabel: string;
  unpinLabel: string;
  onTogglePin?: () => void;
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
  openedLabel: string;
  openLabel: string;
  openButtonLabel: string;
  onWidthChange(width: number): void;
  onOpenSidePane?: () => void;
}

/**
 * The entry point for a sandbox instance to receive server resource notifications. host(session, plugin, scopeId, generation=initId)
 * Registration, `pluginUi.resourceUpdated / resourceListChanged` in the projection is incremented and routed to the corresponding instance according to subscribers.
 */
export interface PluginUiResourceNotificationTarget {
  notifyInstanceClosed?(): void;
  notifyResourceUpdated(uri: string): void;
  notifyResourceListChanged(): void;
  /** Instance mailbox of App-Provided Tools: Page tool calls initiated by the model reach this instance. */
  notifyAppToolCall(call: McpAppsAppToolCallRequest): void;
}

/** The document viewer manual entry creates an independent window; tool calls continue to use the original explicit surface routing. */
export function documentViewerInstance(resourceUri: string): { instanceId?: string } {
  return /^ui:\/\/(documents|pdf|presentations|spreadsheets)\/panel\.html$/.test(resourceUri)
    ? { instanceId: crypto.randomUUID() }
    : {};
}
