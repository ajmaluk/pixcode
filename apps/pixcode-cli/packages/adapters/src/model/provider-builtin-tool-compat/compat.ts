// Provider's built-in tools (GLM's analyze_image / webReader, etc.) are compatible with the Anthropic line protocol.
//
// After the server executes the built-in tool, it synthesizes the results of multiple rounds into an assistant message and sends it:
//   text(「**🌐 …」markdown) → server_tool_use(Unknown) → text(「**Output:** …」markdown) → bare tool_result → next round
// AI SDK only recognizes the fixed list of server_tool_use and does not accept naked tool_result. Both will be discarded.
// Only markdown is left to enter the text and the next request, the model will pretend to call the tool according to the text.
// Here they are rewritten into mcp_tool_use / mcp_tool_result (provider execution, dynamic) natively supported by the AI ​​SDK.
// And remove the markdown rendering that is repeated with structured blocks; the bare tool_result without matching is still handed over to the upper layer for discarding.
//
// The new format on the server side directly delivers the SDK native block, and the result summary is moved after the result:
//   text(「**🌐 …」) → mcp_tool_use → mcp_tool_result → text(「**Output:** …」) → next round
// The native blocks are transparently transmitted as they are, with only two sections of markdown rendering removed. The first two formats will appear after full switching.
// The server does not necessarily abide by the protocol: when the server_name is missing in the native call, it is added, and the mcp_tool_result that is not paired with the call is discarded.
// Both will cause the AI ​​SDK to fail in its entirety (see docs/design/v2/model/anthropic-stream-compat.md).

/**
 * Server_name used when old format overrides and fills in upstream missing. AI SDK schema requires it to be a string;
 * Downstream does not depend on its value (cards use constants in core's provider-tool-rounds/cards.ts).
 */
export const PROVIDER_BUILTIN_TOOL_SERVER_NAME = "pixcode-provider-builtin";

// @ai-sdk/anthropic 3.0.81 The server_tool_use name that can be parsed by itself remains unchanged.
const SDK_KNOWN_SERVER_TOOL_NAMES = new Set([
  "web_fetch",
  "web_search",
  "code_execution",
  "text_editor_code_execution",
  "bash_code_execution",
  "tool_search_tool_regex",
  "tool_search_tool_bm25",
  "advisor",
]);

// The prefix of the server-side rendering copy, taken according to the buffering role. Do not write the manufacturer's name.
// The call header starts with "**🌐"; the old format result starts with a bold label; the new format result summary starts with "**Output:**",
// After the entire block is collected, the summary tag of the pairing call must be used to confirm the identity (isRenderedSummary).
const RENDERING_PREFIX = { call: "**🌐", result: "**", summary: "**Output:**" } as const;

export function isProviderBuiltinServerToolUse(
  block: Record<string, unknown> | undefined,
): boolean {
  return (
    block?.type === "server_tool_use" &&
    typeof block.id === "string" &&
    typeof block.name === "string" &&
    !SDK_KNOWN_SERVER_TOOL_NAMES.has(block.name)
  );
}

function isUpstreamMcpToolUse(block: Record<string, unknown> | undefined): boolean {
  return block?.type === "mcp_tool_use" && typeof block.id === "string";
}

/**
 * The upstream new format call block only supplements the server_name required by the AI ​​SDK schema, and sometimes returns the same object as it is.
 * Reason for repair: This field was missed online on 2026-11-05. The SDK verification failed and the entire round of errors was reported. After the image was left in the history, every round failed.
 */
function withServerName(block: Record<string, unknown>): Record<string, unknown> {
  return typeof block.server_name === "string"
    ? block
    : { ...block, server_name: PROVIDER_BUILTIN_TOOL_SERVER_NAME };
}

/**
 * The identity of the new format result summary: "**Output:**" followed by "**<toolname>_result_summary:**" of the paired call,
 * For example "**Output:**\n**analyze_image_result_summary:** ...".
 * Reason for fix (review CR-01): There are no structural blocks to confirm after the abstract, and the text of the next round of the model will also appear immediately after the results;
 * When only looking at the prefix, model answers starting with **Output:** will be deleted entirely. The old format is confirmed by the subsequent matching tool_result.
 * The new format can only rely on the tool name tags that come with the abstract; if the tags do not match, they will only be missed, not accidentally deleted.
 */
