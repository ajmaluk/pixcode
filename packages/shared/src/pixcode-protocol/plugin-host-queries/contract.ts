// Extension process P2's App → CLI plugin read-only query. Specification:
// apps/pixcode-cli/docs/design/v2/plugin-compat.md "App Read Extension Settings" "Composer Mention Items".
// App (services) and CLI (bootstrap) share the strict schema here; index.ts is exported uniformly.
import { z } from "zod";

const nonEmptyString = z.string().trim().min(1);
const pluginOptionValueSchema = z.union([z.string(), z.number(), z.boolean()]);

/**
 * The shape of `ProtocolRequestError.data` when the query fails. App only presses the `code` branch and does not read the error text;
 * There is no option value in the error.
 */
export const pixcodePluginQueryErrorDataSchema = z.object({ code: nonEmptyString }).strict();
export type PixCodePluginQueryErrorData = z.infer<typeof pixcodePluginQueryErrorDataSchema>;

// ── plugins/readUserOptions ──
// Valid values ​​for the user layer of this plug-in (list default value ⊕ user layer options, including sensitive values). Only used by App’s extended settings capability.
export const PIXCODE_PLUGIN_READ_USER_OPTIONS_ERROR_CODES = {
  /** Plug-in not included in user view discovery results (JSON-RPC-32602). */
  pluginNotFound: "plugin_not_found",
} as const;

export const pixcodePluginsReadUserOptionsParamsSchema = z
  .object({ pluginId: nonEmptyString })
  .strict();
export type PixCodePluginsReadUserOptionsParams = z.infer<
  typeof pixcodePluginsReadUserOptionsParamsSchema
>;
export const pixcodePluginsReadUserOptionsResultSchema = z
  .object({ values: z.record(z.string(), pluginOptionValueSchema) })
  .strict();
export type PixCodePluginsReadUserOptionsResult = z.infer<
  typeof pixcodePluginsReadUserOptionsResultSchema
>;

// ── plugins/mentionItems ──
// Candidates for the `tool` target in the input box `@` panel: CLI calls up the plug-in tool on the existing MCP connection of the session,
// Validate `structuredContent.items` against the strict schema below. No cancellation is designed, and the App only uses the latest seq results.
export const PIXCODE_PLUGIN_MENTION_LIMITS = {
  maxItems: 50,
  idMaxChars: 200,
  labelMaxChars: 120,
  descriptionMaxChars: 500,
  iconMaxChars: 100,
  insertTextMaxChars: 4000,
  queryMaxChars: 1000,
  toolNameMaxChars: 200,
} as const;

/**
 * Stable error code. The reference class (plug-in, tool cannot be found or cannot be called) uses JSON-RPC -32602;
 * Use -32000 for execution types (authorization denied, tool error, result does not conform to schema). The session is not in memory, use -32004 (sessionUnavailable).
 */
export const PIXCODE_PLUGIN_MENTION_ERROR_CODES = {
  pluginUnavailable: "plugin_mention_plugin_unavailable",
  toolNotFound: "plugin_mention_tool_not_found",
  toolNotAppVisible: "plugin_mention_tool_not_app_visible",
  /** The session's MCP App authorization chain denied this call (deny rule, user deny, hook deny). */
  toolDenied: "plugin_mention_tool_denied",
  toolFailed: "plugin_mention_tool_failed",
  resultInvalid: "plugin_mention_result_invalid",
} as const;
export type PixCodePluginMentionErrorCode =
  (typeof PIXCODE_PLUGIN_MENTION_ERROR_CODES)[keyof typeof PIXCODE_PLUGIN_MENTION_ERROR_CODES];

export const pixcodePluginMentionItemSchema = z
  .object({
    id: z.string().min(1).max(PIXCODE_PLUGIN_MENTION_LIMITS.idMaxChars),
    label: z.string().min(1).max(PIXCODE_PLUGIN_MENTION_LIMITS.labelMaxChars),
    description: z.string().max(PIXCODE_PLUGIN_MENTION_LIMITS.descriptionMaxChars).optional(),
    icon: z.string().min(1).max(PIXCODE_PLUGIN_MENTION_LIMITS.iconMaxChars).optional(),
    // After selecting, insert the mention block according to the original text and send it to the model with the message (extension-host.md §16.6).
    insertText: z.string().min(1).max(PIXCODE_PLUGIN_MENTION_LIMITS.insertTextMaxChars),
  })
  .strict();
export type PixCodePluginMentionItem = z.infer<typeof pixcodePluginMentionItemSchema>;
export const pixcodePluginMentionItemsSchema = z
  .array(pixcodePluginMentionItemSchema)
  .max(PIXCODE_PLUGIN_MENTION_LIMITS.maxItems);

export const pixcodePluginsMentionItemsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    pluginId: nonEmptyString,
    /** The original tool name on the plug-in MCP server, not the `mcp__…` name visible to the model. */
    tool: nonEmptyString.max(PIXCODE_PLUGIN_MENTION_LIMITS.toolNameMaxChars),
    /** The input after `@` can be an empty string. */
    query: z.string().max(PIXCODE_PLUGIN_MENTION_LIMITS.queryMaxChars),
  })
  .strict();
export type PixCodePluginsMentionItemsParams = z.infer<
  typeof pixcodePluginsMentionItemsParamsSchema
>;
export const pixcodePluginsMentionItemsResultSchema = z
  .object({ items: pixcodePluginMentionItemsSchema })
  .strict();
export type PixCodePluginsMentionItemsResult = z.infer<
  typeof pixcodePluginsMentionItemsResultSchema
>;
