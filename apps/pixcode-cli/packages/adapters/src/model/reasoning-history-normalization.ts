import type {
  ModelInputMessage,
  ModelMessageContentBlock,
  ModelReasoningContentBlock,
  ModelId,
  ModelProviderId,
} from "@pixcode/contracts";
import { inspectProviderFailure } from "./failure-classifier.js";
import { getHttpResponseStatus, getStatusCode, unwrapRetryError } from "./failure-inspection.js";
import type { AiSdkProviderKind } from "./model-execution.js";
import {
  hasOpenAiEncryptedReasoning,
  orderedAssistantItems,
  type OrderedAssistantItem,
} from "./transform.js";

const EMPTY_ASSISTANT_CONTENT_FALLBACK = "(no content)";
const REJECTED_REASONING_FALLBACK = "[Thinking removed]";
// OpenAI Responses rejects structured error codes brought back during encrypted inference.
const OPENAI_INVALID_ENCRYPTED_CONTENT_CODE = "invalid_encrypted_content";
// Confirmed original text of a compatible gateway without code: first name the cipher text, and then explain that the verification failed or expired.
const ENCRYPTED_CONTENT_NAMES = ["encrypted content", "encrypted_content"] as const;
const ENCRYPTED_CONTENT_REJECTION_PHRASES = ["could not be verified", "has expired"] as const;
// The maximum number of characters of the original error message reported by the provider in the signature rejection retry log: leave only the content required to locate the cause, and do not write the entire response body into the log.
const REJECTION_PROVIDER_MESSAGE_MAX_CHARS = 2000;
// The response header returned by the provider when the thinking prefix is ​​inconsistent, indicating the location of the error block; only used for log diagnosis.
const THINKING_PREFIX_MISMATCH_HEADER = "anthropic-thinking-prefix-mismatch";

// PixCode registers no builtin account-plan provider groups, so reasoning
// replay only treats the exact same provider ID as compatible.
const REASONING_PROVIDER_GROUPS: readonly (readonly string[])[] = [];

// Here only the blocks in the message are filtered, moved or completed, and the messages are not deleted or merged. Reply with no visible content (just thoughts and blank text) by core
// The first step of projection is to delete (requestCapabilities.dropReasoningOnlyOrBlankAssistants).
// Reason for repair: This type of reply was originally deleted here, which is later than the MCS landing point of the core; the system in front of the deleted reply is directly connected to the user,
// provider returns 400 (role 'system' must precede an 'assistant' message).
export function normalizeReasoningHistory(
  messages: ModelInputMessage[],
  targetModel?: { modelId: ModelId; providerId: ModelProviderId },
): ModelInputMessage[] {
  const compatibleHistory = removeCrossModelReasoning(
    messages,
    targetModel,
    isSignedOrRedactedReasoning,
  );
  // Rules for ordered entries are evaluated after cross-model filtering, see docs/design/v2/model/assistant-block-order.md.
  const orderedHistory = mapMessages(compatibleHistory, applyOrderedAssistantRules);
  const withoutTrailingReasoning = removeTrailingReasoning(orderedHistory);
  return removeReasoningBeforeRepairMarker(
    repairEmptyAssistantContent(withoutTrailingReasoning),
    removeRejectedReasoning,
  );
}

/**
 * Successful requests after signature repair will record signedReasoningReset on the output assistant.
 * Reason for repair: To repair the original copy that only changed that request, the rejected signature block in the history was sent out again in the next request.
 * The server also refused, so every subsequent request was first 400 and then repaired; after the block was put back, the data generated during its absence
 * thinking will also fail. Here, the messages before the last mark are processed according to the same rules as the repair time.
 * Placed after the structure passes (in the same order as the repair retries), the prefix is ​​the same byte-for-byte as the one emitted during the repair.
 */
function removeReasoningBeforeRepairMarker(
  messages: ModelInputMessage[],
  removeRejected: (messages: ModelInputMessage[]) => ModelInputMessage[],
): ModelInputMessage[] {
  const markerIndex = messages.findLastIndex(
    (message) => message.role === "assistant" && message.signedReasoningReset === true,
  );
  if (markerIndex <= 0) return messages;
  const before = messages.slice(0, markerIndex);
  const repaired = removeRejected(before);
  return repaired === before ? messages : [...repaired, ...messages.slice(markerIndex)];
}

