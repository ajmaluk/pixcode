import {
  ProviderEntryOrigins,
  isMidTurnInput,
  isPresentedInput,
  isReminderMessage,
  isUserInputMessage,
  isUserTurnInput,
  projectIncomingMessageEntries,
} from "./provider-entry-origins.js";
import {
  projectMidConversationSystemEntries,
  moveLegacySystemRemindersAfterToolResultRun,
  isToolResultUserMessage,
  type ProjectedRuntimeMessageEntry,
} from "./provider-mid-conversation-system.js";
import type { ModelMessageContent, ModelMessageContentBlock } from "@pixcode/contracts";
import type { ModelInputMessage, RuntimeMessageEntry } from "../../agent/message-history.js";
import {
  OUTPUT_TOKEN_CONTINUATION_SOURCE,
  cloneModelInputMessage,
  toModelToolCall,
  cloneModelMessageContent,
  isKnownSystemReminderSource,
  isRuntimeAttachmentEntry,
  systemReminderAttachmentEntry,
} from "../../agent/message-history.js";
import { isToolSearchAnnouncementMetadata } from "../../tool/search/history.js";
import {
  getSystemReminderDescriptor,
  isMidConversationSystemSource,
  wrapSystemReminderForSource,
  type SystemReminderSource,
} from "../../system-reminder/source.js";

export interface ProviderRequestMessageProjectionResult {
  messages: ModelInputMessage[];
  /** For internal attribution only; runtime metadata does not go into `messages`. */
  sourceEntries: Array<RuntimeMessageEntry | undefined>;
  /**
   * Only used for context composition statistics: the same index as `messages`, lists all source entries (including attachments) that make up the message.
   * `sourceEntries` only gives one representative entry, and pure attachment messages have no representative entries; MCS merges and merges into tool result
   * The reminder can only be attributed from here. Derived messages (Tool loaded.) are empty arrays.
   */
  originEntries: Array<readonly RuntimeMessageEntry[]>;
  diagnostics: {
    bubbledAttachmentEntryCount: number;
    latestRealUserMessageIndex?: number;
    strippedRuntimeMetaCount: number;
    cacheControlIndex?: number;
  };
}

// Adjacent user merging is the protocol serialization responsibility of the Anthropic provider;
// MCS/provider projection maintains provider-neutral to avoid affecting the OpenAI-compatible request form.
const ENABLE_MCS_ADJACENT_USER_MERGE = false;
const TOOL_SEARCH_LOADED_MESSAGE = "Tool loaded.";
// The adapter returns the filled placeholder text to the empty space; the model may also return this text according to the history and treat it as blank.
const EMPTY_ASSISTANT_CONTENT_PLACEHOLDER = "(no content)";

// State changes must keep their causal position relative to older target continuations.
const NON_BUBBLING_ATTACHMENT_SOURCES: ReadonlySet<SystemReminderSource> = new Set([
  "goal_state_change",
]);

