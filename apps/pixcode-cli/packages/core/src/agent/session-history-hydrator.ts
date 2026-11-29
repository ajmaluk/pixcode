import { genUiModelContextSchema, type GenUiModelContext } from "@pixcode/shared/gen-ui";
import { attachGenUiContext, normalizeGenUiInput } from "./message-history.js";
import { ModelCallWrapperSchema, ToolSearchDeliverySchema } from "@pixcode/contracts";
import {
  hydrateToolSearchContent,
  hydrateCompactDiscovery,
  hydrateToolSearchAnnouncement,
  hydrateToolSearchMcpDelta,
} from "./tool-search-hydration.js";
import {
  isToolSearchAnnouncementMetadata,
  parseToolSearchHiddenNames,
} from "../tool/search/history.js";
import { parseAgentListingDelta } from "./agent-listing-metadata.js";
import { parseSkillsListingDelta } from "../skills/listing-metadata.js";
import { parseEnvironmentAnnouncement } from "../context/sections/env-info.js";
import { parseInstructionAnnouncement } from "../context/sections/instruction-files.js";
import { runtimeInputMetadata } from "./runtime-input-presentation.js";
// ============================================================
// Session History Hydration - rebuild provider-visible context
// ============================================================

import {
  STREAM_RECOVERY_DISCARDED_ERROR_NAME,
  hasOrderedAssistantBlocks,
  isBrowserTurnScreenshotPart,
  modelMessageContentToText,
  selectActiveConversationBranch,
} from "@pixcode/contracts";
import type {
  Logger,
  MessagePart,
  MessageWithParts,
  ModelMessageContentBlock,
  ModelReasoningContentBlock,
  MessageId,
  ToolArtifactStorePort,
  ToolPart,
} from "@pixcode/contracts";
import {
  getSystemReminderDescriptor,
  wrapSystemReminderForSource,
  type SystemReminderSource,
} from "../system-reminder/source.js";
import { persistedTokenUsageBaseline } from "./message-history-usage.js";
import {
  isProviderExecutedToolPartMetadata,
  withCompactGroupKey,
} from "../runtime/provider-tool-rounds/contract.js";
import {
  buildAssistantEntries,
  createRuntimeAssistantEntry,
  createRuntimeToolResultEntry,
  INTERRUPT_MARKER_SOURCE,
  OUTPUT_TOKEN_CONTINUATION_SOURCE,
  isKnownSystemReminderSource,
  legacySyntheticRuntimeMetadata,
  realUserRuntimeMetadata,
  buildUserMessageEntries,
  type UserMessageAttachment,
  systemReminderAttachmentEntry,
  systemReminderRuntimeMetadata,
  todoReminderRuntimeMetadata,
  withSignedReasoningReset,
  type MessageHistory,
  type RuntimeMessageEntry,
  type RuntimeMessageMetadata,
  type RuntimeMessageSource,
  type AssistantHistoryBlock,
  type ToolCallInput,
} from "./message-history.js";
import { compactActiveSessionMessages, isActiveCompactionBoundaryPart } from "./compact-session.js";
import { filePartToContentBlock, projectPersistedToolMediaContent } from "./file-part-hydration.js";
import { selectToolPartsForHistory } from "./tool-part-order.js";

const INTERRUPTED_TOOL_RESULT = "[Tool execution was interrupted before resume]";

export interface SessionHistoryHydrationResult {
  appliedMessageCount: number;
  interruptedToolCount: number;
  messageCount: number;
  partCount: number;
}