export function removeRejectedReasoning(messages: ModelInputMessage[]): ModelInputMessage[] {
  const filtered = filterReasoningBlocks(messages, isSignedOrRedactedReasoning);
  if (filtered === messages) return messages;

  const result = filtered.slice();
  for (let index = 0; index < filtered.length; index += 1) {
    if (filtered[index] === messages[index]) continue;

    const message = filtered[index]!;
    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;

    let content = message.content.filter(
      (block) => block.type !== "text" || block.text.trim().length > 0,
    );
    if (!hasToolCalls(message) && content.every((block) => block.type === "reasoning")) {
      // Judging from the message before rewriting: after the thinking block is deleted, the empty content will also be regarded as in order.
      const original = messages[index]!;
      const ordered = orderedMessageItems(original) !== undefined;
      content = [
        ...content,
        {
          type: "text",
          text: REJECTED_REASONING_FALLBACK,
          // The placeholder block of the ordered entry is ranked last, and the entry is still in order, and the following rules will be re-executed.
          ...(ordered ? { blockIndex: maxBlockIndex(original) + 1 } : {}),
        },
      ];
    }
    result[index] = applyOrderedAssistantRules({ ...message, content });
  }
  return result;
}

export function repairReasoningHistoryAfterRejection(
  projectedMessages: ModelInputMessage[],
  error: unknown,
  providerKind: AiSdkProviderKind,
): ModelInputMessage[] | undefined {
  // What the caller passes in is already a copy of the normalized structure of the logical request entry. Only rejection cleanup is performed here,
  // Do not run struct passes again (specification: struct normalization is done only once per logical request).
  let repaired: ModelInputMessage[];
  if (providerKind === "anthropic" && isThinkingSignatureRejection(error)) {
    repaired = removeRejectedReasoning(projectedMessages);
  } else if (providerKind === "openai" && isOpenAiEncryptedReasoningRejection(error)) {
    repaired = removeOpenAiEncryptedReasoning(projectedMessages);
  } else {
    return undefined;
  }
  return repaired === projectedMessages ? undefined : repaired;
}

/**
 * Reason for repair: After the ciphertext was brought back, the organization's API Key was changed, the gateway was routed to another upstream account, and the ciphertext expired after the session was idle.
 * The upstream will reject it; the provider/model identity remains unchanged, cross-model rules cannot stop it, and every subsequent request (including compact) will replay the same paragraph.
 * Ciphertext and failed. The Responses interface gives a structured error code; some compatible gateways do not have a code and only match the two confirmed original texts.
 */
export function isOpenAiEncryptedReasoningRejection(error: unknown): boolean {
  const unwrapped = unwrapRetryError(error);
  // Non-2xx with standard error body will be normalized to ProviderBusinessError first, and the status code is in responseStatus.
  if (getHttpResponseStatus(unwrapped) !== 400) return false;
  // Unified reading entry for reuse failure classification: Covers ProviderBusinessError, errors parsed by AI SDK and original error body at the same time.
  if (
    inspectProviderFailure(unwrapped).providerErrorCode === OPENAI_INVALID_ENCRYPTED_CONTENT_CODE
  ) {
    return true;
  }
  const message = errorMessage(unwrapped).toLowerCase();
  return (
    ENCRYPTED_CONTENT_NAMES.some((name) => message.includes(name)) &&
    ENCRYPTED_CONTENT_REJECTION_PHRASES.some((phrase) => message.includes(phrase))
  );
}

