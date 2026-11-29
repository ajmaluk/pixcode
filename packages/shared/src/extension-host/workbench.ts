import { z } from "zod";
import { modelSelectionSchema } from "#src/model-selection.js";
import { workspaceRefSchema } from "#src/extension-host/slots.js";

// Sessions on screen (docs/plugins/extension-host.md §3.4, §7.1, §9). The sole owner is Renderer:
// Renderer reports when panes, drafts, focus, or draft selected model change; Window Host only holds the latest report.

const sessionIdSchema = z.string().min(1).max(200);

/** Session read by extensions via workbench capability: excludes the draft's selected model. */
export const workbenchSessionSchema = z.strictObject({
  sessionId: sessionIdSchema,
  workspace: workspaceRefSchema,
  isDraft: z.boolean(),
  focused: z.boolean(),
});
export type WorkbenchSession = z.infer<typeof workbenchSessionSchema>;

/** Product supports at most 4 split panes; this cap only prevents abnormal reports from bloating messages. */
export const WORKBENCH_REPORT_MAX_SESSIONS = 16;

/**
 * Report from Renderer -> Window Host. Drafts additionally carry the selected model: a draft's model stays only in Renderer
 * (not sent to CLI before submission), and Window Host only uses it for context dry-run queries (§9) without exposing it to extensions via workbench capability.
 */
export const workbenchReportSessionSchema = z.strictObject({
  sessionId: sessionIdSchema,
  workspace: workspaceRefSchema,
  isDraft: z.boolean(),
  focused: z.boolean(),
  draftModel: modelSelectionSchema.optional(),
});
export type WorkbenchReportSession = z.infer<typeof workbenchReportSessionSchema>;

export const workbenchReportSchema = z.strictObject({
  sessions: z.array(workbenchReportSessionSchema).max(WORKBENCH_REPORT_MAX_SESSIONS),
});
export type WorkbenchReport = z.infer<typeof workbenchReportSchema>;

/** Strip fields meant only for Window Host from the report to produce the extension-visible shape. */
export function toWorkbenchSessions(report: WorkbenchReport): WorkbenchSession[] {
  return report.sessions.map(({ sessionId, workspace, isDraft, focused }) => ({
    sessionId,
    workspace,
    isDraft,
    focused,
  }));
}

// -- workbench.startDraft (§18.1 H2): ask Renderer to open a new draft with pre-filled text without auto-sending --

/** Upper limit for pre-filled text, matching insertText of composer.mention candidates. */
export const WORKBENCH_DRAFT_TEXT_MAX_LENGTH = 4000;

/**
 * `text` must not be empty after trimming (when blank, Root does not pre-fill and the draft is empty).
 * When `workspace` is omitted, the current workspace is used; when specified, it resolves per Root's new-task rules (inheriting the project of the current task in that workspace).
 */
export const workbenchStartDraftInputSchema = z.strictObject({
  text: z
    .string()
    .max(WORKBENCH_DRAFT_TEXT_MAX_LENGTH)
    .refine((text) => text.trim().length > 0, { message: "text must not be blank" }),
  workspace: workspaceRefSchema.optional(),
});
export type WorkbenchStartDraftInput = z.infer<typeof workbenchStartDraftInputSchema>;
