/**
 * Every format the runtime knows; a plugin opens the subset in its profile.
 * Separate files: profile.ts and contract.ts both use the format list, and placing them in contract.ts will form a circular dependency.
 */
export const ALL_KINDS = ["docx", "xlsx", "pptx", "pdf"] as const;
export type DocKind = (typeof ALL_KINDS)[number];
