import type { SelectionCommentEditorProps } from "@/selection-comment/contract.js";

/** Standard call: freeze the selection position and original text when clicking "Comment", and write the comment (can be empty) back to the same comment when saving. */
export function exampleSelectionCommentEditorProps(
  anchor: { center: number; top: number; bottom: number },
  quote: string,
  nextNumber: number,
  addReference: (comment: string) => boolean,
  close: () => void,
): SelectionCommentEditorProps {
  // When addReference returns false (annotations are full, etc.), the floating layer remains open, and the caller passes an error prompt.
  return {
    ...anchor,
    mode: "add",
    number: nextNumber,
    quote,
    onSave: addReference,
    onCancel: close,
  };
}
