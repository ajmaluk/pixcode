/**
 * MCP Apps protocol contract: shared constants, tool UI metadata types, sandbox handles, and registration payloads across agent, host, renderer, and main.
 * The page <-> host wire protocol (`ui/*` methods, handshake, version negotiation, JSON-RPC) is defined by official
 * `@modelcontextprotocol/ext-apps`; only PixCode-specific extension keys and limits live here. Types and constants only;
 * normalization and schemas live in sibling files and are exported via `index.ts`.
 */

/** MCP extension ID (spec "Extension Identifier"); matches official SDK `EXTENSION_ID`. */
export const MCP_APPS_EXTENSION_ID = "io.modelcontextprotocol/ui";
/** UI resource MIME type (spec MUST); matches official SDK `RESOURCE_MIME_TYPE`. */
export const MCP_APPS_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";
/** Deprecated flat key `_meta["ui/resourceUri"]`; spec requires host MUST remain compatible, matching official SDK `RESOURCE_URI_META_KEY`. */
export const MCP_APPS_LEGACY_RESOURCE_URI_META_KEY = "ui/resourceUri";

/**
 * UI extension capability declaration in MCP client `initialize` (spec "Client (Host) Capabilities").
 * Uses `type` instead of `interface`: MCP SDK `ClientCapabilities.extensions` requires a string index signature.
 */
export type McpAppsClientCapability = { mimeTypes: string[] };
/** Capability fragment declared by agent to each MCP server; passed in `Client` constructor `capabilities.extensions`. */
export function buildMcpAppsClientCapabilities(): {
  extensions: { [extensionId: string]: McpAppsClientCapability };
} {
  return { extensions: { [MCP_APPS_EXTENSION_ID]: { mimeTypes: [MCP_APPS_RESOURCE_MIME_TYPE] } } };
}

/** Host `hostInfo.name`; `hostInfo.version` is only for page feature detection and is independent of the app version. */
export const MCP_APPS_HOST_NAME = "pixcode";
export const MCP_APPS_HOST_VERSION = "1";
/** `ui/initialize` handshake timeout (from port arrival) and `ui/resource-teardown` wait limit before unmount. */
export const MCP_APPS_HANDSHAKE_TIMEOUT_MS = 15_000;
export const MCP_APPS_TEARDOWN_TIMEOUT_MS = 500;

export type McpAppsDisplayMode = "inline" | "fullscreen" | "pip";
export type McpAppsToolVisibility = "model" | "app";
export const MCP_APPS_DEFAULT_TOOL_VISIBILITY: readonly McpAppsToolVisibility[] = ["model", "app"];

/** MCP Apps resource-level CSP (`McpUiResourceCsp`): four domain categories. Resource `_meta` takes precedence; tool-level `_meta.ui.csp` is fallback only when resource omits it. */
export interface McpToolUiCsp {
  connectDomains?: string[];
  resourceDomains?: string[];
  frameDomains?: string[];
  baseUriDomains?: string[];
}

/**
 * Resource-level `_meta["pixcode/csp"]`: host defaults to blocking per spec (`'self' 'unsafe-inline'` only) without allowing `'unsafe-eval'` /
 * `'wasm-unsafe-eval'`; resources needing eval / WebAssembly declare them explicitly here. Host advertises supported keys via
 * `hostCapabilities.experimental["pixcode/csp"].flags`.
 */
export const MCP_APPS_CSP_RELAXATION_META_KEY = "pixcode/csp";
export const MCP_APPS_CSP_RELAXATION_FLAGS = ["unsafeEval", "wasmUnsafeEval"] as const;
export type McpAppCspRelaxationFlag = (typeof MCP_APPS_CSP_RELAXATION_FLAGS)[number];
export type McpAppCspRelaxations = Partial<Record<McpAppCspRelaxationFlag, boolean>>;
export function buildMcpAppsCspExperimentalCapability(): {
  [MCP_APPS_CSP_RELAXATION_META_KEY]: { flags: McpAppCspRelaxationFlag[] };
} {
  return { [MCP_APPS_CSP_RELAXATION_META_KEY]: { flags: [...MCP_APPS_CSP_RELAXATION_FLAGS] } };
}

