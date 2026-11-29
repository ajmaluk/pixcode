import { z } from "zod";

/** Text materials only pass file references and must not fall back to automatic full-text injection due to cross-device upload. */
export const attachmentSourceKindSchema = z.enum(["clipboard-text", "topic-history"]);
export type AttachmentSourceKind = z.infer<typeof attachmentSourceKindSchema>;
