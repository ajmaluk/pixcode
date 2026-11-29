import { useEffect, useRef } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isTextNode,
  $nodesOfType,
  HISTORY_MERGE_TAG,
  type EditorState,
  type TextNode,
} from "lexical";
import { HISTORY_NAVIGATION_UPDATE_TAG, PROGRAMMATIC_UPDATE_TAG } from "@/lib/editorUpdateTags.js";
import { buildElementMentionMarkdown } from "@/mentions/mentionMarkdown.js";
import { $createPromptMentionNode, PromptMentionNode } from "@/mentions/nodes/PromptMentionNode.js";

// The element clicked in design mode is the element token in the text of the input box (docs/browser-use/2026-11-03-browser-design-mode-spec.md Section 4),
// Like Skill / Goal, text can be interspersed before and after. The reference list (useWebElementContexts) is the only source, and only synchronization in two directions is done here:
// If there is too much list → insert the token at the end of the text and the cursor falls behind it; if there is too little list → delete the corresponding token; if the user deletes the token in the text → notify the caller to remove this reference;
// Revocation, etc., bring the removed referenced token back to the text → remove it directly (the referenced screenshots and page information have been lost, and an empty shell token cannot be sent out).

export interface ElementMention {
  id: string;
  label: string;
}

// Truncated according to the display width: Chinese, Japanese and Korean equal-width characters are counted as 2, and the rest are counted as 1, about 10 Chinese characters / 20 letters
const LABEL_WIDTH = 20;
const WIDE_CHAR =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;

function elementMentionLabel(label: string) {
  const chars = [...label.replace(/\s+/gu, " ").trim()];
  let width = 0;
  for (let index = 0; index < chars.length; index += 1) {
    width += WIDE_CHAR.test(chars[index]!) ? 2 : 1;
    if (width > LABEL_WIDTH) return `${chars.slice(0, index).join("").trimEnd()}…`;
  }
  return chars.join("");
}

/** When deleting token, delete it together with the space that follows it when inserting it to avoid leaving leading spaces in the text. */
function $removeElementMention(node: PromptMentionNode) {
  const next = node.getNextSibling();
  if ($isTextNode(next)) {
    const text = next.getTextContent();
    if (text === " ") next.remove();
    else if (text.startsWith(" ")) next.setTextContent(text.slice(1));
  }
  node.remove();
}

function readElementMentionIds(state: EditorState): Set<string> {
  return state.read(
    () =>
      new Set(
        $nodesOfType(PromptMentionNode)
          .filter((node) => node.__category === "elements")
          .map((node) => node.__mentionId),
      ),
  );
}

export function ElementMentionSyncPlugin({
  mentions,
  onRemovedByUser,
}: {
  mentions: readonly ElementMention[];
  /** The user deleted the token in the text (programmatic clearing, clearing after sending, and historical backfilling are not counted) */
  onRemovedByUser: (ids: string[]) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const mentionsRef = useRef(mentions);
  mentionsRef.current = mentions;
  const onRemovedRef = useRef(onRemovedByUser);
  onRemovedRef.current = onRemovedByUser;

  // Citation list → text
  useEffect(() => {
    editor.update(
      () => {
        const wanted = new Map(mentions.map((mention) => [mention.id, mention]));
        const present = new Set<string>();
        for (const node of $nodesOfType(PromptMentionNode)) {
          if (node.__category !== "elements") continue;
          if (wanted.has(node.__mentionId)) present.add(node.__mentionId);
          else $removeElementMention(node);
        }
        const missing = mentions.filter((mention) => !present.has(mention.id));
        if (missing.length === 0) return;
        const root = $getRoot();
        // When there are no words in the text (only blank lines/spaces left), put it from the beginning to prevent the token from being pushed to the second line by the previous empty paragraph.
        if (present.size === 0 && root.getTextContent().trim() === "") root.clear();
        const last = root.getLastChild();
        const paragraph = $isElementNode(last) ? last : $createParagraphNode();
        if (paragraph !== last) root.append(paragraph);
        let trailing: TextNode | null = null;
        for (const mention of missing) {
          const label = elementMentionLabel(mention.label);
          trailing = $createTextNode(" ");
          paragraph.append(
            $createPromptMentionNode({
              id: mention.id,
              category: "elements",
              label,
              value: mention.id,
              markdown: buildElementMentionMarkdown(label, mention.id),
            }),
            trailing,
          );
        }
        // The cursor falls behind the new token, and then typing is describing this element.
        trailing?.select();
      },
      { tag: PROGRAMMATIC_UPDATE_TAG },
    );
  }, [editor, mentions]);

  // Text → Quote list: Only the user’s own editors are recognized
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState, prevEditorState, tags }) => {
        if (tags.has(PROGRAMMATIC_UPDATE_TAG)) return;
        const after = readElementMentionIds(editorState);
        const known = new Set(mentionsRef.current.map((mention) => mention.id));
        const orphans = [...after].filter((id) => !known.has(id));
        if (orphans.length > 0) {
          // Integrate the history of the step that triggered it, so as not to press undo again and bring back the empty shell token.
          editor.update(
            () => {
              for (const node of $nodesOfType(PromptMentionNode)) {
                if (node.__category === "elements" && orphans.includes(node.__mentionId)) {
                  $removeElementMention(node);
                }
              }
            },
            { tag: [PROGRAMMATIC_UPDATE_TAG, HISTORY_MERGE_TAG] },
          );
        }
        if (tags.has(HISTORY_NAVIGATION_UPDATE_TAG)) return;
        const before = readElementMentionIds(prevEditorState);
        const removed = [...before].filter((id) => !after.has(id) && known.has(id));
        if (removed.length > 0) onRemovedRef.current(removed);
      }),
    [editor],
  );

  return null;
}
