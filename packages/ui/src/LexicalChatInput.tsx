/* eslint-disable max-lines */
/**
 * LexicalChatInput — Lexical-based chat input box
 *
 * Lexical-based chat input box, supports slash command and mention tag.
 * - Enter to send, Shift+Enter to wrap
 * - Support IME input
 * - Automatic height (default displays 3 lines, scrolls after exceeding)
 * - disabled state
 * - Support `/` / `@` trigger panel via SlashCommandPlugin / MentionPlugin
 *
 * The independent input display shell does not carry session orchestration logic and only makes three adaptations:
 * 1. useChatViewActiveTaskProvider comes from @/v4/activeTaskProvider.js (configuration surface reading);
 * 2. ChatComposerPasteEvent ends with the structure type exported by this file;
 * 3. The mention panel is controlled by enableMentionPanel; the slash command always reads the CLI workspace catalog.
 */
import { $getPromptMarkdown } from "@/mentions/promptSerialization.js";
import { PromptClipboardPlugin } from "@/mentions/PromptClipboardPlugin.js";
import {
  resolveComposerKeyAction,
  shouldBareEnterFallThroughToNewline,
} from "@/shortcuts/composerShortcuts.js";
import { useEffectiveShortcutBindings } from "@/shortcuts/useShortcutBindings.js";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getSelection,
  $getNodeByKey,
  $setSelection,
  $getRoot,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_BACKSPACE_COMMAND,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  CLEAR_HISTORY_COMMAND,
  COMPOSITION_END_COMMAND,
  COMPOSITION_START_COMMAND,
  HISTORY_MERGE_TAG,
  KEY_ENTER_COMMAND,
  type EditorState,
  type LexicalEditor,
  type NodeKey,
  type PointType,
  type TextNode,
} from "lexical";
import { SlashCommandPlugin } from "./SlashCommandPlugin.js";
import type { AppSlashCommand } from "./slashCommandHelpers.js";
import { MentionPlugin } from "./mentions/MentionPlugin.js";
import { useChatViewActiveTaskProvider } from "@/v4/activeTaskProvider.js";
import {
  $createPromptMentionNode,
  $isPromptMentionNode,
  PromptMentionNode,
} from "./mentions/nodes/PromptMentionNode.js";
import { logger } from "./logger.js";
import { recordInputLag } from "./lib/uiPerfArmsTelemetry.js";
import { navigatePromptHistory } from "./lib/promptHistory.js";
import { resolveMobileInputTextSizeClassName } from "@/lib/mobileTextInput.js";
import type { MentionItemData } from "@/mentions/mentionTypes.js";
import type { ComposerMentionPrefill } from "@/store/pixcodeSessionStoreTypes.js";

/** The old useChatComposer has been deleted; the paste event is closed to the smallest structure type (compatible with the ClipboardEvent structure). */
export interface ChatComposerPasteEvent {
  clipboardData: DataTransfer | null;
  preventDefault: () => void;
  stopPropagation?: () => void;
}

export interface UserInputPresence {
  raw: boolean;
  trimmed: boolean;
}

export interface LexicalChatInputHandle {
  clear: () => void;
  clearHistory: () => void;
  focus: () => void;
  getEditorState: () => EditorState;
  getMarkdown: () => string;
  getText: () => string;
  appendText: (text: string) => void;
  /**
   * Voice input: Replace "voice text" with a recognition snapshot, inserted at the cursor for the first time (docs/chat/composer-voice-input.md).
   * Text appended by the user to the end of the spoken text remains after it. Do not move the user cursor when preserveSelection.
   * Returning false indicates that the voice text itself has been modified by the user and will not be written this time.
   */
  setVoiceText: (text: string, options?: { preserveSelection?: boolean }) => boolean;
  /** Start voice input: record the cursor at this moment. When the user takes over before the first recognition result, the final text is inserted here. */
  beginVoiceText: () => void;
  /** End of voice input: Delete the voice text (Escape) when remove, otherwise keep it as normal text */
  endVoiceText: (options: { remove: boolean }) => void;
  appendFileMention: (
    label: string,
    value: string,
    markdown: string,
    data?: MentionItemData,
    trailingText?: string,
  ) => void;
  prependMentionIfMissing: (mention: ComposerMentionPrefill) => boolean;
  setMention: (mention: ComposerMentionPrefill, trailingText?: string) => void;
  insertMention: (mention: ComposerMentionPrefill, selectionState?: EditorState) => void;
  setText: (text: string) => void;
  setTextWithPluginMentions: (text: string) => void;
  setEditorStateJson: (editorStateJson: string) => void;
  setSkillMention: (skillName: string, markdown?: string, trailingText?: string) => void;
  setSlashCommandMention: (commandName: string, markdown?: string, trailingText?: string) => void;
}

interface LexicalEnterSubmitOptions {
  allowSubmitWhenEmpty?: boolean;
  ctrlKey?: boolean;
  enterSubmits: boolean;
  isComposing?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  text: string;
}

interface LexicalModifiedEnterSubmitOptions {
  allowSubmitWhenEmpty?: boolean;
  ctrlKey?: boolean;
  isComposing?: boolean;
  metaKey?: boolean;
  modifiedEnterSubmits: boolean;
  shiftKey?: boolean;
  text: string;
}

export type LexicalSubmitResult = boolean | void;

interface LeadingChineseSlashAliasInputOptions {
  data: string | null;
  inputType: string;
  isAtEditorStart: boolean;
  isComposing?: boolean;
}

const CHINESE_SLASH_ALIAS = "、";
const STANDARD_SLASH_TRIGGER = "/";

import { HISTORY_NAVIGATION_UPDATE_TAG, PROGRAMMATIC_UPDATE_TAG } from "./lib/editorUpdateTags.js";

export function shouldSubmitLexicalEnter({
  allowSubmitWhenEmpty = false,
  ctrlKey = false,
  enterSubmits,
  isComposing = false,
  metaKey = false,
  shiftKey = false,
  text,
}: LexicalEnterSubmitOptions): boolean {
  if (!enterSubmits) {
    return false;
  }
  if (shiftKey || ctrlKey || metaKey || isComposing) {
    return false;
  }
  return Boolean(text.trim() || allowSubmitWhenEmpty);
}

export function shouldSubmitLexicalModifiedEnter({
  allowSubmitWhenEmpty = false,
  ctrlKey = false,
  isComposing = false,
  metaKey = false,
  modifiedEnterSubmits,
  shiftKey = false,
  text,
}: LexicalModifiedEnterSubmitOptions): boolean {
  return (
    modifiedEnterSubmits &&
    (ctrlKey || metaKey) &&
    !shiftKey &&
    !isComposing &&
    Boolean(text.trim() || allowSubmitWhenEmpty)
  );
}

export function shouldResetLexicalEditorAfterSubmit(result: LexicalSubmitResult): boolean {
  return result !== false;
}

export function shouldNormalizeLeadingChineseSlashAliasInput({
  data,
  inputType,
  isAtEditorStart,
  isComposing = false,
}: LeadingChineseSlashAliasInputOptions): boolean {
  return (
    data === CHINESE_SLASH_ALIAS && inputType === "insertText" && isAtEditorStart && !isComposing
  );
}

/** Extract the editor content; the mention node will output markdown here */
function getEditorMarkdown(editorState: EditorState): string {
  let text = "";
  editorState.read(() => {
    text = $getPromptMarkdown();
  });
  return text;
}

function replaceEditorText(editor: LexicalEditor, text: string) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();

      // Lexical getTextContent() uses \n\n to separate paragraphs, and symmetrical processing prevents line breaks from doubling
      for (const line of text.split("\n\n")) {
        const paragraph = $createParagraphNode();
        if (line) {
          paragraph.append($createTextNode(line));
        }
        root.append(paragraph);
      }

      root.getLastChild()?.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

