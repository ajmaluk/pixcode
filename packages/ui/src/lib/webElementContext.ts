import type {
  PageElementRect,
  PageElementSnapshot,
  PageElementStyleSummary,
} from "@pixcode/design-runtime";

export const WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT = "pixcode:web-element-context-add-to-chat";
export const WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT =
  "pixcode:web-element-context-remove-from-chat";
/** Tag key on event detail: only update existing references with the same id (no new additions) */
export const WEB_ELEMENT_CONTEXT_UPDATE_ONLY = "__pixcodeUpdateOnly";
/** The user deleted the reference in the input box (opposite to the "browser requesting withdrawal" direction above); the browser design tool cancels the selection on the page accordingly. */
export const WEB_ELEMENT_CONTEXTS_REMOVED_EVENT = "pixcode:web-element-contexts-removed";

const WEB_ELEMENT_CONTEXT_BLOCK_TITLE = "# Web page elements:";
const MAX_MARKDOWN_FIELD_LENGTH = 8_000;

export type WebElementRect = PageElementRect;
export type WebElementStyleSummary = PageElementStyleSummary;

/**
 * A screenshot taken by pressing the element rect on the main side when the element is selected (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md).
 * Only follow the chip in the memory: When composer is attached, it will be pre-uploaded as an image attachment, without entering prompt word text or historical echo.
 */
export interface WebElementScreenshot {
  data: ArrayBuffer;
  mimeType: "image/png";
}

export interface WebElementContextPayload extends PageElementSnapshot {
  id?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  screenshot?: WebElementScreenshot;
  /**
   * Elements selected in design mode: appear as element tokens in the text of the input box (text can be interspersed before and after), without separate labels and thumbnails.
   * Ordinary web page "select element" does not have it, it is still the element label above the input box.
   */
  inline?: boolean;
}

/** The screenshot file name and the `## Element N` in the prompt word share the stable number of the chip, so that the model can tell which picture is which element. */
export function buildWebElementScreenshotFileName(ordinal: number): string {
  return `element-${ordinal}.png`;
}

export interface WebElementContextComposerAttachment extends WebElementContextPayload {
  id: string;
  /**
   * The number shared by the prompt word `## Element N` and the screenshot file name `element-N.png`.
   * When adding, take the current maximum value + 1, and overwrite the same ID to retain the original value, so after deleting the previous chip, the two still correspond one to one (the numbers can be discontinuous).
   */
  ordinal: number;
}

/** Screenshot of chip → composer image attachment file (empty when there is no screenshot) */
export function webElementScreenshotFiles(context: WebElementContextComposerAttachment): File[] {
  const { screenshot } = context;
  return screenshot
    ? [
        new File([screenshot.data], buildWebElementScreenshotFileName(context.ordinal), {
          type: screenshot.mimeType,
        }),
      ]
    : [];
}

interface ParsedWebElementContextPrompt {
  visibleContent: string;
  webElementContexts: WebElementContextComposerAttachment[];
}

type WebElementContextAddToChatEvent = CustomEvent<WebElementContextPayload>;
type WebElementContextRemoveFromChatEvent = CustomEvent<{
  id: string;
  workspacePath: string;
  workspaceIdentity?: string;
}>;