export function buildProviderRequestMessages(input: {
  entries: readonly RuntimeMessageEntry[];
  applyCacheControl?: boolean;
  skipCacheWrite?: boolean;
  useMidConversationSystem?: boolean;
  /** Determined by the model request capability; no folding or line breaks when not passed (OpenAI compatible protocol, estimation and microcompact). */
  foldRemindersIntoToolResults?: boolean;
  /** Determined by model request capabilities; retains responses with no visible content when not passed (OpenAI compatible protocols, estimation and microcompact). */
  dropReasoningOnlyOrBlankAssistants?: boolean;
  loadedToolCallIds?: ReadonlySet<string>;
}): ProviderRequestMessageProjectionResult {
  const useMidConversationSystem = input.useMidConversationSystem !== false;
  const origins = new ProviderEntryOrigins();
  // Deletion is the first step in projection: bubbling, MCS drop points, reminder merges and line breaks are all processed as if this reply does not exist.
  const presentEntries =
    input.dropReasoningOnlyOrBlankAssistants === true
      ? input.entries.filter((entry) => !isReasoningOnlyOrBlankAssistant(entry))
      : input.entries;
  const reorderResult = reorderAttachmentLikeEntries(
    projectIncomingMessageEntries(
      presentEntries.filter(
        (entry) =>
          !(
            entry.kind === "attachment" &&
            isToolSearchAnnouncementMetadata(entry.metadata) &&
            !entry.content
          ),
      ),
      origins,
    ),
  );
  const midSystemProjection = useMidConversationSystem
    ? projectMidConversationSystemEntries(reorderResult.entries, origins)
    : { entries: reorderResult.entries };
  const projectedEntries = deriveGenUiStates(
    moveLegacySystemRemindersAfterToolResultRun(midSystemProjection.entries),
    origins,
  );
  // media-budget runs on provider-clean messages, which must be logged before stripping metadata
  // The latest real user is indexed after projection to prevent the user literal system-reminder from being mistaken for meta.
  const latestRealUserMessageIndex = origins.latestRealUserIndex(projectedEntries, input.entries);
  const renderedMessages = projectedEntries.map(renderProjectedEntryToModelMessage);
  // Tool loaded. Insert before merging and padding rows: the reminder immediately following the search batch comes after it, and the tool result is not merged;
  // Line breaks are added as usual before subsequent user inputs.
  const appended = appendToolSearchSuccessMessages(renderedMessages, input.loadedToolCallIds);
  const appendedEntries = representativeEntries(appended.indexMap, projectedEntries);
  // Incorporation into tool result and line wrapping come from the same protocol fact: adjacent user content is combined into a single message.
  const mergesAdjacentUserContent = input.foldRemindersIntoToolResults === true;
  const folded = mergesAdjacentUserContent
    ? foldRemindersIntoToolResults(appended.messages, appendedEntries)
    : identityMergeResult(appended.messages);
  // Line breaks are judged after merging, and are not complemented when the previous block is tool_result: first padding and then merging will leave "\n" in
  // In the tool result in array form.
  // Reason for fix: The padding line simulates the separation when merging adjacent user content. OpenAI compatible protocols do not merge users,
  // The patching will only overwrite the last block of the previous request, and the prefix cache cannot be read; therefore, it is only patched on the merged protocol.
  const foldResult = composeIndexMap(appended.indexMap, {
    messages: mergesAdjacentUserContent
      ? separateUserTextBeforeUserInput(
          folded.messages,
          representativeEntries(folded.indexMap, appendedEntries),
        )
      : folded.messages,
    indexMap: folded.indexMap,
  });
  const mergeResult = ENABLE_MCS_ADJACENT_USER_MERGE
    ? composeIndexMap(foldResult.indexMap, mergeAdjacentUserMessages(foldResult.messages))
    : foldResult;
  const messages = mergeResult.messages;
  const sourceEntries: Array<RuntimeMessageEntry | undefined> = Array.from({
    length: messages.length,
  });
  const originEntries: RuntimeMessageEntry[][] = Array.from({ length: messages.length }, () => []);
  for (const [projectedIndex, mergedIndex] of mergeResult.indexMap.entries()) {
    const entry = projectedEntries[projectedIndex];
    if (entry) originEntries[mergedIndex]!.push(...origins.get(entry));
    if (sourceEntries[mergedIndex] !== undefined) continue;
    if (entry) sourceEntries[mergedIndex] = origins.representative(entry);
  }
  const mappedLatestRealUserMessageIndex =
    latestRealUserMessageIndex >= 0 ? (mergeResult.indexMap[latestRealUserMessageIndex] ?? -1) : -1;
  // After the plain text steer is merged into the tool result, it is no longer an independent user message; pointing to the tool message will cause the media budget to
  // Protect tool images as attachments for the current user. steer itself has no media, taking -1 is the same as the protection scope before merging.
  const finalLatestRealUserMessageIndex =
    messages[mappedLatestRealUserMessageIndex]?.role === "tool"
      ? -1
      : mappedLatestRealUserMessageIndex;
  const cacheControlIndex =
    input.applyCacheControl === true
      ? finalizeLatestNonSystemMessageCacheControl(messages, {
          skipCacheWrite: input.skipCacheWrite === true,
        })
      : undefined;

  return {
    messages,
    sourceEntries,
    originEntries,
    diagnostics: {
      bubbledAttachmentEntryCount: reorderResult.bubbledAttachmentEntryCount,
      // New tag proves "no real user"; omitting the index will make media budgets re-guess sources by user role.
      ...(finalLatestRealUserMessageIndex >= 0 ||
      input.entries.some(isPresentedInput) ||
      input.loadedToolCallIds?.size
        ? { latestRealUserMessageIndex: finalLatestRealUserMessageIndex }
        : {}),
      strippedRuntimeMetaCount: input.entries.filter((entry) => entry.metadata).length,
      ...(cacheControlIndex !== undefined ? { cacheControlIndex } : {}),
    },
  };
}