/**
 * Browser permissions declarable by resources (four keys of spec draft `UIResourceMeta.permissions`), in canonical normalization order.
 * Host denies undeclared permissions by default; `camera` / `microphone` / `geolocation` prompt natively on first use, while `clipboardWrite` is allowed when declared.
 */
export const MCP_APPS_RESOURCE_PERMISSIONS = [
  "camera",
  "microphone",
  "geolocation",
  "clipboardWrite",
] as const;
export type McpAppsResourcePermission = (typeof MCP_APPS_RESOURCE_PERMISSIONS)[number];
/** Spec permission key -> Permissions Policy feature name for plugin iframe `allow`. */
export const MCP_APPS_IFRAME_ALLOW_TOKENS: Record<McpAppsResourcePermission, string> = {
  camera: "camera",
  microphone: "microphone",
  geolocation: "geolocation",
  clipboardWrite: "clipboard-write",
};
/** Same format as official SDK `buildAllowAttribute`: `"camera; clipboard-write"`; returns empty string when none declared. */
export function buildMcpAppsIframeAllow(
  permissions: readonly McpAppsResourcePermission[] | undefined,
): string {
  if (!permissions?.length) return "";
  return MCP_APPS_RESOURCE_PERMISSIONS.filter((key) => permissions.includes(key))
    .map((key) => MCP_APPS_IFRAME_ALLOW_TOKENS[key])
    .join("; ");
}

/**
 * `ui://` HTML resource's own `_meta` (`resources/read` content item takes precedence). `heightHint` / `minFrameHeight` set initial and
 * minimum height (px); when `showInline` is true, the card stays pinned inline instead of collapsing.
 */
export interface McpAppResourceMeta {
  csp?: McpToolUiCsp;
  cspRelaxations?: McpAppCspRelaxations;
  /** Browser permissions declared by `_meta.ui.permissions` (spec's four keys; fixed order, deduplicated). */
  permissions?: McpAppsResourcePermission[];
  prefersBorder?: boolean;
  heightHint?: number;
  minFrameHeight?: number;
  showInline?: boolean;
  /** Resource-level explicit background retention request; not retained by default, actual eviction decided by host. */
  backgroundRetention?: boolean;
}
/** Resource-level presentation info returned to renderer with the sandbox handle; CSP and relaxations apply only in main and are not sent back. */
export type PluginSandboxResourceMeta = Omit<McpAppResourceMeta, "csp" | "cspRelaxations">;
/** Normalized UI descriptor from tool `_meta`; entire descriptor is absent if `resourceUri` is invalid. */
export interface McpToolUiDescriptor {
  resourceUri: string;
  visibility?: McpAppsToolVisibility[];
  preferredDisplayMode?: McpAppsDisplayMode;
  csp?: McpToolUiCsp;
  prefersBorder?: boolean;
  /** Surface ID (`ui.surfaces[].id` in manifest) to which the tool result belongs. */
  surface?: string;
  /** Tool-level `openai/widgetShowCodexWidgetInline` to pin card inline. */
  showInline?: boolean;
}

/** Length and charset limits for `_meta.ui.surface` / manifest surface ID (aligned with `sandboxId`: valid in CSP `host-source`). */
export const MCP_APPS_SURFACE_ID_MAX_CHARS = 128;
export const MCP_APPS_SURFACE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export const MCP_APPS_UI_RESOURCE_SCHEME = "ui://";
export const MCP_APPS_RESOURCE_URI_MAX_CHARS = 2048;
/**
 * Persistence caps for `display.ui.structuredContent` / `widgetMeta` / `content` (UTF-8 bytes of JSON text).
 * Never truncate strings mid-JSON (half-JSON is useless): omit the field entirely, set `truncated: true`, and record `truncatedBytes`;
 * page sees `toolOutput` as `null` and `toolResponseMetadata["pixcode/truncated"] = { bytes }`, and can re-fetch via `tools/call`.
 */
