import {
  createMessageId,
  createModelId,
  createModelProviderId,
  createPartId,
  modelMessageContentToText,
  traceContextToLogContext,
  type MessageId,
  type MessageProjectionAnchor,
  type MessageWithParts,
  type Model,
  type TraceContext,
} from "@pixcode/contracts";
import {
  INTERRUPT_MARKER_SOURCE,
  OUTPUT_TOKEN_CONTINUATION_SOURCE,
  isRuntimeAttachmentEntry,
  type RuntimeMessageEntry,
  type RuntimeMessageMetadata,
} from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";

/** Hidden records of ordinary user text: the body is the original text of the message, not the system-reminder attachment. */
const PLAIN_TEXT_REMINDER_SOURCES: ReadonlySet<string> = new Set([
  INTERRUPT_MARKER_SOURCE,
  OUTPUT_TOKEN_CONTINUATION_SOURCE,
]);

/**
 * Normal collection and compact share the same hidden reminder placement, and the text and runtime metadata are written in the same text part.
 * Returns an entry with time: the row's time.created is the same as the entry time, the caller submits this copy, and the entry read back by cold recovery is the same as live.
 */
export async function persistRuntimeReminderMessage<T extends RuntimeMessageEntry>(
  this: AgentRuntimeInternal,
  entry: T,
  traceContext: TraceContext,
  options: RuntimeReminderMessageOptions = {},
): Promise<T> {
  const timed: T =
    entry.time === undefined ? { ...entry, time: options.created ?? this.now().getTime() } : entry;
  if (!this.sessionStore) return timed;
  const record = buildRuntimeReminderMessage(this, timed, options);
  if (!record) return timed;
  try {
    await this.persistMessage(record.info, traceContext);
    for (const part of record.parts) await this.persistPart(part, traceContext);
    return timed;
  } catch (error) {
    await removeRuntimePersistenceMessagesBestEffort.call(this, [record.info.id], traceContext);
    throw error;
  }
}

interface RuntimeReminderMessageOptions {
  created?: number;
  model?: Model;
  anchor?: MessageProjectionAnchor;
}

/** Only build hidden reminder records, not write them; compact uses it to hand the entire set of records to the same transaction. */
export function buildRuntimeReminderMessage(
  runtime: AgentRuntimeInternal,
  entry: RuntimeMessageEntry,
  options: RuntimeReminderMessageOptions = {},
): MessageWithParts | undefined {
  if (!entry.metadata) return;
  // The interruption mark and Continue are ordinary user texts, not system-reminder attachments, and the text is the message text.
  const content = isRuntimeAttachmentEntry(entry)
    ? entry.content
    : entry.metadata.toolSearchAnnouncement ||
        PLAIN_TEXT_REMINDER_SOURCES.has(entry.metadata.source)
      ? modelMessageContentToText(entry.message.content)
      : undefined;
  if (content === undefined) return;

  // When the entry has time, the same time is used, and the entry time read back by cold recovery is the same as live.
  const created = options.created ?? entry.time ?? Date.now();
  const messageID = createMessageId();
  return {
    info: {
      id: messageID,
      sessionID: runtime.sessionId,
      role: "user",
      time: { created },
      agent: runtime.config.agentName ?? "pixcode-agent",
      metadata: reminderPartMetadata(entry.metadata),
      modelSelection: resolvePersistedReminderModel(runtime, options.model),
      ...(options.anchor ? { anchor: options.anchor } : {}),
      semantics: {
        origin: "agent_runtime",
        kind: "system_reminder",
        source: entry.metadata.source,
        uiVisibility: "hidden",
        providerVisibility: "visible",
        transcriptVisibility: "hidden",
      },
      synthetic: true,
      // The tool list and system prompt are only written on the user input record: there are many hidden reminders, and saving a copy of each will cause the database to expand repeatedly.
      visibility: "model-only",
    },
    parts: [
      {
        id: createPartId(),
        sessionID: runtime.sessionId,
        messageID,
        type: "text",
        text: content,
        synthetic: true,
        time: { start: created, end: created },
        metadata: reminderPartMetadata(entry.metadata),
      },
    ],
  };
}

export function resolvePersistedReminderModel(runtime: AgentRuntimeInternal, model?: Model) {
  if (model) return { providerId: model.providerId, modelId: model.modelId };
  const selection = runtime.getSessionModelSelection();
  return selection
    ? {
        providerId: createModelProviderId(selection.providerId),
        modelId: createModelId(selection.modelId),
      }
    : undefined;
}

export async function removeRuntimePersistenceMessagesBestEffort(
  this: AgentRuntimeInternal,
  messageIds: readonly MessageId[],
  traceContext: TraceContext,
): Promise<void> {
  if (!this.sessionStore) return;
  for (const rollbackMessageId of new Set(messageIds)) {
    try {
      await this.sessionStore.removeMessage({
        sessionID: this.sessionId,
        messageID: rollbackMessageId,
      });
    } catch (cleanupError) {
      this.logger?.warn("Runtime message persistence cleanup failed", {
        ...traceContextToLogContext(traceContext),
        errorMessage: cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
        event: "runtime.persistence.cleanup_failed",
        messageId: rollbackMessageId,
        module: "core.runtime",
      });
    }
  }
}

function reminderPartMetadata(runtimeMessage: RuntimeMessageMetadata): Record<string, unknown> {
  return { runtimeMessage, source: runtimeMessage.source, visibility: "model-only" };
}
