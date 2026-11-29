import { parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import type { DesignSourcePath } from "./contract.js";

// Property panel write-back to source (docs/browser-use/2026-11-03-browser-design-mode-spec.md section 5). Host-side only, never injected into page.
// Only modifies the style attribute in the target element's start tag, the text of a text-only element, or a single CSS variable declaration in :root; all other bytes in the file are preserved verbatim.
// Returns null if not found or mismatched so the caller skips writing: better not to write than to write to the wrong element.

type ParsedNode = DefaultTreeAdapterMap["node"];
type ParsedElement = DefaultTreeAdapterMap["element"];

interface SourceRange {
  start: number;
  end: number;
}

export interface SourceElementLocation {
  /** Range of the start tag */
  startTag: SourceRange;
  /** Range and decoded value of the entire style attribute (`style="..."`); null if absent */
  style: (SourceRange & { value: string }) | null;
  /** Range and decoded text between start and end tags for text-only elements; null if it has child elements, no end tag, or is a raw text element */
  text: (SourceRange & { value: string }) | null;
}

/** Content of these elements is not plain text and must not be replaced */
const RAW_TEXT_TAGS = new Set(["script", "style", "textarea", "title", "noscript", "template"]);

const isElement = (node: ParsedNode): node is ParsedElement => "tagName" in node;

function elementChildren(node: ParsedNode): ParsedElement[] {
  return "childNodes" in node ? node.childNodes.filter(isElement) : [];
}

function attribute(element: ParsedElement, name: string): string | null {
  return element.attrs.find((attr) => attr.name === name)?.value ?? null;
}

/**
 * Locate an element in source along the path provided by the page: every level must match tag name and parent's element child count, and the final level must match id / class.
 * A sibling count mismatch means page scripts added or removed nodes, so positional lookup might hit a different element and we abort.
 */
export function locateSourceElement(
  source: string,
  path: DesignSourcePath,
): SourceElementLocation | null {
  const document = parse(source, { sourceCodeLocationInfo: true });
  const root = elementChildren(document)[0];
  if (!root || root.tagName !== "html") return null;
  let current: ParsedElement = root;
  for (const step of path.steps) {
    const children = elementChildren(current);
    const next = children[step.index];
    if (children.length !== step.siblings || !next || next.tagName !== step.tag.toLowerCase()) {
      return null;
    }
    current = next;
  }
  if (attribute(current, "id") !== path.id || attribute(current, "class") !== path.className) {
    return null;
  }
  const location = current.sourceCodeLocation;
  const startTag = location?.startTag;
  // html / head / body tags may be omitted in source (synthesized by the parser), leaving no editable start tag
  if (!location || !startTag) return null;
  const styleRange = location.attrs?.style;
  const styleValue = attribute(current, "style");
  const onlyText =
    !RAW_TEXT_TAGS.has(current.tagName) &&
    current.childNodes.every((child) => child.nodeName === "#text");
  return {
    startTag: { start: startTag.startOffset, end: startTag.endOffset },
    style:
      styleRange && styleValue !== null
        ? { start: styleRange.startOffset, end: styleRange.endOffset, value: styleValue }
        : null,
    text:
      onlyText && location.endTag
        ? {
            start: startTag.endOffset,
            end: location.endTag.startOffset,
            value: current.childNodes
              .map((child) => ("value" in child ? child.value : ""))
              .join(""),
          }
        : null,
  };
}

type StyleItem = { name: string; value: string } | { comment: string };

const IMPORTANT_RE = /!\s*important\s*$/iu;

/**
 * Panel property -> competing shorthand / longhand properties (identical copy to pageRuntime's RELATED_STYLE_PROPERTIES; keep both in sync).
 * E.g. writing background-color when background has !important, or writing padding when padding-top has !important.
 */
const RELATED_STYLE_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  "background-color": ["background"],
  "font-size": ["font"],
  "font-weight": ["font"],
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  "border-radius": [
    "border-top-left-radius",
    "border-top-right-radius",
    "border-bottom-right-radius",
    "border-bottom-left-radius",
  ],
};

/**
 * Split style declarations by semicolon; semicolons inside parentheses or quotes (url(...;...), content: ";") are ignored.
 * Semicolons and colons inside comments are not treated as declaration separators (!3450 CR-03): comments between declarations are preserved as standalone items, while comments inside values stay in the value.
 */
