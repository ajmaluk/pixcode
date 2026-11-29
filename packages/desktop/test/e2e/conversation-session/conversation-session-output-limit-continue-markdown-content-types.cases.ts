import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";

const FIXTURE_DIR_RELATIVE = ".pixcode-e2e/continue-markdown-otc10";
const FIXTURE_DIR = join(DEFAULT_WORKSPACE, FIXTURE_DIR_RELATIVE);
const LINK_TARGET_RELATIVE = `${FIXTURE_DIR_RELATIVE}/link-target.md`;
const IMAGE_ONE_RELATIVE = `${FIXTURE_DIR_RELATIVE}/one.svg`;
const IMAGE_TWO_RELATIVE = `${FIXTURE_DIR_RELATIVE}/two.svg`;

export const AUTOLINK = "https://example.com/autolink";
export const CITATION_TARGET_PATH = join(FIXTURE_DIR, "citation.txt");
export const COMPACT_REQUEST_QUERY = {
  includes: ["CRITICAL: Respond with TEXT ONLY"],
};
export const EXTERNAL_LINK = "https://example.com/otc10";
export const LINK_TARGET_PATH = join(DEFAULT_WORKSPACE, LINK_TARGET_RELATIVE);
export const REFERENCE_LINK = "https://example.com/reference";

export type MarkdownContinueCaseId =
  | "paragraph"
  | "newline-after-partial"
  | "soft-break-at-continue-start"
  | "hard-break"
  | "heading"
  | "blockquote"
  | "unordered-list"
  | "ordered-list"
  | "task-list"
  | "nested-list"
  | "thematic-break"
  | "fenced-code"
  | "table"
  | "emphasis"
  | "strong"
  | "strikethrough"
  | "inline-code"
  | "external-link"
  | "workspace-file-link"
  | "reference-link"
  | "autolink"
  | "single-image"
  | "image-gallery"
  | "inline-math"
  | "display-math"
  | "mermaid"
  | "pixcode-file-citation";

export interface MarkdownContinueCaseDefinition {
  finalAnchor: string;
  id: MarkdownContinueCaseId;
  partial: string;
  continuation: string;
}