const INLINE_PLUGIN_MENTION_PATTERN =
  /\[@((?:\\.|[^\]])+)\]\(plugin:\/\/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+)\)/g;

function replaceEditorTextWithPluginMentions(editor: LexicalEditor, text: string) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      for (const line of text.split("\n\n")) {
        const paragraph = $createParagraphNode();
        let cursor = 0;
        for (const match of line.matchAll(INLINE_PLUGIN_MENTION_PATTERN)) {
          const start = match.index ?? 0;
          if (start > cursor) paragraph.append($createTextNode(line.slice(cursor, start)));
          const markdown = match[0];
          const label = match[1]?.replaceAll("\\]", "]").replaceAll("\\[", "[") ?? "";
          const pluginId = match[2] ?? "";
          paragraph.append(
            $createPromptMentionNode({
              id: `plugin:${pluginId}`,
              category: "plugins",
              label,
              value: pluginId,
              markdown,
              data: { pluginId },
            }),
          );
          cursor = start + markdown.length;
        }
        if (cursor < line.length || paragraph.getChildrenSize() === 0) {
          paragraph.append($createTextNode(line.slice(cursor)));
        }
        root.append(paragraph);
      }
      root.getLastChild()?.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

export function replaceEditorWithMention(
  editor: LexicalEditor,
  mention: ComposerMentionPrefill,
  trailingText = " ",
) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      const paragraph = $createParagraphNode();
      // After pre-filling, spaces are reserved for the user to continue typing directly; the correctness of the selection is guaranteed by the TextNode text/DOM contract.
      const trailing = $createTextNode(trailingText || " ");
      paragraph.append($createPromptMentionNode(mention), trailing);
      root.append(paragraph);
      trailing.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

/**
 * Insert structured mentions at the beginning of your draft while preserving existing Lexical nodes and paragraphs.
 *
 * It cannot be reconstructed through getMarkdown → setMention: setMention is a replacement prefill and will replace the old mention
 * After serialization, it is put back into the editor as a normal TextNode, causing the existing Plugin/File/Skill chip to be downgraded.
 */
export function prependEditorMentionIfMissing(
  editor: LexicalEditor,
  mention: ComposerMentionPrefill,
): boolean {
  let inserted = false;
  editor.update(
    () => {
      const root = $getRoot();
      const alreadyPresent = root
        .getAllTextNodes()
        .some(
          (node) =>
            $isPromptMentionNode(node) &&
            node.getMention().category === mention.category &&
            node.getMention().value === mention.value,
        );
      if (alreadyPresent) return;

      const mentionNode = $createPromptMentionNode(mention);
      const separator = $createTextNode(" ");
      const firstBlock = root.getFirstChild();
      if ($isParagraphNode(firstBlock)) {
        const firstInline = firstBlock.getFirstChild();
        if (firstInline) {
          firstInline.insertBefore(mentionNode);
          mentionNode.insertAfter(separator);
        } else {
          firstBlock.append(mentionNode, separator);
        }
      } else {
        const paragraph = $createParagraphNode().append(mentionNode, separator);
        if (firstBlock) firstBlock.insertBefore(paragraph);
        else root.append(paragraph);
      }
      separator.selectEnd();
      inserted = true;
    },
    { discrete: true, tag: PROGRAMMATIC_UPDATE_TAG },
  );
  return inserted;
}

function replaceEditorStateJson(editor: LexicalEditor, editorStateJson: string) {
  const editorState = editor.parseEditorState(editorStateJson);
  editor.setEditorState(editorState, { tag: PROGRAMMATIC_UPDATE_TAG });
}

function resetEditor(editor: LexicalEditor) {
  replaceEditorText(editor, "");
}

function replaceEditorWithSkillMention(
  editor: LexicalEditor,
  skillName: string,
  markdown = `$${skillName}`,
  trailingText = " ",
) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      const paragraph = $createParagraphNode();
      paragraph.append(
        $createPromptMentionNode({
          id: `prefill-skill:${skillName}`,
          category: "skills",
          // Although the skill node will be inserted before pre-filling the entry, the markdown saved in the node is still fixed to `$slug`.
          // As a result, even if an entry like New Skill theoretically has complete translation content, it will be quietly downgraded after entering the input box.
          // Here, the original markdown is explicitly transmitted and the frontmatter name is displayed directly to avoid reprocessing the skill title in the UI.
          label: skillName,
          value: skillName,
          markdown,
        }),
        $createTextNode(trailingText),
      );
      root.append(paragraph);
      root.getLastChild()?.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