export async function hydrateMessageHistoryFromSession(input: {
  logger?: Logger;
  artifactStore?: ToolArtifactStorePort;
  branchCutAfterMessageId?: MessageId;
  history: MessageHistory;
  messages: MessageWithParts[];
  rewindCreatedMessageId?: MessageId;
  rewindKeptMessageIds?: readonly MessageId[];
  rewindTargetMessageId?: MessageId;
}): Promise<SessionHistoryHydrationResult> {
  const activeMessages = activeSessionMessages(input.messages, {
    branchCutAfterMessageId: input.branchCutAfterMessageId,
    rewindCreatedMessageId: input.rewindCreatedMessageId,
    rewindKeptMessageIds: input.rewindKeptMessageIds,
    rewindTargetMessageId: input.rewindTargetMessageId,
  });
  let appliedMessageCount = 0,
    interruptedToolCount = 0,
    partCount = 0;

  for (const message of activeMessages) {
    // The old topic background has been replaced by a viewable text attachment; the storage record is preserved, but the injection cannot be re-hidden on restore.
    if (
      message.info.role === "user" &&
      message.info.synthetic &&
      message.info.source === "bot_topic_context"
    )
      continue;
    const parts = dedupeParts(message.parts).filter(
      (part) =>
        !(
          part.type === "text" &&
          part.synthetic &&
          (metadataFromSyntheticTextPart(part).source === "bot_topic_context" ||
            // The old state text contains the instructions for the removed tool, only filters the recovery projection, and does not overwrite the storage.
            part.metadata?.source === "mcp_server_status" ||
            (isRecord(part.metadata?.runtimeMessage) &&
              part.metadata.runtimeMessage.source === "mcp_server_status"))
        ),
    );
    partCount += parts.length;
    // The entry time is the time of this persistent record (assistant is the completion time), which corresponds to the time when live is added to the history;
    // Silent reminder click it to time (meta-user-context.md "Silent-turn reminder").
    // TODO (silent-reminder-entry-time): assistant with tool call, live records the time before the tool is executed, time.completed is used in the tool
    // Write after settlement, one tool batch later after cold recovery. There is no "response end" moment in db. See the plan and trade-offs.
    // docs/issues/silent-reminder-entry-time/01-tool-call-response-time-after-cold-resume.md.
    const time =
      message.info.role === "assistant"
        ? (message.info.time.completed ?? message.info.time.created)
        : message.info.time.created;
    const timed = <T extends RuntimeMessageEntry>(entries: T[]): T[] =>
      entries.map((entry) => ({ ...entry, time }));

    if (message.info.role === "user") {
      const sharedContextStatus =
        message.info.source === "shared_context" &&
        message.info.metadata &&
        typeof message.info.metadata === "object"
          ? (message.info.metadata as Record<string, unknown>).sharedContextStatus
          : undefined;
      if (
        message.info.source === "shared_context" &&
        sharedContextStatus !== undefined &&
        sharedContextStatus !== "attached"
      ) {
        // The pending/reserved context of Share handover is only a local candidate and cannot be used for the first time by the user.
        // Sneakly enter the provider history before sending; explicitly inject it once by the runtime after attaching.
        continue;
      }
      // Session persistence is raw synthetic notice, if the hydrate phase is packaged in advance
      // user <system-reminder>, subsequent mid-conversation system projection will lose attachment source.
      const syntheticAttachment = syntheticSystemReminderAttachmentFromParts(parts);
      if (syntheticAttachment) {
        input.history.addEntries(timed([syntheticAttachment]));
        appliedMessageCount++;
        continue;
      }

      const intent =
        message.info.metadata?.conversationInputIntent ?? message.info.metadata?.inputIntent;
      const context = genUiModelContextSchema.safeParse(
        intent && typeof intent === "object"
          ? (intent as Record<string, unknown>).genUiContext
          : undefined,
      );
      const presentation = runtimeInputMetadata(
        (message.info.metadata as Record<string, unknown> | undefined)?.inputPresentation,
      );
      const entries = await userEntriesFromParts(
        parts,
        input.artifactStore,
        context.success ? context.data : undefined,
        // Each notification of the idle batch is a text part, read back in chunks, with the same content as the live write.
        presentation?.inputPresentation === "task_notification",
      );
      if (entries.length === 0) continue;
      const boundaryPart = parts.find(isActiveCompactionBoundaryPart);
      const compactBoundary =
        boundaryPart?.type === "compaction"
          ? hydrateCompactDiscovery(boundaryPart.compactBoundary)
          : undefined;
      if (compactBoundary && entries[0]) {
        entries[0] = {
          ...entries[0],
          metadata: {
            ...legacySyntheticRuntimeMetadata(),
            ...entries[0].metadata,
            compactBoundary,
          },
        };
      }
      const delivery = ToolSearchDeliverySchema.safeParse(
        message.info.metadata?.toolSearchDelivery,
      ).data;
      if (boundaryPart && delivery && entries[0] && entries[0].kind !== "attachment")
        entries[0] = { ...entries[0], toolSearchDelivery: delivery };
      input.history.addEntries(
        timed(
          presentation
            ? entries.map((entry) =>
                entry.kind === "attachment"
                  ? entry
                  : { ...entry, metadata: { ...entry.metadata, ...presentation } },
              )
            : entries,
        ),
      );
      appliedMessageCount++;
      continue;
    }

    // Interruption and retry/Execution model rollback invalidated attempt: text, reflections, and server-side built-in tool rounds never enter live history
    // (The server round is placed in advance in the stream), cold recovery must also be eliminated; local tool calls and results that have been settled before are returned
    // Submitted to live history, keep it. You cannot rely on the implicit premise that "the invalidated message happens to not have these parts".
    // The browser wheel end screenshot part is only for display, live will never put it into the model history. Previously cold recovery would turn it into a
    // The tool call plus results in a cold recovery request that is different from live; it is skipped here and the UI is still displayed from the original parts.
    const assistantParts = (
      message.info.error?.name === STREAM_RECOVERY_DISCARDED_ERROR_NAME
        ? parts.filter(
            (part) =>
              part.type !== "text" &&
              part.type !== "reasoning" &&
              !(isToolPart(part) && isProviderExecutedToolPartMetadata(part.metadata)),
          )
        : parts
    ).filter((part) => !isBrowserTurnScreenshotPart(part));

    const assistantModel =
      message.info.modelId && message.info.providerId
        ? { modelId: message.info.modelId, providerId: message.info.providerId }
        : undefined;

    // The successful step after signature repair: mark the first assistant that was detached from this message, consistent with the live submission.
    const markRepaired = (entries: RuntimeMessageEntry[]) =>
      message.info.metadata?.signedReasoningReset === true
        ? withSignedReasoningReset(entries)
        : entries;

    if (hasOrderedAssistantBlocks(assistantParts)) {
      // Ordered messages share buildAssistantEntries with live (docs/design/v2/model/assistant-block-order.md).
      const toolParts = selectToolPartsForHistory(
        assistantParts.filter(
          (part): part is ToolPart =>
            isToolPart(part) && !isProviderExecutedToolPartMetadata(part.metadata),
        ),
      );
      const entries = buildAssistantEntries({
        blocks: [
          ...orderedContentBlocksFromParts(assistantParts),
          ...assistantParts.filter(isToolPart).flatMap((part): AssistantHistoryBlock[] =>
            isProviderExecutedToolPartMetadata(part.metadata)
              ? [
                  {
                    kind: "provider_tool",
                    call: {
                      id: part.callID,
                      input: part.state.input,
                      name: part.tool,
                      blockIndex: part.blockIndex,
                    },
                    result: providerToolResultFromPart(part),
                  },
                ]
              : [],
          ),
          ...toolParts.map(
            (part): AssistantHistoryBlock => ({
              kind: "tool",
              call: { ...toolCallInputFromPart(part), blockIndex: part.blockIndex },
            }),
          ),
        ],
        model: assistantModel,
        tokens: message.info.tokens,
        groupKey: message.info.id,
        keepEmptyFinal: persistedTokenUsageBaseline(message.info.tokens) !== undefined,
      });
      if (entries.length === 0) continue;
      // Reason for repair: The ordered branch was not attached to the delivered definition, and the cold recovery request lost the definition that still needs to be retained after removal, and the definition in the history
      // tool_reference is also overridden as invalid. Consistent with live commits (commitTurnRequestEntries),
      // Hang on the first non-empty assistant entry.
      const delivery = ToolSearchDeliverySchema.safeParse(
        message.info.metadata?.toolSearchDelivery,
      ).data;
      const deliveryIndex = delivery
        ? entries.findIndex(
            (entry) =>
              entry.message.role === "assistant" &&
              (entry.message.content.length > 0 || (entry.message.toolCalls?.length ?? 0) > 0),
          )
        : -1;
      if (delivery && deliveryIndex >= 0)
        entries[deliveryIndex] = { ...entries[deliveryIndex]!, toolSearchDelivery: delivery };
      input.history.addEntries(timed(markRepaired(entries)));
      appliedMessageCount++;
      interruptedToolCount += await addToolResultsFromParts(input, toolParts, time);
      continue;
    }
    // The built-in tools on the server are placed in the stream in order: the reasoning/text before the tool part belongs to the same round.
    // Consistent with live history, each round of playback is assistant(text, [tool]) + tool(result), and the rest follows the original logic.
    const { rounds: providerRounds, remainingParts } = splitProviderToolRoundParts(assistantParts);
    // All assistant entries split from this message share the grouping key: compact. The persistence boundary is determined according to the database message, so that the number of groups on both sides is consistent.
    const compactGroupKey = providerRounds.length > 0 ? message.info.id : undefined;
    input.history.addEntries(
      timed(
        markRepaired(
          withCompactGroupKey(
            providerRounds.flatMap((round) => {
              const toolPart = round.toolPart;
              return [
                createRuntimeAssistantEntry(
                  assistantTextFromParts(round.parts),
                  [{ id: toolPart.callID, input: toolPart.state.input, name: toolPart.tool }],
                  assistantReasoningFromParts(round.parts),
                  assistantModel,
                ),
                createRuntimeToolResultEntry(
                  toolPart.callID,
                  toolPart.tool,
                  providerToolResultFromPart(toolPart).output,
                  providerToolResultFromPart(toolPart).isError,
                ),
              ];
            }),
            compactGroupKey,
          ),
        ),
      ),
    );

    const text = assistantTextFromParts(remainingParts);
    const reasoning = assistantReasoningFromParts(remainingParts);
    const toolParts = selectToolPartsForHistory(remainingParts.filter(isToolPart));
    // When there are rounds of built-in tools on the server, the persistent usage is the total of multiple rounds of requests on the server and cannot be used as a context estimation anchor;
    // Consistent with live, tokens are not attached and no empty assistant is reserved for it.
    const contextUsage = compactGroupKey ? undefined : message.info.tokens;
    // Live history will retain empty assistants with legal provider usage as estimated anchor points.
    // The old hydration is unconditionally discarded, resulting in inconsistent context estimates before and after restart.
    if (
      text.trim().length === 0 &&
      reasoning.length === 0 &&
      toolParts.length === 0 &&
      !persistedTokenUsageBaseline(contextUsage)
    ) {
      if (providerRounds.length > 0) appliedMessageCount++;
      continue;
    }

    const finalToolCalls = toolParts.map(toolCallInputFromPart);
    // The delivered tool definition is restored with this assistant; after the upstream changes the entry to the entry structure, it is still hung on the same record.
    const delivery = ToolSearchDeliverySchema.safeParse(
      message.info.metadata?.toolSearchDelivery,
    ).data;
    const assistantEntry = createRuntimeAssistantEntry(
      text,
      finalToolCalls,
      reasoning,
      assistantModel,
      contextUsage,
    );
    const finalEntries = withCompactGroupKey(
      [delivery ? { ...assistantEntry, toolSearchDelivery: delivery } : assistantEntry],
      compactGroupKey,
    );
    input.history.addEntries(
      timed(providerRounds.length > 0 ? finalEntries : markRepaired(finalEntries)),
    );
    appliedMessageCount++;

    interruptedToolCount += await addToolResultsFromParts(input, toolParts, time);
  }

  return {
    appliedMessageCount,
    interruptedToolCount,
    messageCount: activeMessages.length,
    partCount,
  };
}