function splitDeclarations(style: string): StyleItem[] {
  const items: StyleItem[] = [];
  const pushDeclaration = (part: string) => {
    const colon = part.indexOf(":");
    if (colon <= 0) return;
    const name = part.slice(0, colon).trim();
    const value = part.slice(colon + 1).trim();
    if (name && value) items.push({ name, value });
  };
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  let unclosedCommentAt: number | null = null;
  for (let index = 0; index < style.length; index += 1) {
    const char = style[index];
    if (quote) {
      if (char === quote && style[index - 1] !== "\\") quote = null;
    } else if (char === "/" && style[index + 1] === "*") {
      const close = style.indexOf("*/", index + 2);
      const commentEnd = close === -1 ? style.length : close + 2;
      // Only comments between declarations become standalone items; comments inside values (color: /* brand */ red) stay in that declaration.
      // Close unclosed comments with */ so appended declarations are not swallowed into the comment, which would update the page without updating source (!3450 CR-01).
      if (depth === 0 && style.slice(start, index).trim() === "") {
        const comment = style.slice(index, commentEnd);
        items.push({ comment: close === -1 ? `${comment.trimEnd()} */` : comment });
        start = commentEnd;
      } else if (close === -1) {
        unclosedCommentAt = index;
      }
      index = commentEnd - 1;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === ";" && depth === 0) {
      pushDeclaration(style.slice(start, index));
      start = index + 1;
    }
  }
  pushDeclaration(
    unclosedCommentAt === null ? style.slice(start) : `${style.slice(start).trimEnd()} */`,
  );
  return items;
}

/** Update several declarations on an existing style: replace existing in place, append missing, remove those with null value; keep remaining declarations and comments in original order */
export function mergeStyleDeclarations(
  style: string,
  changes: Readonly<Record<string, string | null>>,
): string {
  const targets = new Map(
    Object.entries(changes).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const applied = new Set<string>();
  const merged: StyleItem[] = [];
  const items = splitDeclarations(style);
  // If the originally effective declaration had !important (when duplicate names exist, the !important one wins), preserve it when updating the value: the panel only changes values and must not silently lower specificity (!3450 CR-01).
  const important = new Set(
    items.flatMap((item) =>
      "name" in item && IMPORTANT_RE.test(item.value) ? [item.name.toLowerCase()] : [],
    ),
  );
  // Related shorthand/longhand has !important (!3450 SG-01): add !important to the new value and move it to the end so equal specificity later wins;
  // page preview sets important using the same rule so source and preview match.
  const relatedImportant = new Set(
    [...targets.keys()].filter((key) =>
      (RELATED_STYLE_PROPERTIES[key] ?? []).some((related) => important.has(related)),
    ),
  );
  for (const item of items) {
    if ("comment" in item) {
      merged.push(item);
      continue;
    }
    const key = item.name.toLowerCase();
    if (!targets.has(key)) {
      merged.push(item);
      continue;
    }
    if (relatedImportant.has(key)) continue;
    // Bugfix (!3450 SG-01): duplicate declarations may appear more than once (color: red; color: blue), where the last one wins.
    // Previously only the first was updated so the later one still took effect and page color did not change. Now put the new value at the first occurrence and drop other duplicates.
    if (applied.has(key)) continue;
    applied.add(key);
    const next = targets.get(key);
    if (next !== null && next !== undefined) {
      const value = important.has(key) && !IMPORTANT_RE.test(next) ? `${next} !important` : next;
      merged.push({ name: item.name, value });
    }
  }
  for (const [name, value] of targets) {
    if (applied.has(name) || value === null) continue;
    const forced = relatedImportant.has(name) && !IMPORTANT_RE.test(value);
    merged.push({ name, value: forced ? `${value} !important` : value });
  }
  return merged
    .map((item) => ("comment" in item ? item.comment : `${item.name}: ${item.value};`))
    .join(" ")
    .replace(/;$/u, "");
}

const escapeAttribute = (value: string) => value.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;");

/** Write line breaks as literal text newlines rather than `<br>` so the element remains text-only and editable next time (!3450 SG-01) */
const escapeText = (value: string) =>
  value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");

/**
 * Edit element: merge styles into style attribute (drop attribute if empty after merge), replace text content for text-only elements.
 * Returns null if editing text on an element that is not text-only.
 */
export function rewriteSourceElement(
  source: string,
  location: SourceElementLocation,
  edit: { styles?: Readonly<Record<string, string | null>>; text?: string },
): string | null {
  const replacements: Array<SourceRange & { content: string }> = [];
  if (edit.styles && Object.keys(edit.styles).length > 0) {
    const style = mergeStyleDeclarations(location.style?.value ?? "", edit.styles);
    const attributeText = style ? `style="${escapeAttribute(style)}"` : "";
    if (location.style) {
      // When removing the attribute, also remove a preceding whitespace so the start tag does not get double spaces
      const removeSpace = !attributeText && /\s/u.test(source[location.style.start - 1] ?? "");
      replacements.push({
        start: removeSpace ? location.style.start - 1 : location.style.start,
        end: location.style.end,
        content: attributeText,
      });
    } else if (attributeText) {
      // Insert before `>` / `/>` of the start tag
      const { end } = location.startTag;
      const insertAt = source[end - 2] === "/" ? end - 2 : end - 1;
      replacements.push({ start: insertAt, end: insertAt, content: ` ${attributeText}` });
    }
  }
  if (edit.text !== undefined) {
    if (!location.text) return null;
    replacements.push({ ...location.text, content: escapeText(edit.text) });
  }
  // Replace back-to-front so earlier offsets stay valid (text range is after the start tag)
  let result = source;
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    result =
      result.slice(0, replacement.start) + replacement.content + result.slice(replacement.end);
  }
  return result;
}