function isRenderedSummary(text: string, toolName: string): boolean {
  const trimmed = text.trimStart();
  return (
    trimmed.startsWith(RENDERING_PREFIX.summary) &&
    trimmed
      .slice(RENDERING_PREFIX.summary.length)
      .trimStart()
      .startsWith(`**${toolName}_result_summary:**`)
  );
}

export function toMcpToolUseBlock(block: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "mcp_tool_use",
    id: block.id,
    name: block.name,
    input: block.input ?? {},
    server_name: PROVIDER_BUILTIN_TOOL_SERVER_NAME,
  };
}

export function toMcpToolResultBlock(block: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "mcp_tool_result",
    tool_use_id: block.tool_use_id,
    is_error: block.is_error === true,
    content: toMcpResultContent(block.content),
  };
}

function toMcpResultContent(content: unknown): Array<{ type: "text"; text: string }> {
  if (typeof content === "string") return [{ type: "text", text: content }];
  if (Array.isArray(content)) {
    return content.map((item) => {
      const record = asRecord(item);
      if (record?.type === "text" && typeof record.text === "string") {
        return { type: "text", text: record.text };
      }
      return { type: "text", text: typeof item === "string" ? item : JSON.stringify(item) };
    });
  }
  return [{ type: "text", text: content === undefined ? "" : JSON.stringify(content) }];
}

// ─── Streaming response ───────────────────────────────────────────────────────────

export interface SseFrame {
  frame: string;
  separator: string;
}

interface HeldTextBlock {
  index: number;
  frames: SseFrame[];
  text: string;
  /**
   * call: may be a copy of the call header; result: the first text block immediately following the server call, may be a copy of the result;
   * summary: The first text block immediately following the paired mcp_tool_result, possibly a copy of the result summary in the new format.
   */
  role: keyof typeof RENDERING_PREFIX;
  /** result is the server call corresponding to the role; only when it is followed by the matching result of this call, it is confirmed to be a copy. */
  resultForCallId?: string;
  /** summary: The name of the pairing call tool corresponding to the role; the summary tag must be of this tool to confirm it is a copy. */
  summaryForToolName?: string;
  /** The prefix has been matched and the entire block has been collected. Call/result will be confirmed according to the structure when the next block starts (confirm when summary is collected). */
  complete: boolean;
}

/**
 * Rewrite frame by frame; maintain state by message. Returns the frames that need to be handed over to the downstream (may be empty, or may be reissued with multiple frames).
 * Only the frames that have been parsed out as JSON are processed and the rest are returned unchanged.
 */
export class ProviderBuiltinToolStreamRewriter {
  /**
   * The id → tool name called by the server in this message is waiting for the pairing result. The calls rewritten from the old format share a set with the upstream native calls.
   * Server-side semi-migration and mixing of the two formats can also be used. The tool name is used to confirm the result summary of the new format; it is undefined when the name is not given by the upstream.
   */
  private readonly pendingResultIds = new Map<string, string | undefined>();
  /** The index of mcp_tool_result without paired call: start, delta, stop are discarded together. */
  private readonly suppressedIndexes = new Set<number>();
  private held: HeldTextBlock | undefined;
  /** The last starting block is its id when called by the server; only the text that follows it may be a copy of the result. */
  private afterServerToolUseId: string | undefined;
  /** The last starting block is the tool name for which mcp_tool_result was paired; only the text immediately following it may be a copy of the result summary. */
  private afterMcpToolResultName: string | undefined;

