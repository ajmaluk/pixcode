/**
 * Fake provider server wire frame (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Verification"): Anthropic
 * Messages and OpenAI chat completions are two sets of success frames/in-stream error frames/business error bodies. The fault layer is format independent,
 * There are only two sets here; for writing method, please refer to `sseFrame` of adapters/tests/model-execution.test.ts (family rules do not refer to cross-package
 * test tree, so rewrite it).
 */

import { SUBMIT_RESULT_TOOL_NAME } from "@pixcode/contracts";

export type WireFormat = "anthropic-messages" | "openai-chat-completions";

export interface CannedModelOptions {
  /** K: The number of idle rounds for each subagent, default 3. */
  turns?: number;
  /** The payload of submit_result, default `{ note: "done" }`. */
  submitPayload?: unknown;
  /** The text in the "visible output" frame, defaults to "Working.". */
  visibleText?: string;
}

const DEFAULT_CANNED_TURNS = 3;
const DEFAULT_SUBMIT_PAYLOAD: { note: string } = { note: "done" };
const CANNED_GLOB_INPUT: { pattern: string } = { pattern: "**/*.md" };
export const DEFAULT_VISIBLE_TEXT = "Working.";
const MODEL_NAME = "alpha";
const USAGE_IN = 12;
const USAGE_OUT = 8;

export const SSE_HEADERS = {
  "cache-control": "no-cache",
  "content-type": "text/event-stream; charset=utf-8",
} as const;

interface CannedTurn {
  toolName: string;
  toolInput: unknown;
  toolCallId: string;
}

/** Canned model: Dialogue progress → Which tool should be called this round. Pure function. */
export function cannedTurn(toolResultCount: number, options: CannedModelOptions): CannedTurn {
  const turns = options.turns ?? DEFAULT_CANNED_TURNS;
  if (toolResultCount < turns) {
    return {
      toolName: "Glob",
      toolInput: CANNED_GLOB_INPUT,
      toolCallId: `call-glob-${toolResultCount + 1}`,
    };
  }
  return {
    toolName: SUBMIT_RESULT_TOOL_NAME,
    toolInput: { result: options.submitPayload ?? DEFAULT_SUBMIT_PAYLOAD },
    toolCallId: `call-submit-${toolResultCount + 1}`,
  };
}

function sseFrame(event: string | undefined, data: unknown): string {
  const payload = typeof data === "string" ? data : JSON.stringify(data);
  return event === undefined ? `data: ${payload}\n\n` : `event: ${event}\ndata: ${payload}\n\n`;
}

// ————————————————————————————————————————————————————————————————
// Anthropic Messages
// ————————————————————————————————————————————————————————————————

/** First frame of Anthropic stream (message_start): no visible output. */
function anthropicMessageStart(ordinal: number): string {
  return sseFrame("message_start", {
    type: "message_start",
    message: {
      id: `msg_${ordinal}`,
      type: "message",
      role: "assistant",
      model: MODEL_NAME,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: USAGE_IN, output_tokens: 0 },
    },
  });
}

/** Visible text block (three frames) of Anthropic stream. */
function anthropicVisibleText(index: number, text: string): string {
  return [
    sseFrame("content_block_start", {
      type: "content_block_start",
      index,
      content_block: { type: "text", text: "" },
    }),
    sseFrame("content_block_delta", {
      type: "content_block_delta",
      index,
      delta: { type: "text_delta", text },
    }),
    sseFrame("content_block_stop", { type: "content_block_stop", index }),
  ].join("");
}

/** Tool call block + finishing of Anthropic flow (input is split into two delta, more realistic). */
function anthropicToolUseFrames(index: number, turn: CannedTurn): string {
  const json = JSON.stringify(turn.toolInput);
  const half = Math.ceil(json.length / 2);
  return [
    sseFrame("content_block_start", {
      type: "content_block_start",
      index,
      content_block: { type: "tool_use", id: turn.toolCallId, name: turn.toolName, input: {} },
    }),
    sseFrame("content_block_delta", {
      type: "content_block_delta",
      index,
      delta: { type: "input_json_delta", partial_json: json.slice(0, half) },
    }),
    sseFrame("content_block_delta", {
      type: "content_block_delta",
      index,
      delta: { type: "input_json_delta", partial_json: json.slice(half) },
    }),
    sseFrame("content_block_stop", { type: "content_block_stop", index }),
    sseFrame("message_delta", {
      type: "message_delta",
      delta: { stop_reason: "tool_use", stop_sequence: null },
      usage: { output_tokens: USAGE_OUT },
    }),
    sseFrame("message_stop", { type: "message_stop" }),
  ].join("");
}

function anthropicNonStreamBody(ordinal: number, turn: CannedTurn): unknown {
  return {
    id: `msg_${ordinal}`,
    type: "message",
    role: "assistant",
    model: MODEL_NAME,
    content: [{ type: "tool_use", id: turn.toolCallId, name: turn.toolName, input: turn.toolInput }],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: USAGE_IN, output_tokens: USAGE_OUT },
  };
}