export function isThinkingSignatureRejection(error: unknown): boolean {
  const unwrapped = unwrapRetryError(error);
  if (getStatusCode(unwrapped) !== 400) return false;

  // The Provider does not provide a separate error code for this 400; only confirmed narrowed text is matched here.
  // Avoid mistaking other invalid_requests for modifiable history and try again.
  // Reason for repair: The original text forwarded by the gateway is "Invalid `signature` in `thinking` block … bound to a different
  // conversation", backticks separate "invalid signature", the original substring matching cannot be recognized, and the stripping retry is not triggered.
  // Every request after the session fails. Now both the original text and the text without backticks are checked (`thinking` should be judged by the original text),
  // and recognize two ways in which thinking blocks are bound to other conversations.
  const message = errorMessage(unwrapped).toLowerCase();
  const plain = message.replaceAll("`", "");
  if (plain.includes("signature in thinking block")) return true;
  if (
    message.includes("bound to a different conversation") ||
    message.includes("not created in this conversation")
  )
    return true;

  const namesThinkingBlock =
    plain.includes("thinking block") ||
    message.includes("`thinking`") ||
    message.includes("redacted_thinking");
  const namesSignatureFailure =
    plain.includes("cannot be modified") || plain.includes("invalid signature");
  return namesThinkingBlock && namesSignatureFailure;
}

/** Diagnostic field of signature rejection retry log: provider original text (truncated) and prefix inconsistent response header. */
export function thinkingSignatureRejectionEvidence(
  error: unknown,
  responseHeaders: Record<string, string> | undefined,
): { providerMessage: string; thinkingPrefixMismatch?: string } {
  const prefixMismatch = Object.entries(responseHeaders ?? {}).find(
    ([name]) => name.toLowerCase() === THINKING_PREFIX_MISMATCH_HEADER,
  )?.[1];
  return {
    providerMessage: errorMessage(unwrapRetryError(error)).slice(
      0,
      REJECTION_PROVIDER_MESSAGE_MAX_CHARS,
    ),
    ...(prefixMismatch ? { thinkingPrefixMismatch: prefixMismatch } : {}),
  };
}

function removeCrossModelReasoning(
  messages: ModelInputMessage[],
  targetModel: { modelId: ModelId; providerId: ModelProviderId } | undefined,
  isModelBound: (block: ModelReasoningContentBlock) => boolean,
): ModelInputMessage[] {
  if (!targetModel) return messages;

  return filterReasoningBlocks(messages, (block, message) => {
    if (!message.providerId || !message.modelId) return false;
    if (
      message.modelId === targetModel.modelId &&
      areReasoningProvidersCompatible(message.providerId, targetModel.providerId)
    ) {
      return false;
    }
    return isModelBound(block);
  });
}

/**
 * OpenAI Responses now brings back cryptographic inference. Cipher text binding generates its model and service, change the model or Provider and then go upstream
 * It cannot be verified, so the same identity rule for signature inference is used and deleted after switching; the ciphertext before the repair mark is also deleted according to the repair retry rule.
 * Anthropic's other structural normalizations do not apply to Responses.
 */
export function normalizeOpenAiReasoningHistory(
  messages: ModelInputMessage[],
  targetModel: { modelId: ModelId; providerId: ModelProviderId },
): ModelInputMessage[] {
  const compatibleHistory = removeCrossModelReasoning(
    messages,
    targetModel,
    hasOpenAiEncryptedReasoning,
  );
  return removeReasoningBeforeRepairMarker(compatibleHistory, removeOpenAiEncryptedReasoning);
}

// Only the blocks with ciphertext are deleted; the remaining segments with the same itemId are deleted according to the itemId rules of transform. Responses accept no output items
// assistant round, no need to fill in placeholder text like Anthropic does.
function removeOpenAiEncryptedReasoning(messages: ModelInputMessage[]): ModelInputMessage[] {
  return filterReasoningBlocks(messages, hasOpenAiEncryptedReasoning);
}

function areReasoningProvidersCompatible(
  source: ModelProviderId,
  target: ModelProviderId,
): boolean {
  return (
    source === target ||
    REASONING_PROVIDER_GROUPS.some((group) => group.includes(source) && group.includes(target))
  );
}

