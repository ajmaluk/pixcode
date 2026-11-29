import type { ConversationSelectionTextAnchor } from "@/lib/conversationSelectionReference.js";

/**
 * Selection text anchor point: record a DOM Range as "source line → selectable area → character offset",
 * Later (after virtual scrolling is unloaded and hung back, streaming append, and page rearrangement), it is restored to Range to draw marks.
 *
 * There is no DOM reference or full-text search: the same sentence may appear multiple times in the answer, and only the offset can point to the user's actual box.
 * The text must be verified when restoring. If the verification fails, give up drawing the mark. It is better to draw less than to draw elsewhere.
 */

export const SELECTABLE_REGION_SELECTOR = "[data-conversation-selectable]";

function textNodesOf(region: Element): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

/** Blank spaces in the selection text (Selection.toString will pad lines between blocks) are not included in the comparison. */
export function normalizeSelectionText(text: string): string {
  return text.replace(/\s+/g, "");
}

function offsetWithin(region: Element, container: Node, offset: number): number | null {
  // When the endpoint falls on an element node, it is equivalent to "before the element's offset child node": converted to the length of all text before it.
  const probe = document.createRange();
  probe.selectNodeContents(region);
  try {
    probe.setEnd(container, offset);
  } catch {
    return null;
  }
  return probe.toString().length;
}

/** Record the text anchor for the newly created reference; returns null if the selection is not within a single selectable area. */
export function describeSelectionTextAnchor(
  range: Range,
  rowElement: HTMLElement,
): ConversationSelectionTextAnchor | null {
  const regions = Array.from(rowElement.querySelectorAll(SELECTABLE_REGION_SELECTOR));
  const startElement =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  const region = startElement?.closest(SELECTABLE_REGION_SELECTOR);
  if (!region || !region.contains(range.endContainer)) return null;
  const regionIndex = regions.indexOf(region);
  if (regionIndex < 0) return null;
  const start = offsetWithin(region, range.startContainer, range.startOffset);
  const end = offsetWithin(region, range.endContainer, range.endOffset);
  if (start === null || end === null || end <= start) return null;
  return { regionIndex, start, end, rangeText: normalizeSelectionText(range.toString()) };
}

/** Restore the anchor point; return null if the row is not mounted, the content has changed, or the text does not match. */
export function resolveSelectionTextAnchor(
  rowElement: HTMLElement,
  anchor: ConversationSelectionTextAnchor,
  expectedText: string,
): Range | null {
  const region = rowElement.querySelectorAll(SELECTABLE_REGION_SELECTOR)[anchor.regionIndex];
  if (!region) return null;
  let cursor = 0;
  let startNode: { node: Text; offset: number } | null = null;
  let endNode: { node: Text; offset: number } | null = null;
  for (const node of textNodesOf(region)) {
    const length = node.data.length;
    if (!startNode && anchor.start < cursor + length) {
      startNode = { node, offset: anchor.start - cursor };
    }
    if (anchor.end <= cursor + length) {
      endNode = { node, offset: anchor.end - cursor };
      break;
    }
    cursor += length;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  try {
    range.setStart(startNode.node, startNode.offset);
    range.setEnd(endNode.node, endNode.offset);
  } catch {
    return null;
  }
  const expected = anchor.rangeText ?? normalizeSelectionText(expectedText);
  return normalizeSelectionText(range.toString()) === expected ? range : null;
}

export interface SelectionLineRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** KaTeX-rendered formula root node. */
const FORMULA_SELECTOR = ".katex";
/** The host element of the code block body (the content is in the open Shadow DOM) and the code lines within it. */
export const CODE_BLOCK_HOST_SELECTOR = "diffs-container";
const CODE_LINE_SELECTOR = "[data-line]";

/** Host of the code block spanned by the selection, in document order. The endpoints of the selection cannot enter the Shadow DOM, so the entire block is selected when they intersect. */
function selectedCodeBlocks(range: Range): Element[] {
  const root =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!root) return [];
  return Array.from(root.querySelectorAll(CODE_BLOCK_HOST_SELECTOR)).filter(
    (host) => host.shadowRoot && range.intersectsNode(host),
  );
}

