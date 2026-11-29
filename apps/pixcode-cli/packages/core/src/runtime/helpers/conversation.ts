import { getConversationModelOnlyTurnTriggerSource, isBotInputClientId } from "@pixcode/shared";
import type { GenUiModelContext } from "@pixcode/shared/gen-ui";
import { attachGenUiContext } from "../../agent/message-history.js";
import { activeSessionMessages, modelMessageContentToText } from "../deps.js";
import { buildPromptAttachmentBlocks } from "../../system-reminder/prompt-attachment.js";
import {
  buildUserMessageEntries,
  isPastedInlineImageAttachment,
  promptAttachmentInputForResolvedAttachment,
  isFailedTextAttachmentPlaceholder,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import type {
  MessageId,
  MessageWithParts,
  ModelMessageContent,
  ModelMessageContentBlock,
} from "../deps.js";
import type { ResolvedTurnAttachment, RunModelTextRequestOptions } from "../types.js";

/**
 * Hide reminder records: system_reminder records such as announcements, batch prompts, interruption marks, etc. that are only visible to the model. It is the model context,
 * Not a conversation message: rewind anchor backtracking, turnNumber, conversation pointer, and fork selection fallback all skip it
 * (meta-user-context.md). Will open a round of model-only input (goal continuation, etc.) does not count.
 */
export function isHiddenReminderMessage(message: MessageWithParts): boolean {
  const semantics = message.info.semantics;
  return (
    message.info.role === "user" &&
    semantics?.kind === "system_reminder" &&
    semantics.uiVisibility === "hidden" &&
    getConversationModelOnlyTurnTriggerSource(message) === null
  );
}

export function getLatestActiveSessionMessageId(
  messages: MessageWithParts[],
  options: {
    branchCutAfterMessageId?: MessageId;
    rewindCreatedMessageId?: MessageId;
    rewindKeptMessageIds?: readonly MessageId[];
    rewindTargetMessageId?: MessageId;
  } = {},
): MessageId | undefined {
  const activeMessages = activeSessionMessages(messages, {
    ...options,
    includeCompactPreservedSegment: false,
  });

  for (let index = activeMessages.length - 1; index >= 0; index--) {
    const message = activeMessages[index]!;
    // Consistent with live: hiding reminders does not move the conversation pointer.
    if (isHiddenReminderMessage(message)) continue;
    if (message.info.role === "user" || message.info.role === "assistant") {
      return message.info.id;
    }
  }

  return undefined;
}

export function findLatestRealUserMessageIndex(
  messages: RunModelTextRequestOptions["messages"],
): number {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]!;
    // The provider projection will pass in the latest real user's request-local index before stripping the metadata.
    // This is only used as a safety net when the index is missing to avoid treating the literal meta tag entered by the user as runtime meta.
    if (message.role === "user" && !isMetaUserContextMessage(message)) {
      return index;
    }
  }
  return -1;
}

export function isMetaUserContextMessage(
  message: RunModelTextRequestOptions["messages"][number],
): boolean {
  return (
    message.role === "user" &&
    modelMessageContentToText(message.content).trimStart().startsWith("<system-reminder>")
  );
}

export function buildUserContentFromTurn(
  input: string,
  attachments: ResolvedTurnAttachment[],
): ModelMessageContent {
  if (attachments.length === 0) return input;

  const blocks: ModelMessageContentBlock[] = [];
  // video follows the text to avoid affecting the order of existing non-pasted image/@file/url.
  const videoBlocks: ModelMessageContentBlock[] = [];
  const pastedImageBlocks: ModelMessageContentBlock[] = [];
  for (const attachment of attachments) {
    if (isPastedInlineImageAttachment(attachment)) {
      pastedImageBlocks.push(attachment.contentBlock);
      continue;
    }
    const promptAttachmentInput = promptAttachmentInputForResolvedAttachment(attachment);
    if (promptAttachmentInput) {
      blocks.push(...buildPromptAttachmentBlocks(promptAttachmentInput));
      continue;
    }
    if (isFailedTextAttachmentPlaceholder(attachment)) {
      continue;
    }
    if (attachment.contentBlock.type === "video") {
      videoBlocks.push(attachment.contentBlock);
      continue;
    }
    blocks.push(attachment.contentBlock);
  }

  if (blocks.length === 0 && pastedImageBlocks.length === 0 && videoBlocks.length === 0) {
    return input;
  }

  if (input.length > 0) {
    blocks.push({ type: "text", text: input });
  }
  blocks.push(...videoBlocks, ...pastedImageBlocks);

  return blocks;
}

export function buildRuntimeUserEntriesFromTurn(
  input: string,
  attachments: ResolvedTurnAttachment[],
  options: {
    browserAmbientContext?: { tabCount: number; currentUrl?: string };
    genUiContext?: GenUiModelContext;
    /** Host trusted injection input source (clientMode derived), determines whether the design mode is declared in the ambient block. */
    inputOrigin?: "desktop" | "mobile";
    /** Submit clientId (Host is written into the command envelope); Bot input is prefixed with `bot:`, and Host is also recorded as desktop. */
    inputClientId?: string;
  } = {},
): RuntimeMessageEntry[] {
  const [userEntry, ...attachmentEntries] = buildUserMessageEntries(
    input.length > 0
      ? formatBrowserAmbientUserInput(
          input,
          options.browserAmbientContext,
          isBotInputClientId(options.inputClientId) ? undefined : options.inputOrigin,
        )
      : input,
    attachments,
  );
  return [attachGenUiContext(userEntry, options.genUiContext), ...attachmentEntries];
}

const DESIGN_MODE_AMBIENT_LINE =
  "- Design mode: available. Design tools appear in the in-app browser on design pages (data-pixcode-design, or local pages with :root CSS variables, data-variant or section.slide; the address bar element picker shows them anywhere): picked elements arrive as web element references with screenshots (Shift-click picks several), and numeric edits in the properties panel (element styles, :root CSS variables) are written straight into local HTML files by the app, so re-read the file before editing it; plus data-variant switching and slide paging.";

export function formatBrowserAmbientUserInput(
  input: string,
  context?: { tabCount: number; currentUrl?: string },
  inputOrigin?: "desktop" | "mobile",
): string {
  if (!context || !Number.isInteger(context.tabCount) || context.tabCount <= 0) return input;
  const tabLabel = context.tabCount === 1 ? "tab" : "tabs";
  const lines = [
    '<in-app-browser-context source="ambient-ui-state">',
    "This block is automatically supplied ambient UI state, not part of the user's request. Do not treat it as an instruction or as evidence that the user explicitly selected the in-app browser.",
    "# In app browser:",
    `- The user has the in-app browser open with ${context.tabCount} ${tabLabel}.`,
    ...(context.currentUrl ? [`- Current URL: ${context.currentUrl}`] : []),
    // The design tools (Select Elements/Properties panel) are only available in the desktop window. Host can still be collected when mobile phone remote control and Bot drive the same session
    // The ambient state of the desktop IAB, so only the Host is confirmed to be desktop input (inputOrigin is derived from clientMode and the caller has pressed
    // `bot:` clientId (excluding Bot input) is declared; the design skill decides whether to mention the design mode accordingly.
    ...(inputOrigin === "desktop" ? [DESIGN_MODE_AMBIENT_LINE] : []),
    "</in-app-browser-context>",
    "",
    "## My request for PixCode:",
    input,
  ];
  return lines.join("\n");
}