function replaceEditorWithSlashCommandMention(
  editor: LexicalEditor,
  commandName: string,
  markdown = `/${commandName}`,
  trailingText = " ",
) {
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      const paragraph = $createParagraphNode();
      paragraph.append(
        $createPromptMentionNode({
          id: `prefill-slash:${commandName}`,
          category: "commands",
          label: commandName,
          value: commandName,
          markdown,
        }),
        $createTextNode(trailingText),
      );
      root.append(paragraph);
      root.getLastChild()?.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

function appendEditorFileMention(
  editor: LexicalEditor,
  label: string,
  value: string,
  markdown: string,
  data?: MentionItemData,
  trailingText = " ",
) {
  editor.update(
    () => {
      const root = $getRoot();
      const lastChild = root.getLastChild();
      const paragraph = $isParagraphNode(lastChild) ? lastChild : $createParagraphNode();
      if (!$isParagraphNode(lastChild)) {
        root.append(paragraph);
      }

      const currentText = paragraph.getTextContent();
      if (currentText.length > 0 && !/\s$/.test(currentText)) {
        paragraph.append($createTextNode(" "));
      }

      paragraph.append(
        $createPromptMentionNode({
          id: `dropped-file:${value}`,
          category: "files",
          label,
          value,
          markdown,
          data,
        }),
        $createTextNode(trailingText),
      );
      paragraph.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

function appendEditorPlainText(editor: LexicalEditor, text: string) {
  editor.update(
    () => {
      const root = $getRoot();
      const lastChild = root.getLastChild();
      const paragraph = $isParagraphNode(lastChild) ? lastChild : $createParagraphNode();
      if (!$isParagraphNode(lastChild)) {
        root.append(paragraph);
      }

      const currentText = paragraph.getTextContent();
      if (currentText.length > 0 && !/\s$/.test(currentText)) {
        paragraph.append($createTextNode(" "));
      }

      paragraph.append($createTextNode(text));
      paragraph.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

type VoicePoint = { key: NodeKey; offset: number; type: "text" | "element" };

/** Recording start point: coordinates plus the content before the start point during recording, used to determine whether the start point still points to the same place */
type VoiceStartPoint = VoicePoint & { before: string };

function $readVoicePoint(point: PointType): VoicePoint {
  return { key: point.key, offset: point.offset, type: point.type };
}

/** The content before the starting point: the text node takes the text before offset; the element node takes the key sequence of the child node before offset */
function $readContentBefore(point: VoicePoint): string | null {
  const node = $getNodeByKey(point.key);
  if (point.type === "text") {
    return $isTextNode(node) ? node.getTextContent().slice(0, point.offset) : null;
  }
  return $isElementNode(node)
    ? node
        .getChildren()
        .slice(0, point.offset)
        .map((child) => child.getKey())
        .join(",")
    : null;
}

function $readVoiceStartPoint(point: PointType): VoiceStartPoint | null {
  const value = $readVoicePoint(point);
  const before = $readContentBefore(value);
  return before === null ? null : { ...value, before };
}

/**
 * Reason for repair: When only checking whether the offset is out of bounds, the old offset is still considered valid after the user inserts or deletes text before the starting point.
 * The voice text will be inserted into the middle of the original text (E2E: "ab prefix" becomes "ab hello world prefix").
 * It is now required that the content before the starting point is consistent with the time of recording, and changes after the starting point (such as the user typing immediately) will not be affected.
 */
function $isVoiceStartPointValid(point: VoiceStartPoint): boolean {
  return $isVoicePointValid(point) && $readContentBefore(point) === point.before;
}

function $isVoicePointValid(point: VoicePoint): boolean {
  const node = $getNodeByKey(point.key);
  if (point.type === "text") return $isTextNode(node) && point.offset <= node.getTextContentSize();
  return $isElementNode(node) && point.offset <= node.getChildrenSize();
}

/**
 * Reason for fix: When the user started typing before the first recognition result, the final text was inserted at the current cursor and the cursor was moved after it.
 * Interrupts where the user is typing. Insert it here at the beginning of the recording (speaking earlier than typing, and the order is correct) without moving the cursor.
 * Appended to the end when the recording start point is invalid (the previous content has been modified or the node no longer exists).
 */
function $insertVoiceTextKeepingCaret(node: TextNode, startPoint: VoiceStartPoint | null) {
  const selection = $getSelection();
  const caret = $isRangeSelection(selection)
    ? { anchor: $readVoicePoint(selection.anchor), focus: $readVoicePoint(selection.focus) }
    : null;
  const point = startPoint && $isVoiceStartPointValid(startPoint) ? startPoint : null;
  if (point) {
    const target = $createRangeSelection();
    target.anchor.set(point.key, point.offset, point.type);
    target.focus.set(point.key, point.offset, point.type);
    // insertNodes internally uses the current selection first and must be set to the current selection first, otherwise it will be inserted at the user cursor.
    $setSelection(target);
    target.insertNodes([node]);
  } else {
    $getRoot().selectEnd().insertNodes([node]);
  }
  if (!caret) {
    $setSelection(null);
    return;
  }
  // Insertion will split the text node at the starting point: the cursor falling after the split point will be moved to the second half of the node.
  const after = node.getNextSibling();
  const remap = (value: VoicePoint): VoicePoint =>
    point &&
    point.type === "text" &&
    value.type === "text" &&
    value.key === point.key &&
    value.offset > point.offset &&
    $isTextNode(after)
      ? { key: after.getKey(), offset: value.offset - point.offset, type: "text" }
      : value;
  const anchor = remap(caret.anchor);
  const focus = remap(caret.focus);
  const restored = $createRangeSelection();
  restored.anchor.set(anchor.key, anchor.offset, anchor.type);
  restored.focus.set(focus.key, focus.offset, focus.type);
  $setSelection(restored);
}

/**
 * Voice text writer. The only data source is the node key recorded here and the last written text.
 *
 * - Speech text is an independent TextNode that cannot be merged: text entered by the user in front of it or elsewhere will not be merged.
 * - If you continue typing when the cursor is at the end of the voice text, Lexical will append the characters to the same node. So when writing, only recognize
 *   "The node content starts with the last written text": The beginning part is replaced with the new recognition result, and the suffix added by the user remains unchanged.
 *   If the beginning part has been modified by the user (for example, editing in the middle of voice text), writing will be refused and the user version will be retained.
 * - Ordinary writing puts the cursor at the end of the node; the cursor is not moved when the user has taken over the input (preserveSelection).
 *   Only the cursor falling within the node is translated according to the difference between the old and new lengths to avoid interrupting the position where the user is typing when the final result is written.
 * - The first write becomes a separate undo record, and subsequent temporary results are merged into this record using HISTORY_MERGE_TAG;
 *   The final result after the user takes over becomes a separate record and is not merged with the user's input.
 */
function createVoiceTextWriter(editor: LexicalEditor) {
  let voice: { key: NodeKey; text: string } | null = null;
  let startPoint: VoiceStartPoint | null = null;
  /**
   * Replace the voice text (voice.text at the beginning of the node) with text, leaving any suffixes appended by the user intact.
   * If the node does not exist or the beginning has been modified by the user, false is returned and the editor is not modified.
   * When preserveSelection is used, the cursor falling within the node is translated according to the length difference; otherwise, the cursor is placed at the end of the node.
   */
  const $replaceVoicePrefix = (text: string, preserveSelection: boolean): boolean => {
    if (!voice) return false;
    const node = $getNodeByKey(voice.key);
    const current = $isTextNode(node) ? node.getTextContent() : null;
    if (!$isTextNode(node) || current === null || !current.startsWith(voice.text)) return false;
    const previousLength = voice.text.length;
    const next = text + current.slice(previousLength);
    if (!next) {
      node.remove();
      voice = null;
      return true;
    }
    const selection = $getSelection();
    const mapOffset = (offset: number) =>
      offset >= previousLength
        ? offset - previousLength + text.length
        : Math.min(offset, text.length);
    const anchor =
      $isRangeSelection(selection) && selection.anchor.key === node.getKey()
        ? mapOffset(selection.anchor.offset)
        : null;
    const focus =
      $isRangeSelection(selection) && selection.focus.key === node.getKey()
        ? mapOffset(selection.focus.offset)
        : null;
    node.setTextContent(next);
    if (!preserveSelection) node.select();
    else if ($isRangeSelection(selection)) {
      if (anchor !== null) selection.anchor.set(node.getKey(), anchor, "text");
      if (focus !== null) selection.focus.set(node.getKey(), focus, "text");
    }
    voice = { key: node.getKey(), text };
    return true;
  };
  return {
    beginVoiceText() {
      startPoint = editor.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) ? $readVoiceStartPoint(selection.anchor) : null;
      });
    },
    setVoiceText(text: string, options?: { preserveSelection?: boolean }): boolean {
      const preserveSelection = options?.preserveSelection === true;
      const tag =
        voice && !preserveSelection
          ? [PROGRAMMATIC_UPDATE_TAG, HISTORY_MERGE_TAG]
          : [PROGRAMMATIC_UPDATE_TAG];
      let accepted = true;
      editor.update(
        () => {
          if (!voice) {
            if (!text) return;
            const created = $createTextNode(text).toggleUnmergeable();
            if (preserveSelection) {
              $insertVoiceTextKeepingCaret(created, startPoint);
            } else {
              let selection = $getSelection();
              if (!$isRangeSelection(selection)) selection = $getRoot().selectEnd();
              selection.insertNodes([created]);
              created.select();
            }
            voice = { key: created.getKey(), text };
            return;
          }
          accepted = $replaceVoicePrefix(text, preserveSelection);
        },
        { tag, discrete: true },
      );
      return accepted;
    },
    endVoiceText({ remove }: { remove: boolean }) {
      if (!voice) return;
      const key = voice.key;
      editor.update(
        () => {
          // Reason for repair: Delete the requirement that the full text of the node is equal to the voice text. The user appends the input (same node) after the voice text and then presses
          // The entire paragraph is not deleted during Escape (E2E: "Prefix simulation temporary abc" is retained as it is). Now judge by prefix just like writing:
          // Only the voice text is deleted, and the user suffix and cursor are retained; the user version is retained when the prefix is ​​rewritten by the user.
          if (remove) $replaceVoicePrefix("", true);
          // Regardless of whether they are deleted or not, the remaining nodes are restored to normal text nodes that can be merged.
          const node = $getNodeByKey(key);
          if ($isTextNode(node) && node.isUnmergeable()) node.toggleUnmergeable();
          voice = null;
        },
        { tag: [PROGRAMMATIC_UPDATE_TAG, HISTORY_MERGE_TAG], discrete: true },
      );
    },
  };
}

function getPromptMentionIdAfterDomSelection(rootElement: HTMLElement): string | null {
  const selection = window.getSelection();
  if (!selection?.isCollapsed || !selection.anchorNode) {
    return null;
  }

  const anchorNode = selection.anchorNode;
  if (!rootElement.contains(anchorNode)) {
    return null;
  }

  if (anchorNode.nodeType === Node.ELEMENT_NODE) {
    const child = anchorNode.childNodes.item(selection.anchorOffset);
    return getPromptMentionIdFromBoundaryNode(child);
  }

  if (anchorNode.nodeType !== Node.TEXT_NODE) {
    return null;
  }

  if (selection.anchorOffset !== (anchorNode.textContent ?? "").length) {
    return null;
  }

  return getPromptMentionIdFromBoundaryNode(anchorNode.nextSibling);
}

function getPromptMentionIdFromBoundaryNode(node: Node | null): string | null {
  if (!(node instanceof HTMLElement) || !node.matches("[data-mention-id]")) {
    return null;
  }
  return node.dataset.mentionId ?? null;
}

function selectAfterPromptMentionById(mentionId: string): boolean {
  const mentionNode = $getRoot()
    .getAllTextNodes()
    .find(
      (node): node is PromptMentionNode =>
        $isPromptMentionNode(node) && node.getMention().id === mentionId,
    );
  if (!mentionNode) {
    return false;
  }

  const nextSibling = mentionNode.getNextSibling();
  if ($isTextNode(nextSibling)) {
    const text = nextSibling.getTextContent();
    const offset = /^\s/.test(text) ? Math.min(1, text.length) : 0;
    nextSibling.select(offset, offset);
    return true;
  }

  mentionNode.selectNext(0, 0);
  return true;
}

/**
 * Keyboard behavior plug-in: Enter to send, Shift+Enter to wrap
 *
 * Use COMMAND_PRIORITY_HIGH to intercept the Enter key,
 * Prevents Lexical's default paragraph insertion behavior.
 */
function KeyboardPlugin({
  onSubmit,
  onModifiedSubmit,
  disabled,
  submitDisabled,
  allowSubmitWhenEmpty,
  enterSubmits,
}: {
  onSubmit: (text: string) => LexicalSubmitResult;
  onModifiedSubmit?: (text: string) => LexicalSubmitResult;
  disabled?: boolean;
  submitDisabled?: boolean;
  allowSubmitWhenEmpty?: boolean;
  enterSubmits: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  // Scope change binding layer: read the composer command slice of the effective table; ref transparent transmission to avoid key monitoring rehang.
  const effectiveShortcutBindings = useEffectiveShortcutBindings();
  const composerEffectiveRef = useRef({
    composerSend: effectiveShortcutBindings.composerSend ?? [],
    composerInsertNewline: effectiveShortcutBindings.composerInsertNewline ?? [],
  });
  composerEffectiveRef.current = {
    composerSend: effectiveShortcutBindings.composerSend ?? [],
    composerInsertNewline: effectiveShortcutBindings.composerInsertNewline ?? [],
  };

  useEffect(() => {
    const unregisterEnter = editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event: KeyboardEvent | null) => {
        if (!event) return false;

        if (disabled) {
          event.preventDefault();
          return true;
        }

        // IME is being combined (such as Chinese input method), not intercepted
        if (event.isComposing) {
          return false;
        }

        const text = getEditorMarkdown(editor.getEditorState());

        // Scope change layer: user key table takes precedence over built-in defaults.
        // Hit line break → release Lexical insertion paragraph; hit send → take the access control branch equivalent to the main chain;
        // Missed → fell to the main chain below (including reverse delivery/modified combination wrap/viewport access control).
        const composerEffective = composerEffectiveRef.current;
        const scopedAction = resolveComposerKeyAction(event, composerEffective);
        if (scopedAction === "newline") {
          return false;
        }
        if (scopedAction === "send") {
          const modifiedScopedEnter = event.shiftKey || event.ctrlKey || event.metaKey;
          // When reverse delivery is enabled, the modified combination gives way to the main chain (Ctrl+Enter = reverse delivery, delivery semantics are more specific than key positions)
          if (!(modifiedScopedEnter && onModifiedSubmit)) {
            // Access control equivalent to main chain bare Enter: unmodified combination is subject to submitDisabled / mobile viewport enterSubmits;
            // Modified combinations are not subject to viewport access control (consistent with the onModifiedSubmit path of the main chain).
            if (submitDisabled || (!modifiedScopedEnter && !enterSubmits)) {
              return false;
            }
            event.preventDefault();
            if (
              shouldSubmitLexicalEnter({
                allowSubmitWhenEmpty,
                enterSubmits: modifiedScopedEnter ? true : enterSubmits,
                text,
              })
            ) {
              const submitResult = onSubmit(text);
              if (shouldResetLexicalEditorAfterSubmit(submitResult)) {
                resetEditor(editor);
              }
            }
            return true;
          }
        }

        // Main chain pre-check: When composerSend has been changed and bound (the effective binding does not contain naked Enter),
        // Naked Enter no longer means send, allowing Lexical to wrap (the expected behavior after the "Ctrl+Enter party" binding was changed).
        if (
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          shouldBareEnterFallThroughToNewline(composerEffective)
        ) {
          return false;
        }

        if (
          !submitDisabled &&
          onModifiedSubmit &&
          shouldSubmitLexicalModifiedEnter({
            allowSubmitWhenEmpty,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            modifiedEnterSubmits: true,
            shiftKey: event.shiftKey,
            text,
          })
        ) {
          event.preventDefault();
          const submitResult = onModifiedSubmit(text);
          if (shouldResetLexicalEditorAfterSubmit(submitResult)) {
            resetEditor(editor);
          }
          return true;
        }

        // Shift+Enter, and Ctrl/Meta+Enter when reverse posting is not enabled continue wrapping.
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
          return false;
        }

        // While the current request is in progress, the input box still allows you to continue editing the draft, but it cannot be submitted again at this time.
        // Previously, the status was directly mapped to disabled, which caused the input and the Lenovo panel to be invalid; if only disabled was removed,
        // Enter will trigger submit by mistake and clear the draft. Here, when submitDisabled, Enter is returned to Lexical to handle line breaks.
        if (submitDisabled || !enterSubmits) {
          return false;
        }

        event.preventDefault();

        if (
          shouldSubmitLexicalEnter({
            allowSubmitWhenEmpty,
            enterSubmits,
            text,
          })
        ) {
          const submitResult = onSubmit(text);
          // The business layer may reject this submission and require the draft to remain in the input box.
          // The Enter keyboard layer cannot be reset unconditionally, otherwise the user input will be eaten even if the business layer does not send it.
          if (shouldResetLexicalEditorAfterSubmit(submitResult)) {
            resetEditor(editor);
          }
        }
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterBackspace = editor.registerCommand(
      KEY_BACKSPACE_COMMAND,
      (event: KeyboardEvent | null) => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          return false;
        }

        const anchor = selection.anchor;
        if (anchor.type !== "text") {
          return false;
        }

        const node = anchor.getNode();
        if (!$isTextNode(node)) {
          return false;
        }

        const text = node.getTextContent();
        if (anchor.offset !== 1 || text !== " ") {
          return false;
        }

        const previousSibling = node.getPreviousSibling();
        if (!$isPromptMentionNode(previousSibling)) {
          return false;
        }

        // When mention is inserted, a space will be automatically added for continued input.
        // Previously, Backspace would first delete the space and then delete the token. The user's experience was that "it takes two clicks to delete the label."
        // Here, when "the cursor is just after the filled space", the space + mention token are directly deleted at once.
        event?.preventDefault();
        previousSibling.remove();
        node.remove();
        node.getParent()?.selectEnd();
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const handleRootKeyDownCapture = (event: KeyboardEvent) => {
      if (
        disabled ||
        event.key !== "ArrowRight" ||
        !event.altKey ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing
      ) {
        return;
      }

      const rootElement = editor.getRootElement();
      if (!rootElement) {
        return;
      }

      const mentionId = getPromptMentionIdAfterDomSelection(rootElement);
      if (!mentionId) {
        return;
      }

      // macOS Option+ArrowRight will perform word-level jump according to DOM text. Previously, the cursor would be dropped into
      // The file name text inside the mention token; Lexical will delete the token as the replaced content the next time it is entered.
      // Explicitly move the selection to the back of the token at the left edge of the token, maintaining the atomic editing semantics of mention.
      event.preventDefault();
      event.stopImmediatePropagation();
      editor.update(
        () => {
          selectAfterPromptMentionById(mentionId);
        },
        { tag: PROGRAMMATIC_UPDATE_TAG },
      );
    };

    // Scope rebinding layer·Non-Enter distribution (unified open policy): KEY_ENTER_COMMAND only for Enter
    // Distributed by root keydown capture when the user binds send/line feed to a non-Enter key (such as F9).
    // Otherwise, changing the binding will be a dead binding, and the naked Enter to fallback to a newline will cause the entire keyboard sending ability to be lost.
    // Non-Enter physical keys do not have the problem of mis-sending the mobile phone's soft keyboard, and send is not subject to enterSubmits viewport access control;
    // No overlap with reverse delivery (only responds to Ctrl/Meta+Enter), no need to give way.
    const handleNonEnterScopedKeydown = (event: KeyboardEvent) => {
      if (disabled || event.repeat || event.isComposing || event.key === "Enter") {
        return;
      }
      const scopedAction = resolveComposerKeyAction(event, composerEffectiveRef.current);
      if (!scopedAction) {
        return;
      }
      if (scopedAction === "newline") {
        event.preventDefault();
        editor.update(() => {
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            selection.insertLineBreak();
          }
        });
        return;
      }
      if (submitDisabled) {
        return;
      }
      event.preventDefault();
      const text = getEditorMarkdown(editor.getEditorState());
      if (shouldSubmitLexicalEnter({ allowSubmitWhenEmpty, enterSubmits: true, text })) {
        const submitResult = onSubmit(text);
        if (shouldResetLexicalEditorAfterSubmit(submitResult)) {
          resetEditor(editor);
        }
      }
    };

    const unregisterRootListener = editor.registerRootListener(
      (rootElement, previousRootElement) => {
        previousRootElement?.removeEventListener("keydown", handleRootKeyDownCapture, {
          capture: true,
        });
        rootElement?.addEventListener("keydown", handleRootKeyDownCapture, {
          capture: true,
        });
        previousRootElement?.removeEventListener("keydown", handleNonEnterScopedKeydown, {
          capture: true,
        });
        rootElement?.addEventListener("keydown", handleNonEnterScopedKeydown, {
          capture: true,
        });
      },
    );

    return () => {
      unregisterEnter();
      unregisterBackspace();
      unregisterRootListener();
      editor.getRootElement()?.removeEventListener("keydown", handleRootKeyDownCapture, {
        capture: true,
      });
      editor.getRootElement()?.removeEventListener("keydown", handleNonEnterScopedKeydown, {
        capture: true,
      });
    };
  }, [
    allowSubmitWhenEmpty,
    disabled,
    editor,
    enterSubmits,
    onModifiedSubmit,
    onSubmit,
    submitDisabled,
  ]);

  return null;
}

export function shouldRecordUserInputStart(tags: ReadonlySet<string>): boolean {
  return !tags.has(PROGRAMMATIC_UPDATE_TAG) && !tags.has(HISTORY_NAVIGATION_UPDATE_TAG);
}

interface TextContentPublicationState {
  lastPublishedText: string;
  pendingComposition: boolean;
}

export function resolveTextContentPublication(params: {
  composing: boolean;
  nextText: string;
  state: TextContentPublicationState;
}): { publish: string | null; state: TextContentPublicationState } {
  if (params.composing) {
    return {
      publish: null,
      state: { ...params.state, pendingComposition: true },
    };
  }
  if (params.nextText === params.state.lastPublishedText) {
    return {
      publish: null,
      state: params.state.pendingComposition
        ? { ...params.state, pendingComposition: false }
        : params.state,
    };
  }
  return {
    publish: params.nextText,
    state: { lastPublishedText: params.nextText, pendingComposition: false },
  };
}

/**
 * text change plugin
 *
 * When directly using the OnChangePlugin that comes with Lexical, the first time you input characters from an empty editor will be internally
 * `prevEditorState.isEmpty()` is skipped directly. The input state of the parent component cannot get the first character, and the send button and input content will be misaligned.
 * Here it is changed to monitor updates by itself, and only synchronize when the serialized markdown actually changes. The first character input can also be returned stably.
 */
function TextContentPlugin({
  onChange,
  onUserInputClear,
  onUserInputPresenceChange,
  onUserInputStart,
  taskId,
}: {
  onChange?: (text: string) => void;
  onUserInputClear?: () => void;
  onUserInputPresenceChange?: (presence: UserInputPresence) => void;
  onUserInputStart?: () => void;
  taskId?: string | null;
}) {
  const [editor] = useLexicalComposerContext();
  // IME composition markup: does not directly rely on editor.isComposing(), because it is executed synchronously in the update listener
  // Whether it has been reflected that there is timing uncertainty in the combined state. Failure to read true will misreport the high time consumption of Chinese/Japanese long text combinations as typing lag.
  // Instead, the compositionstart/compositionend events are maintained by themselves, which is stable and controllable.
  const composingRef = useRef(false);
  const compositionEndFrameRef = useRef<number | null>(null);
  const publicationRef = useRef<TextContentPublicationState | null>(null);
  if (!publicationRef.current) {
    publicationRef.current = {
      lastPublishedText: getEditorMarkdown(editor.getEditorState()),
      pendingComposition: false,
    };
  }

  const publishEditorState = useCallback(() => {
    if (!onChange || composingRef.current) return false;
    const nextText = getEditorMarkdown(editor.getEditorState());
    onUserInputPresenceChange?.({
      raw: nextText.length > 0,
      trimmed: nextText.trim().length > 0,
    });
    const publication = resolveTextContentPublication({
      composing: false,
      nextText,
      state: publicationRef.current!,
    });
    publicationRef.current = publication.state;
    if (publication.publish === null) return false;
    onChange(publication.publish);
    return true;
  }, [editor, onChange, onUserInputPresenceChange]);

  useEffect(() => {
    const startComposition = () => {
      composingRef.current = true;
      publicationRef.current = {
        ...publicationRef.current!,
        pendingComposition: true,
      };
      if (compositionEndFrameRef.current !== null) {
        cancelAnimationFrame(compositionEndFrameRef.current);
        compositionEndFrameRef.current = null;
      }
    };
    const finishComposition = () => {
      composingRef.current = false;
      if (compositionEndFrameRef.current !== null) {
        cancelAnimationFrame(compositionEndFrameRef.current);
      }
      // Chrome handles the input before compositionend; Firefox/Safari may handle it later.
      // The next frame is only for cross-browser coverage; when the real update listener is released first, there will be no-op because the text is the same.
      compositionEndFrameRef.current = requestAnimationFrame(() => {
        compositionEndFrameRef.current = null;
        publishEditorState();
      });
    };
    const unregisterStart = editor.registerCommand(
      COMPOSITION_START_COMMAND,
      () => {
        startComposition();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const unregisterEnd = editor.registerCommand(
      COMPOSITION_END_COMMAND,
      () => {
        finishComposition();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const unregisterRoot = editor.registerRootListener((rootElement, previousRootElement) => {
      previousRootElement?.removeEventListener("compositionstart", startComposition);
      previousRootElement?.removeEventListener("compositionend", finishComposition);
      rootElement?.addEventListener("compositionstart", startComposition);
      rootElement?.addEventListener("compositionend", finishComposition);
    });
    return () => {
      unregisterStart();
      unregisterEnd();
      unregisterRoot();
      if (compositionEndFrameRef.current !== null) {
        cancelAnimationFrame(compositionEndFrameRef.current);
        compositionEndFrameRef.current = null;
      }
    };
  }, [editor, publishEditorState]);

  useEffect(() => {
    if (!onChange) {
      return;
    }

    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, editorState, tags }) => {
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) {
        return;
      }

      const userInputUpdate = shouldRecordUserInputStart(tags);
      if (userInputUpdate) onUserInputStart?.();
      // The candidate body remains in Lexical, but the send button retains the old interaction and only subscribes to the Boolean whether or not the body is present.
      if (composingRef.current) {
        editorState.read(() => {
          const nextText = $getRoot().getTextContent();
          onUserInputPresenceChange?.({
            raw: nextText.length > 0,
            trimmed: nextText.trim().length > 0,
          });
        });
        return;
      }
      // Input lag timing: Normal input only serializes the current state once; the IME candidate phase is completely left in Lexical.
      // The final update after compositionend is serialized and published to the React draft owner.
      const startedAt = performance.now();
      const nextText = getEditorMarkdown(editorState);
      onUserInputPresenceChange?.({
        raw: nextText.length > 0,
        trimmed: nextText.trim().length > 0,
      });
      if (nextText.length === 0 && userInputUpdate) onUserInputClear?.();
      const publicationState = publicationRef.current!;
      const compositionCommit = publicationState.pendingComposition;
      const publication = resolveTextContentPublication({
        composing: composingRef.current,
        nextText,
        state: publicationState,
      });
      publicationRef.current = publication.state;
      if (publication.publish === null) return;

      onChange(publication.publish);

      const lagMs = performance.now() - startedAt;
      // The combination of programmatic rewriting and IME does not count as typing lag (it is determined that there is a short circuit in recordInputLag).
      recordInputLag({
        lagMs,
        textLength: nextText.length,
        isProgrammatic: tags.has(PROGRAMMATIC_UPDATE_TAG),
        isComposing: composingRef.current || compositionCommit,
        taskId: taskId ?? undefined,
      });
    });
  }, [editor, onChange, onUserInputClear, onUserInputPresenceChange, onUserInputStart, taskId]);

  return null;
}

/** Editor editable status control plug-in */
function EditablePlugin({ editable }: { editable: boolean }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    editor.setEditable(editable);
  }, [editor, editable]);

  return null;
}

function E2ELexicalInputBridgePlugin({ inputTestId }: { inputTestId?: string }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!inputTestId || typeof document === "undefined") {
      return;
    }

    const bridge = {
      focus: () => editor.focus(),
      getEditorState: () => editor.getEditorState(),
      getText: () => getEditorMarkdown(editor.getEditorState()),
      setText: (text: string) => replaceEditorText(editor, text),
      setTextWithPluginMentions: (text: string) =>
        replaceEditorTextWithPluginMentions(editor, text),
      setEditorStateJson: (editorStateJson: string) =>
        replaceEditorStateJson(editor, editorStateJson),
    };

    let attachedInput: HTMLElement | null = null;
    const detachBridge = (input: HTMLElement | null) => {
      if (
        input &&
        (input as { __pixcodeLexicalInputE2E?: typeof bridge }).__pixcodeLexicalInputE2E === bridge
      ) {
        delete (input as { __pixcodeLexicalInputE2E?: typeof bridge }).__pixcodeLexicalInputE2E;
      }
      input?.removeAttribute("data-e2e-lexical-bridge");
    };
    const attachBridge = (input: HTMLElement | null) => {
      if (attachedInput && attachedInput !== input) {
        detachBridge(attachedInput);
      }
      attachedInput = input;
      if (!input) {
        return;
      }

      // E2E needs to drive the real Lexical state; only changing the DOM contenteditable will bypass editor update.
      // It is easy to mistakenly type text into the main input box, resulting in a disconnect between test conclusions and product behavior.
      Object.defineProperty(input, "__pixcodeLexicalInputE2E", {
        configurable: true,
        value: bridge,
      });
      input.setAttribute("data-e2e-lexical-bridge", "ready");
    };

    const resolveInput = (rootElement: HTMLElement | null) => {
      if (rootElement?.getAttribute("data-testid") === inputTestId) {
        return rootElement;
      }
      return document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    };

    let retryTimer: number | null = null;
    const tryAttachBridge = () => {
      const nextInput = resolveInput(editor.getRootElement());
      attachBridge(nextInput);
      if (nextInput && retryTimer !== null) {
        window.clearInterval(retryTimer);
        retryTimer = null;
      }
    };
    const unregisterRoot = editor.registerRootListener((rootElement, previousRootElement) => {
      if (previousRootElement !== rootElement) {
        detachBridge(previousRootElement);
      }
      // The E2E bridge previously only queried the DOM once in the effect.
      // If the editor root is mounted later than the plugin or is remounted by Lexical, the bridge will be permanently missing.
      attachBridge(resolveInput(rootElement));
    });

    tryAttachBridge();
    // ChatPromptEditor's initialValue backfill, Lexical root registration,
    // React DOM commit order may span multiple frames. Short polling is only responsible for patching and testing the bridge and does not participate in product behavior.
    retryTimer = window.setInterval(tryAttachBridge, 100);

    return () => {
      unregisterRoot();
      if (retryTimer !== null) {
        window.clearInterval(retryTimer);
      }
      detachBridge(attachedInput);
    };
  }, [editor, inputTestId]);

  return null;
}