function filterReasoningBlocks(
  messages: ModelInputMessage[],
  shouldRemove: (block: ModelReasoningContentBlock, message: ModelInputMessage) => boolean,
): ModelInputMessage[] {
  let result: ModelInputMessage[] | undefined;

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]!;
    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;

    const content = message.content.filter(
      (block) => block.type !== "reasoning" || !shouldRemove(block, message),
    );
    if (content.length === message.content.length) continue;

    result ??= messages.slice();
    // Only the reasoning block is filtered here, and the message order and structure are preserved; structural repair is handled by an independent stage.
    result[index] = { ...message, content };
  }

  return result ?? messages;
}

function removeTrailingReasoning(messages: ModelInputMessage[]): ModelInputMessage[] {
  const last = messages.at(-1);
  if (last?.role !== "assistant" || !Array.isArray(last.content)) return messages;

  const items = orderedMessageItems(last);
  if (items) {
    // Ordered entries delete consecutive thinking blocks at the end in the requested order without re-executing block-by-block merging.
    let end = items.length;
    while (end > 0 && isReasoningItem(items[end - 1])) end -= 1;
    if (end === items.length) return messages;
    const result = messages.slice();
    result[result.length - 1] = withOrderedItems(last, items.slice(0, end));
    return result;
  }

  let end = last.content.length;
  while (end > 0 && last.content[end - 1]?.type === "reasoning") {
    end -= 1;
  }
  if (end === last.content.length) return messages;

  const result = messages.slice();
  result[result.length - 1] = {
    ...last,
    content: last.content.slice(0, end),
  };
  return result;
}

/** A block of ordered assistant entries in requested order (same function as transform), otherwise undefined. */
function orderedMessageItems(message: ModelInputMessage): OrderedAssistantItem[] | undefined {
  return message.role === "assistant" && Array.isArray(message.content)
    ? orderedAssistantItems(message.content, message.toolCalls)
    : undefined;
}

/** Only delete or move blocks, do not merge blocks. If there is no change, the original object is returned, and the caller can use this to determine whether the request has been rewritten. */
function applyOrderedAssistantRules(message: ModelInputMessage): ModelInputMessage {
  const items = orderedMessageItems(message);
  if (!items) return message;
  const next = foldOrderedItems(items);
  return next.length === items.length && next.every((item, index) => item === items[index])
    ? message
    : withOrderedItems(message, next);
}

// Add blocks one by one in order of arrival, and execute rules a and b on "existing results + new blocks" for each block added.
// Reason for fix: When executing the entire entry once, the last think block will leave the tools that should have been moved back in place.
// The blank space at the end will also be retained due to the later supplemented thinking blocks, which is different from the result of merging block by block (E2E I76 form P 1 A 2 B, P A W B 1).
function foldOrderedItems(items: OrderedAssistantItem[]): OrderedAssistantItem[] {
  let result: OrderedAssistantItem[] = [];
  for (const item of items) {
    result =
      result.length === 0 ? [item] : moveToolUsesToEnd(filterWhitespaceText([...result, item]));
  }
  return result;
}

// Rule a: Remove pure blank text blocks, keep them if the two blocks before and after are both thinking blocks; discard this filtering if only thinking blocks are left after filtering.
function filterWhitespaceText(items: OrderedAssistantItem[]): OrderedAssistantItem[] {
  const filtered = items.filter((item, index) => {
    if (item.kind !== "content" || item.block.type !== "text") return true;
    if (item.block.text.length === 0 || item.block.text.trim() !== "") return true;
    return isReasoningItem(items[index - 1]) && isReasoningItem(items[index + 1]);
  });
  return filtered.some((item) => !isReasoningItem(item)) ? filtered : items;
}

// Rule b: When there are non-tool blocks after the first tool_use, move tool_use to the end and maintain the relative order;
// Keep the original order when "thinking → tool_use(s) → thinking" appears in the entry. Only moving tool_use does not affect the think signature.
function moveToolUsesToEnd(items: OrderedAssistantItem[]): OrderedAssistantItem[] {
  let seenTool = false;
  let nonToolAfterTool = false;
  let previousContentIsReasoning = false;
  let toolSincePreviousContent = false;
  for (const item of items) {
    if (item.kind === "tool") {
      seenTool = true;
      toolSincePreviousContent = true;
      continue;
    }
    if (seenTool) nonToolAfterTool = true;
    const reasoning = isReasoningItem(item);
    if (reasoning && previousContentIsReasoning && toolSincePreviousContent) return items;
    previousContentIsReasoning = reasoning;
    toolSincePreviousContent = false;
  }
  if (!nonToolAfterTool) return items;
  return [
    ...items.filter((item) => item.kind !== "tool"),
    ...items.filter((item) => item.kind === "tool"),
  ];
}

