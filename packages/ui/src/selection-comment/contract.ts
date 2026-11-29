import type { SelectionCommentEditor } from "@/selection-comment/SelectionCommentEditor.js";

/**
 * The input contract of the selection annotation input overlay uses the actual component as the only type source.
 * The caller holds the reference and anchor of the annotation; the component only collects the annotation text and is closed by the caller after saving (non-empty, trimmed) or canceling.
 */
export type SelectionCommentEditorProps = Parameters<typeof SelectionCommentEditor>[0];