function PromptHistoryPlugin({
  entries,
  disabled,
}: {
  entries: readonly string[];
  disabled?: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const historyIndexRef = useRef<number | null>(null);
  const applyingHistoryRef = useRef(false);

  useEffect(() => {
    if (historyIndexRef.current !== null && entries[historyIndexRef.current] === undefined) {
      historyIndexRef.current = null;
    }
  }, [entries]);

  useEffect(() => {
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, editorState }) => {
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) {
        return;
      }

      if (applyingHistoryRef.current) {
        applyingHistoryRef.current = false;
        return;
      }

      const currentIndex = historyIndexRef.current;
      if (currentIndex === null) {
        return;
      }

      if (entries[currentIndex] === undefined) {
        historyIndexRef.current = null;
        return;
      }

      if (getEditorMarkdown(editorState) !== entries[currentIndex]) {
        historyIndexRef.current = null;
      }
    });
  }, [editor, entries]);

  const applyHistoryEntry = useCallback(
    (nextIndex: number | null, nextValue: string) => {
      historyIndexRef.current = nextIndex;
      applyingHistoryRef.current = true;
      // Use the specific HISTORY_NAVIGATION_UPDATE_TAG instead of the generic PROGRAMMATIC_UPDATE_TAG,
      // Enable SlashCommandPlugin to differentiate between "history backfill" and "user is entering a slash query",
      // Prevent panel reopening and swallowing subsequent arrow keys with COMMAND_PRIORITY_CRITICAL when backfilling history entries containing /.
      editor.update(
        () => {
          const root = $getRoot();
          root.clear();
          for (const line of nextValue.split("\n\n")) {
            const paragraph = $createParagraphNode();
            if (line) {
              paragraph.append($createTextNode(line));
            }
            root.append(paragraph);
          }
          root.getLastChild()?.selectEnd();
        },
        { tag: HISTORY_NAVIGATION_UPDATE_TAG },
      );
    },
    [editor],
  );

  const handleHistoryNavigation = useCallback(
    (direction: "up" | "down") => (event: KeyboardEvent | null) => {
      if (!event) return false;

      if (
        disabled ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing
      ) {
        return false;
      }

      const text = getEditorMarkdown(editor.getEditorState());
      const currentIndex = historyIndexRef.current;

      // Historical navigation only takes over the up and down keys when "empty input" or "has entered the history browsing state".
      // Avoid taking away the original cursor movement behavior of multi-line input.
      if (currentIndex === null && text.length > 0) {
        return false;
      }

      const result = navigatePromptHistory(entries, currentIndex, direction);
      if (!result.shouldHandle) {
        return false;
      }

      event.preventDefault();
      applyHistoryEntry(result.nextIndex, result.nextValue);
      return true;
    },
    [applyHistoryEntry, disabled, editor, entries],
  );

  useEffect(() => {
    const unregisterUp = editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      handleHistoryNavigation("up"),
      COMMAND_PRIORITY_HIGH,
    );
    const unregisterDown = editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      handleHistoryNavigation("down"),
      COMMAND_PRIORITY_HIGH,
    );

    return () => {
      unregisterUp();
      unregisterDown();
    };
  }, [editor, handleHistoryNavigation]);

  return null;
}

