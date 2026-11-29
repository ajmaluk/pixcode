import { CoreErrorType, createCoreError, isCoreError } from "@pixcode/contracts";
import {
  projectExecutionErrorPayload,
  selectExecutionErrorMessage,
} from "../../errors/error-payload.js";
import { isBashOutputProviderError } from "../handlers/bash-model-content.js";
import { truncateMiddleForModel } from "../result-persistence-format.js";
import type { ExecutableToolCall, ToolExecutionResult, ToolHandlerFailure } from "../types.js";
import { isRecord } from "./utils.js";
import { getInitialInputValidationModelContent } from "./validation.js";

export function createErrorResult(
  toolCall: ExecutableToolCall,
  error: Error,
  durationMs?: number,
  options?: {
    /** The description added by the tool to the model is appended to the original text visible in the model; `error.message` is not changed. */
    modelNote?: string;
    preserveReasonFormatting?: boolean;
  },
): ToolExecutionResult {
  const handlerFailure =
    isCoreError(error) && isToolHandlerFailure(error.context?.toolHandlerFailure)
      ? error.context.toolHandlerFailure
      : undefined;
  // subagent/turn/model Error often takes the truth provider The reason includes cause in the chain;
  // The tool result is the common source of parent model and UI hover, and must be uniformly projected into a readable summary here.
  const projectedError = projectExecutionErrorPayload(error);
  const reasonSource =
    isCoreError(error) &&
    (error.context?.reasonSource === "plan_approval_feedback" ||
      error.context?.reasonSource === "workflow_refine_feedback")
      ? error.context.reasonSource
      : undefined;
  const preservesReason = reasonSource !== undefined || options?.preserveReasonFormatting === true;
  // User feedback for ExitPlanMode / workflow Refine will be temporarily stored in PermissionDenied.message.
  // Subsequently, it must be converted to steer input as it is; this cannot be truncated by the display summary, otherwise the input_too_large will not be triggered by the overly long feedback.
  // The free text feedback (preserveReasonFormatting) that comes with ordinary rejections is preserved as is.
  const message = preservesReason ? error.message : projectedError.message;
  // Root cause: The general error layer is spliced ​​according to the tool name and the provider copy will be reversely dependent on the specific tool.
  // The handler only returns its own code/message; here the envelope is assembled uniformly and the bare message is reserved for the UI and logs.
  // Other errors give the model the original text of the same frame: line breaks are retained, and the middle is cut off only if it exceeds 10,000 characters; it is not saved when it is the same as the abstract.
  // Reason for fix: When a model received a UI summary, whitespace was collapsed, 500 characters truncated, and multiple lines of incorrect details were lost.
  const errorText = preservesReason
    ? undefined
    : truncateMiddleForModel(selectExecutionErrorMessage(error));
  const errorModelContent =
    getInitialInputValidationModelContent(error) ??
    (handlerFailure ? `<tool_use_error>${handlerFailure.message}</tool_use_error>` : undefined) ??
    (errorText !== undefined && errorText !== message ? errorText : undefined);
  // The tool's supplementary instructions follow after the original text visible to the model: when there is no separate original text for the model, the model sees the message.
  const modelContent = options?.modelNote
    ? `${errorModelContent ?? message}\n\n${options.modelNote}`
    : errorModelContent;
  return {
    toolCallId: toolCall.id,
    toolName: toolCall.name,
    success: false,
    output: null,
    error: {
      type: isCoreError(error) ? error.type : error.name,
      message,
      ...(handlerFailure
        ? { code: String(handlerFailure.errorCode) }
        : projectedError.code
          ? { code: projectedError.code }
          : {}),
      ...(projectedError.detail ? { detail: projectedError.detail } : {}),
      ...(reasonSource ? { reasonSource } : {}),
      stack: error.stack,
    },
    ...(modelContent === undefined ? {} : { modelContent }),
    durationMs: durationMs ?? 0,
    startedAt: new Date(),
    completedAt: new Date(),
  };
}

/**
 * Spec 0.15: Add tool-provided reconciliation instructions for timeout and mid-execution cancellation errors.
 *
 * Only these two errors are recognized: only they will interrupt the handler after the request may have been accepted. The error thrown by the handler itself occurs when it
 * Positions that can return structured results are not listed here. Generate a new error of the same type and copy the fields of the original error without modifying the original object (handler
 * The thrown error may be shared), and there is no longer a cause - that will cause two pieces of duplicate text to appear in the error details.
 */
export function annotateUnsettledCall(
  error: Error,
  entry: { describeUnsettledCall?: (input: unknown, toolCallId: string) => string | undefined },
  input: unknown,
  toolCallId: string,
): Error {
  if (!isCoreError(error)) return error;
  if (error.type !== CoreErrorType.ToolTimeout && error.type !== CoreErrorType.ToolCancelled) {
    return error;
  }
  const note = entry.describeUnsettledCall?.(input, toolCallId);
  if (!note) return error;
  const annotated = createCoreError(error.type, `${error.message} ${note}`, {
    ...(error.cause instanceof Error ? { cause: error.cause } : {}),
    ...(error.context ? { context: error.context } : {}),
    recoverable: error.recoverable,
    retryable: error.retryable,
  });
  annotated.stack = error.stack;
  return annotated;
}

export function createToolHandlerFailureError(
  toolCall: ExecutableToolCall,
  failure: ToolHandlerFailure,
): Error {
  return createCoreError(CoreErrorType.ToolExecutionFailed, failure.message, {
    context: {
      code: failure.errorCode,
      toolHandlerFailure: failure,
      toolCallId: toolCall.id,
      toolName: toolCall.name,
    },
    recoverable: true,
  });
}

export function isToolHandlerFailure(value: unknown): value is ToolHandlerFailure {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const candidate = value as Partial<ToolHandlerFailure>;
  return (
    candidate.result === false &&
    typeof candidate.errorCode === "number" &&
    Number.isFinite(candidate.errorCode) &&
    typeof candidate.message === "string"
  );
}

export function isToolHandlerFailureError(error: unknown): boolean {
  return isCoreError(error) && isToolHandlerFailure(error.context?.toolHandlerFailure);
}

/**
 * Is the output returned normally by the handler an error result? tool_result's is_error and PostToolUse/PostToolUseFailure
 * This judgment is used for all choices (hooks.md "Definition of Failure").
 * Reason for repair: It turns out that only is_error uses this set of rules. Hook selects the event by "Whether to throw an error"; Bash non-zero exit, MCP isError
 * No error is thrown, the model receives is_error: true, but the Hook runs PostToolUse.
 */
export function isToolOutputError(toolName: string, output: unknown): boolean {
  if (!isRecord(output)) return false;

  const explicitIsError = output.isError ?? output.is_error;
  if (typeof explicitIsError === "boolean") return explicitIsError;

  // Bash determines based on command semantics: exiting 1 for grep, rg, etc. means there is no match and is not an error; timeout and cancellation are considered errors.
  if (toolName === "Bash" && typeof output.interrupted === "boolean") {
    return isBashOutputProviderError(output) || output.interrupted;
  }

  return false;
}

export function createPermissionErrorResult(
  toolCall: ExecutableToolCall,
  reason: string | undefined,
  context: Record<string, unknown>,
  options?: {
    preserveReasonFormatting?: boolean;
  },
): ToolExecutionResult {
  return createErrorResult(
    toolCall,
    createCoreError(
      CoreErrorType.PermissionDenied,
      reason ?? `Permission denied for ${toolCall.name}`,
      {
        context: {
          ...context,
          toolName: toolCall.name,
        },
        recoverable: true,
      },
    ),
    undefined,
    options,
  );
}
