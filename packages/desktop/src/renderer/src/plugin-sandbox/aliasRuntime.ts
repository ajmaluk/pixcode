import type {
  CallToolResult,
  Implementation,
  ListResourceTemplatesResult,
  ListResourcesResult,
  ReadResourceResult,
  RequestOptions,
  Transport,
} from "@modelcontextprotocol/client";
import { EmptyResultSchema, ListResourceTemplatesResultSchema } from "@modelcontextprotocol/core";
import type {
  McpUiDisplayMode,
  McpUiHostCapabilities,
  McpUiHostContext,
  McpUiToolCancelledNotification,
  McpUiToolInputNotification,
  McpUiToolResultNotification,
} from "@modelcontextprotocol/ext-apps";
import type { McpAppsDownloadFileItem } from "@pixcode/shared/mcp-apps";
import {
  MCP_APPS_SET_WIDGET_STATE_METHOD,
  MCP_APPS_WIDGET_STATE_CONTEXT_KEY,
} from "@pixcode/shared/mcp-apps";
import type { OpenAiCompatApi, PixCodeAliasApi } from "./aliasApi.js";
import { createOpenAiCompatApi, readOpenAiGlobals } from "./openaiAlias.js";

/**
 * Runtime for `window.pixcode` / `window.openai` aliases inside plugin iframe: Thin wrappers on official ext-apps `App`, protocols, handshakes,
 * The error codes all come from the SDK, and I do not own JSON-RPC. Pure logic (messages are sent and received through the injected App), alias.ts is responsible for connecting to the DOM.
 *
 * Lazy connection: Alias ​​scripts are injected into each plug-in page, and the page of self-built `App` using the official SDK (official example) will not touch `window.pixcode`;
 * Only shake hands when visiting any member for the first time to avoid sending ui/initialize to the host twice on the same page.
 */
export interface AliasAppLike {
  connect(transport?: Transport, options?: RequestOptions): Promise<void>;
  getHostVersion(): Implementation | undefined;
  getHostCapabilities(): McpUiHostCapabilities | undefined;
  getHostContext(): McpUiHostContext | undefined;
  ontoolinput: ((params: McpUiToolInputNotification["params"]) => void) | undefined;
  ontoolresult: ((params: McpUiToolResultNotification["params"]) => void) | undefined;
  ontoolcancelled: ((params: McpUiToolCancelledNotification["params"]) => void) | undefined;
  onhostcontextchanged: ((params: McpUiHostContext) => void) | undefined;
  callServerTool(params: {
    name: string;
    arguments?: Record<string, unknown>;
  }): Promise<CallToolResult>;
  readServerResource(params: { uri: string }): Promise<ReadResourceResult>;
  listServerResources(params?: { cursor?: string }): Promise<ListResourcesResult>;
  /** Standard methods (resources/templates/list, resources/subscribe...) and PixCode extension methods follow the base class request. */
  request(
    request: { method: string; params?: Record<string, unknown> },
    resultSchema: unknown,
  ): Promise<unknown>;
  setNotificationHandler(
    method: "notifications/resources/updated" | "notifications/resources/list_changed",
    handler: (notification: { params?: { uri?: string } }) => void,
  ): void;
  openLink(params: { url: string }): Promise<unknown>;
  requestDisplayMode(params: { mode: McpUiDisplayMode }): Promise<{ mode: McpUiDisplayMode }>;
  sendSizeChanged(params: { width?: number; height?: number }): Promise<void>;
  sendMessage(params: {
    role: "user";
    content: Array<Record<string, unknown>>;
    structuredContent?: Record<string, unknown>;
  }): Promise<unknown>;
  updateModelContext(params: {
    content?: Array<Record<string, unknown>>;
    structuredContent?: Record<string, unknown>;
  }): Promise<unknown>;
  downloadFile(params: { contents: McpAppsDownloadFileItem[] }): Promise<{ isError?: boolean }>;
}

export const PIXCODE_GLOBALS_EVENT = "pixcode:globals";

