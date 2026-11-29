import type { ModelReasoningContentBlock, ModelTextContentBlock } from "../deps.js";

const DEFAULT_REASONING_STREAM_ID = "__pixcode_default_reasoning__";
const DEFAULT_TEXT_STREAM_ID = "__pixcode_default_text__";

export function getOrCreateReasoningBlock(input: {
  id?: string;
  providerMetadata?: Record<string, unknown>;
  reasoning: ModelReasoningContentBlock[];
  reasoningById: Map<string, ModelReasoningContentBlock>;
  allocateBlockIndex: () => number;
}): ModelReasoningContentBlock {
  const id = input.id ?? DEFAULT_REASONING_STREAM_ID;
  const existing = input.reasoningById.get(id);
  if (existing) {
    return existing;
  }

  // Anthropic-compatible providers can emit thinking deltas without a
  // distinct start event. Preserve the block so later tool_result requests can
  // replay assistant thinking alongside tool_use.
  const block: ModelReasoningContentBlock = {
    type: "reasoning",
    text: "",
    providerOptions: input.providerMetadata,
    blockIndex: input.allocateBlockIndex(),
  };
  input.reasoningById.set(id, block);
  input.reasoning.push(block);
  return block;
}

/**
 * Text blocks are numbered in order of arrival (docs/design/v2/model/assistant-block-order.md).
 * openai-compatible does not close the text block after the tool is called, and subsequent text reuses the same id (`txt-0`);
 * Therefore, when the block with the same id has been allocated to other blocks, a new block is opened to maintain the flow order.
 * Return `created`, and the caller will reissue text_start to the new block without text_start accordingly, allowing the live interface to branch.
 */
export function getOrCreateTextBlock(input: {
  id?: string;
  textBlocks: ModelTextContentBlock[];
  textById: Map<string, ModelTextContentBlock>;
  allocateBlockIndex: () => number;
  lastAllocatedBlockIndex: () => number | undefined;
}): { block: ModelTextContentBlock; created: boolean } {
  const id = input.id ?? DEFAULT_TEXT_STREAM_ID;
  const existing = input.textById.get(id);
  if (existing && existing.blockIndex === input.lastAllocatedBlockIndex()) {
    return { block: existing, created: false };
  }
  return { block: createTextBlock({ ...input, id }), created: true };
}

export function createTextBlock(input: {
  id?: string;
  textBlocks: ModelTextContentBlock[];
  textById: Map<string, ModelTextContentBlock>;
  allocateBlockIndex: () => number;
}): ModelTextContentBlock {
  const block: ModelTextContentBlock = {
    type: "text",
    text: "",
    blockIndex: input.allocateBlockIndex(),
  };
  input.textById.set(input.id ?? DEFAULT_TEXT_STREAM_ID, block);
  input.textBlocks.push(block);
  return block;
}
