import type { Event } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type {
  ExtensionViewInput,
  ExtensionViewRequestMethod,
  ResolvedScope,
  WorkspaceRef,
  NotificationsShowResult,
} from "@pixcode/shared/extension-host";
import type { PluginSandboxHandle } from "@pixcode/shared/mcp-apps";
import { createServiceDescriptor } from "#src/descriptors.js";

// Extension view facade (docs/plugins/extension-host.md §8): A view channel detached from IExtensionsService.
// Reason for splitting: IExtensionsService has reached the upper limit of the public method of the architecture access control (12), and the entrance, settings and logs of P2 need to add methods;
// The preparation, request, notification, closing and views.open of view instances are a set of independent intentions and a single channel.
// P4's workbench.startDraft (§18.1 H2) and views.open both belong to "Please execute the Renderer and wait for the receipt", and are also placed here.
// It has the same owner as IExtensionsService (extensions-service of Window Host), and is also only registered on the desktop native Host.

/** Prepare extended view instance (§8): Called when the Renderer's tab is mounted. */
export interface PrepareExtensionViewInput {
  /** View global id: `<pluginId>/<viewId>`. */
  viewId: string;
  /** Instance scope: the session of the current target in the sidebar (draft is a warm-up session), or the workspace when there is no session. */
  scope: ResolvedScope;
  /** Host window webContents id; Main is verified when registering the sandbox. */
  ownerWebContentsId: number;
  /** Open object: file.viewer When opening a file with (§16.5), the extension receives view.input. */
  input?: ExtensionViewInput;
}

export interface PreparedExtensionView {
  /** Instance id, unique for each preparation; subsequent requests, notifications, and shutdowns will be routed according to it. */
  instanceId: string;
  /** The extended process generation to which the instance belongs; after the generation change, the instance is invalidated and the tab page is rebuilt according to the new generation. */
  gen: number;
  sandbox: PluginSandboxHandle;
}

export interface ExtensionViewRequestInput {
  instanceId: string;
  method: ExtensionViewRequestMethod;
  params?: Record<string, unknown>;
}

/** View the notifications sent by the MCP server to the page (resources/updated, etc.). */
export interface ExtensionViewNotification {
  method: string;
  params?: Record<string, unknown>;
}

/** views.open: Window Host asks Renderer to open the view tab. Renderer opens with ackViewOpen receipt. */
export interface ExtensionViewOpenRequest {
  requestId: string;
  viewId: string;
  /** Completed scope; app when session is off screen (open in focus pane). */
  scope: ResolvedScope;
}

export interface ExtensionViewOpenAck {
  requestId: string;
  ok: boolean;
  error?: string;
}

/**
 * workbench.startDraft (docs/plugins/extension-host.md §18.1 H2): Window Host asks Renderer to open a pre-filled text
 * New drafts (the same new task path as "Trial" in the plug-in market) are not sent automatically. Renderer takes over and uses ackDraftRequest to return the receipt.
 */
export interface ExtensionDraftRequest {
  requestId: string;
  /** Initiated plugin (log attribution). */
  pluginId: string;
  /** Pre-filled text: not empty after removing leading and trailing blanks, up to 4000 characters. */
  text: string;
  /** When omitted, the current workspace is used. */
  workspace?: WorkspaceRef;
}

export interface ExtensionDraftAck {
  requestId: string;
  /** The window has taken over the request (not waiting for the draft to be prepared); false when the read-only workspace cannot create a new draft. */
  ok: boolean;
  error?: string;
}

/**
 * notifications.show (docs/plugins/extension-host.md §18.1 H8): Window Host has checked the details page switches and limits,
 * Please ask Renderer to check the system notification switch on the settings page and pass it to Main through preload to pop up. Renderer uses ackNotificationRequest to receive the result.
 */
export interface ExtensionNotificationRequest {
  requestId: string;
  pluginId: string;
  /** Plug-in display name: Renderer uses this to prefix the title. */
  pluginName: string;
  title: string;
  body: string;
  /** The global ID of the view opened after clicking (confirmed to belong to this plug-in). */
  viewId?: string;
}

export interface ExtensionNotificationAck {
  requestId: string;
  result: NotificationsShowResult;
}

/**
 * The extended view facade of Window Host also hosts requests executed by Renderer (views.open, workbench.startDraft,
 * notifications.show).
 * Only register on the desktop local Host: do not enter the remote workspace RPC contract, source-settings and mobile phone whitelist.
 */
export interface IExtensionViewsService {
  prepareView(input: PrepareExtensionViewInput): Promise<PreparedExtensionView>;
  /** The MCP request of the page (tools/*, resources/*) is forwarded to the view MCP server of this instance. */
  viewRequest(input: ExtensionViewRequestInput): Promise<unknown>;
  /** Close instance: Called when the tab is unloaded. Requests for instances in transit will fail. */
  closeView(input: { instanceId: string }): Promise<void>;
  onDynamicViewNotifications(input: { instanceId: string }): Event<ExtensionViewNotification>;
  /** Open request of views.open; when there are no subscribers, views.open directly returns host-unavailable. */
  onDynamicViewOpenRequests(input?: undefined): Event<ExtensionViewOpenRequest>;
  ackViewOpen(ack: ExtensionViewOpenAck): Promise<void>;
  /** workbench.startDraft request; returns directly when there are no subscribers host-unavailable, the in-flight request failed when the last subscriber unsubscribed. */
  onDynamicDraftRequests(input?: undefined): Event<ExtensionDraftRequest>;
  ackDraftRequest(ack: ExtensionDraftAck): Promise<void>;
  /** notifications.show request (§18.1 H8); directly returns host-unavailable when there are no subscribers. */
  onDynamicNotificationRequests(input?: undefined): Event<ExtensionNotificationRequest>;
  ackNotificationRequest(ack: ExtensionNotificationAck): Promise<void>;
}

export const IExtensionViewsService = createServiceDescriptor<IExtensionViewsService>(
  ServiceChannels.ExtensionViews,
);
