import { z } from "zod";
import { dropTrailingHighSurrogate } from "../interfaces/shared.js";
import { toToolJsonSchema } from "./json-schema.js";

export const SEND_MESSAGE_TOOL_NAME = "SendMessage";
export const SEND_MESSAGE_MAX_CONTENT_CHARS = 20_000;
const SEND_MESSAGE_MAX_SUMMARY_CHARS = 200;
const SEND_MESSAGE_SUMMARY_ELLIPSIS = "…";

const SEND_MESSAGE_SUMMARY_DESCRIPTION = `A 5-10 word summary shown as a one-line preview in the UI. Defaults to the first line of a plain-text message; longer summaries are truncated to ${SEND_MESSAGE_MAX_SUMMARY_CHARS} characters rather than rejected.`;

// summary is optional; the provider schema declares an upper limit, and excessive lengths are truncated instead of rejected at runtime.
export const SendMessageInputSchema = z
  .object({
    to: z
      .string()
      .min(1)
      .max(200)
      .describe("Recipient: local agent ID returned by Agent (format agent_<uuid>)."),
    summary: z
      .string()
      .max(SEND_MESSAGE_MAX_SUMMARY_CHARS)
      .optional()
      .describe(SEND_MESSAGE_SUMMARY_DESCRIPTION),
    message: z
      .string()
      .min(1)
      .max(SEND_MESSAGE_MAX_CONTENT_CHARS)
      .describe("Plain text message content"),
  })
  .strict();

export type SendMessageInput = z.infer<typeof SendMessageInputSchema>;

export const SendMessageInputJsonSchema = toToolJsonSchema(SendMessageInputSchema);

export const SendMessageRuntimeInputSchema = SendMessageInputSchema.extend({
  // Only blank messages are rejected by SendMessage validateInput (07-subagent.md), not written as refine——
  // If the runtime schema fails, InputValidationError will be returned first, and the fixed text will become JSON.
  summary: z
    .string()
    .optional()
    .transform((summary) =>
      // Leave one digit for the ellipsis when it is too long; reason for repair: Direct slicing will cut off proxy pairs such as emoji, leaving isolated high-order proxy.
      summary !== undefined && summary.length > SEND_MESSAGE_MAX_SUMMARY_CHARS
        ? `${dropTrailingHighSurrogate(summary.slice(0, SEND_MESSAGE_MAX_SUMMARY_CHARS - 1))}${SEND_MESSAGE_SUMMARY_ELLIPSIS}`
        : summary,
    ),
});

export const SendMessageOutputSchema = z
  .object({
    status: z.enum(["success", "failed"]),
    messageId: z.string(),
    agentId: z.string().optional(),
    delivery: z.enum(["queued", "steered", "resumed_background"]).optional(),
    error: z.string().optional(),
    message: z.string().optional(),
    outputFile: z.string().optional(),
    taskId: z.string().optional(),
  })
  .strict();

export type SendMessageOutput = z.infer<typeof SendMessageOutputSchema>;

export const SendMessageOutputJsonSchema = toToolJsonSchema(SendMessageOutputSchema);
