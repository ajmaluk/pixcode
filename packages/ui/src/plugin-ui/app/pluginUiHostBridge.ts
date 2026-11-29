import type {
  CallToolRequest,
  CreateMessageRequest,
  CreateMessageResult,
  CallToolResult,
  ListResourceTemplatesRequest,
  ListResourceTemplatesResult,
  ListResourcesRequest,
  ListResourcesResult,
  ListToolsRequest,
  ListToolsResult,
  LoggingMessageNotification,
  ReadResourceRequest,
  ReadResourceResult,
  Transport,
} from "@modelcontextprotocol/client";
import type {
  McpUiAppCapabilities,
  McpUiDisplayMode,
  McpUiDownloadFileRequest,
  McpUiDownloadFileResult,
  McpUiHostContext,
  McpUiOpenLinkRequest,
  McpUiRequestDisplayModeRequest,
  McpUiSizeChangedNotification,
  McpUiToolCancelledNotification,
  McpUiToolInputNotification,
  McpUiToolResultNotification,
  McpUiUpdateModelContextRequest,
} from "@modelcontextprotocol/ext-apps/app-bridge";

/** Contextual subset of official SDK request handlers: abort signal in `ctx.mcpReq.signal`. */
export interface PluginUiRequestContext {
  mcpReq?: { signal?: AbortSignal };
}

/**
 * A subset of the official `AppBridge` members used by controllers. `new AppBridge(null, …)` for production, fake implementation can be injected for testing.
 * Custom methods (PixCode extension and ui/message that need to relax the schema) take the three parameters of the base class `setRequestHandler`;
 * The standard method (resources/subscribe) takes the form of two parameters, and the handler gets the complete request.
 */
export interface PluginUiHostBridge {
  connect(transport: Transport): Promise<void>;
  close(): Promise<void>;
  setHostContext(hostContext: McpUiHostContext): void;
  sendToolInput(params: McpUiToolInputNotification["params"]): Promise<void>;
  sendToolResult(params: McpUiToolResultNotification["params"]): Promise<void>;
  sendToolCancelled(params: McpUiToolCancelledNotification["params"]): Promise<void>;
  teardownResource(
    params: Record<string, never>,
    options?: { timeout?: number; signal?: AbortSignal },
  ): Promise<unknown>;
  /** Readable after `initialized`; availableDisplayModes declared on the page constrains all display modes of the host. */
  getAppCapabilities(): McpUiAppCapabilities | undefined;
  notification(notification: { method: string; params?: Record<string, unknown> }): Promise<void>;
  /** App-Provided Tools: The host discovers page tools and transfers model calls to the page for execution. */
  listTools(
    params: ListToolsRequest["params"],
    options?: { timeout?: number; signal?: AbortSignal },
  ): Promise<ListToolsResult>;
  callTool(
    params: CallToolRequest["params"],
    options?: { timeout?: number; signal?: AbortSignal },
  ): Promise<CallToolResult>;
  setNotificationHandler(
    method: "notifications/tools/list_changed",
    handler: (notification: unknown) => void,
  ): void;
  setRequestHandler(
    method: "resources/subscribe" | "resources/unsubscribe",
    handler: (
      request: { params: { uri: string } },
      ctx: PluginUiRequestContext,
    ) => Promise<Record<string, never>>,
  ): void;
  setRequestHandler(
    method: string,
    schemas: { params: unknown; result?: unknown },
    handler: (params: unknown, ctx: PluginUiRequestContext) => Promise<unknown>,
  ): void;
  oninitialized: (() => void) | undefined;
  oncreatesamplingmessage:
    | ((
        params: CreateMessageRequest["params"],
        ctx: PluginUiRequestContext,
      ) => Promise<CreateMessageResult>)
    | undefined;
  oncalltool:
    | ((params: CallToolRequest["params"], ctx: PluginUiRequestContext) => Promise<CallToolResult>)
    | undefined;
  onreadresource:
    | ((params: ReadResourceRequest["params"], ctx: unknown) => Promise<ReadResourceResult>)
    | undefined;
  onlistresources:
    | ((params: ListResourcesRequest["params"], ctx: unknown) => Promise<ListResourcesResult>)
    | undefined;
  onlistresourcetemplates:
    | ((
        params: ListResourceTemplatesRequest["params"],
        ctx: unknown,
      ) => Promise<ListResourceTemplatesResult>)
    | undefined;
  onopenlink: ((params: McpUiOpenLinkRequest["params"], ctx: unknown) => Promise<{}>) | undefined;
  onrequestdisplaymode:
    | ((
        params: McpUiRequestDisplayModeRequest["params"],
        ctx: unknown,
      ) => Promise<{ mode: McpUiDisplayMode }>)
    | undefined;
  onupdatemodelcontext:
    | ((params: McpUiUpdateModelContextRequest["params"], ctx: unknown) => Promise<{}>)
    | undefined;
  ondownloadfile:
    | ((
        params: McpUiDownloadFileRequest["params"],
        ctx: unknown,
      ) => Promise<McpUiDownloadFileResult>)
    | undefined;
  onrequestteardown: (() => void) | undefined;
  onsizechange: ((params: McpUiSizeChangedNotification["params"]) => void) | undefined;
  onloggingmessage: ((params: LoggingMessageNotification["params"]) => void) | undefined;
}