export function createWebElementContextId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `web-element-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getWebElementContextWorkspaceKey(
  workspacePath: string,
  workspaceIdentity?: string,
) {
  return workspaceIdentity?.trim() || workspacePath;
}

export function isWebElementContextAddToChatEvent(
  event: Event,
): event is WebElementContextAddToChatEvent {
  return (
    event.type === WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT &&
    "detail" in event &&
    typeof (event as CustomEvent<unknown>).detail === "object" &&
    (event as CustomEvent<unknown>).detail !== null
  );
}

export function isWebElementContextRemoveFromChatEvent(
  event: Event,
): event is WebElementContextRemoveFromChatEvent {
  return (
    event.type === WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT &&
    "detail" in event &&
    typeof (event as CustomEvent<unknown>).detail === "object" &&
    (event as CustomEvent<unknown>).detail !== null
  );
}

export function isWebElementContextPayload(payload: unknown): payload is WebElementContextPayload {
  const candidate = payload as WebElementContextPayload;
  return (
    typeof payload === "object" &&
    payload !== null &&
    typeof candidate.workspacePath === "string" &&
    candidate.workspacePath.length > 0 &&
    (candidate.workspaceIdentity === undefined ||
      typeof candidate.workspaceIdentity === "string") &&
    typeof candidate.pageUrl === "string" &&
    candidate.pageUrl.length > 0 &&
    typeof candidate.pageTitle === "string" &&
    typeof candidate.tagName === "string" &&
    candidate.tagName.length > 0 &&
    typeof candidate.capturedAt === "number"
  );
}

function truncateMarkdownValue(value: string | undefined) {
  if (!value) {
    return "";
  }

  const normalized = value.trim();
  return normalized.length > MAX_MARKDOWN_FIELD_LENGTH
    ? `${normalized.slice(0, MAX_MARKDOWN_FIELD_LENGTH)}\n\n[truncated]`
    : normalized;
}

function appendOptionalLine(lines: string[], label: string, value: string | undefined) {
  const normalized = truncateMarkdownValue(value);
  if (normalized) {
    lines.push(`${label}: ${normalized}`);
  }
}

function formatAttributes(attributes: Record<string, string> | undefined) {
  if (!attributes || Object.keys(attributes).length === 0) {
    return "";
  }

  return Object.entries(attributes)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(" ");
}

function formatFont(style: WebElementStyleSummary | undefined) {
  if (!style?.fontSize && !style?.fontFamily) {
    return "";
  }
  return [style.fontSize, style.fontFamily].filter(Boolean).join(" ");
}

function buildWebElementContextMarkdown(payload: WebElementContextComposerAttachment) {
  const lines = [
    `## Element ${payload.ordinal}`,
    // The element token in the text is [@name](pixcode-element://id). This line can be used to access this element.
    ...(payload.inline ? [`Reference: pixcode-element://${payload.id}`] : []),
    `URL: ${payload.pageUrl}`,
    `Title: ${payload.pageTitle || "(untitled)"}`,
    `Tag: ${payload.tagName.toLowerCase()}`,
  ];

  appendOptionalLine(lines, "Role", payload.role);
  appendOptionalLine(lines, "Accessible name", payload.accessibleName);
  appendOptionalLine(lines, "Selector", payload.selector);
  appendOptionalLine(lines, "XPath", payload.xpath);
  appendOptionalLine(lines, "Attributes", formatAttributes(payload.attributes));
  appendOptionalLine(lines, "Color", payload.style?.color);
  appendOptionalLine(lines, "Background", payload.style?.backgroundColor);
  appendOptionalLine(lines, "Font", formatFont(payload.style));
  appendOptionalLine(lines, "Font weight", payload.style?.fontWeight);
  appendOptionalLine(lines, "Display", payload.style?.display);

  if (payload.rect) {
    lines.push(
      `Rect: x=${Math.round(payload.rect.x)}, y=${Math.round(payload.rect.y)}, width=${Math.round(payload.rect.width)}, height=${Math.round(payload.rect.height)}`,
    );
  }

  const text = truncateMarkdownValue(payload.text);
  if (text) {
    lines.push("", "Text:", "```", text, "```");
  }

  const nearbyText = truncateMarkdownValue(payload.nearbyText);
  if (nearbyText) {
    lines.push("", "Nearby context:", "```", nearbyText, "```");
  }

  const htmlExcerpt = truncateMarkdownValue(payload.htmlExcerpt);
  if (htmlExcerpt) {
    lines.push("", "HTML excerpt:", "```html", htmlExcerpt, "```");
  }

  return lines.join("\n");
}

