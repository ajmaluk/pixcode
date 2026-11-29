import { EMBEDDED_BROWSER_DESIGN_BRIDGE, EmbeddedBrowserWebviewChannels } from "@pixcode/shared";

// Design Runtime Page → Hosted Forward (docs/browser-use/2026-11-03-browser-design-mode-spec.md Section 2).
// When running, it is in the main world of the page `window.postMessage({ __pixcodeDesign: 1, events })`; here it is collected in the isolated world of preload.
// Only recognize messages sent to itself by its own window, with namespace and size within the upper limit, and then sendToHost to the host.
// Page scripts can still forge this kind of message: the host-side parsing will also verify and truncate field by field, and the result will only become a context that is visible and deleteable to the user.

type SendToHost = (channel: string, payload: unknown) => void;

const utf8 = new TextEncoder();

/** Returns the events array when legal, otherwise null (the source is not your own window, has no namespace, has an incorrect structure or is too large). */
export function readEmbeddedBrowserDesignMessage(
  event: Pick<MessageEvent, "data" | "source">,
  targetWindow: Window,
): unknown[] | null {
  if (event.source !== targetWindow) return null;
  const data: unknown = event.data;
  if (typeof data !== "object" || data === null) return null;
  const envelope = data as Record<string, unknown>;
  if (envelope[EMBEDDED_BROWSER_DESIGN_BRIDGE.messageKey] !== 1) return null;
  if (!Array.isArray(envelope.events) || envelope.events.length === 0) return null;
  let bytes: number;
  try {
    // The upper limit is based on UTF-8 bytes (multi-byte characters such as Chinese are calculated based on actual volume)
    bytes = utf8.encode(JSON.stringify(envelope.events)).byteLength;
  } catch {
    return null;
  }
  return bytes <= EMBEDDED_BROWSER_DESIGN_BRIDGE.maxMessageBytes ? envelope.events : null;
}

/**
 * Is the actual target of the button currently an editable element? composedPath goes through Shadow DOM to get the innermost input box;
 * Buttons in the same-origin iframe will not appear to the top-level document, and they will not be received in the first place.
 */
function isEditableKeyTarget(event: KeyboardEvent): boolean {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    if (node instanceof HTMLElement && node.isContentEditable) return true;
    if (node.tagName === "INPUT" || node.tagName === "TEXTAREA" || node.tagName === "SELECT") {
      return true;
    }
  }
  return false;
}

/**
 * Cmd/Ctrl + Z (Shift for redo) on the page. Only recognize the real keys dispatched by the browser (isTrusted, page dispatchEvent cannot be created),
 * In the capture phase, the key target is determined before the page's own processor; when the focus is in the page input box, the page returns to the page to cancel the input without notifying the host.
 */
export function readEmbeddedBrowserDesignUndoKey(event: KeyboardEvent): { redo: boolean } | null {
  if (!event.isTrusted || event.repeat || event.altKey) return null;
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return null;
  return isEditableKeyTarget(event) ? null : { redo: event.shiftKey };
}

export function installEmbeddedBrowserDesignBridge(
  targetWindow: Window,
  sendToHost: SendToHost,
): () => void {
  const handleMessage = (event: MessageEvent): void => {
    const events = readEmbeddedBrowserDesignMessage(event, targetWindow);
    if (events) sendToHost(EmbeddedBrowserWebviewChannels.DesignEvents, events);
  };
  const handleKeyDown = (event: KeyboardEvent): void => {
    const undo = readEmbeddedBrowserDesignUndoKey(event);
    if (undo) sendToHost(EmbeddedBrowserWebviewChannels.DesignUndoShortcut, undo);
  };
  targetWindow.addEventListener("message", handleMessage);
  targetWindow.addEventListener("keydown", handleKeyDown, true);
  return () => {
    targetWindow.removeEventListener("message", handleMessage);
    targetWindow.removeEventListener("keydown", handleKeyDown, true);
  };
}