async function addToolResultsFromParts(
  input: { artifactStore?: ToolArtifactStorePort; history: MessageHistory; logger?: Logger },
  toolParts: readonly ToolPart[],
  time: number,
): Promise<number> {
  let interruptedToolCount = 0;
  const addToolResult = (...args: Parameters<typeof createRuntimeToolResultEntry>) =>
    input.history.addEntries([{ ...createRuntimeToolResultEntry(...args), time }]);
  for (const part of toolParts) {
    const toolName = historyToolNameFromPart(part);
    const modelCallWrapper = modelCallWrapperFromPart(part);
    if (part.state.status === "completed") {
      // The live tool result uses structured media, but the old recovery only reads the output summary,
      // Causes loss of real media produced by Read/MCP after model switch or cold recovery.
      const attachmentBlocks = part.state.attachments
        ? await Promise.all(
            part.state.attachments.map((attachment) =>
              filePartToContentBlock(attachment, input.artifactStore),
            ),
          )
        : [];
      // Old completed parts may also have attachments; only a complete and valid layout can prove this
      // They are part of the new provider-visible media content and legacy output must be preserved when missing or corrupted.
      const projectedMediaContent =
        attachmentBlocks.length > 0
          ? projectPersistedToolMediaContent(
              part.state.metadata?.modelContentLayout,
              attachmentBlocks,
            )
          : undefined;
      const content =
        hydrateToolSearchContent(part.state.metadata?.modelContent, input.logger) ??
        projectedMediaContent ??
        part.state.output;
      // Reason for repair: It was originally fixed to pass isError=false, and the is_error in the live request was discarded after the error result was cold recovered. According to the amount deposited during settlement
      // providerIsError is restored; the old part does not have this mark, and will be played back based on the successful result, not inferred based on the output text.
      addToolResult(
        part.callID,
        toolName,
        content,
        part.state.metadata?.providerIsError === true,
        modelCallWrapper,
      );
      continue;
    }

    if (part.state.status === "error") {
      const persistedModelContent = part.state.metadata?.modelContent;
      // Live link uses ToolExecutionResult.modelContent, but old recovery logic only replays
      // For UI / Logical state.error; Prioritize the use of persistent strings and be compatible with old session.
      addToolResult(
        part.callID,
        toolName,
        typeof persistedModelContent === "string" ? persistedModelContent : part.state.error,
        true,
        modelCallWrapper,
      );
      continue;
    }

    interruptedToolCount++;
    addToolResult(part.callID, toolName, INTERRUPTED_TOOL_RESULT, true, modelCallWrapper);
  }
  return interruptedToolCount;
}