  push(input: SseFrame, parsed: Record<string, unknown> | undefined): SseFrame[] {
    // Non-JSON frames (comments, keepalives) and pings do not affect block boundaries and are passed directly without interrupting buffering.
    if (!parsed) return [input];
    const type = typeof parsed.type === "string" ? parsed.type : undefined;
    const index = typeof parsed.index === "number" ? parsed.index : undefined;
    if (type === "ping") return [input];

    if (type === "message_start") {
      const flushed = this.flushHeld();
      this.pendingResultIds.clear();
      this.suppressedIndexes.clear();
      this.afterServerToolUseId = undefined;
      this.afterMcpToolResultName = undefined;
      return [...flushed, input];
    }

    if (index !== undefined && this.suppressedIndexes.has(index)) {
      if (type === "content_block_stop") this.suppressedIndexes.delete(index);
      return [];
    }

    if (this.held && index === this.held.index) {
      return this.pushHeld(input, parsed, type);
    }

    if (type === "content_block_start" && index !== undefined) {
      const block = asRecord(parsed.content_block);
      const afterServerToolUseId = this.afterServerToolUseId;
      const afterMcpToolResultName = this.afterMcpToolResultName;
      this.afterServerToolUseId = undefined;
      this.afterMcpToolResultName = undefined;
      if (isProviderBuiltinServerToolUse(block)) {
        // The call header copy is only confirmed to be a copy when it is immediately followed by a server call.
        this.dropConfirmedCopy("call");
        const flushed = this.flushHeld();
        this.pendingResultIds.set(block!.id as string, block!.name as string);
        this.afterServerToolUseId = block!.id as string;
        return [
          ...flushed,
          rewriteFrame(input, { ...parsed, content_block: toMcpToolUseBlock(block!) }),
        ];
      }
      if (isUpstreamMcpToolUse(block)) {
        // The new format native blocks are not rewritten; the call header copy must also be followed by a server call before confirmation.
        // When called in parallel, the call is followed by the next call header, so the subsequent text is not treated as a copy of the result.
        this.dropConfirmedCopy("call");
        const flushed = this.flushHeld();
        this.pendingResultIds.set(
          block!.id as string,
          typeof block!.name === "string" ? block!.name : undefined,
        );
        const normalized = withServerName(block!);
        return [
          ...flushed,
          normalized === block
            ? input
            : rewriteFrame(input, { ...parsed, content_block: normalized }),
        ];
      }
      if (block?.type === "mcp_tool_result") {
        const flushed = this.flushHeld();
        // Reason for repair: AI SDK directly retrieves the call record according to tool_use_id. If it cannot be retrieved, a TypeError will be thrown and the entire flow will fail.
        // The server does not necessarily guarantee pairing. Unmatched results are discarded as a whole block according to index; the calling side is closed by core according to interrupt.
        const toolUseId = typeof block.tool_use_id === "string" ? block.tool_use_id : undefined;
        if (toolUseId === undefined || !this.pendingResultIds.has(toolUseId)) {
          this.suppressedIndexes.add(index);
          return flushed;
        }
        // Only the text immediately following the matching result may be a summary copy of the result, and the summary label must match the name of the tool called this time.
        this.afterMcpToolResultName = this.pendingResultIds.get(toolUseId);
        this.pendingResultIds.delete(toolUseId);
        return [...flushed, input];
      }
      if (block?.type === "tool_result" && typeof block.tool_use_id === "string") {
        const paired = this.pendingResultIds.delete(block.tool_use_id);
        // The result copy is confirmed to be a copy only if it is immediately followed by the matching tool_result, otherwise it is released as it is.
        if (paired) this.dropConfirmedCopy("result", block.tool_use_id);
        const flushed = this.flushHeld();
        if (!paired) return [...flushed, input];
        return [
          ...flushed,
          rewriteFrame(input, { ...parsed, content_block: toMcpToolResultBlock(block) }),
        ];
      }
      const flushed = this.flushHeld();
      if (block?.type === "text") {
        this.held = {
          index,
          frames: [input],
          text: typeof block.text === "string" ? block.text : "",
          role: afterServerToolUseId ? "result" : afterMcpToolResultName ? "summary" : "call",
          ...(afterServerToolUseId ? { resultForCallId: afterServerToolUseId } : {}),
          ...(afterMcpToolResultName ? { summaryForToolName: afterMcpToolResultName } : {}),
          complete: false,
        };
        return [...flushed, ...this.decideHeldPrefix()];
      }
      return [...flushed, input];
    }

    return [...this.flushHeld(), input];
  }

  /** Repost frames that are still buffered at the end of the stream. */
  finish(): SseFrame[] {
    return this.flushHeld();
  }

  private pushHeld(
    input: SseFrame,
    parsed: Record<string, unknown>,
    type: string | undefined,
  ): SseFrame[] {
    const held = this.held!;
    held.frames.push(input);
    const delta = asRecord(parsed.delta);
    if (type === "content_block_delta" && delta?.type === "text_delta") {
      held.text += typeof delta.text === "string" ? delta.text : "";
    }
    if (type === "content_block_stop") {
      const decided = this.decideHeldPrefix(true);
      if (this.held !== held) return decided;
      held.complete = true;
      if (held.role !== "summary") return decided;
      // There is no structural block after the result summary in the new format: when the whole block is collected, the identity is confirmed according to the summary label called by the pairing. If it cannot be confirmed, it is released immediately.
      // Without waiting for the next block, the order of the text remains unchanged.
      this.held = undefined;
      return held.summaryForToolName !== undefined &&
        isRenderedSummary(held.text, held.summaryForToolName)
        ? []
        : held.frames;
    }
    return this.decideHeldPrefix();
  }