export const MCP_APPS_STRUCTURED_CONTENT_MAX_BYTES = 64 * 1024;
export const MCP_APPS_WIDGET_META_MAX_BYTES = 16 * 1024;
export const MCP_APPS_CONTENT_MAX_BYTES = 32 * 1024;
export const MCP_APPS_TRUNCATED_META_KEY = "pixcode/truncated";
/** Host-accepted `ui://` HTML size limit and MIME allowlist (spec only recognizes profiled type; unprofiled `text/html` is an intentional permissive superset). */
// The official pdf-server sample's single-file page (inlined pdf.js) is 4.3 MB, which 4 MiB would reject; raise to 16 MiB.
export const MCP_APPS_HTML_MAX_BYTES = 16 * 1024 * 1024;
export const MCP_APPS_HTML_MIME_TYPES = [MCP_APPS_RESOURCE_MIME_TYPE, "text/html"] as const;
/**
 * Image blocks sent by pages via `ui/update-model-context` and `ui/message`: allowlisted to three raster formats, <= 4 MiB decoded per image;
 * anything outside the allowlist or over the limit fails the whole request with -32602 `unsupported_content`.
 */
export const MCP_APPS_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MCP_APPS_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export {
  MCP_APPS_UI_READ_RESOURCE_MAX_BYTES,
  MCP_APPS_UI_READ_RESOURCE_MIME_ALLOWLIST,
  isMcpAppsUiReadResourceMimeAllowed,
} from "./resourceMime.js";

/**
 * PixCode extension keys under `hostCapabilities.experimental`. Official SDK's Zod strips unknown capability keys outside standard fields,
 * so extensions always go into `experimental` (spec-reserved slot) and pages feature-detect by key.
 */
export const MCP_APPS_WIDGET_STATE_EXPERIMENTAL_KEY = "pixcode/widgetState";
export const MCP_APPS_RESOURCE_SUBSCRIBE_EXPERIMENTAL_KEY = "pixcode/resourceSubscribe";
export const MCP_APPS_SURFACE_EXPERIMENTAL_KEY = "pixcode/surface";
/**
 * Host allows plugin documents to create child frames (`srcdoc` / `about:blank` previews, declared `frameDomains`) without treating it as a page reload and tearing down the instance.
 * Older hosts stop the page on child-frame navigation; plugins needing nested previews degrade based on this key instead of getting disposed after creating a frame.
 */
export const MCP_APPS_NESTED_FRAMES_EXPERIMENTAL_KEY = "pixcode/nestedFrames";
/**
 * PixCode extension method `ui/set-widget-state { widgetState }` (MCP Apps lacks `widgetState`): page stores UI state in host
 * renderer memory (non-persistent, restored across in-session remounts); initial value is delivered at handshake via `hostContext["pixcode/widgetState"]`.
 */
export const MCP_APPS_SET_WIDGET_STATE_METHOD = "ui/set-widget-state";
export const MCP_APPS_WIDGET_STATE_CONTEXT_KEY = "pixcode/widgetState";

/** Name of the sole MessageChannel between host renderer and relay shell; carries raw JSON-RPC (official `AppBridge` / `App`). */
export const PLUGIN_SANDBOX_PORT_NAME = "plugin-sandbox-rpc";

/** Minimal structural type for `MessagePort`; host renderer's Transport and relay shell depend only on these members. */
export interface PluginSandboxTransportPort {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  start?(): void;
  close(): void;
}

/** Port event from main -> host renderer (transferred via preload `window.postMessage`). */
export interface PluginSandboxPortsEvent {
  sandboxId: string;
  initId: number;
  port: PluginSandboxTransportPort;
}
/**
 * Sandbox platform port available to renderer, mounted optionally on `IPlatformService.pluginSandbox`; `undefined` on web so UI falls back.
 * Sandbox registration is not here: host performs it via `parentPort`, and renderer receives only the handle.
 */
export interface PluginSandboxPlatformPort {
  /** Preload has installed the scoped atomic sandbox move adapter. */
  supportsRetainedMove?: boolean;
  /** Host-operation only; Main copies current page content after verifying owner and generation. */
  copyImage?(input: PluginSandboxCaptureRequest): Promise<void>;
  /** Keeps reversible background execution active only for the specified MCP guest generation; does not alter throttling for the window or other pages. */
  setExecutionActive?(sandboxId: string, initId: number, active: boolean): Promise<void>;
  /** Host window `webContents` ID; `prepareSandbox` uses it as owner, and `main` checks it on `will-attach`. */
  getOwnerWebContentsId(): Promise<number>;
  /**
   * Disposes the sandbox. Passing `initId` disposes only the captured registration: a new page uses a new Agent credential and `sandboxId`,
   * and the two IPC paths differ (`host parentPort` vs `ipcMain`), so a late old dispose cannot accidentally kill a new registration.
   */
  disposeSandbox(sandboxId: string, initId?: number): Promise<void>;
  consumeUserGesture(sandboxId: string): Promise<boolean>;
  onPorts(handler: (event: PluginSandboxPortsEvent) => void): () => void;
}