/**
 * A summary of the current contents of the block of code spanned by the selection. The code body is in Shadow DOM, it has changed (highlighting asynchronous completion, still outputting)
 * The selection text and endpoint given by the browser will not change. When caching the original selection text, it should be used as an invalidation condition.
 */
export function selectionCodeSignature(range: Range): string {
  return selectedCodeBlocks(range)
    .map((host) => {
      const lines = host.shadowRoot?.querySelectorAll(CODE_LINE_SELECTOR) ?? [];
      let length = 0;
      for (const line of lines) length += line.textContent?.length ?? 0;
      return `${lines.length}:${length}`;
    })
    .join("|");
}

/** Non-whitespace characters, by code point (the mathematical italic letters in the formula are surrogate pairs, and the number will be overcounted by UTF-16 length). */
function visibleChars(text: string): string[] {
  return Array.from(text).filter((char) => !/\s/.test(char));
}

function fencedCode(code: string): string {
  return `\`\`\`\n${code}\n\`\`\``;
}

/** A paragraph in the selected text: the ordinary text is retained verbatim; the entire formula is replaced with TeX; the code block is inserted between the two paragraphs of text. */
type SelectionPiece =
  | { kind: "text"; count: number; spaceBefore: boolean; newBlock: boolean }
  | {
      kind: "formula";
      count: number;
      tex: string;
      display: boolean;
      /** Whether there is a blank space before this paragraph in the original text or whether to start a new block; the blanks on both sides of the formula shall be subject to the original text. */
      spaceBefore: boolean;
      newBlock: boolean;
    }
  | { kind: "code"; code: string };

/** The nearest non-inline ancestor (paragraph, list item, table cell). */
function blockAncestor(element: Element): Element {
  let block = element;
  while (block.parentElement && getComputedStyle(block).display.startsWith("inline")) {
    block = block.parentElement;
  }
  return block;
}

/**
 * Split the selection into several segments in document order, and count how many non-whitespace characters each segment occupies in the browser selection text.
 * Only count text nodes that are actually rendered and selectable - the browser's selection text only contains these.
 */