// ————————————————————————————————————————————————————————————————
// OpenAI chat completions
// ————————————————————————————————————————————————————————————————

function openaiChunk(
  ordinal: number,
  choice: Record<string, unknown> | undefined,
  extra?: Record<string, unknown>,
): string {
  return sseFrame(undefined, {
    id: `chatcmpl-${ordinal}`,
    object: "chat.completion.chunk",
    created: 1,
    model: MODEL_NAME,
    choices: choice === undefined ? [] : [{ index: 0, finish_reason: null, ...choice }],
    ...extra,
  });
}

/** The first frame of the OpenAI stream (with role only, without any visible content). */
function openaiRoleChunk(ordinal: number): string {
  return openaiChunk(ordinal, { delta: { role: "assistant", content: "" } });
}

function openaiVisibleChunk(ordinal: number, text: string): string {
  return openaiChunk(ordinal, { delta: { content: text } });
}

/** Tool call block + finish + usage + [DONE] for OpenAI flow. */
function openaiToolCallFrames(ordinal: number, turn: CannedTurn): string {
  const json = JSON.stringify(turn.toolInput);
  const half = Math.ceil(json.length / 2);
  return [
    openaiChunk(ordinal, {
      delta: {
        tool_calls: [
          {
            index: 0,
            id: turn.toolCallId,
            type: "function",
            function: { name: turn.toolName, arguments: json.slice(0, half) },
          },
        ],
      },
    }),
    openaiChunk(ordinal, {
      delta: { tool_calls: [{ index: 0, function: { arguments: json.slice(half) } }] },
    }),
    openaiChunk(ordinal, { delta: {}, finish_reason: "tool_calls" }),
    openaiChunk(ordinal, undefined, {
      usage: { prompt_tokens: USAGE_IN, completion_tokens: USAGE_OUT, total_tokens: USAGE_IN + USAGE_OUT },
    }),
    "data: [DONE]\n\n",
  ].join("");
}

function openaiNonStreamBody(ordinal: number, turn: CannedTurn): unknown {
  return {
    id: `chatcmpl-${ordinal}`,
    object: "chat.completion",
    created: 1,
    model: MODEL_NAME,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: turn.toolCallId,
              type: "function",
              function: { name: turn.toolName, arguments: JSON.stringify(turn.toolInput) },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: USAGE_IN, completion_tokens: USAGE_OUT, total_tokens: USAGE_IN + USAGE_OUT },
  };
}

// ————————————————————————————————————————————————————————————————
// Format-related error body
// ————————————————————————————————————————————————————————————————

/** The first frame common to both wires: there is a message_start / role frame but no visible output yet. */
export function firstFrame(route: WireFormat, ordinal: number): string {
  return route === "anthropic-messages" ? anthropicMessageStart(ordinal) : openaiRoleChunk(ordinal);
}

export function visibleFrame(route: WireFormat, ordinal: number, text: string): string {
  return route === "anthropic-messages" ? anthropicVisibleText(0, text) : openaiVisibleChunk(ordinal, text);
}

export function successStream(route: WireFormat, ordinal: number, turn: CannedTurn): string {
  return route === "anthropic-messages"
    ? anthropicMessageStart(ordinal) + anthropicToolUseFrames(0, turn)
    : openaiRoleChunk(ordinal) + openaiToolCallFrames(ordinal, turn);
}

export function successBody(route: WireFormat, ordinal: number, turn: CannedTurn): string {
  return JSON.stringify(
    route === "anthropic-messages" ? anthropicNonStreamBody(ordinal, turn) : openaiNonStreamBody(ordinal, turn),
  );
}

/**
 * In-stream error frames: Both wires put code in `error.code` - this is `readProviderBusinessFailureFromBody`
 * of the error.code branch (model-execution.ts), the SSE frame parser reuses the same function, so providerCode must fall into it.
 */
export function streamErrorFrame(route: WireFormat, code: string, message: string): string {
  if (route === "anthropic-messages") {
    return sseFrame("error", {
      type: "error",
      error: { type: "rate_limit_error", code, message },
    });
  }
  return sseFrame(undefined, { error: { code, message } });
}

/** Non-2xx business error body: `error-object` (the shape common to both endpoints of account provider) or `top-level` of Start Plan gateway. */
export function businessErrorBody(verdict: {
  status: number;
  code?: string;
  message?: string;
  bodyShape?: "error-object" | "top-level";
}): string {
  const message = verdict.message ?? `fake provider status ${verdict.status}`;
  if (verdict.bodyShape === "top-level") {
    return JSON.stringify({
      ...(verdict.code === undefined ? {} : { code: Number(verdict.code) }),
      msg: message,
    });
  }
  return JSON.stringify({
    error: {
      ...(verdict.code === undefined ? {} : { code: verdict.code }),
      message,
      type: "error",
    },
  });
}
