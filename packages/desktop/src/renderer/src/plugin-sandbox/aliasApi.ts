import type {
  CallToolResult,
  Implementation,
  ListResourceTemplatesResult,
  ListResourcesResult,
  ReadResourceResult,
} from "@modelcontextprotocol/client";
import type {
  McpUiDisplayMode,
  McpUiHostCapabilities,
  McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { McpAppsDownloadFileItem } from "@pixcode/shared/mcp-apps";

/** The public shape of `window.pixcode` / `window.openai`; implemented in aliasRuntime / openaiAlias, both sides only rely on this. */
export interface PixCodeAliasApi {
  readonly toolInput: Record<string, unknown> | null;
  readonly toolOutput: unknown;
  readonly toolResponseMetadata: Record<string, unknown> | null;
  readonly toolCancelled: { reason?: string } | null;
  readonly theme: "light" | "dark" | null;
  readonly locale: string | null;
  readonly displayMode: McpUiDisplayMode | null;
  readonly maxHeight: number | null;
  readonly safeArea: McpUiHostContext["safeAreaInsets"] | null;
  readonly userAgent: string | null;
  /** The handshake result is exposed as is (synonymous with getHostVersion / getHostCapabilities / getHostContext of the official SDK); it is null before handshake. */
  readonly hostInfo: Implementation | null;
  readonly hostCapabilities: McpUiHostCapabilities | null;
  readonly hostContext: McpUiHostContext | null;
  readonly protocolVersion: string | null;
  callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult>;
  /** Read the resources of the same plug-in server (MCP `resources/read`), the result is the same as MCP; the blob is base64. */
  readResource(uri: string): Promise<ReadResourceResult>;
  listResources(input?: { cursor?: string }): Promise<ListResourcesResult>;
  listResourceTemplates(input?: { cursor?: string }): Promise<ListResourceTemplatesResult>;
  /**
   * Subscribe to resource changes (PixCode extension, host declares `experimental["pixcode/resourceSubscribe"]`; server must declare resources.subscribe).
   * The change only contains the uri, and the page readsResource by itself; the host automatically unsubscribes when the sandbox is destroyed.
   */
  subscribeResource(uri: string): Promise<void>;
  unsubscribeResource(uri: string): Promise<void>;
  onResourceUpdated(listener: (uri: string) => void): () => void;
  onResourceListChanged(listener: () => void): () => void;
  requestDisplayMode(input: { mode: McpUiDisplayMode }): Promise<{ mode: McpUiDisplayMode }>;
  openExternal(input: { href: string }): void;
  /** Request host to save file (`<a download>` is blocked in sandbox); any cancellation/failure resolve `{ isError: true }`. */
  downloadFile(contents: McpAppsDownloadFileItem[]): Promise<{ isError?: boolean }>;
  notifyIntrinsicHeight(height: number): void;
  /** Interface state: The initial value is issued via the hostContext extension key with the handshake; it can be read locally immediately after setWidgetState. */
  readonly widgetState: unknown;
  /**
   * PixCode extension `ui/set-widget-state` (host declaration `experimental["pixcode/widgetState"]`): saved in host memory, valid within the session,
   * Cross-process recovery is not promised; reject -32601 when host is unavailable. To give model information go to updateModelContext.
   */
  setWidgetState(widgetState: unknown): Promise<void>;
  /** Send follow-up messages as the user; a confirmation box will pop up when the host has no user gesture, and reject if the user cancels. */
  sendFollowUpMessage(input: {
    prompt: string;
    structuredContent?: Record<string, unknown>;
  }): Promise<void>;
  /** Attached to the context of the next round of prompts (visible and deletable in composer). */
  updateModelContext(input: {
    content?: Array<Record<string, unknown>>;
    structuredContent?: Record<string, unknown>;
  }): Promise<void>;
  /** Called back every time tool-input / tool-result / tool-cancelled / host-context-changed / setWidgetState. */
  subscribe(listener: () => void): () => void;
  /** Explicitly trigger the handshake; if not called, it will trigger when any member is accessed for the first time. */
  ready(): Promise<void>;
}

/** `window.openai` compatible intersection: compatible interface members, all transferred to the same instance; unsupported members remain undefined. */
export interface OpenAiCompatApi {
  readonly toolInput: Record<string, unknown> | null;
  readonly toolOutput: unknown;
  readonly toolResponseMetadata: Record<string, unknown> | null;
  readonly widgetState: unknown;
  readonly theme: "light" | "dark" | null;
  readonly locale: string | null;
  readonly displayMode: McpUiDisplayMode | null;
  readonly maxHeight: number | null;
  readonly safeArea: McpUiHostContext["safeAreaInsets"] | null;
  readonly userAgent: string | null;
  setWidgetState(state: unknown): Promise<void>;
  callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult>;
  sendFollowUpMessage(input: { prompt: string }): Promise<void>;
  requestDisplayMode(input: { mode: McpUiDisplayMode }): Promise<{ mode: McpUiDisplayMode }>;
  openExternal(input: { href: string }): void;
  notifyIntrinsicHeight(height: number): void;
}