export function buildPromptWithWebElementContexts(
  text: string,
  contexts: readonly WebElementContextComposerAttachment[],
) {
  const content = text.trimEnd();
  if (contexts.length === 0) {
    return content.trim();
  }

  const contextBlock = `${WEB_ELEMENT_CONTEXT_BLOCK_TITLE}\n\n${contexts
    .map((context) => buildWebElementContextMarkdown(context))
    .join("\n\n")}`;

  return `${content}${content ? "\n\n" : ""}${contextBlock}`.trim();
}

function readField(rawItem: string, label: string) {
  const match = new RegExp(`^${label}:\\s*(.*)$`, "m").exec(rawItem);
  return match?.[1]?.trim() ?? "";
}

function readFencedSection(rawItem: string, label: string) {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `${escapedLabel}:\\s*\\n\`\`\`(?:html)?\\n([\\s\\S]*?)\\n\`\`\``,
    "m",
  ).exec(rawItem);
  return match?.[1]?.trim() ?? "";
}

function parseFontSummary(font: string): Pick<WebElementStyleSummary, "fontFamily" | "fontSize"> {
  const match = /^([0-9.]+(?:px|rem|em|pt|%))\s+(.+)$/iu.exec(font);
  if (!match) {
    return {
      fontFamily: font,
    };
  }
  const fontSize = match[1];
  const fontFamily = match[2];
  if (!fontSize || !fontFamily) {
    return {
      fontFamily: font,
    };
  }

  return {
    fontSize,
    fontFamily,
  };
}

