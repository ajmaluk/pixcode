import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_BROWSER_DESIGN_INSPECTOR,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  clickPluginControl,
  getPluginList,
  openPluginSettings,
  setPluginEnabledThroughUi,
  waitForPluginCard,
} from "#e2e/helpers/plugin-management-lifecycle";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

/** Design is off by default; design interaction use cases must be explicitly enabled like the user. */
export async function enableDesignPlugin(): Promise<void> {
  const pluginId = "design@pixcode-plugins-official";
  if ((await getPluginList()).plugins.some((plugin) => plugin.id === pluginId && plugin.enabled))
    return;
  await openPluginSettings();
  await waitForPluginCard(pluginId, 60_000);
  await clickPluginControl("plugin-store-card", { pluginId });
  await setPluginEnabledThroughUi(pluginId, true);
  await startDraftFromProject(DEFAULT_WORKSPACE);
  await prepareV4ConversationE2E({ skipProvider: true });
}

/**
 * Page operations common to the built-in browser design tool E2E (BU-E2E-021..023):
 * Address bar navigation, evaluation in the guest, real mouse clicks on guest elements (with Shift possible), click elements, and read element references and screenshot attachments in the input box.
 * The guest is located according to the URL prefix (webContents on the main side), and clicks sendInputEvent, which is the same path as the user clicks in the guest.
 */