function toolCallInputFromPart(part: ToolPart): ToolCallInput {
  return {
    id: part.callID,
    input: part.state.input,
    modelCallWrapper: modelCallWrapperFromPart(part),
    name: historyToolNameFromPart(part),
  };
}

function providerToolResultFromPart(part: ToolPart): { output: string; isError: boolean } {
  return {
    output:
      part.state.status === "completed"
        ? part.state.output
        : part.state.status === "error"
          ? part.state.error
          : INTERRUPTED_TOOL_RESULT,
    isError: part.state.status === "error",
  };
}

function orderedContentBlocksFromParts(parts: MessagePart[]): AssistantHistoryBlock[] {
  const blocks: AssistantHistoryBlock[] = [];
  for (const part of parts) {
    if (part.type === "reasoning") {
      blocks.push({
        kind: "content",
        block: {
          type: "reasoning",
          text: part.text,
          providerOptions: part.metadata ? { ...part.metadata } : undefined,
          blockIndex: part.blockIndex,
        },
      });
    } else if (part.type === "text" && !part.ignored) {
      blocks.push({
        kind: "content",
        block: { type: "text", text: part.text, blockIndex: part.blockIndex },
      });
    }
  }
  return blocks;
}

export function activeSessionMessages(
  messages: MessageWithParts[],
  options: {
    branchCutAfterMessageId?: MessageId;
    includeCompactPreservedSegment?: boolean;
    rewindCreatedMessageId?: MessageId;
    rewindKeptMessageIds?: readonly MessageId[];
    rewindTargetMessageId?: MessageId;
  } = {},
): MessageWithParts[] {
  if (!options.branchCutAfterMessageId) {
    // The old data does not have branch cut and continues to use compact-first/createdMessageID compatible semantics; it cannot be
    // Historically illegal kept IDs before compaction are interpreted as new-style branches, thereby changing the existing cold recovery results.
    let legacyCompactIndex = -1;
    for (let index = messages.length - 1; index >= 0; index--) {
      if (messages[index]!.parts.some(isActiveCompactionBoundaryPart)) {
        legacyCompactIndex = index;
        break;
      }
    }
    const compactActiveMessages =
      legacyCompactIndex >= 0
        ? compactActiveSessionMessages(
            messages,
            legacyCompactIndex,
            options.includeCompactPreservedSegment !== false,
          )
        : messages;
    if (options.rewindKeptMessageIds && legacyCompactIndex >= 0) {
      const postCompactIds = new Set(
        messages.slice(legacyCompactIndex).map((message) => message.info.id),
      );
      if (!options.rewindKeptMessageIds.some((messageId) => postCompactIds.has(messageId))) {
        return compactActiveMessages;
      }
    }
    return selectActiveConversationBranch(compactActiveMessages, options);
  }

  // The last compact boundary. Reverse the order so that the kept prefix before compact can never be recovered.
  const branchActiveMessages = selectActiveConversationBranch(messages, options);
  let lastCompactionIndex = -1;
  for (let index = branchActiveMessages.length - 1; index >= 0; index--) {
    if (branchActiveMessages[index]!.parts.some(isActiveCompactionBoundaryPart)) {
      lastCompactionIndex = index;
      break;
    }
  }
  return lastCompactionIndex >= 0
    ? compactActiveSessionMessages(
        branchActiveMessages,
        lastCompactionIndex,
        options.includeCompactPreservedSegment !== false,
      )
    : branchActiveMessages;
}

