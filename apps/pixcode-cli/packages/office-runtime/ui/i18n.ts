import { MAX_FILE_BYTES, DOC_KINDS, extensionList, joinList } from "#office/contract.ts";
import { PROFILE } from "#office/profile.ts";

const FORMAT_NAMES = { docx: "Word", xlsx: "Excel", pptx: "PowerPoint", pdf: "PDF" } as const;
const formats = DOC_KINDS.map((kind) => FORMAT_NAMES[kind]);
const has = (kind: (typeof DOC_KINDS)[number]) => DOC_KINDS.includes(kind);
const passage = has("docx") || has("pdf");
/** What the user can select, e.g. "any passage, cell or slide". */
const selectable: { en: string } = {
  en: `any ${joinList(
    [
      ...(passage ? ["passage"] : []),
      ...(has("xlsx") ? ["cell"] : []),
      ...(has("pptx") ? ["slide"] : []),
    ],
    "en",
    "or",
  )}`,
};

const en = {
  title: PROFILE.title.en,
  openTitle: "Open a document",
  openFile: "Open file",
  emptyTitle: `Open your ${joinList(formats)} file`,
  emptyDescription: `Read alongside your conversation and discuss ${selectable.en}.`,
  emptyCaption: `Choose a local file · ${extensionList("en", "or")}`,
  importing: "Importing…",
  importTooLarge: `Choose a file no larger than ${MAX_FILE_BYTES / 1024 / 1024} MiB.`,

  recent: "Recent",
  switchDocument: "Switch document",
  pagesAndOutline: "Pages and outline",
  outlineOnly: "Outline",
  pages: "Pages",
  slides: "Slides",
  outline: "Outline",
  find: "Find",
  findPlaceholder: "Find in document",
  findCount: (index: number, total: number) => `${index} of ${total}`,
  noResults: "No results",
  previousMatch: "Previous match (⇧Enter)",
  nextMatch: "Next match (Enter)",
  closeFind: "Close (Esc)",
  more: "More",
  fitWidth: "Fit width",
  fitPage: "Fit page",
  actualSize: "Actual size",
  reload: "Reload from disk",
  previousPage: "Previous page",
  nextPage: "Next page",
  pageNumber: "Page number",
  ofPages: (count: number) => `of ${count}`,
  zoomIn: "Zoom in (⌘+)",
  zoomOut: "Zoom out (⌘−)",
  fit: "Fit",
  addToChat: "Add to chat",
  addShort: "Add",
  addToChatHint: "Attach this to your next message (⌘/Ctrl+Enter)",
  added: "Added to chat",
  ask: "Ask",
  askPlaceholder: "Ask about this…",
  send: "Send",
  cancel: "Cancel",
  sendKey: "send",
  cancelKey: "cancel",
  copy: "Copy",
  copied: "Copied",
  agent: "Agent",
  agentOf: (index: number, total: number) => `Agent · ${index} of ${total}`,
  nextTarget: "Next",
  moreOn: (count: number, label: string) => (count === 1 ? `1 more on ${label}` : `${count} more`),
  close: "Close",
  changed: "This file changed on disk.",
  reloadShort: "Reload",
  dismiss: "Dismiss",
  openAnother: "Open another file",
  sidePanel: "Open in side panel",
  meta: {
    pdf: (n: number) => (n === 1 ? "1 page" : `${n} pages`),
    pptx: (n: number) => (n === 1 ? "1 slide" : `${n} slides`),
    xlsx: (n: number) => (n === 1 ? "1 sheet" : `${n} sheets`),
    docx: (_n: number) => "",
  },
  errors: {
    generic: ["Couldn’t open this document", ""],
    password: [
      "This PDF is password protected",
      `${PROFILE.title.en} can’t open encrypted files yet.`,
    ],
    not_found: ["This file no longer exists", "It may have been moved or deleted."],
    file_too_large: ["This file is too large to open", ""],
    corrupt_file: [
      "This file appears to be damaged",
      `${PROFILE.title.en} couldn’t read its contents.`,
    ],
    unsupported_type: [
      "This kind of file isn’t supported",
      `${PROFILE.title.en} opens ${extensionList()} files.`,
    ],
    path_outside_workspace: ["This file is outside the workspace", ""],
  } as Record<string, [string, string]>,
  sendFailed: "The message was not sent.",
  contextFailed: "PixCode did not accept the reference.",
  where: {
    page: (n: string) => `Page ${n}`,
    pages: (a: string, b: string) => `Pages ${a}–${b}`,
    pageLower: (n: string) => `page ${n}`,
    slide: (n: string) => `Slide ${n}`,
    slides: (a: string, b: string) => `Slides ${a}–${b}`,
    slideLower: (n: string) => `slide ${n}`,
    shape: (n: string) => `Slide ${n} · Shape`,
    paragraph: (n: string) => `Paragraph ${n}`,
    paragraphs: (a: string, b: string) => `Paragraphs ${a}–${b}`,
    paragraphLower: (n: string) => `paragraph ${n}`,
    table: (n: string) => `Table ${n}`,
    cell: (n: string, row: string, col: string) => `Table ${n} · R${row}C${col}`,
  },
};

// PixCode only releases English interface copy with the package; the zh-CN alias English table ensures that no Chinese appears in any language in the document panel.
const zh: typeof en = en;;

export type Strings = typeof en;
export const strings = (locale: string | undefined): Strings =>
  locale?.toLowerCase().startsWith("zh") ? zh : en;

/** A locator as people say it: `page:3` → "Page 3", `Plan!C2:D2` → "Plan · C2:D2". */
export function describeAt(at: string, t: Strings, lower = false): string {
  const w = t.where;
  let match: RegExpExecArray | null;
  if ((match = /^page:(\d+)(?:-(\d+))?$/.exec(at)))
    return match[2]
      ? w.pages(match[1], match[2])
      : lower
        ? w.pageLower(match[1])
        : w.page(match[1]);
  if ((match = /^slide:(\d+)\/shape:/.exec(at))) return w.shape(match[1]);
  if ((match = /^slide:(\d+)(?:-(\d+))?$/.exec(at)))
    return match[2]
      ? w.slides(match[1], match[2])
      : lower
        ? w.slideLower(match[1])
        : w.slide(match[1]);
  if ((match = /^p:(\d+)(?:-(\d+))?$/.exec(at)))
    return match[2]
      ? w.paragraphs(match[1], match[2])
      : lower
        ? w.paragraphLower(match[1])
        : w.paragraph(match[1]);
  if ((match = /^t:(\d+)\/r(\d+)c(\d+)$/.exec(at))) return w.cell(match[1], match[2], match[3]);
  if ((match = /^t:(\d+)$/.exec(at))) return w.table(match[1]);
  // Spreadsheet: Sheet!A1[:B2], with an optionally quoted sheet name.
  const bang = at.lastIndexOf("!");
  if (bang > 0)
    return `${at
      .slice(0, bang)
      .replace(/^'(.*)'$/, "$1")
      .replace(/''/g, "'")} · ${at.slice(bang + 1)}`;
  return at.replace(/^'(.*)'$/, "$1");
}