function isCollapsedSelectionAtEditorStart(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
    return false;
  }

  const [startPoint] = selection.getStartEndPoints() ?? [];
  if (!startPoint || startPoint.offset !== 0) {
    return false;
  }

  const root = $getRoot();
  const startNode = startPoint.getNode();
  if (startPoint.type === "text") {
    const firstTextNode = root.getAllTextNodes()[0] ?? null;
    return firstTextNode?.is(startNode) ?? root.getTextContentSize() === 0;
  }

  if (startNode.is(root)) {
    return true;
  }

  const firstDescendant = root.getFirstDescendant();
  return firstDescendant?.is(startNode) ?? root.getTextContentSize() === 0;
}

function LeadingChineseSlashAliasPlugin({ disabled }: { disabled?: boolean }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (disabled) {
      return;
    }

    const handleBeforeInput = (event: InputEvent) => {
      let shouldNormalize = false;
      editor.getEditorState().read(() => {
        shouldNormalize = shouldNormalizeLeadingChineseSlashAliasInput({
          data: event.data,
          inputType: event.inputType,
          isAtEditorStart: isCollapsedSelectionAtEditorStart(),
          isComposing: event.isComposing,
        });
      });

      if (!shouldNormalize) {
        return;
      }

      // Under the Chinese input method, when the user wants to type `/` in the first position of the input box to invoke the command,
      // May actually enter the comma `,`. Here we only intercept the pauses that are actually entered manually and are located at the beginning of the full text.
      // Immediately normalize to standard `/` to avoid spreading the comma into another set of matching syntax for slash command.
      event.preventDefault();
      editor.update(
        () => {
          if (!isCollapsedSelectionAtEditorStart()) {
            return;
          }

          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return;
          }

          selection.insertText(STANDARD_SLASH_TRIGGER);
        },
        { tag: PROGRAMMATIC_UPDATE_TAG },
      );
    };

    return editor.registerRootListener((rootElement, previousRootElement) => {
      previousRootElement?.removeEventListener("beforeinput", handleBeforeInput as EventListener);
      rootElement?.addEventListener("beforeinput", handleBeforeInput as EventListener);
    });
  }, [disabled, editor]);

  return null;
}

