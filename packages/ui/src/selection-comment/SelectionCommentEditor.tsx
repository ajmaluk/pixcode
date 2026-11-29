import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CornerDownLeftIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { CONVERSATION_SELECTION_MAX_COMMENT_LENGTH } from "@/lib/conversationSelectionReference.js";
import {
  useSelectionAnchoredPosition,
  type SelectionAnchoredPlacement,
} from "@/v4/SelectionActionMenu.js";
import {
  AnnotationNumber,
  type AnnotationNumberVariant,
} from "@/selection-comment/AnnotationNumber.js";

/**
 * Select the "Annotation" input floating layer, which is shared between new addition and editing. It is independent of useTextSelection: focusing the input box will collapse the text selection and trigger
 * keyup/selectionchange, if it still follows the selection state, the floating layer will be turned off when the first word is entered.
 *
 * Comments are optional: leave blank when adding and press Enter = only add the original text (replacing the original "Add to current task"); clear comments when editing = return to keep only the original text.
 * This comment will not be deleted as a result. Deleting comments is only triggered by explicit buttons in editing mode.
 */
export function SelectionCommentEditor({
  mode = "add",
  number,
  numberVariant = "comment",
  center,
  top,
  bottom,
  quote,
  initialComment = "",
  error,
  onSave,
  onCancel,
  onDelete,
}: {
  mode?: "add" | "edit";
  /** The number of this comment in the list and text; it is the preemptive number when adding. */
  number: number;
  /** The numbered bubble shape is consistent with the main text: it will be hollow when editing only the original text annotation. */
  numberVariant?: AnnotationNumberVariant;
  center: number;
  top: number;
  bottom: number;
  /** The original text has been marked by underlining in the text, and the card will not be displayed repeatedly by default; it is only passed in if no underlining is visible in the text. */
  quote?: string;
  initialComment?: string;
  /** Localized prompt when saving is rejected (such as comments are full); the floating layer remains open and the input is retained. */
  error?: string | null;
  /** comment has been trimmed and may be empty; returning false means it is not saved, and the floating layer and input remain intact. */
  onSave: (comment: string) => boolean;
  onCancel: () => void;
  /**Edit mode only: delete the entire comment. */
  onDelete?: () => void;
}) {
  const { intl, locale } = usePixCodeIntl();
  const ref = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(initialComment);
  const [placement, setPlacement] = useState<SelectionAnchoredPlacement | null>(null);
  const latestCancel = useRef(onCancel);
  latestCancel.current = onCancel;
  useSelectionAnchoredPosition(ref, { center, top, bottom }, `${mode}:${locale}`, setPlacement, 12);

  useEffect(() => {
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    // When editing an existing comment, place the cursor at the end to facilitate direct continuation.
    input?.setSelectionRange(input.value.length, input.value.length);
    const dismiss = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      latestCancel.current();
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, []);

  const save = () => {
    onSave(value.trim());
  };
  const msg = (id: string) => intl.formatMessage({ id });
  const editing = mode === "edit";
  return createPortal(
    <form
      ref={ref}
      role="dialog"
      aria-label={msg(editing ? "chat.selections.commentEditTitle" : "chat.selections.comment")}
      data-conversation-selection-tooltip="true"
      data-conversation-selection-comment-editor="true"
      data-conversation-selection-comment-mode={mode}
      style={{ left: 12, top: 12 }}
      className="fixed z-50 flex w-96 max-w-[calc(100vw-24px)] flex-col gap-1.5 rounded-lg border border-popover-border bg-menu p-1.5 text-ui-base text-foreground shadow-md"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {placement ? (
        // Arrows point to selections or numbers in the text, indicating which paragraph the card is commenting on.
        <span
          aria-hidden="true"
          style={{ left: placement.arrowLeft - 5 }}
          className={cn(
            "pointer-events-none absolute size-2.5 rotate-45 border-popover-border bg-menu",
            placement.side === "above"
              ? "-bottom-[5.5px] border-b border-r"
              : "-top-[5.5px] border-l border-t",
          )}
        />
      ) : null}
      <div className="flex min-w-0 items-center gap-1.5 px-1 pt-0.5 text-ui-sm text-foreground-subtle">
        <AnnotationNumber value={number} variant={numberVariant} />
        <span className="truncate">
          {msg(editing ? "chat.selections.commentEditTitle" : "chat.selections.commentAddTitle")}
        </span>
      </div>
      {quote ? (
        <div className="mx-1 line-clamp-2 min-w-0 break-words border-l-2 border-border pl-2 text-ui-sm text-foreground-subtle">
          {quote}
        </div>
      ) : null}
      <textarea
        ref={inputRef}
        rows={2}
        value={value}
        maxLength={CONVERSATION_SELECTION_MAX_COMMENT_LENGTH}
        aria-label={msg("chat.selections.commentPlaceholder")}
        placeholder={msg("chat.selections.commentPlaceholder")}
        data-conversation-selection-comment-input="true"
        className="max-h-32 min-h-14 w-full resize-none rounded-md border border-input-border bg-input px-2 py-1.5 text-ui-base text-foreground outline-none placeholder:text-foreground-subtlest hover:border-input-border-hover focus:border-input-border-focused focus:bg-input-focused max-md:text-mobile-input-safe"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          // Enter on the screen of the input method candidate cannot be regarded as saving.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            save();
          }
        }}
      />
      {error ? (
        <span
          role="alert"
          data-conversation-selection-comment-error="true"
          className="px-1 text-ui-sm text-[var(--color-warning)]"
        >
          {error}
        </span>
      ) : editing ? (
        <span className="px-1 text-ui-sm text-foreground-subtlest">
          {msg("chat.selections.commentEditHint")}
        </span>
      ) : null}
      <div className="flex items-center justify-between gap-2 pl-1">
        {editing ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-1 gap-1 rounded-md text-[var(--color-warning)] hover:text-[var(--color-warning)]"
            data-conversation-selection-comment-delete="true"
            onClick={onDelete}
          >
            <Trash2Icon className="size-3.5" />
            {msg("chat.selections.commentDelete")}
          </Button>
        ) : (
          <span className="min-w-0 truncate text-ui-sm text-foreground-subtlest">
            {msg("chat.selections.commentHint")}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="rounded-md" onClick={onCancel}>
            {msg("common.cancel")}
          </Button>
          <Button
            type="submit"
            size="sm"
            className="gap-1 rounded-md"
            data-conversation-selection-comment-save="true"
          >
            {msg(editing ? "chat.selections.commentEditSave" : "chat.selections.commentSave")}
            {editing ? null : <CornerDownLeftIcon className="size-3" />}
          </Button>
        </div>
      </div>
    </form>,
    document.body,
  );
}