function describeSelectionPieces(range: Range): SelectionPiece[] {
  const root =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!root) return [];
  const pieces: SelectionPiece[] = [];
  const formulaPieces = new Map<Element, Extract<SelectionPiece, { kind: "formula" }>>();
  const probe = document.createRange();
  // Code block hosts are sandwiched between text nodes; inserted before the first text node that follows it in document order.
  const hosts = selectedCodeBlocks(range);
  const flushCodeBefore = (node: Node | null) => {
    while (hosts.length > 0) {
      const host = hosts[0]!;
      if (node && !(host.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      hosts.shift();
      const code = Array.from(host.shadowRoot?.querySelectorAll(CODE_LINE_SELECTOR) ?? [])
        .map((line) => (line.textContent ?? "").replace(/\n$/, ""))
        .join("\n");
      if (code.trim()) pieces.push({ kind: "code", code });
    }
  };
  // Whether the previous paragraph ends with a blank and which block it falls in: used to restore the spaces and paragraphs on both sides of the formula.
  let trailingSpace = false;
  let lastBlock: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  // Only traverse the text node covered by the selection: start from the starting point of the selection and stop after crossing the end point, without traversing the entire message.
  walker.currentNode = range.startContainer;
  const first = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer : null;
  for (let node = first ?? walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (range.comparePoint(text, 0) > 0) break;
    if (!range.intersectsNode(text) || !text.parentElement) continue;
    flushCodeBefore(text);
    if (getComputedStyle(text.parentElement).userSelect === "none") continue;
    const from = text === range.startContainer ? range.startOffset : 0;
    const to = text === range.endContainer ? range.endOffset : text.data.length;
    const slice = text.data.slice(from, to);
    const count = visibleChars(slice).length;
    if (count === 0) {
      if (slice.length > 0) trailingSpace = true;
      continue;
    }
    // The node with display:none (the annotation of the TeX source code stored in the formula) is not in the selection text.
    probe.selectNodeContents(text);
    if (probe.getClientRects().length === 0) continue;
    const formula = text.parentElement.closest(FORMULA_SELECTOR);
    const tex = formula?.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    if (formula && tex?.trim()) {
      let piece = formulaPieces.get(formula);
      if (!piece) {
        const block = blockAncestor(formula.parentElement ?? formula);
        piece = {
          kind: "formula",
          count: 0,
          tex: tex.trim(),
          display: formula.closest(".katex-display") !== null,
          spaceBefore: trailingSpace,
          newBlock: block !== lastBlock,
        };
        lastBlock = block;
        formulaPieces.set(formula, piece);
        pieces.push(piece);
      }
      piece.count += count;
      trailingSpace = false;
      continue;
    }
    const block = blockAncestor(text.parentElement);
    const last = pieces[pieces.length - 1];
    if (last?.kind === "text" && block === lastBlock) {
      last.count += count;
    } else {
      pieces.push({
        kind: "text",
        count,
        spaceBefore: trailingSpace || /^\s/.test(slice),
        newBlock: block !== lastBlock,
      });
    }
    lastBlock = block;
    trailingSpace = /\s$/.test(slice);
  }
  flushCodeBefore(null);
  return pieces;
}

/**
 * The original text corresponding to the selected area is sent to the model. Based on the selection text given by the browser, make two corrections:
 *
 * - Code block: The body is rendered in Shadow DOM and Selection.toString() does not contain it. The user drags from above the code block to
 *   Below, there is no code in the quote. Here, the crossed code block is added to its position in the form of a fence code block.
 * - Formula: The browser gives visually hidden MathML and rendering layer characters, one character per line, which the model cannot understand.
 *   Here, the entire formula is replaced with the TeX source code (inline $…$, independent $$…$$).
 *
 * The method is to split the selection into segments and count the number of non-blank characters in each segment, and then consume the selection text character by character. The premise is the number of characters on both sides
 * Consistent; no replacement is performed when they are inconsistent (unknown rendering form), and only the code block is appended to the end to ensure that the content is not lost or inserted in the wrong position.
 */
export function readSelectionText(selection: Selection, range: Range): string {
  const text = selection.toString();
  // The vast majority of selections have neither code blocks nor formulas: they are eliminated first with cheap queries, without node-by-node statistics.
  const root =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!root) return text;
  const hasFormula =
    root.closest(FORMULA_SELECTOR) !== null ||
    Array.from(root.querySelectorAll(FORMULA_SELECTOR)).some((formula) =>
      range.intersectsNode(formula),
    );
  if (!hasFormula && selectedCodeBlocks(range).length === 0) return text;
  const pieces = describeSelectionPieces(range);
  if (!pieces.some((piece) => piece.kind !== "text")) return text;
  const chars = Array.from(text);
  const expected = pieces.reduce(
    (sum, piece) => sum + (piece.kind === "code" ? 0 : piece.count),
    0,
  );
  if (expected !== chars.filter((char) => !/\s/.test(char)).length) {
    const blocks = pieces.flatMap((piece) =>
      piece.kind === "code" ? [fencedCode(piece.code)] : [],
    );
    return [text.trimEnd(), ...blocks].join("\n\n");
  }
  // Cause of the problem: After the code text was originally put into output, the entire result was compressed into two by "more than three newlines." in code
  // Continuous blank lines (such as those in template strings) are also suppressed, and the code obtained by the model is different from the code selected by the user.
  // Now the code text is divided into separate paragraphs and kept as is, and line breaks are only applied to the text.
  const chunks: string[] = [];
  let output = "";
  const flushProse = () => {
    const prose = output.replace(/\n{3,}/g, "\n\n").trim();
    if (prose) chunks.push(prose);
    output = "";
  };
  let index = 0;
  /** Consume the next count non-blank characters in the selection text (along with the spaces between them) and return the original text. */
  const take = (count: number): string => {
    const start = index;
    let remaining = count;
    while (remaining > 0 && index < chars.length) {
      if (!/\s/.test(chars[index]!)) remaining -= 1;
      index += 1;
    }
    return chars.slice(start, index).join("");
  };
  /** The space between paragraphs. */
  const takeGap = (): string => {
    const start = index;
    while (index < chars.length && /\s/.test(chars[index]!)) index += 1;
    return chars.slice(start, index).join("");
  };
  // Internal typesetting of formulas will leave line breaks and spaces in the selection text, which are not part of the original text. on either side of formulas and code blocks
  // Blanks are reconstructed according to the original text: within the same block, check whether there are any spaces in the original text. When starting a new block, keep the segmentation. Independent formulas and code blocks have their own blank lines.
  // previous records what the previous paragraph was: the interval after text is left intact, and the rest is reconstructed.
  let previous: "start" | "text" | "inline" | "block" = "start";
  /** Separation when starting another block: Use the number of line breaks given by the browser (one between list items, two between paragraphs). */
  const blockBreak = (gap: string): string => {
    const newlines = gap.split("\n").length - 1;
    return "\n".repeat(Math.min(Math.max(newlines, 1), 2));
  };
  for (const piece of pieces) {
    const gap = takeGap();
    if (piece.kind === "text") {
      if (previous === "inline") {
        output += piece.newBlock ? blockBreak(gap) : piece.spaceBefore ? " " : "";
      } else if (previous === "text") {
        output += gap;
      }
      output += take(piece.count);
      previous = "text";
    } else if (piece.kind === "formula") {
      take(piece.count);
      if (piece.display) {
        output = `${output.trimEnd()}\n\n$$${piece.tex}$$\n\n`;
        previous = "block";
      } else {
        const separator =
          previous === "start" || previous === "block"
            ? ""
            : piece.newBlock
              ? blockBreak(gap)
              : piece.spaceBefore
                ? " "
                : "";
        output = `${previous === "block" ? output : output.trimEnd()}${separator}$${piece.tex}$`;
        previous = "inline";
      }
    } else {
      flushProse();
      chunks.push(fencedCode(piece.code));
      previous = "block";
    }
  }
  flushProse();
  return chunks.join("\n\n");
}