function dedupeParts(parts: MessagePart[]): MessagePart[] {
  const byId = new Map<string, MessagePart>();
  for (const part of parts) {
    byId.set(part.id, part);
  }
  return [...byId.values()];
}

async function userEntriesFromParts(
  parts: MessagePart[],
  artifactStore: ToolArtifactStorePort | undefined,
  genUiContext?: GenUiModelContext,
  keepTextBlocks = false,
): Promise<RuntimeMessageEntry[]> {
  const attachments: UserMessageAttachment[] = [];
  const promptBlocks: ModelMessageContentBlock[] = [];
  const syntheticAttachmentEntries: RuntimeMessageEntry[] = [];

  for (const part of parts) {
    if (part.type === "text" && !part.ignored) {
      const syntheticAttachment = syntheticSystemReminderAttachmentFromTextPart(part);
      if (syntheticAttachment) {
        syntheticAttachmentEntries.push(syntheticAttachment);
        continue;
      }
      const input = part.synthetic
        ? { text: textPartToProviderText(part) }
        : normalizeGenUiInput(part.text, genUiContext);
      if (input.genUiContext !== undefined) genUiContext = input.genUiContext;
      promptBlocks.push({ type: "text", text: input.text });
      continue;
    }

    if (part.type === "file") {
      attachments.push({
        ...part,
        contentBlock: await filePartToContentBlock(part, artifactStore),
      });
      continue;
    }

    if (part.type === "agent") {
      promptBlocks.push({ type: "text", text: `[Selected agent: ${part.name}]` });
    }
  }

  const prompt =
    attachments.length > 0 || (keepTextBlocks && promptBlocks.length > 1)
      ? promptBlocks
      : promptBlocks
          .map((block) => (block.type === "text" ? block.text : ""))
          .filter(Boolean)
          .join("\n\n");
  const [userEntry, ...promptAttachmentEntries] = buildUserMessageEntries(prompt, attachments);
  const content = userEntry.message.content;
  const hasUserContent = modelMessageContentToText(content).trim().length > 0;
  const userMetadata = metadataFromUserParts(parts);
  // After the text attachment is restored from the original file part to prompt_attachment, the empty body
  // The real_user envelope was discarded by trim, which caused the provider history of live and resume to be inconsistent.
  // Only the Agent memory anchor is restored here; bare-empty and pure synthetic/meta users still do not generate empty messages.
  const shouldRestoreRealUserEnvelope =
    hasUserContent || (userMetadata.source === "real_user" && promptAttachmentEntries.length > 0);
  if (
    !shouldRestoreRealUserEnvelope &&
    syntheticAttachmentEntries.length === 0 &&
    promptAttachmentEntries.length === 0
  ) {
    return [];
  }
  // The page status hangs back to the corresponding input, which is the same as the hot state; when the input itself is not restored, the status is not emitted.
  return [
    ...(shouldRestoreRealUserEnvelope
      ? [
          attachGenUiContext(
            { message: { role: "user" as const, content }, metadata: userMetadata },
            genUiContext,
          ),
        ]
      : []),
    ...syntheticAttachmentEntries,
    ...promptAttachmentEntries,
  ];
}