// The page status is hung on the corresponding input and is derived next to the input after all sorting is completed. It does not participate in bubbling and MCS merging.
// Reason for fix: The status used to be an independent attachment following the input. When the message bubbled up in the middle, the status stayed in place and was separated from the guide to which it belonged.
// When the input is merged into the MCS system, the status remains on the user side, ranking before this system ([status][system]), and the rest is [input][status].
function deriveGenUiStates(
  entries: readonly ProjectedRuntimeMessageEntry[],
  origins: ProviderEntryOrigins,
): ProjectedRuntimeMessageEntry[] {
  return entries.flatMap((entry) => {
    const states = origins.get(entry).flatMap((origin) => {
      const body = origin.metadata?.genUiState;
      return body ? [systemReminderAttachmentEntry("gen_ui_state", body)] : [];
    });
    if (states.length === 0) return [entry];
    return !isRuntimeAttachmentEntry(entry) && entry.message.role === "system"
      ? [...states, entry]
      : [entry, ...states];
  });
}

// The derived message (Tool loaded.) does not have a corresponding entry, and the corresponding position is undefined.
function representativeEntries(
  indexMap: readonly number[],
  entries: readonly (ProjectedRuntimeMessageEntry | undefined)[],
): Array<ProjectedRuntimeMessageEntry | undefined> {
  const result: Array<ProjectedRuntimeMessageEntry | undefined> = [];
  for (const [index, mergedIndex] of indexMap.entries()) result[mergedIndex] ??= entries[index];
  return result;
}

function identityMergeResult(messages: ModelInputMessage[]): MessageMergeResult {
  return { messages, indexMap: messages.map((_, index) => index) };
}

// Replies with no tool calls, no visible content (each block is a thought or blank text): interrupted in thought (send now, stop),
// After thinking, the flow failed, and only thinking and blankness returned.
// Reason for repair: Delete the MCS placement point that was originally in the adapter's request normalization and is later than here. MCS system Click "The assistant is behind"
// Placed in front of this reply, the reply was subsequently deleted, the request became system and directly connected to user, the provider returned 400, and every subsequent request in the session failed.
// Now delete is only done here and is the first step of the projection. Strings and empty arrays are not deleted: replies with no output at all are stored as empty strings with usage.
// Reserved as an estimation anchor; every for empty arrays is always true and excluded individually (see docs/design/v2/model/assistant-block-order.md "Replying without visible content").
function isReasoningOnlyOrBlankAssistant(entry: RuntimeMessageEntry): boolean {
  if (isRuntimeAttachmentEntry(entry)) return false;
  const { role, content, toolCalls } = entry.message;
  if (role !== "assistant" || (toolCalls?.length ?? 0) > 0) return false;
  if (typeof content === "string" || content.length === 0) return false;
  return content.every(
    (block) =>
      block.type === "reasoning" ||
      (block.type === "text" &&
        (block.text.trim().length === 0 ||
          block.text.trim() === EMPTY_ASSISTANT_CONTENT_PLACEHOLDER)),
  );
}