// Renumber in the new order and transform to get the same order. Only the request copy is changed, the canonical history is not changed.
function withOrderedItems(
  message: ModelInputMessage,
  items: OrderedAssistantItem[],
): ModelInputMessage {
  const content: ModelMessageContentBlock[] = [];
  const toolCalls: NonNullable<ModelInputMessage["toolCalls"]> = [];
  items.forEach((item, blockIndex) => {
    if (item.kind === "content")
      content.push({ ...item.block, blockIndex } as ModelMessageContentBlock);
    else toolCalls.push({ ...item.call, blockIndex });
  });
  return {
    ...message,
    content,
    ...(message.toolCalls ? { toolCalls } : {}),
  };
}

function isReasoningItem(item: OrderedAssistantItem | undefined): boolean {
  return item?.kind === "content" && item.block.type === "reasoning";
}

function maxBlockIndex(message: ModelInputMessage): number {
  const contentIndices = Array.isArray(message.content)
    ? message.content.map((block) => ("blockIndex" in block ? (block.blockIndex ?? -1) : -1))
    : [];
  const toolIndices = (message.toolCalls ?? []).map((call) => call.blockIndex ?? -1);
  return Math.max(-1, ...contentIndices, ...toolIndices);
}

function mapMessages(
  messages: ModelInputMessage[],
  map: (message: ModelInputMessage) => ModelInputMessage,
): ModelInputMessage[] {
  let result: ModelInputMessage[] | undefined;
  messages.forEach((message, index) => {
    const next = map(message);
    if (next === message) return;
    result ??= messages.slice();
    result[index] = next;
  });
  return result ?? messages;
}

// For replies that are not at the end, have no tool calls, have empty content or only blank text, add `(no content)` and the reply will not be deleted.
// Requests for core projection generally do not go here: replies with no visible content have been deleted, and empty replies left as estimated anchor points are stored as empty strings.
// Only arrays are processed here. Mainly the messages created by the caller (MCP Apps sampling) contain this kind of content.
function repairEmptyAssistantContent(messages: ModelInputMessage[]): ModelInputMessage[] {
  let result: ModelInputMessage[] | undefined;

  for (let index = 0; index < messages.length - 1; index += 1) {
    const message = messages[index]!;
    if (
      message.role !== "assistant" ||
      !Array.isArray(message.content) ||
      !message.content.every((block) => block.type === "text" && block.text.trim().length === 0) ||
      hasToolCalls(message)
    ) {
      continue;
    }

    result ??= messages.slice();
    result[index] = {
      ...message,
      content: [{ type: "text", text: EMPTY_ASSISTANT_CONTENT_FALLBACK }],
    };
  }

  return result ?? messages;
}

function isSignedOrRedactedReasoning(block: ModelReasoningContentBlock): boolean {
  const anthropic = anthropicOptions(block.providerOptions);
  return (
    (typeof anthropic.signature === "string" && anthropic.signature.length > 0) ||
    typeof anthropic.redactedData === "string"
  );
}

function hasToolCalls(message: ModelInputMessage): boolean {
  return (message.toolCalls?.length ?? 0) > 0;
}

function anthropicOptions(providerOptions: unknown): Record<string, unknown> {
  if (!providerOptions || typeof providerOptions !== "object" || Array.isArray(providerOptions)) {
    return {};
  }
  const anthropic = (providerOptions as Record<string, unknown>).anthropic;
  return anthropic && typeof anthropic === "object" && !Array.isArray(anthropic)
    ? (anthropic as Record<string, unknown>)
    : {};
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "");
  }
  return String(error ?? "");
}
