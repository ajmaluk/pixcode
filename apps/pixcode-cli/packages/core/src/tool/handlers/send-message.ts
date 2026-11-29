import {
  CoreErrorType,
  SEND_MESSAGE_TOOL_NAME,
  SendMessageInputJsonSchema,
  SendMessageOutputSchema,
  SendMessageRuntimeInputSchema,
  createCoreError,
  type SendMessageInput,
  type SendMessageOutput,
  type TraceContext,
} from "@pixcode/contracts";
import type { ToolEntry, ToolHandler, ToolInputValidationResult } from "../types.js";

const MAX_SEND_MESSAGE_MODEL_BYTES = 4096;
const SEND_MESSAGE_INVALID_INPUT_ERROR_CODE = 9;

const SEND_MESSAGE_PROVIDER_DESCRIPTION = [
  "# SendMessage",
  "",
  "Send a message to another agent.",
  "",
  "```json",
  '{"to": "agent_<uuid>", "summary": "assign task 1", "message": "start on task #1"}',
  "```",
  "",
  "Your plain text output is NOT visible to other agents — to communicate, you MUST call this tool. Messages from agents are delivered automatically; you don't check an inbox. Refer to local agents by the `agentId` returned in the Agent spawn result. To resume a completed agent, use its `agentId`; it resumes in the background and you'll be notified when it finishes.",
].join("\n");

const SEND_MESSAGE_TOOL_OUTPUT_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  properties: {
    success: { type: "boolean" },
    message: { type: "string" },
  },
  required: ["success", "message"],
  additionalProperties: false,
};

const sendMessageHandler: ToolHandler = async (input, context) => {
  const parsed = SendMessageRuntimeInputSchema.parse(input) as SendMessageInput;
  // The input after hook rewriting no longer goes through validateInput, and messages with only blank spaces are also rejected here.
  const invalid = validateSendMessageInput(parsed);
  if (!invalid.result) return invalid;

  if (!context.subagentPort?.sendMessage) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "Subagent port is not configured for SendMessage",
      {
        context: {
          toolCallId: context.toolCallId,
          toolName: SEND_MESSAGE_TOOL_NAME,
        },
        recoverable: false,
      },
    );
  }

  return context.subagentPort.sendMessage(
    {
      sessionId: context.sessionId,
      turnId: context.turnId,
      parentToolCallId: context.toolCallId,
      to: parsed.to,
      summary: parsed.summary,
      message: parsed.message,
      workingDirectory: context.workingDirectory,
      workspaceRoot: context.workspaceRoot,
      trace: resolveToolTraceContext(context),
    },
    {
      signal: context.abortSignal,
      model: context.model,
      modelOverride: context.subagentModelOverride,
    },
  ) satisfies Promise<SendMessageOutput>;
};

export const sendMessageToolEntry: ToolEntry = {
  capability: "Send a short message to a local agent",
  metadata: {
    shouldDefer: true,
    name: SEND_MESSAGE_TOOL_NAME,
    searchHint: "send messages to agent teammates",
    description: SEND_MESSAGE_PROVIDER_DESCRIPTION,
    // Reason for repair (ZCT-2119028473032097792): It was declared as non-read-only, the Plan gate directly rejected it, and the parent session was under Plan
    // Unable to wake up subagent reissue report that has ended; Agent is already read-only. The subagent's tools are determined by the subsession's own permission mode.
    // The same rules are used when restoring and re-opening, and are recalculated based on the current state of the parent session, so the read-only declaration is consistent with the Agent here.
    readOnly: true,
    destructive: false,
    concurrentSafe: true,
    timeoutMs: 10000,
    maxOutputBytes: MAX_SEND_MESSAGE_MODEL_BYTES,
    sideEffectScope: "session",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: sendMessageHandler,
  validateInput: validateSendMessageInput,
  formatModelContent: formatSendMessageModelContent,
  inputSchema: SendMessageInputJsonSchema,
  outputSchema: SEND_MESSAGE_TOOL_OUTPUT_SCHEMA,
  runtimeInputSchema: SendMessageRuntimeInputSchema,
  runtimeOutputSchema: SendMessageOutputSchema,
  permission: {
    permission: "agent.message.send",
    reason: "SendMessage writes a message to a local agent queue",
    riskLevel: "low",
    sideEffectScope: "session",
    needsApproval: false,
    patternSources: ["toolName", "input"],
    alwaysAllowPatternSources: ["toolName"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: MAX_SEND_MESSAGE_MODEL_BYTES,
    maxModelBytes: MAX_SEND_MESSAGE_MODEL_BYTES,
    strategy: "truncate",
    preview: {
      maxBytes: MAX_SEND_MESSAGE_MODEL_BYTES,
      direction: "head",
    },
  },
  timeout: {
    defaultMs: 10000,
    maxMs: 10000,
    allowCallOverride: false,
  },
  cancellation: {
    supported: true,
    cleanup: "none",
    userVisibleMessage: "SendMessage was cancelled before delivery status returned",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "summary",
    recordOutput: "summary",
  },
};

/**
 * Reason for repair: Only blank messages can pass provider JSON Schema (minLength 1). If the child only receives the message, it will be rejected.
 * The waiting queue reported queued and could never be delivered; it turns out that the rejection of the runtime schema does not take effect until the handler - the Hook and permissions have all been run.
 * The model receives the raw ZodError JSON. Here, the error is returned by tool input before Hook. The check is not written into the runtime schema:
 * If the runtime schema fails, InputValidationError (docs/model-tool-call-validation.md) will be returned first, and the fixed text will become JSON.
 */
function validateSendMessageInput(input: unknown): ToolInputValidationResult {
  const message = (input as { message?: unknown } | null)?.message;
  if (typeof message !== "string" || message.trim().length > 0) return { result: true };
  return {
    result: false,
    errorCode: SEND_MESSAGE_INVALID_INPUT_ERROR_CODE,
    message: "message must not be empty",
  };
}

function formatSendMessageModelContent(output: unknown): string {
  const result = SendMessageOutputSchema.parse(output);
  if (result.message) return result.message;
  if (result.status === "success") {
    if (result.delivery) {
      return `Message ${result.messageId} was ${result.delivery} for local agent ${result.agentId ?? result.taskId ?? "unknown"}.`;
    }
    return `Message ${result.messageId} was queued for local agent ${result.agentId ?? result.taskId ?? "unknown"}.`;
  }
  return `Message ${result.messageId} failed to send to local agent ${result.agentId ?? result.taskId ?? "unknown"}: ${result.error ?? "unknown error"}.`;
}

function resolveToolTraceContext(context: Parameters<ToolHandler>[1]): TraceContext {
  return (
    context.traceContext ?? {
      traceId: context.traceId,
      spanId: context.spanId,
      parentSpanId: context.parentSpanId,
      sessionId: context.sessionId,
      turnId: context.turnId,
    }
  );
}