function PasteCapturePlugin({
  disabled,
  onPaste,
}: {
  disabled?: boolean;
  onPaste?: (event: ChatComposerPasteEvent) => void;
}) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!onPaste) {
      return;
    }

    const handlePaste = (event: ClipboardEvent) => {
      if (disabled) {
        return;
      }

      const wasDefaultPrevented = event.defaultPrevented;
      onPaste(event);
      if (event.defaultPrevented && !wasDefaultPrevented) {
        // After the long text has been converted into an attachment, subsequent Lexical paste commands must be blocked.
        // Otherwise, there will be double content like "The attachment is available and the text is also inserted."
        event.stopImmediatePropagation();
      }
    };

    return editor.registerRootListener((rootElement, previousRootElement) => {
      previousRootElement?.removeEventListener("paste", handlePaste, {
        capture: true,
      });
      rootElement?.addEventListener("paste", handlePaste, { capture: true });
    });
  }, [disabled, editor, onPaste]);

  return null;
}

/** Expose focus / clear / getText to the outside */
export function insertEditorMention(
  editor: LexicalEditor,
  mention: ComposerMentionPrefill,
  selectionState?: EditorState,
) {
  const selection = selectionState?.read(() => $getSelection()?.clone() ?? null);
  editor.update(
    () => {
      // After the floating layer gets focus, the Lexical selection will be lost, and the cursor before opening the menu will be restored to avoid covering the entire draft.
      // Drafts may be replaced while the menu is open; the selection cannot be restored when the old node does not exist, otherwise Lexical will throw an error.
      if ($isRangeSelection(selection)) {
        if ($getNodeByKey(selection.anchor.key) && $getNodeByKey(selection.focus.key)) {
          $setSelection(selection);
        } else {
          $getRoot().selectEnd();
        }
      }
      let target = $getSelection();
      if (!$isRangeSelection(target)) target = $getRoot().selectEnd();
      const trailing = $createTextNode(" ");
      target.insertNodes([$createPromptMentionNode(mention), trailing]);
      trailing.selectEnd();
    },
    { tag: PROGRAMMATIC_UPDATE_TAG },
  );
}

