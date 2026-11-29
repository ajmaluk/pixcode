import { parseRuntimeInputPresentation } from "@pixcode/contracts";
import {
  INTERRUPT_MARKER_SOURCE,
  isKnownSystemReminderSource,
  isRuntimeAttachmentEntry,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import {
  formatIncomingMessage,
  inputPresentationRole,
  isMidTurnInputPresentation,
  type InputPresentationRole,
} from "../../system-reminder/incoming-message.js";
import {
  getSystemReminderDescriptor,
  wrapSystemReminderForSource,
} from "../../system-reminder/source.js";

const INCOMING_MESSAGE_SOURCE = "incoming_message";
// The separation between two adjacent notification blocks in a free batch.
const TASK_NOTIFICATION_BLOCK_SEPARATOR = "\n";

/** Projection map owned by a single request only; no canonical history or provider payload is written. */
export class ProviderEntryOrigins {
  private readonly origins = new WeakMap<RuntimeMessageEntry, readonly RuntimeMessageEntry[]>();

  get(entry: RuntimeMessageEntry): readonly RuntimeMessageEntry[] {
    return this.origins.get(entry) ?? [entry];
  }

  set(entry: RuntimeMessageEntry, inputs: readonly RuntimeMessageEntry[]): void {
    this.origins.set(
      entry,
      inputs.flatMap((input) => this.get(input)),
    );
  }

  /**
   * Position of the projected entry carrying the last real user input in the original sequence; -1 if none.
   * Reason for repair: The guide under MCS is merged into the system at the end of run, which may be queued behind the real prompt; according to the projection position
   * Taking the last entry with a real user source will select this system, and the images in the prompt will lose media budget protection.
   */
  latestRealUserIndex(
    projected: readonly RuntimeMessageEntry[],
    canonical: readonly RuntimeMessageEntry[],
  ): number {
    const latest = canonical.findLast(isCanonicalRealUser);
    return latest ? projected.findIndex((entry) => this.get(entry).includes(latest)) : -1;
  }

  representative(entry: RuntimeMessageEntry): RuntimeMessageEntry | undefined {
    const entries = this.get(entry);
    return (
      entries.findLast(isCanonicalRealUser) ??
      entries.findLast((item) => !isRuntimeAttachmentEntry(item))
    );
  }
}

function isCanonicalRealUser(entry: RuntimeMessageEntry): boolean {
  return (
    !isRuntimeAttachmentEntry(entry) &&
    entry.message.role === "user" &&
    !entry.message.toolCallId &&
    !entry.message.toolName &&
    (!entry.metadata || entry.metadata.source === "real_user")
  );
}

export function isPresentedInput(entry: RuntimeMessageEntry): boolean {
  return parseRuntimeInputPresentation(entry.metadata?.inputPresentation) !== undefined;
}

export function inputRoleOf(entry: RuntimeMessageEntry): InputPresentationRole | undefined {
  const presentation = parseRuntimeInputPresentation(entry.metadata?.inputPresentation);
  return presentation && inputPresentationRole(presentation);
}

/**
 * After projection, it is still the input of user messages (real prompts, child tasks, new round notifications).
 * Only look at the projected entry itself: intermediate messages projected into attachments and MCS downgrade blocks are not counted.
 * Do not look at the source mapping: the source of user_steer is real_user, which is not prompt after being projected into attachment.
 */
export function isUserInputMessage(entry: RuntimeMessageEntry): boolean {
  if (isRuntimeAttachmentEntry(entry) || entry.message.role !== "user") return false;
  // Intermediate messages with media can only retain the user message form, and the merging rules are still the same as attachment.
  if (entry.metadata?.source === INCOMING_MESSAGE_SOURCE) return false;
  // A compact summary is a normal user message, with the previous user text also ending in a newline.
  // Judge by compactBoundary, not by source: summary and old background notifications use legacy_synthetic.
  if (entry.metadata?.compactBoundary) return true;
  if (entry.metadata?.source === INTERRUPT_MARKER_SOURCE) return true;
  return isCanonicalRealUser(entry) || isPresentedInput(entry);
}

export function isMidTurnInput(entry: RuntimeMessageEntry): boolean {
  return inputRoleOf(entry) === "mid_turn";
}

/** The prompt input by the user: does not include mid-stream messages, child tasks, new round notifications, goal continuation, interruption markers and compact summary. */
export function isRealUserPrompt(entry: RuntimeMessageEntry): boolean {
  return isCanonicalRealUser(entry) && !isPresentedInput(entry);
}

/**
 * Enable user round input: input as ordinary user message in history (real prompt, child task, new round notification,
 * interrupt mark, compact summary). Messages in progress are attachments and do not count.
 * The reminder cadence count and the bubbling boundaries of mid-stream messages are divided according to it.
 */
export function isUserTurnInput(entry: RuntimeMessageEntry): boolean {
  return isUserInputMessage(entry) && !isMidTurnInput(entry);
}

export function projectIncomingMessageEntries(
  entries: readonly RuntimeMessageEntry[],
  origins: ProviderEntryOrigins,
): RuntimeMessageEntry[] {
  return entries.map((entry, index) => {
    if (isRuntimeAttachmentEntry(entry) || entry.message.role !== "user") return entry;
    const presentation = parseRuntimeInputPresentation(entry.metadata?.inputPresentation);
    if (!presentation) return entry;
    const content = entry.message.content;
    const media =
      typeof content === "string" ? [] : content.filter((block) => block.type !== "text");
    const textBlocks =
      typeof content === "string"
        ? [content]
        : content.flatMap((block) => (block.type === "text" ? [block.text] : []));
    // The new round of notifications is not packaged by Attachment; labels and escaping are completed at the same projection boundary to maintain user identity and original history.
    // Reason for repair: The entire idle batch originally started with <task-notification> to split the connection string back into each item, and the workflow is running.
    // Notifications that do not begin with it will be merged into the packaging of the previous one. Now each notification in the entire batch is stored as a text block, which is packaged block by block.
    // Except for the last block, there is a "\n" at the end: it is the same as the content block after merging adjacent user messages one by one, and live is consistent with cold recovery.
    if (presentation === "task_notification" && media.length === 0 && textBlocks.length > 1) {
      const projected: RuntimeMessageEntry = {
        ...entry,
        message: {
          ...entry.message,
          content: textBlocks.map((notification, blockIndex) => ({
            type: "text",
            text: `${wrapSystemReminderForSource(
              INCOMING_MESSAGE_SOURCE,
              formatIncomingMessage(notification, presentation),
            )}${blockIndex < textBlocks.length - 1 ? TASK_NOTIFICATION_BLOCK_SEPARATOR : ""}`,
          })),
        },
      };
      origins.set(projected, [entry]);
      return projected;
    }
    const body = textBlocks.join("\n");
    // The entire batch of single notifications stored in a connection string with the old version is only packaged once, the same as the published version.
    const text =
      presentation === "task_notification"
        ? wrapSystemReminderForSource(
            INCOMING_MESSAGE_SOURCE,
            formatIncomingMessage(body, presentation),
          )
        : formatIncomingMessage(body, presentation, {
            inHumanTurn:
              presentation === "task_notification_steer" && isInHumanTurn(entries, index),
          });
    // Messages in the process (including human guides) all go through attachment, and are merged into the run system under MCS.
    // Reason for repair: The human guide was projected as user text separately under MCS and moved to the end of run, together with other mid-stream messages,
    // Both the MCS level and the released version are different; the guide is an in-wheel prompt, projected according to the same rules.
    const asAttachment = isMidTurnInputPresentation(presentation);
    // Messages with pictures also need to be prefixed and explained, otherwise the model will treat them as a new user round.
    // The text block is wrapped once and placed in the first block after line wrapping, and the media follows in the original order.
    // Attachment can only be a string. The user message form is retained here and the packaging is completed here.
    const projected: RuntimeMessageEntry =
      media.length > 0
        ? {
            message: {
              ...entry.message,
              content: [
                {
                  type: "text",
                  text: asAttachment
                    ? wrapSystemReminderForSource(INCOMING_MESSAGE_SOURCE, text)
                    : text,
                },
                ...media,
              ],
            },
            metadata: asAttachment
              ? { source: INCOMING_MESSAGE_SOURCE, inputPresentation: presentation }
              : entry.metadata,
          }
        : asAttachment
          ? {
              kind: "attachment",
              content: text,
              metadata: { source: INCOMING_MESSAGE_SOURCE, inputPresentation: presentation },
            }
          : { ...entry, message: { ...entry.message, content: text } };
    origins.set(projected, [entry]);
    return projected;
  });
}

// Search forward from the notification, skipping attachment, system, reminder and other intermediate messages; encounter the real prompt first, that is, the same round.
// Not when encountering assistant, tool result or other user messages (new round notification, child task, compact summary, etc.).
function isInHumanTurn(entries: readonly RuntimeMessageEntry[], index: number): boolean {
  for (let cursor = index - 1; cursor >= 0; cursor--) {
    const entry = entries[cursor]!;
    if (isRuntimeAttachmentEntry(entry) || entry.message.role === "system") continue;
    if (entry.message.role !== "user" || entry.message.toolCallId || entry.message.toolName) {
      return false;
    }
    if (isMidTurnInput(entry) || isReminderMessage(entry)) continue;
    return isCanonicalRealUser(entry) && !isPresentedInput(entry);
  }
  return false;
}

export function isReminderMessage(entry: RuntimeMessageEntry): boolean {
  const source = entry.metadata?.source;
  if (!isKnownSystemReminderSource(source)) return false;
  const descriptor = getSystemReminderDescriptor(source);
  return descriptor.isMeta && descriptor.channel !== "real_user";
}