function textPartToProviderText(part: Extract<MessagePart, { type: "text" }>): string {
  if (!part.synthetic) {
    return part.text;
  }
  if (isProviderWrappedSystemReminderText(part.text)) {
    return part.text;
  }

  const runtimeMetadata = runtimeMessageMetadataFromPartMetadata(part.metadata);
  if (runtimeMetadata?.source === "task_status" && part.metadata?.source !== "background_task") {
    return wrapSystemReminderForSource("task_status", part.text);
  }
  if (
    runtimeMetadata?.source === "queued_system_notification" ||
    part.metadata?.source === "subagent"
  ) {
    // The subagent notification also only wraps the outer layer when the provider history is restored to avoid changing the session/UI raw transcript.
    return wrapSystemReminderForSource("queued_system_notification", part.text);
  }
  return part.text;
}

type SyntheticSystemReminderAttachment = ReturnType<typeof systemReminderAttachmentEntry>;

function syntheticSystemReminderAttachmentFromParts(
  parts: MessagePart[],
): SyntheticSystemReminderAttachment | undefined {
  const visibleParts = parts.filter((part) => !(part.type === "text" && part.ignored));
  if (visibleParts.length !== 1) return undefined;

  const part = visibleParts[0]!;
  if (part.type !== "text" || !part.synthetic) return undefined;
  return syntheticSystemReminderAttachmentFromTextPart(part);
}

