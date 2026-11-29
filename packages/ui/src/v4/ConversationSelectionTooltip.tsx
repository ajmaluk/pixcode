import { SelectionActionMenu } from "@/v4/SelectionActionMenu.js";
import {
  ConversationAnnotationMarks,
  SelectionCommentEditor,
  annotationVariant,
  deleteConversationAnnotationWithUndo,
  describeSelectionTextAnchor,
  readSelectionText,
  selectionCodeSignature,
  useConversationAnnotationScope,
  type AnnotationMarkItem,
} from "@/selection-comment/index.js";
import { useTextSelection } from "@/hooks/useTextSelection.js";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  createConversationSelectionReference,
  setHoveredConversationAnnotation,
  subscribeConversationSelectionEdit,
  subscribeHoveredConversationAnnotation,
  updateConversationSelectionCommentInScope,
  type ConversationSelectionAppendResult,
  type ConversationSelectionContentType,
  type ConversationSelectionReference,
} from "@/lib/conversationSelectionReference.js";
import {
  guardConversationSelectionCandidate,
  hasExcludedConversationSelectionEndpoint,
} from "@/lib/conversationSelectionGuard.js";

interface TooltipState {
  center: number;
  bottom: number;
  top: number;
  reference?: ConversationSelectionReference;
  error?: "single";
}

const SELECTABLE_SELECTOR = "[data-conversation-selectable]";

interface AnchorPoint {
  center: number;
  top: number;
  bottom: number;
}

type CommentDraft =
  | { mode: "add"; anchor: AnchorPoint; reference: ConversationSelectionReference }
  | { mode: "edit"; anchor: AnchorPoint; id: string; showQuote: boolean };

function pointOfRect(rect: DOMRect): AnchorPoint {
  return { center: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom };
}

function contentTypeForRow(row: ConversationRow): ConversationSelectionContentType | null {
  if (row.kind === "userInput") return "user";
  if (row.kind === "assistantText") return "assistant";
  if (row.kind === "reasoning") return "reasoning";
  if (row.kind === "toolCall") return "tool";
  return null;
}

const SUBAGENT_TOOL_NAMES = new Set(["Agent", "Task", "subagent"]);

/** The Agent tool line displays the output of the sub-agent; only by bringing the agent type in the reference can the model distinguish the source. */
function subagentTypeForRow(
  row: ConversationRow,
  rows: readonly ConversationRow[],
): string | undefined {
  if (row.kind !== "toolCall" || !SUBAGENT_TOOL_NAMES.has(row.toolName)) return undefined;
  const subagent = rows.find(
    (candidate) =>
      candidate.kind === "subagent" &&
      candidate.turnId === row.turnId &&
      candidate.parentToolCallId === row.toolCallId,
  );
  if (subagent?.kind === "subagent" && subagent.subagentType) return subagent.subagentType;
  const input = row.input as { subagent_type?: unknown } | undefined;
  return typeof input?.subagent_type === "string" && input.subagent_type
    ? input.subagent_type
    : undefined;
}

function closestRowElement(node: Node | null): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement;
  return element?.closest<HTMLElement>("[data-row-id]") ?? null;
}