function EditorApiPlugin({
  editorApiRef,
}: {
  editorApiRef?: React.MutableRefObject<LexicalChatInputHandle | null>;
}) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!editorApiRef) {
      return;
    }

    const voiceText = createVoiceTextWriter(editor);
    editorApiRef.current = {
      clear: () => resetEditor(editor),
      clearHistory: () => {
        editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
      },
      focus: () => editor.focus(),
      getEditorState: () => editor.getEditorState(),
      getMarkdown: () => getEditorMarkdown(editor.getEditorState()),
      getText: () => getEditorMarkdown(editor.getEditorState()),
      appendText: (text: string) => appendEditorPlainText(editor, text),
      appendFileMention: (
        label: string,
        value: string,
        markdown: string,
        data?: MentionItemData,
        trailingText = " ",
      ) => appendEditorFileMention(editor, label, value, markdown, data, trailingText),
      beginVoiceText: voiceText.beginVoiceText,
      setVoiceText: voiceText.setVoiceText,
      endVoiceText: voiceText.endVoiceText,
      insertMention: (mention, selectionState) =>
        insertEditorMention(editor, mention, selectionState),
      prependMentionIfMissing: (mention) => prependEditorMentionIfMissing(editor, mention),
      setMention: (mention, trailingText) =>
        replaceEditorWithMention(editor, mention, trailingText),
      setText: (text: string) => replaceEditorText(editor, text),
      setTextWithPluginMentions: (text: string) =>
        replaceEditorTextWithPluginMentions(editor, text),
      setEditorStateJson: (editorStateJson: string) =>
        replaceEditorStateJson(editor, editorStateJson),
      setSkillMention: (skillName: string, markdown = `$${skillName}`, trailingText = " ") =>
        replaceEditorWithSkillMention(editor, skillName, markdown, trailingText),
      setSlashCommandMention: (
        commandName: string,
        markdown = `/${commandName}`,
        trailingText = " ",
      ) => replaceEditorWithSlashCommandMention(editor, commandName, markdown, trailingText),
    };

    return () => {
      editorApiRef.current = null;
    };
  }, [editor, editorApiRef]);

  return null;
}