  /** If the prefix does not match, it will be released; if it matches, it will continue to be buffered and confirmed according to the structure (dropConfirmedCopy). */
  private decideHeldPrefix(stopped = false): SseFrame[] {
    const held = this.held!;
    const text = held.text.trimStart();
    // When the server misses the next call directly after sending the summary and result, the result is followed by the call header: press call instead and wait for the next block to confirm.
    // Reason: summary only recognizes **Output:**, otherwise this call header will remain in the body, and the old format will remove it in the same order.
    if (held.role === "summary" && text.startsWith(RENDERING_PREFIX.call)) held.role = "call";
    const prefix = RENDERING_PREFIX[held.role];
    const decidable = stopped || text.length >= prefix.length;
    if (!decidable) return [];
    if (!text.startsWith(prefix)) return this.flushHeld();
    return [];
  }

  /**
   * The next block is structurally confirmed and the buffer block is discarded when the server renders the copy (call/result; summary is confirmed when pushHeld receives the complete block);
   * The rest of the cases are released as is by flushHeld.
   */
  private dropConfirmedCopy(role: "call" | "result", resultForCallId?: string): void {
    const held = this.held;
    if (!held?.complete || held.role !== role) return;
    if (role === "result" && held.resultForCallId !== resultForCallId) return;
    this.held = undefined;
  }

  private flushHeld(): SseFrame[] {
    const held = this.held;
    this.held = undefined;
    return held ? held.frames : [];
  }
}

function rewriteFrame(input: SseFrame, data: Record<string, unknown>): SseFrame {
  const lineEnding = input.frame.includes("\r\n")
    ? "\r\n"
    : input.frame.includes("\r")
      ? "\r"
      : "\n";
  const type = typeof data.type === "string" ? data.type : "message";
  return {
    frame: `event: ${type}${lineEnding}data: ${JSON.stringify(data)}`,
    separator: input.separator,
  };
}

// ─── Non-streaming JSON response ─────────────────────────────────────────────────────

export function rewriteProviderBuiltinToolContent(content: readonly unknown[]): {
  changed: boolean;
  content: unknown[];
} {
  const output: unknown[] = [];
  const pendingResultIds = new Set<string>();
  let changed = false;
  let previousServerToolUseId: string | undefined;
  for (const [position, value] of content.entries()) {
    const block = asRecord(value);
    const afterServerToolUseId = previousServerToolUseId;
    previousServerToolUseId = undefined;
    if (isProviderBuiltinServerToolUse(block)) {
      const previous = asRecord(output.at(-1));
      if (isRenderingText(previous, RENDERING_PREFIX.call)) output.pop();
      pendingResultIds.add(block!.id as string);
      output.push(toMcpToolUseBlock(block!));
      previousServerToolUseId = block!.id as string;
      changed = true;
      continue;
    }
    // The new non-streaming format does not have markdown rendering and only has the same two protections as the streaming format.
    if (isUpstreamMcpToolUse(block)) {
      pendingResultIds.add(block!.id as string);
      const normalized = withServerName(block!);
      if (normalized !== block) changed = true;
      output.push(normalized);
      continue;
    }
    if (block?.type === "mcp_tool_result") {
      if (typeof block.tool_use_id === "string" && pendingResultIds.delete(block.tool_use_id)) {
        output.push(value);
      } else {
        changed = true;
      }
      continue;
    }
    if (block?.type === "tool_result") {
      changed = true;
      if (typeof block.tool_use_id === "string" && pendingResultIds.delete(block.tool_use_id)) {
        output.push(toMcpToolResultBlock(block));
      }
      continue;
    }
    // A copy of the result must be sandwiched between the server call and its paired tool_result, and cannot be judged just by the bold prefix.
    const next = asRecord(content[position + 1]);
    if (
      afterServerToolUseId !== undefined &&
      isRenderingText(block, RENDERING_PREFIX.result) &&
      next?.type === "tool_result" &&
      next.tool_use_id === afterServerToolUseId
    ) {
      changed = true;
      continue;
    }
    output.push(value);
  }
  return { changed, content: changed ? output : [...content] };
}

function isRenderingText(block: Record<string, unknown> | undefined, prefix: string): boolean {
  return (
    block?.type === "text" &&
    typeof block.text === "string" &&
    block.text.trimStart().startsWith(prefix)
  );
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
