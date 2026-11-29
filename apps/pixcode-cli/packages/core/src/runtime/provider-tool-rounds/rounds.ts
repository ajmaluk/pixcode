// Provider built-in tool rounds (GLM's analyze_image / webReader, etc.).
//
// After the server executes the built-in tool, the results of multiple rounds are synthesized into one response and delivered. Here, a response is cut into "rounds" according to the server tool:
// Each round is the tool's previous reasoning/text plus this call and the result; the final round (client tool or final answer) is the same.
// During playback, each round is written as assistant(text, toolCalls=[server tool]) + tool(result), which is consistent with the multiple rounds spliced ​​internally on the server.
// You can no longer put multiple rounds of text into one assistant (the model will pretend to call the tool according to the text rendered on the server side).
import type {
  Model,
  ModelReasoningContentBlock,
  ModelTextContentBlock,
  ModelToolCall,
} from "@pixcode/contracts";
import {
  createRuntimeAssistantEntry,
  createRuntimeToolResultEntry,
  hasOrderedAssistantHistoryBlocks,
  type AssistantHistoryBlock,
  type RuntimeMessageEntry,
  type ToolCallInput,
} from "../../agent/message-history.js";

export interface ProviderToolRound {
  /**
   * The persistent assistant message id where this round of placement is located. Use it for compact grouping keys: the tool call id is only guaranteed to be within a single response
   * Pairing does not guarantee uniqueness within the session (some implementations number each response from call_1) and cannot replace the response identity.
   */
  messageId: string;
  reasoning: ModelReasoningContentBlock[];
  text: string;
  /** Text chunks in arrival order this round; `text` is their direct concatenation. */
  textBlocks?: ModelTextContentBlock[];
  toolCall: ModelToolCall;
  /** Normally it is filled in by provider_tool_result or interrupt closing; when it is still missing (closing fails), only the main text is played back, and no calls without results are left. */
  result?: { output: string; isError: boolean };
}

/** The result delivered by the SDK is an array of `[{type:"text", text}]`; unified into text that can be read by the model and interface. */
export function providerToolOutputText(output: unknown): string {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    return output
      .map((item) =>
        item &&
        typeof item === "object" &&
        (item as { type?: unknown }).type === "text" &&
        typeof (item as { text?: unknown }).text === "string"
          ? (item as { text: string }).text
          : JSON.stringify(item),
      )
      .join("");
  }
  if (output instanceof Error) return output.message;
  return output === undefined ? "" : JSON.stringify(output);
}

export function createProviderToolRoundEntries(
  rounds: readonly ProviderToolRound[] | undefined,
  model?: Pick<Model, "providerId" | "modelId">,
  hasReasoningContent: (block: ModelReasoningContentBlock) => boolean = () => true,
): RuntimeMessageEntry[] {
  const entries: RuntimeMessageEntry[] = [];
  for (const round of rounds ?? []) {
    const reasoning = round.reasoning.filter(hasReasoningContent);
    const toolCalls = round.result
      ? [{ id: round.toolCall.id, name: round.toolCall.name, input: round.toolCall.input }]
      : undefined;
    if (round.text.length === 0 && reasoning.length === 0 && !toolCalls) continue;
    entries.push(
      createRuntimeAssistantEntry(
        round.text,
        toolCalls,
        reasoning.length > 0 ? reasoning : undefined,
        model,
      ),
    );
    if (round.result) {
      entries.push(
        createRuntimeToolResultEntry(
          round.toolCall.id,
          round.toolCall.name,
          round.result.output,
          round.result.isError,
        ),
      );
    }
  }
  return entries;
}

/**
 * Convert a model output (including server tool rounds) into ordered blocks. Returns undefined if blockIndex is missing for any block,
 * Callers are handled according to the old logic (see docs/design/v2/model/assistant-block-order.md).
 */
export function orderedAssistantHistoryBlocks(
  output: {
    reasoning?: readonly ModelReasoningContentBlock[];
    textBlocks?: readonly ModelTextContentBlock[];
    providerToolRounds?: readonly ProviderToolRound[];
  },
  localToolCalls?: readonly ToolCallInput[],
): AssistantHistoryBlock[] | undefined {
  if (!output.textBlocks) return undefined;
  const blocks: AssistantHistoryBlock[] = [];
  for (const round of output.providerToolRounds ?? []) {
    if (!round.textBlocks) return undefined;
    blocks.push(...contentHistoryBlocks(round.reasoning, round.textBlocks), {
      kind: "provider_tool",
      call: round.toolCall,
      ...(round.result ? { result: round.result } : {}),
    });
  }
  blocks.push(
    ...contentHistoryBlocks(output.reasoning ?? [], output.textBlocks),
    ...(localToolCalls ?? []).map((call): AssistantHistoryBlock => ({ kind: "tool", call })),
  );
  return hasOrderedAssistantHistoryBlocks(blocks) ? blocks : undefined;
}

function contentHistoryBlocks(
  reasoning: readonly ModelReasoningContentBlock[],
  textBlocks: readonly ModelTextContentBlock[],
): AssistantHistoryBlock[] {
  return [...reasoning, ...textBlocks].map((block) => ({ kind: "content", block }));
}

export function hasProviderToolRoundContent(
  rounds: readonly ProviderToolRound[] | undefined,
): boolean {
  return (rounds ?? []).some(
    (round) => round.text.length > 0 || round.reasoning.length > 0 || round.result !== undefined,
  );
}

/**
 * The round of one response cutout and the last round are the same assistant message in the database, but there are multiple assistant entries in the runtime.
 * compact selects the retention interval based on "groups starting with assistant", and the persistence boundary is calculated based on database messages; assign the same grouping key to these entries.
 * The number of groups on both sides must be consistent (otherwise cold recovery will bring back the server tool results that have been summarized). The key is the persistent message id, which is the same as the cold recovery value;
 * The keys for two consecutive responses must therefore be different. When there is no round, undefined is returned and the original behavior is not changed.
 */
export function providerToolRoundsCompactGroupKey(
  rounds: readonly ProviderToolRound[] | undefined,
): string | undefined {
  return rounds?.[0]?.messageId;
}

/** Mark on the persistent ToolPart: provider has been executed on the server, not executed on the client, and cold recovery is played back in rounds. */
export const PROVIDER_EXECUTED_TOOL_PART_METADATA_KEY = "providerExecuted";

export function isProviderExecutedToolPartMetadata(
  metadata: Record<string, unknown> | undefined,
): boolean {
  return metadata?.[PROVIDER_EXECUTED_TOOL_PART_METADATA_KEY] === true;
}