/**
 * Range text rectangle on each line, sorted from top to bottom.
 *
 * Cause of the problem: Range.getClientRects() will additionally return the border box of the fully selected element. Originally pressed
 * "No higher than 1.8 times the shortest rectangle" filter. The border box of a single-line paragraph is about the same height as the text line, so it cannot be filtered.
 * Comments that span multiple paragraphs will have an underline that fills the entire line and is positioned lower.
 * Instead, only the rectangle of each text node in the selection is selected: the element box will not appear, and there is no need to guess the height.
 */
export function getSelectionLineRects(range: Range): SelectionLineRect[] {
  const root =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!root) return [];
  // Each text rectangle notes the block-level container (paragraph, list item, table cell) it is in.
  const rects: (SelectionLineRect & { block: Element })[] = [];
  const blocks = new Map<Element, Element>();
  const blockOf = (element: Element): Element => {
    let block = blocks.get(element);
    if (!block) {
      block = element;
      while (block.parentElement && getComputedStyle(block).display.startsWith("inline")) {
        block = block.parentElement;
      }
      blocks.set(element, block);
    }
    return block;
  };
  const formulas = new Set<Element>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const part = document.createRange();
  // Starting from the beginning of the selection and going to the end of the selection: During streaming output, it will be recalculated every frame, and the text nodes of the entire message cannot be traversed every time.
  walker.currentNode = range.startContainer;
  const first = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer : null;
  for (let node = first ?? walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (range.comparePoint(text, 0) > 0) break;
    if (!range.intersectsNode(text) || !text.parentElement) continue;
    // The interface text (table toolbar, code block language label) sandwiched in the middle of the selection is not selectable and does not belong to the annotated original text.
    if (getComputedStyle(text.parentElement).userSelect === "none") continue;
    // The mathematical formula calculates a rectangle as a whole. Each character, superscript, subscript, and fractional line inside the formula is an independently positioned small box.
    // It also comes with a visually hidden version of MathML; taking rectangles one by one from text nodes will draw a formula into dozens of broken lines of varying heights.
    const formula = text.parentElement.closest(FORMULA_SELECTOR);
    if (formula) {
      if (formulas.has(formula)) continue;
      formulas.add(formula);
      // The outer box of an independent formula fills the entire line; the union of the contents of each section of the formula (.base) is the width of the formula itself.
      const parts = Array.from(formula.querySelectorAll(".base"), (base) =>
        base.getBoundingClientRect(),
      ).filter((rect) => rect.width > 0.5 && rect.height > 0.5);
      const boxes = parts.length > 0 ? parts : [formula.getBoundingClientRect()];
      const box = {
        left: Math.min(...boxes.map((rect) => rect.left)),
        right: Math.max(...boxes.map((rect) => rect.right)),
        top: Math.min(...boxes.map((rect) => rect.top)),
        bottom: Math.max(...boxes.map((rect) => rect.bottom)),
      };
      if (box.right - box.left > 0.5 && box.bottom - box.top > 0.5) {
        rects.push({ ...box, block: blockOf(formula.parentElement ?? formula) });
      }
      continue;
    }
    part.setStart(text, text === range.startContainer ? range.startOffset : 0);
    part.setEnd(text, text === range.endContainer ? range.endOffset : text.data.length);
    const block = blockOf(text.parentElement);
    for (const rect of part.getClientRects()) {
      if (rect.width > 0.5 && rect.height > 0.5) {
        rects.push({
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          block,
        });
      }
    }
  }
  // The entire code block spanned by the selection: the text is in the Shadow DOM. The above traversal cannot enter it, so it is filled in line by line here.
  // The rectangle of each line of text is cut into the visible range of the code block (the code block can be scrolled horizontally, and the beyond part is not drawn).
  for (const host of selectedCodeBlocks(range)) {
    const clip = (host.parentElement ?? host).getBoundingClientRect();
    for (const line of host.shadowRoot?.querySelectorAll(CODE_LINE_SELECTOR) ?? []) {
      part.selectNodeContents(line);
      for (const rect of part.getClientRects()) {
        const left = Math.max(rect.left, clip.left);
        const right = Math.min(rect.right, clip.right);
        if (
          right - left > 0.5 &&
          rect.height > 0.5 &&
          rect.bottom > clip.top &&
          rect.top < clip.bottom
        ) {
          rects.push({ left, right, top: rect.top, bottom: rect.bottom, block: line });
        }
      }
    }
  }
  // Identical visual lines within the same block are merged into one line. Bold, links, and inline code are each independent text nodes. Inline code
  // There is also padding on both sides, and the font size is smaller: drawing the line rectangle by rectangle will break on both sides of the inline code, and the height of the line will not be aligned.
  // The selections are continuous, so from the leftmost to the rightmost in the same block and the same row, they all belong to the selection, and the union can be taken directly.
  // A row is considered a row if it overlaps more than half of the shorter one vertically; blocks that are different (such as two table cells on a row) are not merged.
  const lines: (SelectionLineRect & { block: Element })[] = [];
  for (const rect of rects) {
    const line = lines.find((candidate) => {
      if (candidate.block !== rect.block) return false;
      const overlap = Math.min(candidate.bottom, rect.bottom) - Math.max(candidate.top, rect.top);
      return overlap > Math.min(candidate.bottom - candidate.top, rect.bottom - rect.top) / 2;
    });
    if (line) {
      line.left = Math.min(line.left, rect.left);
      line.right = Math.max(line.right, rect.right);
      line.top = Math.min(line.top, rect.top);
      line.bottom = Math.max(line.bottom, rect.bottom);
    } else {
      lines.push({ ...rect });
    }
  }
  // When a list item is selected from the beginning, the underline is preceded by a serial number/dot to the left. The serial number is a tag generated by the browser and has no text nodes.
  // If you only draw text, there will be a missing section at the beginning of each list item. Only processes lists whose tags are arranged in rows (the first line of text is larger than the list item content area)
  // To the right); for lists marked outside the content area, the left boundary of the first row is originally the left boundary of the content area, and the result remains unchanged.
  const firstLineOfItem = new Map<Element, SelectionLineRect>();
  for (const line of lines) {
    const item = line.block.closest("li");
    if (!item || !range.isPointInRange(item, 0)) continue;
    const current = firstLineOfItem.get(item);
    if (!current || line.top < current.top) firstLineOfItem.set(item, line);
  }
  for (const [item, line] of firstLineOfItem) {
    const style = getComputedStyle(item);
    const contentLeft =
      item.getBoundingClientRect().left +
      Number.parseFloat(style.borderLeftWidth) +
      Number.parseFloat(style.paddingLeft);
    line.left = Math.min(line.left, contentLeft);
  }
  return lines
    .map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))
    .sort((a, b) => a.top - b.top || a.left - b.left);
}