export const MARKDOWN_CONTINUE_CASES: readonly MarkdownContinueCaseDefinition[] = [
  {
    id: "paragraph",
    partial: "The paragraph is truncat",
    continuation: "ed mid-Continue and joins naturally afterward. PARAGRAPH_DONE",
    finalAnchor: "PARAGRAPH_DONE",
  },
  {
    id: "newline-after-partial",
    partial: "First line at the end of partial.\n",
    continuation: "Second line starts the continuation. NEWLINE_AFTER_PARTIAL_DONE",
    finalAnchor: "NEWLINE_AFTER_PARTIAL_DONE",
  },
  {
    id: "soft-break-at-continue-start",
    partial: "Soft break first line",
    continuation: "\nSoft break second line. SOFT_BREAK_DONE",
    finalAnchor: "SOFT_BREAK_DONE",
  },
  {
    id: "hard-break",
    partial: "Hard break first line  ",
    continuation: "\nHard break second line. HARD_BREAK_DONE",
    finalAnchor: "HARD_BREAK_DONE",
  },
  {
    id: "heading",
    partial: "## Continue head",
    continuation: "ing complete HEADING_DONE",
    finalAnchor: "HEADING_DONE",
  },
  {
    id: "blockquote",
    partial: "> Quoted content crosses",
    continuation: " the break. BLOCKQUOTE_DONE",
    finalAnchor: "BLOCKQUOTE_DONE",
  },
  {
    id: "unordered-list",
    partial: "- bullet item crosses",
    continuation: " the break. UNORDERED_LIST_DONE",
    finalAnchor: "UNORDERED_LIST_DONE",
  },
  {
    id: "ordered-list",
    partial: "1. ordered item crosses",
    continuation: " the break. ORDERED_LIST_DONE",
    finalAnchor: "ORDERED_LIST_DONE",
  },
  {
    id: "task-list",
    partial: "- [x] task item crosses",
    continuation: " the break. TASK_LIST_DONE",
    finalAnchor: "TASK_LIST_DONE",
  },
  {
    id: "nested-list",
    partial: "- Parent item\n  - Child item crosses",
    continuation: " the break. NESTED_LIST_DONE",
    finalAnchor: "NESTED_LIST_DONE",
  },
  {
    id: "thematic-break",
    partial: "Before the thematic break.\n\n--",
    continuation: "-\n\nTHEMATIC_BREAK_DONE",
    finalAnchor: "THEMATIC_BREAK_DONE",
  },
  {
    id: "fenced-code",
    partial: '```ts\nconst partial = "P1";\n',
    continuation: 'const continuation = "P2";\n```\n\nFENCED_CODE_DONE',
    finalAnchor: "FENCED_CODE_DONE",
  },
  {
    id: "table",
    partial: "| Column A | Column B |\n| --- | --- |\n| partial |",
    continuation: " continuation |\n\nTABLE_DONE",
    finalAnchor: "TABLE_DONE",
  },
  {
    id: "emphasis",
    partial: "*Italic crosses",
    continuation: " the break* EMPHASIS_DONE",
    finalAnchor: "EMPHASIS_DONE",
  },
  {
    id: "strong",
    partial: "**Bold crosses",
    continuation: " the break** STRONG_DONE",
    finalAnchor: "STRONG_DONE",
  },
  {
    id: "strikethrough",
    partial: "~~Struck-through text crosses",
    continuation: " the break~~ STRIKETHROUGH_DONE",
    finalAnchor: "STRIKETHROUGH_DONE",
  },
  {
    id: "inline-code",
    partial: "`inline-",
    continuation: "continue` INLINE_CODE_DONE",
    finalAnchor: "INLINE_CODE_DONE",
  },
  {
    id: "external-link",
    partial: "[External link crosses",
    continuation: ` the break](${EXTERNAL_LINK}) EXTERNAL_LINK_DONE`,
    finalAnchor: "EXTERNAL_LINK_DONE",
  },
  {
    id: "workspace-file-link",
    partial: "[Workspace file crosses",
    continuation: ` the break](${LINK_TARGET_RELATIVE}) WORKSPACE_FILE_LINK_DONE`,
    finalAnchor: "WORKSPACE_FILE_LINK_DONE",
  },
  {
    id: "reference-link",
    partial: "[Reference link][ref]\n\n[ref]: https://example.com/ref",
    continuation: "erence\n\nREFERENCE_LINK_DONE",
    finalAnchor: "REFERENCE_LINK_DONE",
  },
  {
    id: "autolink",
    partial: "<https://example.com/auto",
    continuation: "link> AUTOLINK_DONE",
    finalAnchor: "AUTOLINK_DONE",
  },
  {
    id: "single-image",
    partial: "![Single image crosses",
    continuation: ` the break](${IMAGE_ONE_RELATIVE})\n\nSINGLE_IMAGE_DONE`,
    finalAnchor: "SINGLE_IMAGE_DONE",
  },
  {
    id: "image-gallery",
    partial: `![Gallery one](${IMAGE_ONE_RELATIVE})\n\n![Gallery`,
    continuation: ` two](${IMAGE_TWO_RELATIVE})\n\nIMAGE_GALLERY_DONE`,
    finalAnchor: "IMAGE_GALLERY_DONE",
  },
  {
    id: "inline-math",
    partial: "Inline formula $E = m",
    continuation: "c^2$ INLINE_MATH_DONE",
    finalAnchor: "INLINE_MATH_DONE",
  },
  {
    id: "display-math",
    partial: "$$\na^2 + b",
    continuation: "^2 = c^2\n$$\n\nDISPLAY_MATH_DONE",
    finalAnchor: "DISPLAY_MATH_DONE",
  },
  {
    id: "mermaid",
    partial: "```mermaid\ngraph TD\n  A[partial] -->",
    continuation: " B[continue]\n```\n\nMERMAID_DONE",
    finalAnchor: "MERMAID_DONE",
  },
  {
    id: "pixcode-file-citation",
    partial: `::pixcode-file-citation{path="${FIXTURE_DIR_RELATIVE}/cita`,
    continuation: 'tion.txt" purpose="output"}\n\nPIXCODE_FILE_CITATION_DONE',
    finalAnchor: "PIXCODE_FILE_CITATION_DONE",
  },
];

export function buildSubcaseMarker(id: MarkdownContinueCaseId) {
  return `OTC10_${id.replaceAll("-", "_").toUpperCase()}`;
}

export function buildFixtureId(id: MarkdownContinueCaseId, phase: "partial" | "final") {
  return `otc10-${id}-${phase}`;
}

export async function writeMarkdownFixtures() {
  await mkdir(FIXTURE_DIR, { recursive: true });
  await Promise.all([
    writeFile(
      join(FIXTURE_DIR, "one.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#2563eb"/><text x="24" y="100" fill="white" font-size="24">OTC10 one</text></svg>',
      "utf8",
    ),
    writeFile(
      join(FIXTURE_DIR, "two.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#16a34a"/><text x="24" y="100" fill="white" font-size="24">OTC10 two</text></svg>',
      "utf8",
    ),
    writeFile(join(FIXTURE_DIR, "link-target.md"), "# OTC10 workspace link\n", "utf8"),
    writeFile(join(FIXTURE_DIR, "citation.txt"), "OTC10 citation target\n", "utf8"),
  ]);
}

export async function removeMarkdownFixtures() {
  await rm(FIXTURE_DIR, { force: true, recursive: true });
}