/** Replace comments with equal-length spaces: offsets stay unchanged, and `--x: 1` inside comments is not treated as a declaration */
const blankComments = (css: string) =>
  css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, " "));

const ROOT_SELECTORS = new Set([":root", "html"]);

/**
 * Find the declaration value range of a variable in `:root` / `html` rules inside `<style>` (excluding `!important` and surrounding whitespace).
 * Returns null if not found or declared in more than one place (media queries, theme switches), since it is ambiguous which one to edit.
 */
export function locateSourceCssVariable(source: string, name: string): SourceRange | null {
  const document = parse(source, { sourceCodeLocationInfo: true });
  const found: SourceRange[] = [];
  const declaration = new RegExp(
    `(?:^|[;{\\s])${name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\s*:([^;}]*)`,
    "gu",
  );
  const visit = (node: ParsedNode) => {
    if (isElement(node) && node.tagName === "style") {
      const text = node.childNodes[0];
      const location = text?.sourceCodeLocation;
      if (text && text.nodeName === "#text" && location) {
        const css = blankComments(source.slice(location.startOffset, location.endOffset));
        for (const rule of css.matchAll(/([^{}]*)\{([^{}]*)\}/gu)) {
          const selectors = (rule[1] ?? "").split(",").map((part) => part.trim());
          const body = rule[2] ?? "";
          const bodyStart = location.startOffset + (rule.index ?? 0) + (rule[1] ?? "").length + 1;
          for (const match of body.matchAll(declaration)) {
            const raw = match[1] ?? "";
            const value = raw.replace(/\s*!important\s*$/iu, "");
            const leading = value.length - value.trimStart().length;
            const valueStart =
              bodyStart + (match.index ?? 0) + match[0].length - raw.length + leading;
            const record = { start: valueStart, end: valueStart + value.trim().length };
            // Declarations with the same name in non-:root/html rules also count: editing :root alone might leave the other declaration active
            found.push(
              selectors.every((selector) => ROOT_SELECTORS.has(selector))
                ? record
                : { start: -1, end: -1 },
            );
          }
        }
      }
    }
    for (const child of "childNodes" in node ? node.childNodes : []) visit(child);
    if (isElement(node) && "content" in node) visit(node.content);
  };
  visit(document);
  const only = found.length === 1 ? found[0] : undefined;
  return only && only.start >= 0 ? only : null;
}

export function rewriteSourceCssVariable(
  source: string,
  name: string,
  value: string,
): string | null {
  const range = locateSourceCssVariable(source, name);
  if (!range) return null;
  return source.slice(0, range.start) + value + source.slice(range.end);
}
