import type { McpUiAppCapabilities } from "@modelcontextprotocol/ext-apps/app-bridge";
import type {
  McpAppsDisplayMode,
  McpAppsHostTitleBar,
  McpAppsToolResultPayload,
  PluginSandboxHandle,
} from "@pixcode/shared/mcp-apps";
import type {
  PluginUiHostControllerDeps,
  PluginUiHostPhase,
  PluginUiHostScope,
} from "../app/pluginUiHostController.js";
import type { PluginUiPresentation } from "../contract.js";
export interface UsePluginUiHostInput {
  presentation: PluginUiPresentation;
  scope: PluginUiHostScope;
  theme: "light" | "dark";
  locale: string;
  displayMode: McpAppsDisplayMode;
  toolInput: Record<string, unknown> | undefined;
  toolResult: McpAppsToolResultPayload | undefined;
  /** Which call is being fed; when there is a change (the panel changes to a new call), toolInput will be pushed to the page as a tool-input notification. */
  toolCallId?: string;
  /** The host tool is stopped; when it becomes true, tool-cancelled is sent to the page. */
  toolCancelled?: boolean;
  hostVersion: string;
  /** The mode that this example can actually switch to; both are available by default. Notify the page of changes via host-context-changed. */
  availableDisplayModes?: readonly McpAppsDisplayMode[];
  onDisplayModeRequest?: (mode: McpAppsDisplayMode) => McpAppsDisplayMode;
  onOpenExternal?: (url: string) => void;
  /** Container width, for hostContext.containerDimensions; 0 if unknown. */
  width: number;
  /** The head of the fullscreen container; inline is not passed. */
  titleBar?: McpAppsHostTitleBar;
  /** Does not create a sandbox when false (if the sidebar has taken over the same scope); default true. */
  enabled?: boolean;
  /** Session interaction callback: By default, -32601 is returned for the request, and the capability statement does not include this item. */
  interactions?: Pick<PluginUiHostControllerDeps, "onSendFollowUpMessage" | "onUpdateModelContext">;
}

export interface UsePluginUiHostResult {
  /** If the platform or service does not support plug-in UI, it is false and the caller falls back to the normal MCP card. */
  pageKey: string;
  supported: boolean;
  phase: PluginUiHostPhase;
  handle: PluginSandboxHandle | null;
  height: number;
  error: string | null;
  /** Ability declared by page `ui/initialize`; undefined before handshake, at least {} after handshake. Both placement and pattern requests are subject to this. */
  appCapabilities: McpUiAppCapabilities | undefined;
  /** Destroy the current instance and prepare again (Agent running credentials are replaced); the guest crashes/fails to load and is triggered by the error button. */
  reload(): void;
}

export interface Page {
  readonly kind: "mcp";
  key: string;
  task: string;
  visible: boolean;
  snapshot(): UsePluginUiHostResult;
  subscribe(listener: () => void): () => void;
  start(): void;
  update(input: UsePluginUiHostInput): void;
  updateToolFeed(
    input: Pick<UsePluginUiHostInput, "toolCallId" | "toolInput" | "toolResult" | "toolCancelled">,
  ): void;
  bind(node: HTMLElement, sidebar: boolean): () => void;
  busy(): boolean;
  running(): boolean;
  /** The host calls its server's tool on behalf of the panel; it is rejected when the panel is not running. */
  callPanelTool(
    toolName: string,
    args?: Record<string, unknown>,
  ): Promise<import("@pixcode/services").PluginUiCallToolResult>;
  /** Post the tool results back to the page through the panel notification channel; if not attached, they will be discarded by the controller. */
  notifyPanelToolResult(result: import("@pixcode/shared/mcp-apps").McpAppsToolResultPayload): void;
  suspend(force?: boolean): Promise<boolean>;
  destroy(): void;
}