function syntheticSystemReminderAttachmentFromTextPart(
  part: Extract<MessagePart, { type: "text" }>,
): SyntheticSystemReminderAttachment | undefined {
  if (!part.synthetic) return undefined;
  const metadata = metadataFromSyntheticTextPart(part);
  // The settlement of directory status without text still needs to be restored, otherwise cold recovery will repeatedly announce settled pendings.
  const announcement = isToolSearchAnnouncementMetadata(metadata);
  if (part.text.trim().length === 0 && !announcement) return undefined;
  // Only the verified announcement identity is used to adapt the old packaging, and the source of the reminder is not inferred from the ordinary user text.
  const wrapped = isProviderWrappedSystemReminderText(part.text);
  if (wrapped && !announcement) return undefined;
  if (!isRestorableSystemReminderAttachmentSource(metadata.source)) return undefined;

  return {
    ...systemReminderAttachmentEntry(
      metadata.source,
      wrapped && announcement
        ? part.text
            .trim()
            .replace(/^<system-reminder>\s*/, "")
            .replace(/\s*<\/system-reminder>$/, "")
        : part.text,
    ),
    metadata,
  };
}

function isRestorableSystemReminderAttachmentSource(
  source: RuntimeMessageSource,
): source is SystemReminderSource {
  if (!isKnownSystemReminderSource(source)) return false;
  const descriptor = getSystemReminderDescriptor(source);
  return (
    descriptor.isMeta &&
    descriptor.providerVisibility === "provider_visible" &&
    descriptor.channel !== "real_user" &&
    descriptor.channel !== "tool_result"
  );
}

function isProviderWrappedSystemReminderText(text: string): boolean {
  return text.trimStart().startsWith("<system-reminder");
}

function metadataFromUserParts(parts: MessagePart[]): RuntimeMessageMetadata {
  const visibleTextParts = parts.filter(
    (part): part is Extract<MessagePart, { type: "text" }> => part.type === "text" && !part.ignored,
  );
  const hasRealUserText = visibleTextParts.some((part) => !part.synthetic);
  const hasStructuredUserPart = parts.some((part) => part.type === "file" || part.type === "agent");
  if (hasRealUserText || hasStructuredUserPart) {
    return realUserRuntimeMetadata();
  }

  const syntheticTextPart = visibleTextParts.find((part) => part.synthetic);
  if (!syntheticTextPart) {
    return realUserRuntimeMetadata();
  }

  return metadataFromSyntheticTextPart(syntheticTextPart);
}

function metadataFromSyntheticTextPart(
  part: Extract<MessagePart, { type: "text" }>,
): RuntimeMessageMetadata {
  const source = part.metadata?.source;
  if (source === "background_task" || source === "subagent_message") {
    // The runtime command carrier is aligned for direct user-like injection; even if it is used in the old persistence
    // system reminder metadata, background completion or child replies cannot be repackaged into reminders during recovery.
    return legacySyntheticRuntimeMetadata();
  }

  const persistedRuntimeMetadata = runtimeMessageMetadataFromPartMetadata(part.metadata);
  if (persistedRuntimeMetadata) {
    return persistedRuntimeMetadata;
  }

  if (source === "subagent") {
    return systemReminderRuntimeMetadata("queued_system_notification");
  }
  if (source === "todo_reminder") {
    return todoReminderRuntimeMetadata();
  }
  if (source === "goal-continuation") {
    return systemReminderRuntimeMetadata("target_continuation");
  }
  if (source === "rewind" || source === "fork") {
    return systemReminderRuntimeMetadata("rewind_notice");
  }
  if (isKnownSystemReminderSource(source)) {
    return systemReminderRuntimeMetadata(source);
  }

  return legacySyntheticRuntimeMetadata();
}