export async function startFixtureServer(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<{ server: Server; origin: string }> {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo | null;
  if (!address) throw new Error("Design mode fixture server did not bind a port");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

export async function closeFixtureServer(server: Server | null): Promise<void> {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

/** Enter the URL in the address bar and press Enter, wait until the guest title changes to title (guest is positioned according to urlPrefix) */
export async function navigateBrowser(
  url: string,
  title: string,
  urlPrefix: string = url,
): Promise<void> {
  const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
  await addressInput.setValue(url);
  await addressInput.click();
  await browser.keys("Enter");
  await browser.waitUntil(async () => (await guestEval(urlPrefix, "document.title")) === title, {
    timeout: 30_000,
    timeoutMsg: `Built-in browser did not open ${url}`,
  });
}

/** Evaluate in the guest whose URL starts with urlPrefix (main side webContents.executeJavaScript); return null if not found */
export function guestEval(urlPrefix: string, expression: string): Promise<unknown> {
  return browser.electron.execute(
    async (electron, code, prefix) => {
      const guest = electron.webContents
        .getAllWebContents()
        .find(
          (contents) =>
            !contents.isDestroyed() &&
            contents.getType() === "webview" &&
            contents.getURL().startsWith(prefix),
        );
      return guest ? guest.executeJavaScript(code) : null;
    },
    expression,
    urlPrefix,
  ) as Promise<unknown>;
}

/**
 * Send real Cmd/Ctrl + Z to the guest (add Shift when redo): sendInputEvent on the main side, which is the same path as the user's keystrokes on the page.
 * The page receives the isTrusted button. When focusSelector is given, let the element in the page get focus first, otherwise let the focus return to the body first.
 */
export async function pressGuestUndo(
  urlPrefix: string,
  options: { redo?: boolean; focusSelector?: string } = {},
): Promise<void> {
  const pressed = await browser.electron.execute(
    async (electron, prefix, redo, focusSelector) => {
      const guest = electron.webContents
        .getAllWebContents()
        .find(
          (contents) =>
            !contents.isDestroyed() &&
            contents.getType() === "webview" &&
            contents.getURL().startsWith(prefix),
        );
      if (!guest) return false;
      guest.focus();
      const focused = (await guest.executeJavaScript(
        focusSelector
          ? `(() => { const el = document.querySelector(${JSON.stringify(focusSelector)}); el?.focus(); return document.activeElement === el; })()`
          : `(() => { document.activeElement?.blur?.(); return true; })()`,
      )) as boolean;
      if (!focused) return false;
      const modifiers: Array<"meta" | "control" | "shift"> = [
        process.platform === "darwin" ? "meta" : "control",
        ...(redo ? (["shift"] as const) : []),
      ];
      guest.sendInputEvent({ type: "keyDown", keyCode: "Z", modifiers });
      guest.sendInputEvent({ type: "keyUp", keyCode: "Z", modifiers });
      return true;
    },
    urlPrefix,
    options.redo === true,
    options.focusSelector ?? "",
  );
  if (!pressed) throw new Error(`Could not press undo in the ${urlPrefix} page`);
}

/** Send real mouse movement + click to the center of the element in guest; hold down Shift when shift is true */
export async function clickGuestElement(
  urlPrefix: string,
  selector: string,
  shift = false,
): Promise<void> {
  const clicked = await browser.electron.execute(
    async (electron, targetSelector, prefix, withShift) => {
      const guest = electron.webContents
        .getAllWebContents()
        .find(
          (contents) =>
            !contents.isDestroyed() &&
            contents.getType() === "webview" &&
            contents.getURL().startsWith(prefix),
        );
      if (!guest) return false;
      const point = (await guest.executeJavaScript(
        `(() => { const r = document.querySelector(${JSON.stringify(targetSelector)})?.getBoundingClientRect(); return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null; })()`,
      )) as { x: number; y: number } | null;
      if (!point) return false;
      const modifiers: Array<"shift"> = withShift ? ["shift"] : [];
      guest.sendInputEvent({ type: "mouseMove", x: point.x, y: point.y, modifiers });
      guest.sendInputEvent({
        type: "mouseDown",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
        modifiers,
      });
      guest.sendInputEvent({
        type: "mouseUp",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
        modifiers,
      });
      return true;
    },
    selector,
    urlPrefix,
    shift,
  );
  if (!clicked) throw new Error(`Test page has no ${selector}`);
}

/**
 * In main, replace the capturePage of this guest with "suspend until released": used to definitely create a window in which screenshots are in progress.
 * After returning, first use readHeldCaptureCalls to wait until the frame capture actually starts, then perform operations during the process, and finally releaseHeldCapture to release and restore the original method.
 */
export async function holdGuestCapture(urlPrefix: string): Promise<void> {
  const held = await browser.electron.execute((electron, prefix) => {
    const guest = electron.webContents
      .getAllWebContents()
      .find(
        (contents) =>
          !contents.isDestroyed() &&
          contents.getType() === "webview" &&
          contents.getURL().startsWith(prefix),
      );
    if (!guest) return false;
    const original = guest.capturePage.bind(guest);
    const state = { calls: 0, release: [] as Array<() => void>, guestId: guest.id };
    (globalThis as { __e2eHeldCapture?: typeof state }).__e2eHeldCapture = state;
    (guest as { capturePage: () => Promise<Electron.NativeImage> }).capturePage = () => {
      state.calls += 1;
      return new Promise((resolve, reject) => {
        state.release.push(() => {
          original().then(resolve, reject);
        });
      });
    };
    return true;
  }, urlPrefix);
  if (!held)
    throw new Error(`Could not find the guest for ${urlPrefix}; cannot suspend screenshots`);
}

export function readHeldCaptureCalls(): Promise<number> {
  return browser.electron.execute(
    () => (globalThis as { __e2eHeldCapture?: { calls: number } }).__e2eHeldCapture?.calls ?? -1,
  ) as Promise<number>;
}

/** Release all pending frame captures and remove capturePage on the avatar to restore the prototype */
export async function releaseHeldCapture(): Promise<void> {
  await browser.electron.execute((electron) => {
    const state = (
      globalThis as {
        __e2eHeldCapture?: { release: Array<() => void>; guestId: number };
      }
    ).__e2eHeldCapture;
    if (!state) return;
    for (const release of state.release.splice(0)) release();
    const guest = electron.webContents.fromId(state.guestId);
    if (guest) delete (guest as { capturePage?: unknown }).capturePage;
  });
}

/**
 * "Select Element" in the address bar = Display the design tool and start clicking: If you are not clicking, click the button first and wait for the page to enter the selection state.
 * Then make a real click on the guest element (add selection when shifting), and wait until the properties panel displays selectedCount selected elements.
 * Clicking on a normal web page does not automatically open the properties panel (11-11). When passing plainPage, just click on the wait panel, and the caller waits for the reference in the input box.
 */
export async function selectGuestElement(
  urlPrefix: string,
  selector: string,
  {
    shift = false,
    selectedCount = "1",
    plainPage = false,
  }: { shift?: boolean; selectedCount?: string; plainPage?: boolean } = {},
): Promise<void> {
  const picker = $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`);
  if ((await picker.getAttribute("aria-pressed")) !== "true") {
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
  }
  await browser.waitUntil(
    async () =>
      (await guestEval(urlPrefix, "document.documentElement.style.cursor")) === "crosshair",
    {
      timeout: 15_000,
      timeoutMsg: "The page did not enter selection mode after clicking Select element",
    },
  );
  await clickGuestElement(urlPrefix, selector, shift);
  if (plainPage) return;
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (id) =>
          document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-selected-count") ??
          null,
        TID_BROWSER_DESIGN_INSPECTOR,
      )) === selectedCount,
    {
      timeout: 10_000,
      timeoutMsg: `After selecting ${selector}, the properties panel does not show ${selectedCount} selected elements`,
    },
  );
}

/** The reading of data-count in the input box; null when the element does not exist (the chip container does not render when there are 0 contexts) */
export function readDataCount(testId: string): Promise<string | null> {
  return browser.execute(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-count") ?? null,
    testId,
  ) as Promise<string | null>;
}

export async function waitForDataCount(
  testId: string,
  count: string | null,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(async () => (await readDataCount(testId)) === count, {
    timeout: 20_000,
    timeoutMsg,
  });
}

/**
 * A screenshot attachment of the element named fileName in the input box (regardless of upload status). The screenshot of the element token is not included in the attachment line.
 * In the data-composer-element-screenshots of the root node of the input box, remember "File name: upload status"; if the upload fails, it will return to the attachment line for display.
 */
function readElementScreenshots(fileName: string): Promise<{ count: number; ready: number }> {
  return browser.execute((name) => {
    const entries = [...document.querySelectorAll("[data-composer-element-screenshots]")]
      .flatMap((node) => (node.getAttribute("data-composer-element-screenshots") ?? "").split(" "))
      .filter((entry) => entry.slice(0, entry.lastIndexOf(":")) === name);
    const visible = document.querySelectorAll(
      `[data-composer-file-attachments-row] img[alt="${name}"]`,
    ).length;
    return {
      count: entries.length + visible,
      ready: entries.filter((entry) => entry.endsWith(":ready")).length,
    };
  }, fileName) as Promise<{ count: number; ready: number }>;
}

export async function countAttachments(fileName: string): Promise<number> {
  return (await readElementScreenshots(fileName)).count;
}

export async function hasReadyAttachment(fileName: string): Promise<boolean> {
  return (await readElementScreenshots(fileName)).ready > 0;
}

export async function waitForReadyAttachment(fileName: string): Promise<void> {
  await browser.waitUntil(() => hasReadyAttachment(fileName), {
    timeout: 20_000,
    timeoutMsg: `Composer did not show the ${fileName} screenshot attachment`,
  });
}

export async function waitForTestIdText(testId: string, text: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "",
        testId,
      )) === text,
    { timeout: 15_000, timeoutMsg: `${testId} did not show ${text}` },
  );
}

/** The element clicked on the design draft page is the element token (mention category elements) in the text of the input box. */
export const ELEMENT_TOKEN_SELECTOR = '[data-mention-category="elements"]';

export function countElementTokens(): Promise<number> {
  return browser.execute(
    (selector) => document.querySelectorAll(selector).length,
    ELEMENT_TOKEN_SELECTOR,
  ) as Promise<number>;
}

export async function waitForElementTokens(count: number, timeoutMsg: string): Promise<void> {
  let last = -1;
  try {
    await browser.waitUntil(async () => (last = await countElementTokens()) === count, {
      timeout: 20_000,
    });
  } catch {
    const labels = await browser.execute(
      (selector) =>
        [...document.querySelectorAll(selector)].map((token) => token.textContent ?? ""),
      ELEMENT_TOKEN_SELECTOR,
    );
    throw new Error(`${timeoutMsg} (expected ${count}, got ${last}: ${labels.join(" / ")})`);
  }
}

/** Put the cursor after the last element token and press backspace to delete it (the same path as the user deleting token in the input box) */
export async function deleteLastElementToken(): Promise<void> {
  const placed = await browser.execute((selector) => {
    const token = [...document.querySelectorAll(selector)].at(-1);
    const editor = token?.closest<HTMLElement>("[contenteditable=true]");
    if (!token || !editor) return false;
    editor.focus();
    const range = document.createRange();
    range.setStartAfter(token);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return true;
  }, ELEMENT_TOKEN_SELECTOR);
  if (!placed) throw new Error("Composer has no element token");
  await browser.keys("Backspace");
}

/** Place the cursor after the last element token and then type: rewriting the input box as a whole will clear the token together. */
export async function typeAfterLastElementToken(text: string): Promise<void> {
  const placed = await browser.execute((selector) => {
    const token = [...document.querySelectorAll(selector)].at(-1);
    const editor = token?.closest<HTMLElement>("[contenteditable=true]");
    if (!token || !editor) return false;
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return true;
  }, ELEMENT_TOKEN_SELECTOR);
  if (!placed) throw new Error("Composer has no element token");
  await browser.keys(text.split(""));
}
