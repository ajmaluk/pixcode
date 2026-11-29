import { z } from "zod";
import { appClientSessionModeSchema } from "@pixcode/session-control/contracts";
import { commandPayloadSchemas } from "#src/pixcode-protocol-v4/command.js";
import { pendingInteractionSchema } from "#src/pixcode-protocol-v4/snapshot.js";

// Plugin interaction answers (approvals, questions) and permission mode switching (docs/plugins/extension-host.md §17.12, P3e).
// Available only for sessions in plugin projects; projects only tool approvals (`permission`) and AskUserQuestion (`userInput`),
// keeping workspace hook trust review and plugin install confirmation hidden and unanswerable by plugins.
// The sole source of truth for interactions and permission mode is the CLI session snapshot (`pendingInteractions`, `config.mode`).

const sessionIdSchema = z.string().min(1).max(200);
const requestIdSchema = z.string().min(1).max(200);

/** Interaction kinds visible and answerable by plugins. */
export const EXTENSION_ANSWERABLE_INTERACTION_KINDS = ["permission", "userInput"] as const;
export type ExtensionAnswerableInteractionKind =
  (typeof EXTENSION_ANSWERABLE_INTERACTION_KINDS)[number];

export function isExtensionAnswerableInteraction(kind: string): boolean {
  return (EXTENSION_ANSWERABLE_INTERACTION_KINDS as readonly string[]).includes(kind);
}

/** Permission modes plugins can switch to: the three host permission menu modes (`edit` is a legacy draft value and `plan` is a separate toggle; neither is exposed). */
export const extensionPermissionModeSchema = appClientSessionModeSchema;
export type ExtensionPermissionMode = z.infer<typeof extensionPermissionModeSchema>;

/** Full access (`yolo`): must be declared in manifest and granted `sessions.fullAccess`. */
export const EXTENSION_FULL_ACCESS_MODE = "yolo" as const;

/**
 * Pending interactions and current permission mode for a session. `interactions` is verbatim v4 `pendingInteraction` (filtered to two kinds), following `protocols.rows`;
 * `mode` is the raw `config.mode` from snapshot (may be a legacy value like `edit` that plugins cannot switch to).
 */
export const sessionInteractionsEventSchema = z.strictObject({
  sessionId: sessionIdSchema,
  logEpoch: z.string(),
  revision: z.number(),
  mode: z.string(),
  interactions: z.array(pendingInteractionSchema),
});
export type SessionInteractionsEvent = z.infer<typeof sessionInteractionsEventSchema>;

/** `answer` shares the exact definition of v4 `resolveInteraction` and is forwarded verbatim to CLI. */
export const sessionResolveInteractionInputSchema = z.strictObject({
  sessionId: sessionIdSchema,
  interactionId: z.string().min(1).max(200),
  answer: commandPayloadSchemas.resolveInteraction.shape.answer,
  requestId: requestIdSchema,
});
export type SessionResolveInteractionInput = z.infer<typeof sessionResolveInteractionInputSchema>;

/**
 * `accepted`: command was handed to CLI. Host or another client may have answered first (CLI accepts late answers idempotently),
 * so `accepted` does not guarantee this answer took effect; treat the interaction disappearing from the subscription as authoritative.
 * `stale`: interaction was already absent from the current snapshot before sending (answered, cancelled, or session ended); no command sent.
 */
export const sessionResolveInteractionResultSchema = z.strictObject({
  status: z.enum(["accepted", "stale"]),
});
export type SessionResolveInteractionResult = z.infer<typeof sessionResolveInteractionResultSchema>;

export const sessionSetPermissionModeInputSchema = z.strictObject({
  sessionId: sessionIdSchema,
  mode: extensionPermissionModeSchema,
  requestId: requestIdSchema,
});
export type SessionSetPermissionModeInput = z.infer<typeof sessionSetPermissionModeInputSchema>;

/** `unchanged`: current mode already matches target; no command sent. New mode arrives via `onDidChangeInteractions`. */
export const sessionSetPermissionModeResultSchema = z.strictObject({
  status: z.enum(["accepted", "unchanged"]),
});
export type SessionSetPermissionModeResult = z.infer<typeof sessionSetPermissionModeResultSchema>;