function runtimeMessageMetadataFromPartMetadata(
  metadata: Record<string, unknown> | undefined,
): RuntimeMessageMetadata | undefined {
  const runtimeMessage = metadata?.runtimeMessage;
  if (!isRecord(runtimeMessage)) return undefined;

  const presentation = runtimeInputMetadata(runtimeMessage.inputPresentation);
  if (presentation) return presentation;
  const source = runtimeMessage.source;
  if (source === "environment") {
    const environment = parseEnvironmentAnnouncement(runtimeMessage.environment);
    return { source, ...(environment ? { environment } : {}) };
  }
  if (source === "agent_listing_delta") {
    const delta = parseAgentListingDelta(runtimeMessage.agentListingDelta);
    return { source, ...(delta ? { agentListingDelta: delta } : {}) };
  }
  if (source === "skills_listing") {
    // The general branch only retains the source; if the fingerprint is lost in cold recovery, the entire list will be sent again, so the increments are parsed separately.
    const delta = parseSkillsListingDelta(runtimeMessage.skillsListingDelta);
    return { source, ...(delta ? { skillsListingDelta: delta } : {}) };
  }
  if (source === "context_prefix") {
    const instructions = parseInstructionAnnouncement(runtimeMessage.instructions);
    return { source, ...(instructions ? { instructions } : {}) };
  }
  if (source === "real_user") {
    return realUserRuntimeMetadata();
  }
  if (source === INTERRUPT_MARKER_SOURCE || source === OUTPUT_TOKEN_CONTINUATION_SOURCE) {
    return { source };
  }
  if (source === "legacy_synthetic" || source === "tool_search_announcement") {
    const announcement = hydrateToolSearchAnnouncement(runtimeMessage.toolSearchAnnouncement);
    const hiddenNames =
      announcement &&
      parseToolSearchHiddenNames(runtimeMessage.toolSearchHiddenNames, announcement);
    const mcpDelta = hydrateToolSearchMcpDelta(runtimeMessage.toolSearchMcpDelta);
    return {
      ...legacySyntheticRuntimeMetadata(),
      ...(mcpDelta ? { toolSearchMcpDelta: mcpDelta } : {}),
      ...(announcement || mcpDelta ? { source: "tool_search_announcement" as const } : {}),
      ...(announcement ? { toolSearchAnnouncement: announcement } : {}),
      ...(hiddenNames ? { toolSearchHiddenNames: hiddenNames } : {}),
    };
  }
  if (source === "todo_reminder") {
    return todoReminderRuntimeMetadata();
  }
  if (isKnownSystemReminderSource(source)) {
    return systemReminderRuntimeMetadata(source);
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assistantTextFromParts(parts: MessagePart[]): string {
  const chunks: string[] = [];

  for (const part of parts) {
    if (part.type === "text" && !part.ignored) {
      chunks.push(part.text);
    }
  }

  return chunks.join("\n\n");
}

function assistantReasoningFromParts(parts: MessagePart[]): ModelReasoningContentBlock[] {
  const blocks: ModelReasoningContentBlock[] = [];

  for (const part of parts) {
    if (part.type === "reasoning") {
      blocks.push({
        type: "reasoning",
        text: part.text,
        providerOptions: part.metadata ? { ...part.metadata } : undefined,
      });
    }
  }

  return blocks;
}

function isToolPart(part: MessagePart): part is ToolPart {
  return part.type === "tool";
}

function splitProviderToolRoundParts(parts: MessagePart[]): {
  rounds: Array<{ parts: MessagePart[]; toolPart: ToolPart }>;
  remainingParts: MessagePart[];
} {
  if (
    !parts.some((part) => isToolPart(part) && isProviderExecutedToolPartMetadata(part.metadata))
  ) {
    return { rounds: [], remainingParts: parts };
  }
  const rounds: Array<{ parts: MessagePart[]; toolPart: ToolPart }> = [];
  const remainingParts: MessagePart[] = [];
  let pending: MessagePart[] = [];
  for (const part of parts) {
    if (isToolPart(part) && isProviderExecutedToolPartMetadata(part.metadata)) {
      rounds.push({ parts: pending, toolPart: part });
      pending = [];
    } else if (part.type === "text" || part.type === "reasoning") {
      pending.push(part);
    } else {
      remainingParts.push(part);
    }
  }
  return { rounds, remainingParts: [...remainingParts, ...pending] };
}

function modelCallWrapperFromPart(part: ToolPart) {
  const parsed = ModelCallWrapperSchema.safeParse(part.metadata?.modelCallWrapper);
  return parsed.success ? parsed.data : undefined;
}

function historyToolNameFromPart(part: ToolPart): string {
  const providerToolName = part.metadata?.providerToolName;
  // Empty strings in cold hydration used to rely only on non-empty ToolPart.tool;
  // The original value must be restored based on the existence of the field, and truthy judgment cannot be used to re-overwrite the empty name into a placeholder value.
  return providerToolName !== undefined && typeof providerToolName === "string"
    ? providerToolName
    : part.tool;
}