interface AttachmentReorderResult {
  entries: RuntimeMessageEntry[];
  bubbledAttachmentEntryCount: number;
}

function reorderAttachmentLikeEntries(
  entries: readonly RuntimeMessageEntry[],
): AttachmentReorderResult {
  const result: RuntimeMessageEntry[] = [];
  const pending: RuntimeMessageEntry[] = [];
  let bubbledAttachmentEntryCount = 0;

  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]!;
    if (isAttachmentLikeUserEntry(entry)) {
      pending.push(entry);
      continue;
    }

    // The stopping point is assistant / system / tool result; normal user input is not a stopping point (except for mid-stream messages, see below).
    if (!isRuntimeAttachmentEntry(entry) && isBubbleStop(entry.message) && pending.length > 0) {
      result.push(...pending);
      bubbledAttachmentEntryCount += pending.length;
      pending.length = 0;
    }
    // The mid-stream message does not cross the normal user input: it and the attachments generated after it stay behind the input, and the previously generated attachments continue to bubble up.
    // Reason for repair: send-now starts a new round when there is no output in the preempted round, and user_steer bubbles to the preempted prompt.
    // Previously, the last thing the model read was the old instruction that had been superseded. Pending is in reverse order, with the last intermediate message being generated earliest.
    if (isUserTurnInput(entry)) {
      const staying = pending.splice(0, pending.findLastIndex(isMidTurnInput) + 1);
      result.push(...staying);
      bubbledAttachmentEntryCount += staying.length;
    }
    result.push(entry);
  }

  if (pending.length > 0) {
    result.push(...pending);
    bubbledAttachmentEntryCount += pending.length;
  }

  result.reverse();
  return { entries: result, bubbledAttachmentEntryCount };
}

function isAttachmentLikeUserEntry(entry: RuntimeMessageEntry): boolean {
  // In-flight messages are processed by attachment, bubble up with other attachments and maintain the order of generation;
  // The input does not serve as a stopping point, nor will subsequent announcements cross it.
  if (isMidTurnInput(entry)) return true;
  if (isPresentedInput(entry)) return false;
  if (isRuntimeAttachmentEntry(entry)) {
    const source = entry.metadata.source;
    if (!isKnownSystemReminderSource(source)) return false;
    if (NON_BUBBLING_ATTACHMENT_SOURCES.has(source)) return false;
    const descriptor = getSystemReminderDescriptor(source);
    if (descriptor.channel === "history_continuity") return false;
    return (
      descriptor.isMeta &&
      descriptor.providerVisibility === "provider_visible" &&
      descriptor.channel !== "tool_result" &&
      descriptor.channel !== "real_user"
    );
  }

  if (entry.message.role !== "user") return false;
  if (isToolResultUserMessage(entry.message)) return false;
  const source = entry.metadata?.source;
  if (!source || source === "real_user") return false;
  if (source === "legacy_synthetic") return true;
  if (!isKnownSystemReminderSource(source)) return false;
  if (isMidConversationSystemSource(source)) return false;

  const descriptor = getSystemReminderDescriptor(source);
  if (descriptor.channel === "history_continuity") return false;
  return (
    descriptor.isMeta &&
    descriptor.providerVisibility === "provider_visible" &&
    descriptor.channel !== "tool_result" &&
    descriptor.channel !== "real_user"
  );
}

function isBubbleStop(message: ModelInputMessage): boolean {
  return (
    message.role === "system" ||
    message.role === "assistant" ||
    message.role === "tool" ||
    isToolResultUserMessage(message)
  );
}