export interface PluginSandboxAliasRuntime {
  pixcode: PixCodeAliasApi;
  openai: OpenAiCompatApi;
  /** Whether a handshake has been (or is being) done; for diagnostic purposes. */
  readonly connecting: boolean;
  /**
   * The official `App` built by the page is already communicating with the host (the alias sees the JSON-RPC sent by the host before shaking hands): the alias gives up the handshake.
   * If two `App` on the same page share a postMessage channel, the request id will be bumped (both start from 0) and the host will receive initialized twice.
   */
  markForeignApp(): void;
}

export function createPluginSandboxAliasRuntime(options: {
  app: AliasAppLike;
  /** The official App's connect uses window.parent's PostMessageTransport by default; it is injected here to control the target window. */
  transport?: Transport;
  protocolVersion: string;
  onChange?: (globals: Record<string, unknown>) => void;
}): PluginSandboxAliasRuntime {
  const { app } = options;
  let toolInput: Record<string, unknown> | null = null;
  let toolOutput: unknown = null;
  let toolResponseMetadata: Record<string, unknown> | null = null;
  let toolCancelled: { reason?: string } | null = null;
  let widgetState: unknown = null;
  let widgetStateSeeded = false;
  let connectPromise: Promise<void> | null = null;
  let foreignApp = false;
  const listeners = new Set<() => void>();
  const resourceUpdatedListeners = new Set<(uri: string) => void>();
  const resourceListChangedListeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
    options.onChange?.(readOpenAiGlobals(openai));
  };

  app.ontoolinput = (params) => {
    toolInput = params.arguments ?? {};
    notify();
  };
  app.ontoolresult = (params) => {
    toolOutput = params.structuredContent ?? null;
    toolResponseMetadata = (params._meta as Record<string, unknown> | undefined) ?? null;
    notify();
  };
  app.ontoolcancelled = (params) => {
    toolCancelled = params.reason ? { reason: params.reason } : {};
    notify();
  };
  app.onhostcontextchanged = () => notify();
  app.setNotificationHandler("notifications/resources/updated", (notification) => {
    const uri = notification.params?.uri;
    if (typeof uri !== "string") return;
    for (const listener of resourceUpdatedListeners) listener(uri);
  });
  app.setNotificationHandler("notifications/resources/list_changed", () => {
    for (const listener of resourceListChangedListeners) listener();
  });

  /** Failure is only recorded once, and subsequent access is not retried (consistent with the failure semantics of self-built apps on the page). */
  const ready = (): Promise<void> => {
    if (foreignApp && !connectPromise) {
      return Promise.reject(
        new Error(
          "window.pixcode is unavailable: this page already connected its own MCP Apps App; use it directly",
        ),
      );
    }
    if (!connectPromise) {
      connectPromise = app.connect(options.transport).then(
        () => {
          // The initial value of widgetState is delivered via the hostContext extension key along with the handshake (the host only sends it once when creating the bridge).
          if (!widgetStateSeeded) {
            widgetStateSeeded = true;
            const seeded = (app.getHostContext() as Record<string, unknown> | undefined)?.[
              MCP_APPS_WIDGET_STATE_CONTEXT_KEY
            ];
            if (seeded !== undefined) widgetState = seeded;
          }
          notify();
        },
        (error) => {
          console.warn("[plugin-sandbox-alias] connect failed", error);
          throw error;
        },
      );
    }
    return connectPromise;
  };
  const whenReady = <T>(run: () => Promise<T>): Promise<T> => ready().then(run);

  const hostContext = () => app.getHostContext() ?? null;
  const pixcodeTarget: PixCodeAliasApi = {
    get toolInput() {
      return toolInput;
    },
    get toolOutput() {
      return toolOutput;
    },
    get toolResponseMetadata() {
      return toolResponseMetadata;
    },
    get toolCancelled() {
      return toolCancelled;
    },
    get theme() {
      return hostContext()?.theme ?? null;
    },
    get locale() {
      return hostContext()?.locale ?? null;
    },
    get displayMode() {
      return hostContext()?.displayMode ?? null;
    },
    get maxHeight() {
      // The SDK builds containerDimensions into a union of height|maxHeight. Both branches may have values ​​and are read as objects.
      const dimensions = hostContext()?.containerDimensions as
        | { height?: number; maxHeight?: number }
        | undefined;
      return dimensions?.maxHeight ?? dimensions?.height ?? null;
    },
    get safeArea() {
      return hostContext()?.safeAreaInsets ?? null;
    },
    get userAgent() {
      return hostContext()?.userAgent ?? null;
    },
    get hostInfo() {
      return app.getHostVersion() ?? null;
    },
    get hostCapabilities() {
      return app.getHostCapabilities() ?? null;
    },
    get hostContext() {
      return hostContext();
    },
    get protocolVersion() {
      return app.getHostVersion() ? options.protocolVersion : null;
    },
    callTool: (name, args) =>
      whenReady(() => app.callServerTool({ name, ...(args ? { arguments: args } : {}) })),
    readResource: (uri) => whenReady(() => app.readServerResource({ uri })),
    listResources: (input) =>
      whenReady(() => app.listServerResources(input?.cursor ? { cursor: input.cursor } : {})),
    listResourceTemplates: (input) =>
      whenReady(
        () =>
          app.request(
            {
              method: "resources/templates/list",
              params: input?.cursor ? { cursor: input.cursor } : {},
            },
            ListResourceTemplatesResultSchema,
          ) as Promise<ListResourceTemplatesResult>,
      ),
    subscribeResource: (uri) =>
      whenReady(() =>
        app.request({ method: "resources/subscribe", params: { uri } }, EmptyResultSchema),
      ).then(() => undefined),
    unsubscribeResource: (uri) =>
      whenReady(() =>
        app.request({ method: "resources/unsubscribe", params: { uri } }, EmptyResultSchema),
      ).then(() => undefined),
    onResourceUpdated(listener) {
      resourceUpdatedListeners.add(listener);
      return () => resourceUpdatedListeners.delete(listener);
    },
    onResourceListChanged(listener) {
      resourceListChangedListeners.add(listener);
      return () => resourceListChangedListeners.delete(listener);
    },
    requestDisplayMode: (input) => whenReady(() => app.requestDisplayMode(input)),
    openExternal(input) {
      void whenReady(() => app.openLink({ url: input.href })).catch(() => undefined);
    },
    downloadFile: (contents) => whenReady(() => app.downloadFile({ contents })),
    notifyIntrinsicHeight(height) {
      void whenReady(() => app.sendSizeChanged({ height })).catch(() => undefined);
    },
    get widgetState() {
      return widgetState;
    },
    setWidgetState(state) {
      widgetState = state;
      notify();
      return whenReady(() =>
        app.request(
          { method: MCP_APPS_SET_WIDGET_STATE_METHOD, params: { widgetState: state } },
          EmptyResultSchema,
        ),
      ).then(() => undefined);
    },
    sendFollowUpMessage: (input) =>
      whenReady(() =>
        app.sendMessage({
          role: "user",
          content: [{ type: "text", text: input.prompt }],
          ...(input.structuredContent ? { structuredContent: input.structuredContent } : {}),
        }),
      ).then(() => undefined),
    updateModelContext: (input) =>
      whenReady(() =>
        app.updateModelContext({
          ...(input.content ? { content: input.content } : {}),
          ...(input.structuredContent ? { structuredContent: input.structuredContent } : {}),
        }),
      ).then(() => undefined),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ready,
  };
  // The first time any member is accessed, a handshake is triggered (reading toolInput also counts: the page usually reads first and then waits for the event).
  const lazy = <T extends object>(target: T): T =>
    new Proxy(Object.freeze(target), {
      get(object, key, receiver) {
        if (typeof key === "string") void ready().catch(() => undefined);
        return Reflect.get(object, key, receiver);
      },
    });
  const pixcode = lazy(pixcodeTarget);
  const openai = lazy(createOpenAiCompatApi(pixcodeTarget));

  return {
    pixcode,
    openai,
    get connecting() {
      return connectPromise !== null;
    },
    markForeignApp() {
      if (!connectPromise) foreignApp = true;
    },
  };
}
