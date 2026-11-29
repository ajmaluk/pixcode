import type { Logger, ModelStreamEvent } from "@pixcode/contracts";

const OPEN_TAG = "<tool_call>";
const CLOSE_TAG = "</tool_call>";
const TOOL_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/;
const ARG_PAIR_PATTERN = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/gu;

export interface ParsedXmlToolCall {
  name: string;
  input: Record<string, unknown>;
}

/**
 * Parse tool call XML output in the body stream of some open source/OpenAI-compatible models (e.g. Qwen/GLM's
 * `<tool_call>Write<arg_key>file_path</arg_key><arg_value>...</arg_value></tool_call>`
 * and the Hermes-style `<tool_call>{"name":...,"arguments":...}</tool_call>`).
 */
export function parseXmlToolCallBlock(block: string): ParsedXmlToolCall | undefined {
  if (!block.startsWith(OPEN_TAG) || !block.endsWith(CLOSE_TAG)) {
    return undefined;
  }
  const inner = block.slice(OPEN_TAG.length, -CLOSE_TAG.length).trim();
  if (!inner) return undefined;

  if (inner.startsWith("{")) {
    try {
      const parsed = JSON.parse(inner) as Record<string, unknown>;
      const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
      if (!TOOL_NAME_PATTERN.test(name)) return undefined;
      const rawArgs = parsed.arguments ?? parsed.input ?? {};
      if (typeof rawArgs === "string") {
        const decoded = JSON.parse(rawArgs) as unknown;
        if (decoded && typeof decoded === "object" && !Array.isArray(decoded)) {
          return { name, input: decoded as Record<string, unknown> };
        }
        return undefined;
      }
      if (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)) {
        return { name, input: rawArgs as Record<string, unknown> };
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  const firstTagIndex = inner.indexOf("<");
  const rawName = (firstTagIndex === -1 ? inner : inner.slice(0, firstTagIndex)).trim();
  if (!TOOL_NAME_PATTERN.test(rawName)) {
    return undefined;
  }
  if (firstTagIndex === -1) {
    return { name: rawName, input: {} };
  }

  const remainder = inner.slice(firstTagIndex);
  const input: Record<string, unknown> = {};
  let matchCount = 0;
  ARG_PAIR_PATTERN.lastIndex = 0;
  for (const match of remainder.matchAll(ARG_PAIR_PATTERN)) {
    const key = match[1]?.trim();
    const rawValue = match[2] ?? "";
    if (!key) return undefined;
    input[key] = rawValue;
    matchCount += 1;
  }
  if (matchCount === 0) {
    return undefined;
  }
  return { name: rawName, input };
}

/**
 * Clean up the unclosed `<tool_call>Name<arg_key>...<arg_value>` tag prefix left when the model is interrupted or truncated,
 * Avoid rendering raw XML controls directly into the dialog box.
 */
export function stripIncompleteXmlToolCallMarkup(text: string): string {
  if (!text.startsWith(OPEN_TAG)) return text;
  const openArgValueEnd = text.indexOf("</arg_value>");
  if (openArgValueEnd !== -1) {
    const tail = text.slice(openArgValueEnd + "</arg_value>".length);
    return tail.replace(/^<arg_key>[\s\S]*?<\/arg_key>\s*(?:<arg_value>)?/u, "").trimStart();
  }
  const argValueStart = text.indexOf("<arg_value>");
  if (argValueStart !== -1) {
    return text.slice(argValueStart + "<arg_value>".length).trimStart();
  }
  return "";
}

function pendingTagPrefixLength(text: string): number {
  const maxCheck = Math.min(OPEN_TAG.length - 1, text.length);
  for (let len = maxCheck; len >= 1; len -= 1) {
    if (OPEN_TAG.startsWith(text.slice(-len))) {
      return len;
    }
  }
  return 0;
}

/**
 * XML `<tool_call>` covert parser in OpenAI-compatible text stream:
 * Ordinary text is transparently transmitted with zero buffering and is only temporarily saved to `</tool_call>` when `<tool_call>` is hit.
 * After successful parsing, it is converted into standard `tool_input_*` + `tool_call` events and handed over to core for execution.
 */
export class XmlToolCallFallbackFilter {
  private readonly logger?: Logger;
  private activeTextId: string | undefined;
  private buffer = "";
  private insideTag = false;
  private insideCodeFence = false;
  private extractedCount = 0;
  private sequence = 0;

  constructor(options: { logger?: Logger } = {}) {
    this.logger = options.logger;
  }

  get extractedToolCallCount(): number {
    return this.extractedCount;
  }

  handle(event: ModelStreamEvent): ModelStreamEvent[] {
    switch (event.type) {
      case "text_start":
        this.activeTextId = event.id ?? this.activeTextId;
        return [event];
      case "text_delta":
        this.activeTextId = event.id ?? this.activeTextId;
        return this.processText(event.id, event.text);
      case "text_end": {
        const flushed = this.flushRemainingText(event.id ?? this.activeTextId);
        return [...flushed, event];
      }
      case "finish": {
        const flushed = this.flushRemainingText(this.activeTextId);
        const patchedFinish: ModelStreamEvent =
          this.extractedCount > 0 && event.finishReason === "stop"
            ? { ...event, finishReason: "tool-calls" }
            : event;
        return [...flushed, patchedFinish];
      }
      default:
        return [event];
    }
  }

  private processText(id: string | undefined, chunk: string): ModelStreamEvent[] {
    if (!chunk) return [];
    this.buffer += chunk;
    const output: ModelStreamEvent[] = [];

    while (this.buffer.length > 0) {
      if (!this.insideTag) {
        const openIndex = this.buffer.indexOf(OPEN_TAG);
        if (openIndex === -1) {
          const keepLen = pendingTagPrefixLength(this.buffer);
          const emitText = this.buffer.slice(0, this.buffer.length - keepLen);
          this.buffer = keepLen > 0 ? this.buffer.slice(-keepLen) : "";
          if (emitText) {
            this.trackCodeFences(emitText);
            output.push({ type: "text_delta", id, text: emitText });
          }
          break;
        }
        const beforeTag = this.buffer.slice(0, openIndex);
        if (beforeTag) {
          this.trackCodeFences(beforeTag);
          output.push({ type: "text_delta", id, text: beforeTag });
        }
        this.buffer = this.buffer.slice(openIndex);
        if (this.insideCodeFence) {
          // `<tool_call>` in the code block example is output as ordinary text and will not be mistaken for a real call.
          this.buffer = this.buffer.slice(OPEN_TAG.length);
          this.trackCodeFences(OPEN_TAG);
          output.push({ type: "text_delta", id, text: OPEN_TAG });
          continue;
        }
        this.insideTag = true;
      }

      const closeIndex = this.buffer.indexOf(CLOSE_TAG, OPEN_TAG.length);
      if (closeIndex === -1) {
        break;
      }
      const rawBlock = this.buffer.slice(0, closeIndex + CLOSE_TAG.length);
      this.buffer = this.buffer.slice(closeIndex + CLOSE_TAG.length);
      this.insideTag = false;

      const parsed = parseXmlToolCallBlock(rawBlock);
      if (parsed) {
        this.sequence += 1;
        this.extractedCount += 1;
        const toolCallId = `call_xml_${this.sequence}`;
        this.logger?.warn("Recovered XML <tool_call> from openai-compatible text stream", {
          event: "model.stream.xml_tool_call_recovered",
          toolName: parsed.name,
          toolCallId,
        });
        output.push(
          { type: "tool_input_start", id: toolCallId, toolName: parsed.name },
          { type: "tool_input_delta", id: toolCallId, delta: JSON.stringify(parsed.input) },
          { type: "tool_input_end", id: toolCallId },
          {
            type: "tool_call",
            toolCall: {
              id: toolCallId,
              name: parsed.name,
              input: parsed.input,
            },
          },
        );
      } else {
        output.push({ type: "text_delta", id, text: rawBlock });
      }
    }

    return output;
  }

  private flushRemainingText(id: string | undefined): ModelStreamEvent[] {
    if (!this.buffer) return [];
    const remaining = this.insideTag
      ? stripIncompleteXmlToolCallMarkup(this.buffer)
      : this.buffer;
    this.buffer = "";
    this.insideTag = false;
    return remaining ? [{ type: "text_delta", id, text: remaining }] : [];
  }

  private trackCodeFences(text: string): void {
    let index = text.indexOf("```");
    while (index !== -1) {
      this.insideCodeFence = !this.insideCodeFence;
      index = text.indexOf("```", index + 3);
    }
  }
}
