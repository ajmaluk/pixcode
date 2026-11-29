import { z } from "zod";
import {
  PIXCODE_PLUGIN_MENTION_LIMITS,
  pixcodePluginMentionItemsSchema,
} from "#src/pixcode-protocol/plugin-host-queries/contract.js";
import { resolvedScopeSchema } from "#src/extension-host/slots.js";

// Candidate query for `composer.mention` (docs/plugins/extension-host.md §16.6): Renderer -> Window Host.
// `command` items supply candidates via extension commands; `tool` items call plugin tools in-session via CLI (`plugins/mentionItems`).
// No cancellation is designed: each Renderer query carries an increasing `seq`, echoed back verbatim so only the latest is used.

/** Arguments received by a `composer.mention` command (`CommandCall.args`). */
export interface MentionCommandArgs {
  query: string;
}

export const provideMentionItemsInputSchema = z.strictObject({
  /** Global item ID `<pluginId>/<itemId>`: must be an available `composer.mention` item in the static table. */
  entry: z.string().min(1),
  /** Text after `@`; may be empty string. */
  query: z.string().max(PIXCODE_PLUGIN_MENTION_LIMITS.queryMaxChars),
  /** Current session (prewarmed session for drafts); workspace when no session exists. `tool` items require a session. */
  scope: resolvedScopeSchema,
  seq: z.number().int().nonnegative(),
});
export type ProvideMentionItemsInput = z.infer<typeof provideMentionItemsInputSchema>;

/**
 * Error codes produced by Window Host. `tool` items also have stable CLI codes (`plugin_mention_*`, see
 * `PIXCODE_PLUGIN_MENTION_ERROR_CODES`), forwarded verbatim. Renderer branches only on codes and never reads error text.
 */
export const MENTION_ITEMS_ERROR_CODES = {
  /** Item is not in static table or is not a `composer.mention` item (manifest just changed). */
  notDeclared: "not-declared",
  /** Extension process is not connected (restarting or stopped). */
  hostUnavailable: "host-unavailable",
  /** Extension command threw an error; cause is in extension logs. */
  commandFailed: "command-failed",
  /** Command return value failed slot schema validation. */
  invalidResult: "invalid-result",
  /** `tool` item requires session scope. */
  noSession: "no-session",
  /** Session is not in CLI memory, or no CLI is running. */
  sessionUnavailable: "session-unavailable",
  /** Other internal errors; cause is logged. */
  internal: "internal",
} as const;

const seqSchema = z.number().int().nonnegative();

/**
 * Query result. Errors are not thrown to Renderer: `@pixcode/rpc` only carries error text across processes, and Renderer must branch by code.
 * - `ok`: candidate items (up to 50 items, schema-validated).
 * - `unsupported`: legacy CLI lacks `plugins/mentionItems`; hide this group.
 * - `error`: show a small inline note in this group without affecting other groups.
 */
export const mentionItemsResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    seq: seqSchema,
    status: z.literal("ok"),
    items: pixcodePluginMentionItemsSchema,
  }),
  z.strictObject({ seq: seqSchema, status: z.literal("unsupported") }),
  z.strictObject({ seq: seqSchema, status: z.literal("error"), code: z.string().min(1) }),
]);
export type MentionItemsResult = z.infer<typeof mentionItemsResultSchema>;