export function ConversationSelectionTooltip({
  rootRef,
  rows,
  sourceSessionId,
  enabled,
  sideActionDisabled,
  commentEnabled = false,
  annotationWorkspaceKey,
  onAddToCurrentTask,
  onAskInSideChat,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  rows: readonly ConversationRow[];
  sourceSessionId: string;
  enabled: boolean;
  sideActionDisabled?: boolean;
  /** "Comments" are only available when the current session CLI declares conversationQuoteComment; the old CLI would strip comments away. */
  commentEnabled?: boolean;
  /** The workspaceKey of the main composer reference scope; when provided, the text is marked with comments and can be edited by clicking on the number. */
  annotationWorkspaceKey?: string;
  onAddToCurrentTask: (
    reference: ConversationSelectionReference,
  ) => ConversationSelectionAppendResult | undefined;
  /** "Ask a question in the auxiliary conversation" will not be displayed when it is not provided: the auxiliary conversation cannot be opened in the timeline of the auxiliary conversation itself. */
  onAskInSideChat?: (reference: ConversationSelectionReference) => void;
}) {
  const { intl } = usePixCodeIntl();
  const selectionTextCacheRef = useRef<{
    rawText: string;
    codeSignature: string;
    startContainer: Node;
    startOffset: number;
    endContainer: Node;
    endOffset: number;
    text: string;
  } | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const inspectSelection = useCallback((): TooltipState | null => {
    if (!enabled) return null;
    const root = rootRef.current;
    const selection = window.getSelection();
    if (!root || !selection || selection.isCollapsed || selection.rangeCount !== 1) {
      return null;
    }
    const range = selection.getRangeAt(0);
    const startRow = closestRowElement(range.startContainer);
    const endRow = closestRowElement(range.endContainer);
    if (!startRow || !endRow) return null;
    const startElement =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const endElement =
      range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
    // When normal Markdown is selected across table cells, Range.cloneContents() will sandwich the
    // The select-none table toolbar button is also cloned. If judged based on this, the legal text will be misjudged as the control selection. Control access control only view
    // Selection two endpoints; crossing row / selectable region is still rejected by independent guard below.
    const excluded = hasExcludedConversationSelectionEndpoint(startElement, endElement);
    const startContent = startElement?.closest(SELECTABLE_SELECTOR);
    const endContent = endElement?.closest(SELECTABLE_SELECTOR);
    const rowId = Number(startRow.dataset.rowId);
    const row = rowsRef.current.find((candidate) => candidate.rowId === rowId);
    const contentType = row ? contentTypeForRow(row) : null;
    // The selection will be re-examined on each scroll when answering the output. If the selection does not change, reuse the original text calculated last time, instead of re-rewriting it every frame.
    // Traverse nodes and read styles; the endpoint and the selection text given by the browser shall prevail. If any item changes, it will be recalculated.
    // The body text of the crossed code block is in the Shadow DOM and is not reflected in the selection text and endpoints. A separate summary is recorded.
    const rawText = selection.toString();
    const codeSignature = selectionCodeSignature(range);
    const cached = selectionTextCacheRef.current;
    const text =
      cached &&
      cached.rawText === rawText &&
      cached.codeSignature === codeSignature &&
      cached.startContainer === range.startContainer &&
      cached.startOffset === range.startOffset &&
      cached.endContainer === range.endContainer &&
      cached.endOffset === range.endOffset
        ? cached.text
        : readSelectionText(selection, range).trim();
    selectionTextCacheRef.current = {
      rawText,
      codeSignature,
      startContainer: range.startContainer,
      startOffset: range.startOffset,
      endContainer: range.endContainer,
      endOffset: range.endOffset,
      text,
    };
    const rect = range.getBoundingClientRect();
    const guardResult = guardConversationSelectionCandidate({
      enabled,
      sameRow: startRow === endRow,
      insideTimeline: root.contains(startRow),
      excluded,
      sameSelectableRegion: Boolean(
        startContent && startContent === endContent && startRow.contains(startContent),
      ),
      supportedContent: contentType !== null,
      text,
      hasLayout: rect.width > 0 || rect.height > 0,
    });
    if (guardResult === "ineligible" || !contentType) return null;
    // The floating layer will not be displayed when the entire selection rolls out of the visible range of the timeline (otherwise it will be clamped to the edge of the window and pointed to invisible text);
    // The selection is still there and will be rechecked and displayed on the next scroll after scrolling back.
    const viewport = root.getBoundingClientRect();
    if (rect.bottom <= viewport.top || rect.top >= viewport.bottom) return null;
    const position = {
      center: rect.left + rect.width / 2,
      top: rect.top,
      bottom: rect.bottom,
    };
    if (guardResult === "single-limit") {
      return { ...position, error: "single" };
    }
    const agent = row ? subagentTypeForRow(row, rowsRef.current) : undefined;
    // Note the offset of the selection in the source line so that you can draw annotation marks at the same place in the text; if the same sentence appears multiple times, it will not be drawn in the wrong position.
    const anchor = describeSelectionTextAnchor(range, startRow);
    return {
      ...position,
      reference: createConversationSelectionReference({
        sourceSessionId,
        sourceRowId: rowId,
        contentType,
        text,
        ...(agent ? { agent } : {}),
        ...(anchor ? { anchor } : {}),
      }),
    };
  }, [enabled, rootRef, sourceSessionId]);
  const { state, close } = useTextSelection({
    rootRef,
    enabled,
    inspect: inspectSelection,
    scopeKey: sourceSessionId,
    // Cause of the problem: The floating layer originally monitored all scrolls in the timeline and closed it directly. When the answer is output, the timeline automatically follows to the end.
    // Each increment will dispatch scroll (also when scrollTop remains unchanged), and the floating layer will be turned off after approximately 100ms.
    // The user has no time to click "Comment". Instead, scroll and reposition according to the current selection, and the selection will still be in the floating layer.
    repositionOnScroll: true,
  });

  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const [commentLimit, setCommentLimit] = useState<string | null>(null);
  // When switching sessions, entering blocking state, sharing mode, or losing the ability to comment, unsaved input cannot be routed to the new scope.
  useEffect(() => {
    setCommentDraft(null);
    setCommentLimit(null);
  }, [enabled, sourceSessionId, commentEnabled]);

  const scopeKey = annotationWorkspaceKey ?? "";
  const { references, sent } = useConversationAnnotationScope(sourceSessionId, scopeKey);
  const annotationsVisible = Boolean(annotationWorkspaceKey);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  useEffect(() => subscribeHoveredConversationAnnotation(setHoveredId), []);

  // Number = position in the composer list (each comment is only counted as one, whether there is a comment or not is numbered), corresponding to the chip list one-to-one.
  const markItems = useMemo((): AnnotationMarkItem[] => {
    if (!annotationsVisible) return [];
    const markKey = (item: Pick<AnnotationMarkItem, "rowId" | "anchor">) =>
      `${item.rowId}:${item.anchor.regionIndex}:${item.anchor.start}`;
    // Sent mark: When the same original text is annotated multiple times and sent, only the latest one is retained to avoid overlapping two bubbles in the same place;
    // The numbers are rearranged in the preserved order and are only used to distinguish between gray marks.
    const latestSent = new Map<string, AnnotationMarkItem>();
    for (const reference of sent) {
      if (reference.contentType === "markdown" || !reference.anchor) continue;
      if (reference.sourceSessionId !== sourceSessionId) continue;
      const item: AnnotationMarkItem = {
        id: `sent:${reference.id}`,
        number: 0,
        variant: annotationVariant(reference.comment, true),
        rowId: reference.sourceRowId,
        anchor: reference.anchor,
        text: reference.text,
        ...(reference.comment ? { comment: reference.comment } : {}),
      };
      latestSent.delete(markKey(item));
      latestSent.set(markKey(item), item);
    }
    const dedupedSent = [...latestSent.values()].map((item, index) => ({
      ...item,
      number: index + 1,
    }));
    const current: AnnotationMarkItem[] = [];
    references.forEach((reference, index) => {
      if (reference.contentType === "markdown" || !reference.anchor) return;
      if (reference.sourceSessionId !== sourceSessionId) return;
      current.push({
        id: reference.id,
        number: index + 1,
        variant: annotationVariant(reference.comment),
        rowId: reference.sourceRowId,
        anchor: reference.anchor,
        text: reference.text,
      });
    });
    if (commentDraft?.mode === "add") {
      const reference = commentDraft.reference;
      if (reference.contentType !== "markdown" && reference.anchor) {
        current.push({
          id: "__pending__",
          number: references.length + 1,
          variant: "pending",
          rowId: reference.sourceRowId,
          anchor: reference.anchor,
          text: reference.text,
        });
      }
    }
    // The current comment covers the sent mark in the same place: when the same paragraph is commented again, only the current one will be displayed.
    const currentKeys = new Set(current.map(markKey));
    return [...dedupedSent.filter((item) => !currentKeys.has(markKey(item))), ...current];
  }, [annotationsVisible, commentDraft, references, sent, sourceSessionId]);

  const openEditor = useCallback(
    (id: string, anchor: AnchorPoint, showQuote = false) => {
      if (!commentEnabled) return;
      setCommentLimit(null);
      setCommentDraft({ mode: "edit", id, anchor, showQuote });
      window.getSelection()?.removeAllRanges();
    },
    [commentEnabled],
  );

  // Click Pencil/"Add Comment" on the composer comment list: scroll to the text number to open the editing floating layer, and point to the list line when the number is not visible.
  useEffect(() => {
    // Not pressing the enabled (focused/non-blocking) access control: The pencil in composer does not know whether the timeline is focused or not, and the access control will cause the pencil to click without any response.
    // When the same session is split-screen, both timelines are listening, and the first responder handles it to avoid popping up two floating layers.
    if (!annotationWorkspaceKey || !commentEnabled) return;
    return subscribeConversationSelectionEdit((detail) => {
      if (
        detail.handled ||
        detail.sessionId !== sourceSessionId ||
        detail.workspaceKey !== annotationWorkspaceKey
      ) {
        return;
      }
      detail.handled = true;
      const mark = rootRef.current?.querySelector<HTMLElement>(
        `[data-annotation-mark-id="${CSS.escape(detail.id)}"]`,
      );
      if (mark) {
        mark.scrollIntoView({ block: "center", behavior: "instant" });
        openEditor(detail.id, pointOfRect(mark.getBoundingClientRect()));
      } else {
        // When the underline of this comment cannot be seen in the text (the source line is not mounted), the original text is only included in the card.
        openEditor(detail.id, detail.fallback, true);
      }
    });
  }, [annotationWorkspaceKey, commentEnabled, openEditor, rootRef, sourceSessionId]);

  // Input cards follow the markers in the text.
  // Cause of the problem: The card is fixedly positioned, and the position will no longer be updated after the moment you click "Comment". Answer output timeline
  // As you scroll, the annotated text goes up, but the card stays in place, with the arrow pointing to other content.
  // After the timeline scrolls or the container size changes, the card anchor point is updated according to the current position of the marker; it remains in place when the marker is not on the page.
  const draftMarkSelector =
    commentDraft?.mode === "add"
      ? '[data-annotation-mark="__pending__"] > div'
      : commentDraft?.mode === "edit"
        ? `[data-annotation-mark-id="${CSS.escape(commentDraft.id)}"]`
        : null;
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !draftMarkSelector) return;
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rects = Array.from(root.querySelectorAll(draftMarkSelector), (element) =>
          element.getBoundingClientRect(),
        );
        if (rects.length === 0) return;
        const left = Math.min(...rects.map((rect) => rect.left));
        const right = Math.max(...rects.map((rect) => rect.right));
        const anchor: AnchorPoint = {
          center: (left + right) / 2,
          top: Math.min(...rects.map((rect) => rect.top)),
          bottom: Math.max(...rects.map((rect) => rect.bottom)),
        };
        setCommentDraft((current) =>
          current &&
          (Math.abs(current.anchor.center - anchor.center) > 0.5 ||
            Math.abs(current.anchor.top - anchor.top) > 0.5 ||
            Math.abs(current.anchor.bottom - anchor.bottom) > 0.5)
            ? { ...current, anchor }
            : current,
        );
      });
    };
    root.addEventListener("scroll", sync, { passive: true, capture: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    resize?.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("scroll", sync, true);
      resize?.disconnect();
    };
  }, [draftMarkSelector, rootRef]);

  const closeDraft = () => {
    setCommentDraft(null);
    setCommentLimit(null);
  };
  const editing =
    commentDraft?.mode === "edit"
      ? references.find((reference) => reference.id === commentDraft.id)
      : undefined;
  // When the comment being edited is deleted elsewhere (list trash, send clear), the floating layer is closed, and the save cannot be written to a non-existing entry.
  useEffect(() => {
    if (commentDraft?.mode === "edit" && !editing) setCommentDraft(null);
  }, [commentDraft, editing]);

  const marks = annotationsVisible ? (
    <ConversationAnnotationMarks
      rootRef={rootRef}
      items={markItems}
      hoveredId={hoveredId}
      onHover={setHoveredConversationAnnotation}
      onActivate={(id, rect) => openEditor(id, pointOfRect(rect))}
    />
  ) : null;

  let overlay: ReactNode = null;
  if (commentDraft?.mode === "add") {
    overlay = (
      <SelectionCommentEditor
        mode="add"
        number={references.length + 1}
        center={commentDraft.anchor.center}
        top={commentDraft.anchor.top}
        bottom={commentDraft.anchor.bottom}
        error={commentLimit}
        onCancel={closeDraft}
        onSave={(comment) => {
          const result = onAddToCurrentTask(
            comment ? { ...commentDraft.reference, comment } : commentDraft.reference,
          );
          if (result && !result.ok) {
            // When the number of comments or the total length is full, appending will be rejected atomically; retain the floating layer and input, allowing the user to delete old comments before saving.
            setCommentLimit(intl.formatMessage({ id: `chat.selections.limit.${result.reason}` }));
            return false;
          }
          closeDraft();
          window.getSelection()?.removeAllRanges();
          return true;
        }}
      />
    );
  } else if (commentDraft?.mode === "edit" && editing && annotationWorkspaceKey) {
    overlay = (
      <SelectionCommentEditor
        key={editing.id}
        mode="edit"
        number={references.indexOf(editing) + 1}
        numberVariant={annotationVariant(editing.comment)}
        center={commentDraft.anchor.center}
        top={commentDraft.anchor.top}
        bottom={commentDraft.anchor.bottom}
        quote={commentDraft.showQuote ? editing.text : undefined}
        initialComment={editing.comment ?? ""}
        onCancel={closeDraft}
        onDelete={() => {
          closeDraft();
          deleteConversationAnnotationWithUndo({
            sessionId: sourceSessionId,
            workspaceKey: annotationWorkspaceKey,
            id: editing.id,
            formatMessage: (id) => intl.formatMessage({ id }),
          });
        }}
        onSave={(comment) => {
          updateConversationSelectionCommentInScope(
            sourceSessionId,
            annotationWorkspaceKey,
            editing.id,
            comment,
          );
          closeDraft();
          return true;
        }}
      />
    );
  } else if (state) {
    overlay = (
      <SelectionActionMenu
        center={state.center}
        top={state.top}
        bottom={state.bottom}
        singleLimit={Boolean(state.error)}
        sideActionDisabled={sideActionDisabled}
        sideDisabledTitle={intl.formatMessage({ id: "chat.selections.sideBlocked" })}
        onAddToCurrentTask={() => {
          if (state.reference) onAddToCurrentTask(state.reference);
          close();
        }}
        onAskInSideChat={
          onAskInSideChat
            ? () => {
                if (state.reference) onAskInSideChat(state.reference);
                close();
              }
            : undefined
        }
        onComment={
          commentEnabled
            ? () => {
                const reference = state.reference;
                if (reference) {
                  setCommentLimit(null);
                  setCommentDraft({ mode: "add", anchor: state, reference });
                }
                close();
              }
            : undefined
        }
      />
    );
  }
  return (
    <>
      {marks}
      {overlay}
    </>
  );
}