interface LexicalChatInputProps {
  placeholder?: string;
  disabled?: boolean;
  submitDisabled?: boolean;
  allowSubmitWhenEmpty?: boolean;
  enterSubmits?: boolean;
  onSubmit: (text: string) => LexicalSubmitResult;
  onModifiedSubmit?: (text: string) => LexicalSubmitResult;
  onChange?: (text: string) => void;
  onUserInputClear?: () => void;
  onUserInputPresenceChange?: (presence: UserInputPresence) => void;
  onUserInputStart?: () => void;
  onFocus?: () => void;
  triggerPanelContainer?: HTMLElement | null;
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string | null;
  /** Only affects Skill reference directories; drafts can use the prewarm Session runtime. */
  skillCatalogSessionId?: string | null;
  inputTestId?: string;
  editorApiRef?: React.MutableRefObject<LexicalChatInputHandle | null>;
  promptHistory?: readonly string[];
  avoidIosInputFocusZoom?: boolean;
  compactPlaceholder?: boolean;
  onWhiteboardMentionSelected?: (boardId: string) => void | Promise<void>;
  onPaste?: (event: ChatComposerPasteEvent) => void;
  excludedSlashCommandNames?: readonly string[];
  /** App layer local slash command (such as `/side`), when selected, the UI behavior will be executed and will not be sent. */
  appSlashCommands?: readonly AppSlashCommand[];
  /** mention (@/#) panel switch. The v4 data plane is explicitly closed when it is not ready, and the entrance is retained. */
  enableMentionPanel?: boolean;
  /** The caller hangs additional plug-ins in the same LexicalComposer (such as design mode element token synchronization) */
  extraPlugins?: React.ReactNode;
}

const EDITOR_THEME = {
  paragraph: "m-0",
};

export function LexicalChatInput({
  placeholder,
  disabled = false,
  submitDisabled = false,
  allowSubmitWhenEmpty = false,
  enterSubmits = true,
  onSubmit,
  onModifiedSubmit,
  onChange,
  onUserInputClear,
  onUserInputPresenceChange,
  onUserInputStart,
  onFocus,
  triggerPanelContainer,
  workspacePath,
  workspaceIdentity,
  taskId,
  skillCatalogSessionId,
  inputTestId,
  editorApiRef,
  promptHistory = [],
  avoidIosInputFocusZoom = false,
  compactPlaceholder = false,
  onWhiteboardMentionSelected,
  onPaste,
  excludedSlashCommandNames,
  appSlashCommands,
  extraPlugins,
  enableMentionPanel = true,
}: LexicalChatInputProps) {
  const inputMountedAtRef = useRef(Date.now());
  const lastReadyLogKeyRef = useRef<string | null>(null);
  const activeTaskProvider = useChatViewActiveTaskProvider(
    taskId,
    workspacePath,
    workspaceIdentity,
  );
  useEffect(() => {
    const readyLogKey = [
      workspaceIdentity ?? workspacePath,
      taskId ?? "draft",
      activeTaskProvider,
      triggerPanelContainer ? "trigger-ready" : "trigger-missing",
    ].join("|");
    if (lastReadyLogKeyRef.current === readyLogKey) {
      return;
    }
    lastReadyLogKeyRef.current = readyLogKey;

    let frameId: number | null = null;
    const logReady = () => {
      logger.info("[LexicalChatInput] The first frame of the input editor is completed", {
        durationMs: Date.now() - inputMountedAtRef.current,
        activeTaskProvider,
        disabled,
        hasPromptHistory: promptHistory.length > 0,
        submitDisabled,
        taskId,
        triggerPanelReady: Boolean(triggerPanelContainer),
        workspaceIdentity: workspaceIdentity ?? null,
        workspacePath,
      });
    };

    // Lexical editor initialization, slash/mention plugin and external portal are separate components.
    // Wait for the next frame of the browser to be clicked here, so that it can be aligned with the first frame of composer shell and toolbar portal ready.
    if (typeof requestAnimationFrame === "function") {
      frameId = requestAnimationFrame(logReady);
    } else {
      logReady();
    }

    return () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [
    activeTaskProvider,
    disabled,
    promptHistory.length,
    submitDisabled,
    taskId,
    triggerPanelContainer,
    workspaceIdentity,
    workspacePath,
  ]);
  const handleSubmit = useCallback(
    (text: string) => {
      const submitResult = onSubmit(text);
      requestAnimationFrame(() => {
        editorApiRef?.current?.focus();
      });
      return submitResult;
    },
    [editorApiRef, onSubmit],
  );
  // Lexical's ContentEditable props is a mutually exclusive union type,
  // Once aria-placeholder appears, it requires placeholder to exist at the same time.
  // Previously, when writing ternary JSX directly, TypeScript did not correctly retain this set of linkage constraints when merging the two branches, resulting in a false positive that the placeholder was missing.
  const contentEditableProps: React.ComponentProps<typeof ContentEditable> = placeholder
    ? {
        "aria-placeholder": placeholder,
        placeholder: (
          <div
            className={`pointer-events-none absolute left-0 top-0 ${compactPlaceholder ? "line-clamp-2" : ""} ${resolveMobileInputTextSizeClassName(
              {
                avoidIosInputFocusZoom,
              },
            )} text-foreground-subtlest`}
          >
            {placeholder}
          </div>
        ),
      }
    : {
        placeholder: null,
      };

  const contentEditable = (
    <ContentEditable
      // Bugfix: mention node uses the inline-flex chip with fixed line height. If the normal text inherits the browser normal line-height,
      // When you continue to enter text after the token, the baseline will be calculated according to different line boxes; here, the text line height is explicitly closed, and the mobile phone remote control is allowed to use 16px to prevent iOS focus and magnification.
      className={`min-h-10 max-h-40 overflow-y-auto ${resolveMobileInputTextSizeClassName({
        avoidIosInputFocusZoom,
      })} text-foreground outline-none`}
      data-testid={inputTestId}
      onFocus={onFocus}
      {...contentEditableProps}
    />
  );

  const initialConfig = useMemo(
    () => ({
      namespace: "ChatInput",
      theme: EDITOR_THEME,
      nodes: [PromptMentionNode],
      // LexicalComposer initialConfig Each time render is created, the input area subtree will be recorded as props changes;
      // The configuration content itself is static, and fixed references can prevent irrelevant state updates from triggering composer subtree bubbling.
      onError: (error: Error) => {
        logger.error("[LexicalChatInput] editor error:", error);
      },
    }),
    [],
  );

  return (
    <div className="relative flex-1">
      <LexicalComposer initialConfig={initialConfig}>
        <div className="relative">
          <PlainTextPlugin contentEditable={contentEditable} ErrorBoundary={LexicalErrorBoundary} />
          <HistoryPlugin />
          <PromptClipboardPlugin />
          <TextContentPlugin
            onChange={onChange}
            onUserInputClear={onUserInputClear}
            onUserInputPresenceChange={onUserInputPresenceChange}
            onUserInputStart={onUserInputStart}
            taskId={taskId}
          />
          <KeyboardPlugin
            onSubmit={handleSubmit}
            onModifiedSubmit={onModifiedSubmit}
            disabled={disabled}
            submitDisabled={submitDisabled}
            allowSubmitWhenEmpty={allowSubmitWhenEmpty}
            enterSubmits={enterSubmits}
          />
          <PromptHistoryPlugin entries={promptHistory} disabled={disabled} />
          <EditablePlugin editable={!disabled} />
          <E2ELexicalInputBridgePlugin inputTestId={inputTestId} />
          <EditorApiPlugin editorApiRef={editorApiRef} />
          <LeadingChineseSlashAliasPlugin disabled={disabled} />
          <PasteCapturePlugin disabled={disabled} onPaste={onPaste} />
        </div>
        <SlashCommandPlugin
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          sessionId={skillCatalogSessionId ?? taskId}
          provider={activeTaskProvider}
          container={triggerPanelContainer}
          disabled={disabled}
          excludedCommandNames={excludedSlashCommandNames}
          appCommands={appSlashCommands}
        />
        {enableMentionPanel ? (
          <MentionPlugin
            workspacePath={workspacePath}
            workspaceIdentity={workspaceIdentity}
            sessionId={skillCatalogSessionId ?? taskId}
            provider={activeTaskProvider}
            container={triggerPanelContainer}
            disabled={disabled}
            onWhiteboardMentionSelected={onWhiteboardMentionSelected}
          />
        ) : null}
        {extraPlugins}
      </LexicalComposer>
    </div>
  );
}

/** Simple error boundaries */
function LexicalErrorBoundary({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
