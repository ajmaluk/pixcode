import { z } from "zod";
import {
  MCP_APPS_RESOURCE_URI_MAX_CHARS,
  MCP_APPS_CONTENT_MAX_BYTES,
  MCP_APPS_STRUCTURED_CONTENT_MAX_BYTES,
  MCP_APPS_SURFACE_ID_MAX_CHARS,
  MCP_APPS_SURFACE_ID_PATTERN,
  MCP_APPS_WIDGET_META_MAX_BYTES,
} from "./contract.js";

/**
 * The schemas below form the runtime validation surface of mcp-apps-protocol: covering only PixCode's own projection / metadata shapes.
 * Page <-> host `ui/*` parameters are validated by the official SDK (`McpUi*Schema`) and are not duplicated here. See contract.ts for types.
 */

export const mcpAppsDisplayModeSchema = z.enum(["inline", "fullscreen", "pip"]);
export const mcpAppsToolVisibilitySchema = z.enum(["model", "app"]);
/** Panel ID. */
export const mcpAppsSurfaceIdSchema = z
  .string()
  .min(1)
  .max(MCP_APPS_SURFACE_ID_MAX_CHARS)
  .regex(MCP_APPS_SURFACE_ID_PATTERN);

export const mcpToolUiCspSchema = z
  .object({
    connectDomains: z.array(z.string().min(1).max(512)).optional(),
    resourceDomains: z.array(z.string().min(1).max(512)).optional(),
    frameDomains: z.array(z.string().min(1).max(512)).optional(),
    baseUriDomains: z.array(z.string().min(1).max(512)).optional(),
  })
  .strict();

/** Normalized shape of resource-level `_meta["pixcode/csp"]` (only keys that are true). */
export const mcpAppCspRelaxationsSchema = z
  .object({ unsafeEval: z.boolean().optional(), wasmUnsafeEval: z.boolean().optional() })
  .strict();

export const mcpToolUiDescriptorSchema = z
  .object({
    resourceUri: z.string().min(1).max(MCP_APPS_RESOURCE_URI_MAX_CHARS),
    visibility: z.array(mcpAppsToolVisibilitySchema).optional(),
    preferredDisplayMode: mcpAppsDisplayModeSchema.optional(),
    csp: mcpToolUiCspSchema.optional(),
    prefersBorder: z.boolean().optional(),
    surface: mcpAppsSurfaceIdSchema.optional(),
    showInline: z.boolean().optional(),
  })
  .strict();

/**
 * `display.ui`: plugin UI metadata projected by the agent onto ToolCallRow.display.
 * Both contracts and pixcode-protocol-v4 strict schemas reuse this to avoid three hand-written copies drifting out of sync.
 */
export const mcpToolDisplayUiSchema = z
  .object({
    pluginId: z.string().min(1).max(256),
    resourceUri: z.string().min(1).max(MCP_APPS_RESOURCE_URI_MAX_CHARS),
    preferredDisplayMode: mcpAppsDisplayModeSchema.optional(),
    prefersBorder: z.boolean().optional(),
    csp: mcpToolUiCspSchema.optional(),
    // Upper limit in UTF-8 bytes is enforced by the agent side; max char count here is only a fallback (char count <= byte count).
    structuredContent: z.string().max(MCP_APPS_STRUCTURED_CONTENT_MAX_BYTES).optional(),
    widgetMeta: z.string().max(MCP_APPS_WIDGET_META_MAX_BYTES).optional(),
    /** JSON text of the raw `content` array (<= 32 KiB); page tool-result uses this instead of concatenated plain text. */
    content: z.string().max(MCP_APPS_CONTENT_MAX_BYTES).optional(),
    truncated: z.boolean().optional(),
    /** Sum of UTF-8 bytes of omitted fields. */
    truncatedBytes: z.number().int().nonnegative().optional(),
    /** MCP result `isError: true` (call itself completed, tool errored); page tool-result carries isError, and the panel does not overwrite the previous successful snapshot with it. */
    isError: z.literal(true).optional(),
    /** Tool-level forced always-on (`openai/widgetShowCodexWidgetInline`), so the card does not go into the collapsed area. */
    showInline: z.literal(true).optional(),
    // Owning panel; kept in sync with mcpToolDisplayUiPayloadSchema on the contracts side.
    surface: mcpAppsSurfaceIdSchema.optional(),
  })
  .strict();
export type McpToolDisplayUi = z.infer<typeof mcpToolDisplayUiSchema>;

/** Successful UI tool result for the current execution; independent of conversation subscription and not used for history replay. */
export const pluginUiToolResultNotificationSchema = z
  .object({
    sessionId: z.string().min(1),
    toolCallId: z.string().min(1),
    serverName: z.string().min(1),
    ui: mcpToolDisplayUiSchema.refine((ui) => !ui.isError),
    input: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type PluginUiToolResultNotification = z.infer<typeof pluginUiToolResultNotificationSchema>;