function readStyleSummary(rawItem: string): WebElementStyleSummary | undefined {
  const color = readField(rawItem, "Color");
  const backgroundColor = readField(rawItem, "Background");
  const font = readField(rawItem, "Font");
  const fontWeight = readField(rawItem, "Font weight");
  const display = readField(rawItem, "Display");
  const style: WebElementStyleSummary = {
    ...(color ? { color } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(font ? parseFontSummary(font) : {}),
    ...(fontWeight ? { fontWeight } : {}),
    ...(display ? { display } : {}),
  };

  return Object.keys(style).length > 0 ? style : undefined;
}

function parseElementItem(
  rawItem: string,
  index: number,
  workspacePath: string,
  workspaceIdentity?: string,
): WebElementContextComposerAttachment | null {
  const pageUrl = readField(rawItem, "URL");
  const pageTitle = readField(rawItem, "Title");
  const tagName = readField(rawItem, "Tag");

  if (!pageUrl || !tagName) {
    return null;
  }
  const ordinal = Number(/^## Element\s+(\d+)/u.exec(rawItem)?.[1] ?? index + 1);
  // The reference block of the design draft element token has a Reference line: the token is already in the text, and it is restored to an inline reference according to the original ID.
  const referenceId = /^pixcode-element:\/\/(\S+)$/u.exec(readField(rawItem, "Reference"))?.[1];

  return {
    id: referenceId ?? `parsed-web-element-${index + 1}-${tagName}`,
    ...(referenceId ? { inline: true } : {}),
    ordinal,
    workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
    pageUrl,
    pageTitle: pageTitle === "(untitled)" ? "" : pageTitle,
    tagName,
    role: readField(rawItem, "Role") || undefined,
    accessibleName: readField(rawItem, "Accessible name") || undefined,
    selector: readField(rawItem, "Selector") || undefined,
    xpath: readField(rawItem, "XPath") || undefined,
    text: readFencedSection(rawItem, "Text") || undefined,
    nearbyText: readFencedSection(rawItem, "Nearby context") || undefined,
    htmlExcerpt: readFencedSection(rawItem, "HTML excerpt") || undefined,
    style: readStyleSummary(rawItem),
    capturedAt: 0,
  };
}

export function parsePromptWebElementContexts(
  content: string,
  options: {
    workspacePath: string;
    workspaceIdentity?: string;
  },
): ParsedWebElementContextPrompt {
  const blockMatch = /(?:^|\n\n)# Web page elements:\s*\n\n([\s\S]*?)\s*$/.exec(content);
  if (!blockMatch || blockMatch.index < 0) {
    return {
      visibleContent: content,
      webElementContexts: [],
    };
  }

  const rawBlock = blockMatch[1];
  if (rawBlock === undefined) {
    return {
      visibleContent: content,
      webElementContexts: [],
    };
  }

  const rawItems = rawBlock
    .split(/\n(?=## Element(?:\s+\d+)?\n)/)
    .map((item) => item.trim())
    .filter(Boolean);
  const webElementContexts = rawItems
    .map((item, index) =>
      parseElementItem(item, index, options.workspacePath, options.workspaceIdentity),
    )
    .filter((item): item is WebElementContextComposerAttachment => item !== null);

  if (webElementContexts.length === 0) {
    return {
      visibleContent: content,
      webElementContexts: [],
    };
  }

  return {
    visibleContent: content.slice(0, blockMatch.index).trimEnd(),
    webElementContexts,
  };
}

/**
 * Returns whether the input box is closed (composer will preventDefault if it is closed).
 * updateOnly: Only update existing references with the same ID (such as the screenshot to be added later). If there is no entry in the input box, it will be ignored and will not be added as a new reference.
 */
export function dispatchWebElementContextAddToChat(
  payload: WebElementContextPayload,
  options: { updateOnly?: boolean } = {},
): boolean {
  return !window.dispatchEvent(
    new CustomEvent(WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT, {
      cancelable: true,
      detail: options.updateOnly
        ? { ...payload, [WEB_ELEMENT_CONTEXT_UPDATE_ONLY]: true }
        : payload,
    }),
  );
}

export function dispatchWebElementContextRemoveFromChat(payload: {
  id: string;
  workspacePath: string;
  workspaceIdentity?: string;
}) {
  window.dispatchEvent(
    new CustomEvent(WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT, {
      detail: payload,
    }),
  );
}

/**
 * Composer deletes the reference and broadcasts (differentiated by workspace). reason: user is the user who clicked delete (the browser deselects the corresponding option),
 * sent is sent with the message (the browser just forgets these references, keeps them selected, and clicks on the same element again to reference them again).
 */
export function dispatchWebElementContextsRemoved(payload: {
  ids: string[];
  reason: "user" | "sent";
  workspacePath: string;
  workspaceIdentity?: string;
}) {
  if (payload.ids.length === 0) return;
  window.dispatchEvent(new CustomEvent(WEB_ELEMENT_CONTEXTS_REMOVED_EVENT, { detail: payload }));
}

export function subscribeWebElementContextsRemoved(
  target: { workspacePath: string; workspaceIdentity?: string },
  onRemoved: (ids: string[], reason: "user" | "sent") => void,
): () => void {
  const key = getWebElementContextWorkspaceKey(target.workspacePath, target.workspaceIdentity);
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail as
      | { ids?: unknown; reason?: unknown; workspacePath?: unknown; workspaceIdentity?: unknown }
      | undefined;
    if (!detail || !Array.isArray(detail.ids) || typeof detail.workspacePath !== "string") return;
    const identity =
      typeof detail.workspaceIdentity === "string" ? detail.workspaceIdentity : undefined;
    if (getWebElementContextWorkspaceKey(detail.workspacePath, identity) !== key) return;
    onRemoved(
      detail.ids.filter((id): id is string => typeof id === "string"),
      detail.reason === "user" ? "user" : "sent",
    );
  };
  window.addEventListener(WEB_ELEMENT_CONTEXTS_REMOVED_EVENT, handle);
  return () => window.removeEventListener(WEB_ELEMENT_CONTEXTS_REMOVED_EVENT, handle);
}