function renderProjectedEntryToModelMessage(
  entry: ProjectedRuntimeMessageEntry,
): ModelInputMessage {
  if (isRuntimeAttachmentEntry(entry)) {
    const source = entry.metadata.source;
    if (!isKnownSystemReminderSource(source)) {
      throw new Error(`Attachment source ${source} is not a system reminder source`);
    }
    const message: ModelInputMessage = {
      role: "user",
      // The incoming payload may also contain a closing tag; it is escaped when packaged by the provider, and the original text of the canonical remains unchanged.
      content: wrapSystemReminderForSource(source, entry.content),
    };
    if (entry.cacheControl) {
      message.cacheControl = { ...entry.cacheControl };
    }
    return message;
  }
  const message = cloneModelInputMessage(entry.message);
  // Internal history uses target identity; only restores real model wrapper in existing provider render.
  for (let index = 0; index < (message.toolCalls?.length ?? 0); index++) {
    message.toolCalls![index] = toModelToolCall(message.toolCalls![index]!);
  }
  if (message.modelCallWrapper) {
    message.toolName = message.modelCallWrapper;
    delete message.modelCallWrapper;
  }
  return message;
}

// Adjacent user message merging rules: the user input message, the file text filled in by compaction, and the user text immediately before the Continue prompt end with a newline;
// The attachment is not added when merged into the previous one. Line breaks are padded by position, regardless of the source of the previous block; tool result is not text, so it is not padded.
// If it ends with a newline, it will no longer be complemented, and the projection will keep its own output idempotent.
function separateUserTextBeforeUserInput(
  messages: ModelInputMessage[],
  entries: readonly (ProjectedRuntimeMessageEntry | undefined)[],
): ModelInputMessage[] {
  for (let index = 1; index < messages.length; index++) {
    const previous = messages[index - 1]!;
    const entry = entries[index];
    if (!entry || !startsWithText(messages[index]!.content)) continue;
    if (
      !isUserInputMessage(entry) &&
      !isOutputTokenContinuation(entry) &&
      !isCompactFileRestoreEntry(entry)
    ) {
      continue;
    }
    if (previous.role !== "user" || isToolResultUserMessage(previous)) continue;
    messages[index - 1] = { ...previous, content: appendNewlineToLastText(previous.content) };
  }
  return messages;
}

// The Continue prompt appended after the output reaches the upper limit is not counted as user input, but it will also be directly connected after the user text: the previous reply only contains thoughts,
// Removed; zero output truncation leaves no assistant; reminder bubbles in front of it.
// Reason for repair: After deleting and moving to the first step of projection, it was originally not given a new line, and the two paragraphs of text were connected together when they were combined into one message.
// ("Original text Output token limit hit..."); When deleting the original adapter, it merges user and adds new lines.
// Continue is identified by metadata.source after persistence, and the criteria for live and cold recovery are the same.
function isOutputTokenContinuation(entry: ProjectedRuntimeMessageEntry): boolean {
  return (
    !isRuntimeAttachmentEntry(entry) && entry.metadata?.source === OUTPUT_TOKEN_CONTINUATION_SOURCE
  );
}

function startsWithText(content: ModelMessageContent): boolean {
  return typeof content === "string" || content[0]?.type === "text";
}

function appendNewlineToLastText(content: ModelMessageContent): ModelMessageContent {
  if (typeof content === "string") return content.endsWith("\n") ? content : `${content}\n`;
  const last = content.at(-1);
  if (last?.type !== "text" || last.text.endsWith("\n")) return content;
  return [...content.slice(0, -1), { ...last, text: `${last.text}\n` }];
}

interface MessageMergeResult {
  messages: ModelInputMessage[];
  indexMap: number[];
}

function composeIndexMap(first: readonly number[], second: MessageMergeResult): MessageMergeResult {
  return { messages: second.messages, indexMap: first.map((index) => second.indexMap[index]!) };
}

