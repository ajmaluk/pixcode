import { z } from "zod";

/** Agent modes that Composer can explicitly submit; auto is an internal Runtime state and does not enter user Submission. */
export const submissionModeSchema = z.enum(["build", "edit", "plan", "yolo", "guarded"]);
export type SubmissionMode = z.infer<typeof submissionModeSchema>;