export interface PluginSandboxCaptureRequest {
  sandboxId: string;
  initId: number;
  captureRect: { x: number; y: number; width: number; height: number };
  viewportSize: { width: number; height: number };
}

/**
 * Sandbox scope. Tool cards scope by `toolCallId`, surfaces (`ui.surfaces[]` in manifest) by `surfaceId`;
 * both map to a single string `scopeId` for registry idempotency keys and `widgetState` routing so main/host need no concept of "surface".
 */
export type PluginUiScopeRef =
  | { kind: "toolCall"; toolCallId: string }
  | { kind: "surface"; surfaceId: string };
export function buildPluginSandboxScopeId(scope: PluginUiScopeRef): string {
  return scope.kind === "toolCall" ? `tool:${scope.toolCallId}` : `surface:${scope.surfaceId}`;
}

interface PluginSandboxRegisterRequestBase {
  instance: import("./instance.js").McpAppInstance;
  requestId: string;
  /** Workspace isolation; legacy callers may omit, new host registrations must propagate the actual workspace scope. */
  workspacePath?: string;
  workspaceIdentity?: string;
  ownerWebContentsId: number;
  /** Result of `buildPluginSandboxScopeId`: `tool:<toolCallId>` or `surface:<surfaceId>`; for extension views, `extension-view:<instanceId>`. */
  scopeId: string;
  html: string;
  /** Effective CSP: resource-level takes precedence, tool-level fallback (already merged by host `plugin-ui-bridge`). */
  csp?: McpToolUiCsp;
  /** Relaxations declared by resource-level `_meta["pixcode/csp"]`. */
  cspRelaxations?: McpAppCspRelaxations;
  /** Browser permissions declared by resource; main relaxes Permissions-Policy and iframe `allow` accordingly and routes requests through the gate. */
  permissions?: McpAppsResourcePermission[];
  prefersBorder?: boolean;
  /** Resource-level size hints, passed back in the handle to renderer as-is. */
  heightHint?: number;
  minFrameHeight?: number;
  /** Resource-level force-inline flag, returned to renderer with handle `resourceMeta`. */
  showInline?: boolean;
  backgroundRetention?: boolean;
}

/**
 * Message payload for host -> main sandbox content registration (same pattern as `LocalMediaPreviewPathAuthorize*`).
 * Only extension views (docs/plugins/extension-host.md §8) do not belong to a session: they omit `sessionId` instead of faking one;
 * MCP Apps and Gen UI must still carry a session. Runtime checks are in `validation.ts` and Main's registry.
 */
export type PluginSandboxRegisterRequestPayload = PluginSandboxRegisterRequestBase &
  (
    | {
        contentKind?: undefined;
        sessionId: string;
        pluginId: string;
        /** Runtime name of the MCP server owning the resource; sandbox `partition` is derived from it (pages from the same server share persistent storage). */
        serverName: string;
      }
    | {
        /** Gen UI has Host provenance and never impersonates an MCP plugin. */
        contentKind: "gen-ui";
        sessionId: string;
        pluginId?: undefined;
        serverName?: undefined;
      }
    | {
        /** Extension view: Window Host signs credentials and derives `appIdentity` per plugin; has no session or MCP server name. */
        contentKind: "extension";
        sessionId?: undefined;
        pluginId: string;
        serverName?: undefined;
      }
  );

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** Registration input used internally inside host: omits transport-layer `requestId`. */
export type PluginSandboxRegisterInput = DistributiveOmit<
  PluginSandboxRegisterRequestPayload,
  "requestId"
>;
export interface PluginSandboxHandle {
  instance: import("./instance.js").McpAppInstance;
  sandboxId: string;
  initId: number;
  shellUrl: string;
  partition: string;
  /** Resource-level presentation info (`prefersBorder` / `heightHint` / `minFrameHeight` / `showInline`); omitted if resource declared none. */
  resourceMeta?: PluginSandboxResourceMeta;
}
export type PluginSandboxRegisterResultPayload =
  | ({ requestId: string; ok: true } & PluginSandboxHandle)
  | { requestId: string; ok: false; error: string };
