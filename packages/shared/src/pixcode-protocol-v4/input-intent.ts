import { genUiModelContextSchema } from "../gen-ui/contract.js";
import { conversationQuotesSchema } from "../conversationSelection.js";
import { botGroupInputSourceSchema } from "../bots.js";
// Self-contained input facts after CLI admission.
// Queue/guide/runtime/transcript can only carry the same intent, and fields are not allowed to be reconstructed at each layer.
import { z } from "zod";
import { timestampSchema } from "./core.js";
import { attachmentRefSchema } from "./attachment-ref.js";
import { highspeedMessageMetaSchema } from "../highspeed.js";
import { modelSelectionSchema } from "../model-selection.js";
import { submissionModeSchema } from "./submission.js";
import { sharedContextRefSchema } from "./shared-context-ref.js";

/**
 * Input structured sources: plug-ins, interactive views, sessions or extensions are brought when shipping, and the source is displayed on the card after being dropped.
 * The default is that the user inputs it himself; the session and extension sources are injected by the Host and cannot be inferred from the text. Models and tools cannot be set.
 * Contract: apps/pixcode-cli/docs/design/v2/conversation-input-source.md.
 */
const pluginUiInputSourceSchema = z
  .object({
    kind: z.literal("pluginUi"),
    pluginId: z.string().min(1),
    toolCallId: z.string().min(1),
  })
  .strict();
/**
 * Extensions are delivered via ctx.sessions.* (docs/plugins/extension-host.md §17.8). Injected only by Window Host's extension gateway;
 * The old CLI does not recognize it (sendText is rejected entirely, createSession.firstInput is silently stripped), so the Host must confirm before sending.
 * runtime/capabilities.extensionInputSource. The pluginId is self-reported by the extension process and is only used for display and attribution.
 */
const extensionInputSourceSchema = z
  .object({
    kind: z.literal("extension"),
    pluginId: z.string().min(1),
  })
  .strict();
export const conversationInputSourceSchema = z.discriminatedUnion("kind", [
  pluginUiInputSourceSchema,
  z
    .object({
      kind: z.literal("session"),
      sessionId: z.string().min(1),
      /**
       * Read-only fields, only serve data that has been persisted before changes (specification 0.13). New data is no longer written to it.
       *
       * It used to be a snapshot of the initiator's title at the moment it was sent, and the session title was divided into three files (default/generated/custom):
       * Cross-session sending mostly occurs during the first round of the initiator, which is still in the default file - the "title" is the first prompt word
       * original. The generated title is then settled, but the snapshot is not written back, so the bubble always displays a whole paragraph of prompt words. The identity is sessionId,
       * The title is a derived display field that changes and should not be included in the persistent load.
       */
      title: z.string().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("genUi"),
      path: z.string().min(1).max(4096),
      title: z.string().max(250).optional(),
    })
    .strict(),
  extensionInputSourceSchema,
]);
export type ConversationInputSource = z.infer<typeof conversationInputSourceSchema>;

export const conversationInputDeliverySchema = z
  .object({
    requested: z.enum(["auto", "startNow", "queue", "guide"]),
    admitted: z.enum(["startNow", "queue", "guide"]),
    fallbackReasonCode: z.string().optional(),
  })
  .strict();

export const conversationInputOrderSchema = z
  .object({
    admissionSeq: z.number().int().nonnegative(),
    queuePosition: z.number().int().nonnegative().optional(),
  })
  .strict();

export const conversationInputSteerSchema = z
  .object({
    state: z.enum(["notRequested", "submitting", "steering", "guided", "fellBack"]),
    reasonCode: z.string().optional(),
  })
  .strict();

export const conversationInputDispatchSchema = z
  .object({
    state: z.enum(["admitted", "queued", "reserved", "promoting", "drained"]),
    reservationId: z.string().optional(),
  })
  .strict();

export const conversationInputIntentSchema = z
  .object({
    inputOrigin: z.enum(["desktop", "mobile"]).optional(),
    botGroupSource: botGroupInputSourceSchema.optional(),
    conversationQuotes: conversationQuotesSchema.optional(),
    sourceCommandId: z.string().min(1),
    queueItemId: z.string().min(1),
    clientId: z.string().min(1),
    // Compact is a maintenance intent that can be queued; when consuming, it goes through compact lifecycle and is not projected as user row.
    kind: z.enum(["sendText", "sendGoalCommand", "compact"]),
    text: z.string(),
    attachments: z.array(attachmentRefSchema).default([]),
    // Optional only serves old snapshot hydration; new admission must fill in complete Submission.
    modelSelection: modelSelectionSchema.optional(),
    mode: submissionModeSchema.optional(),
    planEnabled: z.boolean().optional(),
    genUiContext: genUiModelContextSchema.optional(),
    sharedContextRefs: z.array(sharedContextRefSchema).max(1).optional(),
    delivery: conversationInputDeliverySchema,
    order: conversationInputOrderSchema,
    steer: conversationInputSteerSchema,
    dispatch: conversationInputDispatchSchema,
    admittedAt: timestampSchema,
    highspeed: highspeedMessageMetaSchema.optional(),
    provenance: z
      .object({
        sourceCommandId: z.string().min(1),
        queueItemId: z.string().min(1).optional(),
        clientId: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    source: conversationInputSourceSchema.optional(),
  })
  .strict();

export type ConversationInputIntent = z.infer<typeof conversationInputIntentSchema>;