// The user-side reminder immediately following the tool result merges the contents of the last tool result in the group.
// MCS only decides which reminders stay on the user side and does not change this rule. Stops when encountering the first uncollapsed message.
function foldRemindersIntoToolResults(
  messages: readonly ModelInputMessage[],
  entries: readonly (ProjectedRuntimeMessageEntry | undefined)[],
): MessageMergeResult {
  const result: ModelInputMessage[] = [];
  const indexMap: number[] = [];
  for (const [index, message] of messages.entries()) {
    const previous = result.at(-1);
    const entry = entries[index];
    const content =
      previous?.role === "tool" && entry && isFoldableReminder(entry, message)
        ? foldIntoToolResultContent(previous.content, message.content)
        : undefined;
    if (previous && content) {
      const cacheControl = message.cacheControl ?? previous.cacheControl;
      result[result.length - 1] = {
        ...previous,
        content,
        ...(cacheControl ? { cacheControl: { ...cacheControl } } : {}),
      };
      indexMap.push(result.length - 1);
      continue;
    }
    indexMap.push(result.length);
    result.push(message);
  }
  return { messages: result, indexMap };
}

// In-flight messages are processed as attachments and are also merged; in-flight messages with media are not merged.
// MCS downgrade blocks are not folded; legacy_synthetic also carries old background notifications and compact digests, which are also not folded.
// The file text added by compaction is merged according to ordinary user messages, and the tool result at the end of the reserved section is not merged.
function isFoldableReminder(
  entry: ProjectedRuntimeMessageEntry,
  message: ModelInputMessage,
): boolean {
  if (message.role !== "user" || isToolResultUserMessage(message)) return false;
  if (typeof message.content !== "string" && message.content.some((b) => b.type !== "text")) {
    return false;
  }
  if (isCompactFileRestoreEntry(entry)) return false;
  if (isRuntimeAttachmentEntry(entry)) return true;
  if (isPresentedInput(entry)) return false;
  return isReminderMessage(entry);
}

// Reason for repair: The supplementary text was projected as a normal attachment. When the reserved section of auto/reactive ends with tool result, it will be merged into that tool result.
// There is no line break between the two bodies; the complement for reading the file should be the independent user text after the tool result, in the same way as ordinary user messages are merged.
function isCompactFileRestoreEntry(entry: ProjectedRuntimeMessageEntry): boolean {
  return (
    isRuntimeAttachmentEntry(entry) && entry.metadata.source === "resume_referenced_session_context"
  );
}

function foldIntoToolResultContent(
  toolContent: ModelMessageContent,
  reminder: ModelMessageContent,
): ModelMessageContent | undefined {
  const reminderBlocks = modelContentToMergeBlocks(reminder);
  if (typeof toolContent === "string") {
    return [
      toolContent,
      ...reminderBlocks.map((block) => (block.type === "text" ? block.text : "")),
    ]
      .map((text) => text.trim())
      .filter(Boolean)
      .join("\n\n");
  }
  if (toolContent.some((block) => block.type === "tool_reference")) return undefined;
  return [...appendNewlineToLastTextBlock(toolContent), ...reminderBlocks];
}

function appendNewlineToLastTextBlock(
  content: ModelMessageContentBlock[],
): ModelMessageContentBlock[] {
  const last = content.at(-1);
  if (last?.type !== "text") return content;
  return [...content.slice(0, -1), { ...last, text: `${last.text}\n` }];
}

function mergeAdjacentUserMessages(messages: readonly ModelInputMessage[]): MessageMergeResult {
  const merged: ModelInputMessage[] = [];
  const indexMap: number[] = [];

  for (let index = 0; index < messages.length; index++) {
    const message = messages[index]!;
    const previous = merged.at(-1);
    if (previous && canMergeAdjacentUserMessages(previous, message)) {
      const mergedIndex = merged.length - 1;
      merged[mergedIndex] = mergeUserMessages(previous, message);
      indexMap[index] = mergedIndex;
      continue;
    }

    indexMap[index] = merged.length;
    merged.push(message);
  }

  return { messages: merged, indexMap };
}

