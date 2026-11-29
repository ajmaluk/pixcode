// ============================================================
// Unparsable tool JSON tag
// ============================================================
// When the tool input parameter sent by the model is not legal JSON, the adapter replaces it with `{}` with this mark, and the executor returns accordingly.
// "Unparsable JSON" error, tool not executed (docs/model-tool-call-validation.md "Malformed tool input JSON").
//
// Why a symbol key instead of a raw string or a field on ModelToolCall: tool_use's input goes into provider history vs.
// Persistence tool part, the string is not a legal tool_use input under some protocols, and will also become
// `{ value: <string> }`, inconsistent with real-time requests;symbol Can't enter key JSON, history, persistence,model-io, protocol events are all seen
// `{}`, the tag only follows the same input object to the executor in the process, without passing an extra field in each call mapping.

/** The original string prefix length (UTF-16 code unit) shown in the error text. */
export const UNPARSED_TOOL_INPUT_PREVIEW_LENGTH = 200;

const UNPARSED_TOOL_INPUT = Symbol.for("pixcode.unparsedToolInput");

export interface UnparsedToolInput {
  /** The first 200 code elements of the original string; remove the high-order surrogate at the end. */
  preview: string;
  /** The UTF-16 length of the original string. */
  length: number;
}

export function markUnparsedToolInput(raw: string): Record<string, never> {
  const marked: Record<PropertyKey, unknown> = {};
  marked[UNPARSED_TOOL_INPUT] = {
    preview: previewOf(raw),
    length: raw.length,
  } satisfies UnparsedToolInput;
  return marked as Record<string, never>;
}

export function readUnparsedToolInput(input: unknown): UnparsedToolInput | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  return (input as Record<PropertyKey, UnparsedToolInput | undefined>)[UNPARSED_TOOL_INPUT];
}

function previewOf(raw: string): string {
  const head = raw.slice(0, UNPARSED_TOOL_INPUT_PREVIEW_LENGTH);
  const last = head.charCodeAt(head.length - 1);
  // Do not cut off surrogate pairs: remove the high-ranking surrogate at the end.
  return last >= 0xd800 && last <= 0xdbff ? head.slice(0, -1) : head;
}