function appendToolSearchSuccessMessages(
  messages: readonly ModelInputMessage[],
  loadedToolCallIds?: ReadonlySet<string>,
): MessageMergeResult {
  if (!loadedToolCallIds?.size)
    return { messages: [...messages], indexMap: messages.map((_, index) => index) };
  const result: ModelInputMessage[] = [];
  const indexMap: number[] = [];
  let pendingLoaded = 0;
  for (const [index, message] of messages.entries()) {
    indexMap.push(result.length);
    result.push(message);
    if (message.role === "tool" && message.toolCallId && loadedToolCallIds.has(message.toolCallId))
      pendingLoaded++;
    // Success prompts are derived only in the final projection; the entire batch of tool results must be contiguous and cannot be split by prompts.
    if (messages[index + 1]?.role !== "tool") {
      while (pendingLoaded > 0) {
        result.push({ role: "user", content: TOOL_SEARCH_LOADED_MESSAGE });
        pendingLoaded--;
      }
    }
  }
  return { messages: result, indexMap };
}

function canMergeAdjacentUserMessages(
  previous: ModelInputMessage,
  next: ModelInputMessage,
): boolean {
  if (previous.role !== "user" || next.role !== "user") return false;
  return !isToolResultUserMessage(previous) && !isToolResultUserMessage(next);
}

function mergeUserMessages(
  previous: ModelInputMessage,
  next: ModelInputMessage,
): ModelInputMessage {
  const merged: ModelInputMessage = {
    role: "user",
    content: mergeUserContent(previous.content, next.content),
  };
  const cacheControl = next.cacheControl ?? previous.cacheControl;
  if (cacheControl) merged.cacheControl = { ...cacheControl };
  return merged;
}

function mergeUserContent(
  previous: ModelMessageContent,
  next: ModelMessageContent,
): ModelMessageContentBlock[] {
  const previousBlocks = modelContentToMergeBlocks(previous);
  const nextBlocks = modelContentToMergeBlocks(next);
  const previousLast = previousBlocks.at(-1);
  const nextFirst = nextBlocks[0];

  if (previousLast?.type === "text" && nextFirst?.type === "text") {
    previousBlocks[previousBlocks.length - 1] = {
      ...previousLast,
      text: `${previousLast.text}\n`,
    };
  }

  return [...previousBlocks, ...nextBlocks];
}

function modelContentToMergeBlocks(content: ModelMessageContent): ModelMessageContentBlock[] {
  if (typeof content === "string") {
    return [{ type: "text", text: content }];
  }
  return cloneModelMessageContent(content) as ModelMessageContentBlock[];
}

function finalizeLatestNonSystemMessageCacheControl(
  messages: ModelInputMessage[],
  options: { skipCacheWrite?: boolean } = {},
): number | undefined {
  clearNonSystemMessageCacheControl(messages);

  const latestIndex = findPreviousNonSystemMessageIndex(messages, messages.length - 1);
  if (latestIndex === undefined) return undefined;

  // But not as a cache write breakpoint, the marker should be moved forward to the real context before the compact prompt.
  const cacheControlIndex =
    options.skipCacheWrite === true
      ? findPreviousNonSystemMessageIndex(messages, latestIndex - 1)
      : latestIndex;
  if (cacheControlIndex === undefined) return undefined;

  const message = messages[cacheControlIndex]!;
  messages[cacheControlIndex] = {
    ...message,
    cacheControl: { type: "ephemeral" },
  };
  return cacheControlIndex;
}

function findPreviousNonSystemMessageIndex(
  messages: readonly ModelInputMessage[],
  startIndex: number,
): number | undefined {
  for (let index = Math.min(startIndex, messages.length - 1); index >= 0; index--) {
    if (messages[index]?.role !== "system") return index;
  }
  return undefined;
}

function clearNonSystemMessageCacheControl(messages: ModelInputMessage[]): void {
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index]!;
    if (message.role === "system" || !message.cacheControl) continue;
    const { cacheControl: _cacheControl, ...messageWithoutCacheControl } = message;
    messages[index] = messageWithoutCacheControl;
  }
}
