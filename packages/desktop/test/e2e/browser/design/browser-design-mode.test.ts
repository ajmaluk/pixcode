import { chmod, mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Key } from "webdriverio";
import {
  TID_BROWSER_DESIGN_INSPECTOR,
  TID_BROWSER_DESIGN_PANEL_BUTTON,
  TID_BROWSER_DESIGN_SLIDE_COUNTER,
  TID_BROWSER_DESIGN_SLIDE_NEXT,
  TID_BROWSER_DESIGN_SOURCE_STATUS,
  TID_BROWSER_DESIGN_TOOLBAR,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
  TID_BROWSER_REFRESH_BUTTON,
  TID_SIDE_PANE_FULL_VIEW_HOST,
  TID_WEB_ELEMENT_CONTEXT_CHIP,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  clickCloseButton,
  openFirstBrowserTab,
  readBrowserTabIds,
  waitForTabCount,
} from "#e2e/helpers/browser-side-pane";
import {
  enableDesignPlugin,
  clickGuestElement,
  ELEMENT_TOKEN_SELECTOR,
  closeFixtureServer,
  countElementTokens,
  deleteLastElementToken,
  guestEval,
  hasReadyAttachment,
  holdGuestCapture,
  navigateBrowser,
  pressGuestUndo,
  readHeldCaptureCalls,
  releaseHeldCapture,
  selectGuestElement,
  startFixtureServer,
  typeAfterLastElementToken,
  readDataCount,
  waitForElementTokens,
  waitForReadyAttachment,
  waitForTestIdText,
} from "#e2e/helpers/browser-design-mode";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { clickV4Send, prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// Built-in browser design tool (docs/browser-use/2026-11-03-browser-design-mode-spec.md):
// The design tool row does not appear on the ordinary page; the design draft page appears automatically. Click = the selected element is referenced into the input box as a web page element (Shift multi-select, normal click replacement),
// Values ​​changed in the property panel are directly written back to the local HTML source file without refreshing the page. Cmd/Ctrl + Z can be used to undo or add Shift to redo.
// Clicks on the page use sendInputEvent on the main side to send real mouse events, and the user clicks on the same path in the guest.

const MOD = process.platform === "darwin" ? Key.Command : Key.Control;
/** Native HTML loaded via pixcode-html:// preview protocol */
const LOCAL_GUEST_PREFIX = "pixcode-html://";

const PLAIN_HTML = `<!doctype html><html><head><title>E2E plain page</title></head>
<body><p id="plain">E2E_PLAIN</p></body></html>`;

const FIXTURE_HTML = `<!doctype html>
<html data-pixcode-design><head><title>E2E design mode</title>
<style>
  :root { --brand: #ff6b35; --title-size: 40px; --veil: rgba(34, 85, 238, 0.5); }
  body { margin: 0; font-family: sans-serif; }
  section.slide { height: 100vh; padding: 40px; box-sizing: border-box; }
  h1 { font-size: var(--title-size); }
  .cta { padding: 12px 20px; background: var(--brand); border-radius: 12px; color: #fff; border: 0; }
  #imp { font-size: 30px !important; }
</style></head>
<body>
  <section class="slide" id="s1"><h1 id="title">E2E_DESIGN_TITLE</h1><button class="cta" id="cta">E2E_DESIGN_CTA</button><p id="note" style="color: /* brand */ #111; /* note; a: b */ padding: 8px">E2E_NOTE</p><p id="todo" style="color: #222; /* todo">E2E_TODO</p><p id="imp" style="font-size: 18px !important">E2E_IMP</p><button id="bgimp" style="background: red !important">E2E_BGIMP</button></section>
  <section class="slide" id="s2"><h2>Second</h2></section>
  <section class="slide" id="s3"><h2>Third</h2></section>
</body></html>`;

let fixtureServer: Server | null = null;
let fixtureOrigin = "";
let fixtureUrl = "";
let localDir = "";
let localFile = "";

/** The selected number in the properties panel; when there is no selection, the panel is closed and cannot be read, and is counted as 0 */
async function readInspectorSelectedCount(): Promise<string> {
  return (await browser.execute(
    (id) =>
      document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-selected-count") ?? "0",
    TID_BROWSER_DESIGN_INSPECTOR,
  )) as string;
}

/** Run multiple use cases in the same app: close the browser tab on the current interface, and start the next one from the same tab, without leaving the old address bar or page hidden. */
async function closeBrowserTabs(): Promise<void> {
  for (const tabId of await readBrowserTabIds()) await clickCloseButton(tabId);
  await waitForTabCount(0);
}

async function openFreshBrowserTab(): Promise<void> {
  await closeBrowserTabs();
  await clearElementTokens();
  await openFirstBrowserTab();
}

/** The draft input box is retained across use cases: select all and delete the element references left by the previous one like the user (program rewriting does not remove the element context, and the old references will be replaced when new selections are made) */
async function clearElementTokens(): Promise<void> {
  for (let attempt = 0; attempt < 5 && (await countElementTokens()) > 0; attempt += 1) {
    await browser.execute((selector) => {
      document.querySelector(selector)?.closest<HTMLElement>("[contenteditable=true]")?.focus();
    }, ELEMENT_TOKEN_SELECTOR);
    await browser.keys([MOD, "a"]);
    await browser.keys("Backspace");
    await browser.pause(300);
  }
  await waitForElementTokens(0, "Clearing the composer must not leave element references");
}

describe("BU-E2E-021: Built-in browser design tool", () => {
  before(async () => {
    ({ server: fixtureServer, origin: fixtureOrigin } = await startFixtureServer(
      (request, response) => {
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.end(request.url?.startsWith("/plain") ? PLAIN_HTML : FIXTURE_HTML);
      },
    ));
    fixtureUrl = `${fixtureOrigin}/design`;
    localDir = await mkdtemp(join(tmpdir(), "pixcode-e2e-design-"));
    localFile = join(localDir, "design.html");
  });

  // After the initial launch, the interface will be in a new task, and its browser will be resident (hidden): turn it off here, and $() in subsequent use cases will not get its elements.
  afterEach(async () => {
    // First delete the reference in the input box that is still open, and then close the tab: after closing, the reference cannot be seen or deleted.
    await clearElementTokens().catch(() => undefined);
    await closeBrowserTabs().catch(() => undefined);
  });

  after(async () => {
    await closeFixtureServer(fixtureServer);
    fixtureServer = null;
    if (localDir) await rm(localDir, { recursive: true, force: true });
    await clearAppData();
  });

  it("The design tool appears along with the page; click on the element to enter the input box to create a reference (Shift multiple selection, normal click to replace), turn the page, and start with a reference and screenshot.", async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();

    // Ordinary page: No design draft signal, no design tool row.
    await navigate(`${fixtureOrigin}/plain`, "E2E plain page");
    await browser.pause(1_500);
    if (await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).isExisting()) {
      throw new Error("A regular page must not show the design toolbar");
    }

    // Native HTML does not have data-pixcode-design, only :root variable: Opening via pixcode-html:// preview is considered a native page, and the design tool will automatically appear (!3450 CR-01)
    const variablesFile = join(localDir, "variables.html");
    await writeFile(
      variablesFile,
      `<!doctype html><html><head><title>E2E local variables</title><style>:root { --brand: #ff6b35; }</style></head><body><p>E2E_VARIABLES</p></body></html>`,
      "utf-8",
    );
    await navigateBrowser(
      pathToFileURL(variablesFile).href,
      "E2E local variables",
      LOCAL_GUEST_PREFIX,
    );
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "A local page with :root variables should automatically show the design toolbar",
    });

    // Design draft page: The design tool row and page turning automatically appear.
    await navigate(fixtureUrl, "E2E design mode");
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "Design draft page did not automatically show the design toolbar",
    });
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, "1 / 3");

    // Click #cta: The properties panel opens, and an element reference + element-1.png appears in the input box.
    await selectGuestElement(fixtureOrigin, "#cta");
    await waitForElementTokens(1, "No element reference appeared in the composer after selection");
    // Selected elements do not squeeze the dialogue into a floating window: stay in half screen, and the panel opens on the right side of the canvas (11-11 user feedback)
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForDisplayed({
      timeout: 10_000,
      timeoutMsg: "Selecting an element in the design draft should open the adjustment panel",
    });
    await browser.pause(1_000);
    await waitForFullView(false, "Selecting an element must not enter the full view");
    await waitForReadyAttachment("element-1.png");
    // The http page is not a native file: the panel states that it cannot be written back directly
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_BROWSER_DESIGN_SOURCE_STATUS}"]`).getAttribute(
          "data-writable",
        )) === "false",
      { timeout: 10_000, timeoutMsg: "An http page must not write back to the source file" },
    );

    // Shift + dot #title: both elements are in
    await selectGuestElement(fixtureOrigin, "#title", { shift: true, selectedCount: "2" });
    await waitForElementTokens(2, "Shift-selection should put exactly 2 elements in the composer");
    await waitForReadyAttachment("element-2.png");

    // Ordinary point #cta: Replace selection, #title reference and screenshot withdrawal
    await selectGuestElement(fixtureOrigin, "#cta");
    await waitForElementTokens(1, "A regular click should leave exactly 1 element reference");
    await browser.waitUntil(
      async () =>
        !(await hasReadyAttachment("element-2.png")) && (await hasReadyAttachment("element-1.png")),
      {
        timeout: 10_000,
        timeoutMsg:
          "Screenshots do not match the replaced selection: only element-1.png should remain",
      },
    );

    // Page turning: next page → count 2 / 3, the page scrolls to the second slide.
    await clickTestIdByDom(TID_BROWSER_DESIGN_SLIDE_NEXT);
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, "2 / 3");
    await browser.waitUntil(
      async () =>
        Number(
          await guestEval(
            fixtureOrigin,
            "Math.round(document.getElementById('s2').getBoundingClientRect().top)",
          ),
        ) === 0,
      { timeout: 10_000, timeoutMsg: "Page did not scroll to the second slide after paging" },
    );

    // First draft: upstream request with element reference block and screenshot attachment placeholder (when the E2E model does not support images, the CLI only leaves placeholders)
    await typeAfterLastElementToken(" E2E_DESIGN_SEND make it bigger");
    await clickV4Send();
    await waitForUpstreamRequest(
      {
        includes: [
          "E2E_DESIGN_SEND",
          "# Web page elements:",
          "E2E_DESIGN_CTA",
          "](pixcode-element://",
          "[Attached image/png: element-1.png]",
        ],
      },
      "The draft's first upstream request has no element reference or element-1.png screenshot attachment",
      45_000,
    );
  });

  it("I changed the selection while taking the screenshot: the unselected elements are not added, only the last selected ones are referenced.", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();
    await navigate(fixtureUrl, "E2E design mode");
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({ timeout: 15_000 });
    await holdGuestCapture(fixtureOrigin);
    try {
      await selectGuestElement(fixtureOrigin, "#cta");
      await browser.waitUntil(async () => (await readHeldCaptureCalls()) >= 1, {
        timeout: 10_000,
        timeoutMsg: "No screenshot started after selection",
      });
      await selectGuestElement(fixtureOrigin, "#title");
    } finally {
      await releaseHeldCapture();
    }
    await waitForElementTokens(1, "After the screenshot returns, only #title should be referenced");
    await browser.pause(1_500);
    const tokens = await countElementTokens();
    if (tokens !== 1)
      throw new Error(
        `Elements deselected while a screenshot is pending must not enter the composer; got ${tokens}`,
      );
  });

  it("Values ​​changed in the property panel are directly written back to the native HTML without refreshing the page; Cmd/Ctrl + Z undo, Shift redo; page variables are written to :root; elements generated by the script are read-only", async function () {
    this.timeout(240_000);
    await writeFile(localFile, FIXTURE_HTML, "utf-8");
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();
    await navigateBrowser(pathToFileURL(localFile).href, "E2E design mode", LOCAL_GUEST_PREFIX);
    await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eMark = 1");

    await selectGuestElement(LOCAL_GUEST_PREFIX, "#title");
    await waitForWritable("true", "The heading in local HTML should be writable");
    await fillField("[data-design-field=fontSize]", "46");
    await waitForSource(
      (source) =>
        source ===
        FIXTURE_HTML.replace('<h1 id="title">', '<h1 id="title" style="font-size: 46px">'),
      "Changing the font size should only add a style to the heading in the source file",
    );
    await waitForGuest("getComputedStyle(document.getElementById('title')).fontSize", "46px");

    // Focus is still on the field (no uncommitted input): Cmd/Ctrl + Z Undo is writeback
    await browser.keys([MOD, "z"]);
    await waitForSource((source) => source === FIXTURE_HTML, "Undo should restore the source file");
    await waitForGuest("getComputedStyle(document.getElementById('title')).fontSize", "40px");
    await waitForFieldValue("[data-design-field=fontSize]", "40");
    await browser.keys([MOD, Key.Shift, "z"]);
    await waitForSource(
      (source) => source.includes('<h1 id="title" style="font-size: 46px">'),
      "Redo should make the source file 46px again",
    );

    // Real Cmd/Ctrl + Z on page (guest preload isTrusted key, !3450 CR-01): Undo/redo writeback when focus is on blank page
    const WRITTEN = FIXTURE_HTML.replace(
      '<h1 id="title">',
      '<h1 id="title" style="font-size: 46px">',
    );
    await pressGuestUndo(LOCAL_GUEST_PREFIX);
    await waitForSource(
      (source) => source === FIXTURE_HTML,
      "Pressing undo in the page should restore the source file",
    );
    await pressGuestUndo(LOCAL_GUEST_PREFIX, { redo: true });
    await waitForSource(
      (source) => source === WRITTEN,
      "Pressing redo in the page should write the change back again",
    );
    // Keystrokes faked by the page script (isTrusted is false) do not trigger writeback
    await guestEval(
      LOCAL_GUEST_PREFIX,
      `(() => { for (const target of [window, document, document.body]) target.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, ctrlKey: true, bubbles: true })); return true; })()`,
    );
    await browser.pause(1_500);
    if ((await readFile(localFile, "utf-8")) !== WRITTEN) {
      throw new Error("A forged undo key event from the page must not modify the source file");
    }
    // Focus on the page's own input box (including open Shadow DOM): Cmd/Ctrl + Z returns to the page to undo the input, but does not undo the write-back
    await guestEval(
      LOCAL_GUEST_PREFIX,
      `(() => { const input = document.createElement("input"); input.id = "e2e-page-input"; document.body.prepend(input); const host = document.createElement("div"); host.id = "e2e-shadow-host"; document.body.prepend(host); host.attachShadow({ mode: "open", delegatesFocus: true }).append(document.createElement("input")); return true; })()`,
    );
    await pressGuestUndo(LOCAL_GUEST_PREFIX, { focusSelector: "#e2e-page-input" });
    await pressGuestUndo(LOCAL_GUEST_PREFIX, { focusSelector: "#e2e-shadow-host" });
    await browser.pause(1_500);
    if ((await readFile(localFile, "utf-8")) !== WRITTEN) {
      throw new Error("Undo must not modify the source file while focus is in a page input");
    }
    // The two inserted nodes need to be deleted: press <html> to write back. The number of brothers at each level is the source code. If there are more nodes, the entire page element will be judged as unable to be written back.
    await guestEval(
      LOCAL_GUEST_PREFIX,
      `(() => { document.getElementById("e2e-page-input")?.remove(); document.getElementById("e2e-shadow-host")?.remove(); return true; })()`,
    );

    // Change rounded corners after multiple selection: both elements are written back
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#cta", { shift: true, selectedCount: "2" });
    await waitForWritable("true", "Both elements should be writable");
    await fillField("[data-design-field=borderRadius]", "4");
    await waitForSource(
      (source) =>
        source.includes('<h1 id="title" style="font-size: 46px; border-radius: 4px">') &&
        source.includes('<button class="cta" id="cta" style="border-radius: 4px">'),
      "Changing the border radius on a multi-selection should apply to both elements",
    );

    // Fill opacity: written as rgba()
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#cta");
    await fillField("[data-design-alpha=background]", "50");
    await waitForSource(
      (source) => source.includes("background-color: rgba(255, 107, 53, 0.5)"),
      "Changing the fill opacity should be written as rgba()",
    );

    // Page variable: Change the value declared in :root
    await fillField('[data-design-variable="--title-size"]', "52");
    await waitForSource(
      (source) => source.includes("--title-size: 52px;"),
      "Changing a page variable should update the :root declaration",
    );

    // Enter a new value in the field and press Esc: Abandon the input, the source file remains unchanged, and the field displays the original value (!3450 CR-03)
    const beforeEscape = await readFile(localFile, "utf-8");
    // In the full view, the floating input box may cover the lower edge of the panel. Focus on the DOM and do not click on coordinates.
    await browser.execute(() => {
      const field = document.querySelector<HTMLInputElement>(
        '[data-design-variable="--title-size"]',
      );
      field?.focus();
      field?.select();
    });
    await browser.keys("61".split(""));
    await browser.keys("Escape");
    await waitForFieldValue('[data-design-variable="--title-size"]', "52");
    await browser.pause(1_000);
    if ((await readFile(localFile, "utf-8")) !== beforeEscape) {
      throw new Error("Input abandoned with Esc must not be written to the source file");
    }

    // Use a custom color picker to change the color of a variable: the field value will be changed first in the preview, and still needs to be written back when closing the pop-up layer (!3450 CR-02)
    const brandSwatch = await $('[data-design-variable="--brand"]').parentElement().$("button");
    await brandSwatch.click();
    await browser.execute(() => {
      const picker = document.querySelector<HTMLInputElement>('input[type="color"]');
      if (!picker) throw new Error("Custom color picker did not appear");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        picker,
        "#2255ee",
      );
      picker.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser.keys("Escape");
    await waitForSource(
      (source) => source.includes("--brand: #2255EE;"),
      "After picking a custom color and closing the popover, the color should be written to :root",
    );

    // Transparent primary color: Change a color in the color picker and then select the original color (the color picker capitalizes hex), then close the pop-up layer, do not write back, and restore the preview to transparent (!3450 SG-01)
    await fillField('[data-design-alpha="--brand"]', "0");
    await waitForSource(
      (source) => source.includes("--brand: rgba(34, 85, 238, 0);"),
      "Setting opacity to 0 should be written as a transparent rgba()",
    );
    const beforeRepick = await readFile(localFile, "utf-8");
    await brandSwatch.click();
    await browser.execute(() => {
      const picker = document.querySelector<HTMLInputElement>('input[type="color"]');
      if (!picker) throw new Error("Custom color picker did not appear");
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      for (const color of ["#ff0000", "#2255ee"]) {
        setValue?.call(picker, color);
        picker.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await browser.keys("Escape");
    await waitForGuest(
      "getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()",
      "rgba(34, 85, 238, 0)",
    );
    await browser.pause(1_000);
    if ((await readFile(localFile, "utf-8")) !== beforeRepick) {
      throw new Error(
        "Selecting the original color and closing the popover must not write to the source file",
      );
    }

    // The color picker first picks up a certain color on the color board (including the straw to pick up the same color), and then clicks on this color block: still needs to write back (!3450 SG-01)
    await brandSwatch.click();
    const paletteHex = (await browser.execute(() => {
      const swatch = [...document.querySelectorAll<HTMLButtonElement>("button[aria-label]")].find(
        (button) =>
          /#[0-9A-F]{6}$/iu.test(button.getAttribute("aria-label") ?? "") &&
          !/2255ee/iu.test(button.getAttribute("aria-label") ?? ""),
      );
      const picker = document.querySelector<HTMLInputElement>('input[type="color"]');
      if (!swatch || !picker) throw new Error("Color swatch or custom color picker did not appear");
      const hex = (swatch.getAttribute("aria-label") ?? "").slice(-7);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        picker,
        hex.toLowerCase(),
      );
      picker.dispatchEvent(new Event("input", { bubbles: true }));
      swatch.setAttribute("data-e2e-palette", "1");
      return hex;
    })) as string;
    await $('[data-e2e-palette="1"]').click();
    await waitForSource(
      (source) => source.toLowerCase().includes(`--brand: ${paletteHex.toLowerCase()};`),
      "After picking the same color as the swatch, clicking the swatch should write it back",
    );

    // After the color picker previews to another color, then click on the color block of the current primary color: without writing back, the page preview will be restored to the original value (!3450 CR-01)
    const brandBefore = (await guestEval(
      LOCAL_GUEST_PREFIX,
      "getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()",
    )) as string;
    const beforeSwatchBack = await readFile(localFile, "utf-8");
    // The pop-up layer may still be open after clicking on the color block in the previous step: turn it off first, and then open it from the closed state.
    await browser.keys("Escape");
    await brandSwatch.click();
    await browser.execute((original) => {
      const picker = document.querySelector<HTMLInputElement>('input[type="color"]');
      const swatch = [...document.querySelectorAll<HTMLButtonElement>("button[aria-label]")].find(
        (button) =>
          (button.getAttribute("aria-label") ?? "").toLowerCase().endsWith(original.toLowerCase()),
      );
      if (!picker || !swatch) throw new Error("Color swatch or custom color picker did not appear");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        picker,
        "#ff0000",
      );
      picker.dispatchEvent(new Event("input", { bubbles: true }));
      swatch.setAttribute("data-e2e-palette-back", "1");
    }, paletteHex);
    await $('[data-e2e-palette-back="1"]').click();
    await waitForGuest(
      "getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()",
      brandBefore,
    );
    await browser.pause(1_000);
    if ((await readFile(localFile, "utf-8")) !== beforeSwatchBack) {
      throw new Error(
        "Clicking back to the original swatch after preview must not write to the source file",
      );
    }
    await browser.keys("Escape");

    // In the same pop-up layer, first click on the color block and write it back, then use the color picker to return to the color before clicking. Close the pop-up layer: write back the color of the color picker. The page is consistent with the source code (!3450 CR-01)
    await brandSwatch.click();
    const otherHex = (await browser.execute((original) => {
      const other = [...document.querySelectorAll<HTMLButtonElement>("button[aria-label]")].find(
        (button) => {
          const label = (button.getAttribute("aria-label") ?? "").toLowerCase();
          return /#[0-9a-f]{6}$/u.test(label) && !label.endsWith(original.toLowerCase());
        },
      );
      if (!other) throw new Error("The swatch palette has no other color");
      other.click();
      return (other.getAttribute("aria-label") ?? "").slice(-7);
    }, paletteHex)) as string;
    await browser.waitUntil(
      async () =>
        (await $('[data-design-variable="--brand"]').getValue()).toLowerCase() ===
        otherHex.slice(1).toLowerCase(),
      {
        timeout: 10_000,
        timeoutMsg: "After writing a swatch color back, the field should display that swatch color",
      },
    );
    await browser.execute((original) => {
      const picker = document.querySelector<HTMLInputElement>('input[type="color"]');
      if (!picker) throw new Error("Custom color picker did not appear");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        picker,
        original.toLowerCase(),
      );
      picker.dispatchEvent(new Event("input", { bubbles: true }));
    }, paletteHex);
    await browser.keys("Escape");
    await waitForSource(
      (source) => source.toLowerCase().includes(`--brand: ${paletteHex.toLowerCase()};`),
      "After writing a swatch color, returning to the original color with the picker and closing the popover should write the picker color",
    );
    await waitForGuest(
      "getComputedStyle(document.documentElement).getPropertyValue('--brand').trim().toLowerCase()",
      paletteHex.toLowerCase(),
    );

    // Translucent page variable: The panel displays the original opacity, only changes the color and writes back to still be translucent (!3450 CR-02)
    // There is an animation when closing the previous elastic layer. Wait until it is removed before opening the next one to avoid getting its color picker.
    await browser.waitUntil(
      async () =>
        (await browser.execute(() => document.querySelectorAll('input[type="color"]').length)) ===
        0,
      { timeout: 5_000, timeoutMsg: "The previous color popover did not close" },
    );
    await waitForFieldValue('[data-design-alpha="--veil"]', "50");
    // This grid is at the lower edge of the panel and will be covered by the floating input box in the full view: scroll to the middle and press DOM to open it.
    await browser.execute(() => {
      const trigger = document
        .querySelector('[data-design-variable="--veil"]')
        ?.parentElement?.querySelector<HTMLButtonElement>("button");
      trigger?.scrollIntoView({ block: "center" });
      trigger?.click();
    });
    await browser.execute(() => {
      const picker = document.querySelector<HTMLInputElement>(
        '[data-state="open"] input[type="color"]',
      );
      if (!picker) throw new Error("Custom color picker did not appear");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        picker,
        "#ff0000",
      );
      picker.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser.keys("Escape");
    await waitForSource(
      (source) => source.includes("--veil: rgba(255, 0, 0, 0.5);"),
      "Changing only the color of a semi-transparent variable should preserve 0.5 opacity when written back",
    );

    // There are CSS comments in the inline style (with semicolons and colons between declarations, and a paragraph in the value): change other attributes, and keep the comments and other declarations as they are (!3450 CR-03)
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#note");
    await waitForWritable("true", "An element with a commented style should be writable");
    await fillField("[data-design-field=fontSize]", "20");
    await waitForSource(
      (source) =>
        source.includes(
          '<p id="note" style="color: /* brand */ #111; /* note; a: b */ padding: 8px; font-size: 20px">',
        ),
      "Writing back an inline style with comments should preserve the comments and other declarations",
    );
    await waitForGuest("getComputedStyle(document.getElementById('note')).paddingTop", "8px");
    await waitForGuest(
      "getComputedStyle(document.getElementById('note')).color",
      "rgb(17, 17, 17)",
    );

    // The tail comment is not closed: add * / and then append. The appended statement cannot be swallowed into the comment (it must also take effect in the source code, !3450 SG-01)
    // The original inline declaration with !important: changed the value to retain !important, and the page still overwhelms the !important in the style sheet (!3450 CR-01)
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#imp");
    await waitForWritable("true", "An element with !important should be writable");
    await fillField("[data-design-field=fontSize]", "22");
    await waitForSource(
      (source) => source.includes('<p id="imp" style="font-size: 22px !important">'),
      "Changing a declaration with !important should preserve !important when written back",
    );
    await waitForGuest("getComputedStyle(document.getElementById('imp')).fontSize", "22px");

    // Change the filling when the abbreviation has !important (background: red !important): the new value also has !important and is written at the end. The source code rendering is consistent with the preview (!3450 SG-01)
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#bgimp");
    await waitForWritable(
      "true",
      "An element with a shorthand !important declaration should be writable",
    );
    await fillField("[data-design-field=background]", "0000FF");
    await waitForSource(
      (source) =>
        source.includes(
          '<button id="bgimp" style="background: red !important; background-color: #0000FF !important">',
        ),
      "Changing the fill of a shorthand with !important should append the new value with !important",
    );
    await waitForGuest(
      "getComputedStyle(document.getElementById('bgimp')).backgroundColor",
      "rgb(0, 0, 255)",
    );

    const beforeTodo = await readFile(localFile, "utf-8");
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#todo");
    await waitForWritable("true", "An element with an unclosed style comment should be writable");
    await fillField("[data-design-field=fontSize]", "21");
    await waitForSource(
      (source) => source.includes('<p id="todo" style="color: #222; /* todo */ font-size: 21px">'),
      "An unclosed comment should be closed and the appended font size written outside the comment",
    );
    await waitForGuest("getComputedStyle(document.getElementById('todo')).fontSize", "21px");
    await waitForGuest(
      "getComputedStyle(document.getElementById('todo')).color",
      "rgb(34, 34, 34)",
    );

    // Changes written by yourself do not trigger automatic refresh
    await browser.pause(1_500);
    if ((await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eMark")) !== 1) {
      throw new Error("The page must not auto-refresh after writing to the source file");
    }
    // Externally change the file back to an earlier self-written version: it is no longer the write to be confirmed in this tab, refresh as usual, and the page will follow the source code (!3450 CR-01)
    await writeFile(localFile, beforeTodo, "utf-8");
    await browser.waitUntil(
      async () => (await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eMark")) !== 1,
      {
        timeout: 15_000,
        timeoutMsg:
          "The page should auto-refresh after an external revert to an earlier self-written version",
      },
    );
    await waitForGuest("getComputedStyle(document.getElementById('todo')).fontSize", "16px");

    // Content of the same size is written externally, and mtime is changed back to the original value: just looking at mtime + size will be regarded as unchanged; the main HTML has a content hash and is refreshed as usual (!3450 CR-02)
    // First set the mtime to a whole second (this time the touch itself will refresh once), wait until the page is reloaded, then make the same size change and change the mtime back to the same whole second.
    const fixedSeconds = Math.floor(Date.now() / 1000) - 60;
    await utimes(localFile, fixedSeconds, fixedSeconds);
    await browser.pause(2_000);
    await waitForGuest("document.getElementById('todo').textContent", "E2E_TODO");
    await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eMark = 2");
    const beforeSameSize = await readFile(localFile, "utf-8");
    await writeFile(localFile, beforeSameSize.replace("E2E_TODO", "E2E_TODX"), "utf-8");
    await utimes(localFile, fixedSeconds, fixedSeconds);
    if ((await stat(localFile)).mtimeMs !== fixedSeconds * 1000) {
      throw new Error(
        "Could not restore the original mtime; the same-size change case cannot be verified",
      );
    }
    await browser.waitUntil(
      async () => (await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eMark")) !== 2,
      {
        timeout: 15_000,
        timeoutMsg:
          "The page should auto-refresh after an external same-size change with an unchanged mtime",
      },
    );
    await waitForGuest("document.getElementById('todo').textContent", "E2E_TODX");

    // Elements inserted by the script: they do not match in the source code, and the panel is read-only; after insertion, the brothers behind it also do not match (they cannot be written to other elements by serial number)
    await guestEval(
      LOCAL_GUEST_PREFIX,
      "(() => { const d = document.createElement('div'); d.id = 'generated'; d.textContent = 'E2E_GENERATED'; document.getElementById('s1').prepend(d); return true; })()",
    );
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#generated");
    await waitForWritable("false", "Script-generated elements must not be writable");
    if (!(await $("[data-design-field=fontSize]").getAttribute("disabled"))) {
      throw new Error("Numeric fields for non-writable elements should be read-only");
    }
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#title");
    await waitForWritable(
      "false",
      "Writes by index must not happen after siblings are modified by script",
    );
  });

  it("Boundaries for writeback: Non-UTF-8 files are read-only and the bytes remain unchanged; text with inline sub-elements cannot be changed by double-clicking; when writeback fails, the page is restored to the source code", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();

    // GBK file (!3450 CR-01): Decoding strictly according to UTF-8 failed, the panel is read-only, and the file does not move a byte
    const gbkFile = join(localDir, "gbk.html");
    const gbkBytes = Buffer.concat([
      Buffer.from(
        '<!doctype html><html data-pixcode-design><head><meta charset="gbk"><title>E2E gbk</title></head><body><h1 id="gbk">',
      ),
      Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), // GBK encoding of "Chinese"
      Buffer.from("</h1></body></html>"),
    ]);
    await writeFile(gbkFile, gbkBytes);
    await navigateBrowser(pathToFileURL(gbkFile).href, "E2E gbk", LOCAL_GUEST_PREFIX);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#gbk");
    await waitForWritable("false", "Non-UTF-8 files must not be writable");
    if (!(await $("[data-design-field=fontSize]").getAttribute("disabled"))) {
      throw new Error("Numeric fields for a non-UTF-8 file should be read-only");
    }
    if (!(await readFile(gbkFile)).equals(gbkBytes))
      throw new Error("A non-UTF-8 file must not be modified");

    // Paragraphs with <strong> (!3450 SG-01): The style can be written back, but the text box does not appear in the panel; paragraphs containing only text can be changed in the panel and written back
    const richFile = join(localDir, "rich.html");
    await writeFile(
      richFile,
      '<!doctype html><html data-pixcode-design><head><title>E2E rich</title></head><body><p id="rich">E2E <strong>RICH</strong></p><p id="plaintext">E2E_PLAIN_TEXT</p></body></html>',
      "utf-8",
    );
    await navigateBrowser(pathToFileURL(richFile).href, "E2E rich", LOCAL_GUEST_PREFIX);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#rich");
    await waitForWritable(
      "true",
      "A paragraph style with inline child elements should still be writable",
    );
    await browser.pause(500);
    if (await $("[data-design-field=text]").isExisting()) {
      throw new Error(
        "The panel must not show a text field for elements that are not text-only in the source",
      );
    }
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#plaintext");
    await waitForWritable("true", "A text-only paragraph should be writable");
    await fillField("[data-design-field=text]", "E2E_PANEL_TEXT");
    await browser.waitUntil(
      async () =>
        (await readFile(richFile, "utf-8")).includes('<p id="plaintext">E2E_PANEL_TEXT</p>'),
      { timeout: 10_000, timeoutMsg: "Editing text in the panel should write back to the source" },
    );

    // Page forgery design runtime message (!3450 CR-01): There are no events on the page that can cause writeback, and the file remains unchanged.
    const beforeForge = await readFile(richFile, "utf-8");
    await guestEval(
      LOCAL_GUEST_PREFIX,
      `(() => { for (const events of [[{ type: "edit-commit", property: "text", value: "E2E_FORGED" }], [{ type: "history", redo: false }]]) window.postMessage({ __pixcodeDesign: 1, events }, "*"); return true; })()`,
    );
    await browser.pause(2_000);
    if ((await readFile(richFile, "utf-8")) !== beforeForge) {
      throw new Error("Forged messages from the page must not modify the source file");
    }

    // Writeback failed (file read-only, write error, !3450 SG-02): The preview on the page is withdrawn to the source code, and the file remains unchanged.
    await writeFile(localFile, FIXTURE_HTML, "utf-8");
    await navigateBrowser(pathToFileURL(localFile).href, "E2E design mode", LOCAL_GUEST_PREFIX);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#title");
    await waitForWritable("true", "The heading should be writable");
    await chmod(localFile, 0o444);
    try {
      await fillField("[data-design-field=fontSize]", "30");
      await waitForGuest("document.getElementById('title').getAttribute('style') ?? ''", "");
      await waitForGuest("getComputedStyle(document.getElementById('title')).fontSize", "40px");
      if ((await readFile(localFile, "utf-8")) !== FIXTURE_HTML) {
        throw new Error("The source file must not change when the write fails");
      }
    } finally {
      await chmod(localFile, 0o644);
    }
  });

  it("After writing it, I changed the CSS together and refreshed it as usual; the changed words of elements with text-transform are written back according to the source code case.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();

    // !3450 CR-01: First use the panel to write back the main HTML once, and then change the CSS referenced by the page and another file in the same directory at the same time (merged into a change event)
    const styledFile = join(localDir, "styled.html");
    const cssFile = join(localDir, "styled.css");
    await writeFile(cssFile, "#box { color: rgb(0, 0, 255); }", "utf-8");
    await writeFile(
      styledFile,
      '<!doctype html><html data-pixcode-design><head><title>E2E styled</title><link rel="stylesheet" href="styled.css"></head><body><h1 id="box">E2E_BOX</h1><button id="cta" style="text-transform: uppercase">Submit order</button></body></html>',
      "utf-8",
    );
    await navigateBrowser(pathToFileURL(styledFile).href, "E2E styled", LOCAL_GUEST_PREFIX);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#box");
    await waitForWritable("true", "The heading should be writable");
    await fillField("[data-design-field=fontSize]", "30");
    await waitForGuest("getComputedStyle(document.getElementById('box')).fontSize", "30px");
    await browser.pause(1_000);
    await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eStyledMark = 1");
    await Promise.all([
      writeFile(cssFile, "#box { color: rgb(255, 0, 0); }", "utf-8"),
      writeFile(join(localDir, "styled-other.txt"), "E2E_OTHER", "utf-8"),
    ]);
    await waitForGuest("getComputedStyle(document.getElementById('box')).color", "rgb(255, 0, 0)");
    if ((await guestEval(LOCAL_GUEST_PREFIX, "window.__e2eStyledMark")) === 1) {
      throw new Error(
        "The page should auto-refresh after an external CSS change following a self-write",
      );
    }

    // !3450 SG-01: Button with text-transform: uppercase, change the word in the panel, and write the source code back in the original case
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#cta");
    await waitForWritable("true", "The button should be writable");
    await fillField("[data-design-field=text]", "Submit orders");
    await browser.waitUntil(
      async () => (await readFile(styledFile, "utf-8")).includes(">Submit orders</button>"),
      {
        timeout: 10_000,
        timeoutMsg: "Panel text edits should preserve the typed casing (not SUBMIT ORDERS)",
      },
    );
  });

  it("When the input box does not accept element references, it will only prompt once for each round of selection: it will no longer pop up after writing and re-reading, and it will prompt again after exiting the selection and selecting again.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();
    const noticeFile = join(localDir, "notice.html");
    await writeFile(
      noticeFile,
      '<!doctype html><html data-pixcode-design><head><title>E2E notice</title></head><body><h1 id="a" style="font-size: 30px">E2E_A</h1><h2 id="b">E2E_B</h2></body></html>',
      "utf-8",
    );
    await navigateBrowser(pathToFileURL(noticeFile).href, "E2E notice", LOCAL_GUEST_PREFIX);
    // !3548 The fifth round CR-01: "Add reference" will always be pressed in the input box and will not be processed; at the same time, count how many times the prompt has been played
    await browser.execute(() => {
      const w = window as unknown as {
        __e2eNotices: number;
        __e2eDispatch: typeof window.dispatchEvent;
      };
      w.__e2eNotices = 0;
      w.__e2eDispatch = window.dispatchEvent.bind(window);
      // The "Add Reference" event is not dispatched and returns if no one accepts it (returns true when dispatchEvent is not preventDefault)
      window.dispatchEvent = (event: Event) =>
        event.type === "pixcode:web-element-context-add-to-chat" ? true : w.__e2eDispatch(event);
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            const text = node.textContent ?? "";
            // zh-CN locale copy: the notice matcher accepts the localized zh-CN text.
            if (/当前没有可接收的输入框|No composer can receive/.test(text)) w.__e2eNotices += 1;
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const readNotices = async () =>
      (await browser.execute(
        () => (window as unknown as { __e2eNotices: number }).__e2eNotices,
      )) as number;

    await selectGuestElement(LOCAL_GUEST_PREFIX, "#a");
    await browser.waitUntil(async () => (await readNotices()) >= 1, {
      timeout: 10_000,
      timeoutMsg: "A notice should appear once when the composer rejects references",
    });
    await waitForWritable("true", "The heading should be writable");
    await fillField("[data-design-field=fontSize]", "31");
    await waitForGuest("getComputedStyle(document.getElementById('a')).fontSize", "31px");
    await fillField("[data-design-field=fontSize]", "32");
    await waitForGuest("getComputedStyle(document.getElementById('a')).fontSize", "32px");
    await browser.pause(1_500);
    if ((await readNotices()) !== 1) {
      throw new Error(
        `No further notice should appear after writing back in the same selection; got ${await readNotices()}`,
      );
    }

    // Exit and click to select again: new round, prompt again
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#b");
    await browser.waitUntil(async () => (await readNotices()) === 2, {
      timeout: 10_000,
      timeoutMsg: "Selecting again after exiting selection mode should show the notice once more",
    });

    // Only reject part of it (#b): When #a enters the input box and #b is rejected, it prompts once, and then writes it back and re-reads the selection and it still does not pop up (a one-time prompt guard).
    // Note: Click on the interface to add only one element for each reconciliation. The "accepted and rejected" branch of the same reconciliation cannot be reached, and the accepted && !rejected branch cannot be detected here.
    await browser.execute(() => {
      const w = window as unknown as { __e2eDispatch: typeof window.dispatchEvent };
      window.dispatchEvent = (event: Event) =>
        event.type === "pixcode:web-element-context-add-to-chat" &&
        JSON.stringify((event as CustomEvent).detail ?? {}).includes("E2E_B")
          ? true
          : w.__e2eDispatch(event);
    });
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#a");
    await selectGuestElement(LOCAL_GUEST_PREFIX, "#b", { shift: true, selectedCount: "2" });
    await browser.waitUntil(async () => (await readNotices()) === 3, {
      timeout: 10_000,
      timeoutMsg: "A notice should appear once when some references are rejected",
    });
    await fillField("[data-design-field=fontSize]", "33");
    await waitForGuest("getComputedStyle(document.getElementById('b')).fontSize", "33px");
    await fillField("[data-design-field=fontSize]", "34");
    await waitForGuest("getComputedStyle(document.getElementById('b')).fontSize", "34px");
    await browser.pause(1_500);
    if ((await readNotices()) !== 3) {
      throw new Error(
        `No further notice should appear after writing back a partially accepted selection; got ${await readNotices()}`,
      );
    }
    await browser.execute(() => {
      const w = window as unknown as { __e2eDispatch: typeof window.dispatchEvent };
      window.dispatchEvent = w.__e2eDispatch;
    });
  });

  it('Click "Select Element" again to exit clicking: clicks on the page are no longer blocked, and references remain in the input box; the same set of clicks is used for ordinary web pages, and the adjustment panel is read-only', async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    await openFreshBrowserTab();
    await navigate(fixtureUrl, "E2E design mode");
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({ timeout: 15_000 });
    // Delete the element token in the text of the input box: Uncheck simultaneously on the page
    await selectGuestElement(fixtureOrigin, "#title");
    await waitForElementTokens(1, "No element reference after selection");
    await deleteLastElementToken();
    await browser.waitUntil(async () => (await readInspectorSelectedCount()) === "0", {
      timeout: 5_000,
      timeoutMsg: "Removing the reference from the composer should deselect it on the page",
    });
    await selectGuestElement(fixtureOrigin, "#cta");
    await waitForElementTokens(1, "No element reference after selection");
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await browser.waitUntil(
      async () => (await guestEval(fixtureOrigin, "document.documentElement.style.cursor")) === "",
      {
        timeout: 5_000,
        timeoutMsg: "The page stayed in selection mode after clicking Select element again",
      },
    );
    await browser.waitUntil(async () => (await readInspectorSelectedCount()) === "0", {
      timeout: 5_000,
      timeoutMsg: "Exiting selection mode should deselect the element",
    });
    await waitForElementTokens(
      1,
      "The composer reference should remain after exiting selection mode",
    );
    await guestEval(
      fixtureOrigin,
      "window.__e2eClicks = 0; document.getElementById('cta').addEventListener('click', (e) => { if (!e.defaultPrevented) window.__e2eClicks += 1; }); true",
    );
    await clickGuestElement(fixtureOrigin, "#cta");
    await browser.waitUntil(
      async () => (await guestEval(fixtureOrigin, "window.__e2eClicks")) === 1,
      {
        timeout: 5_000,
        timeoutMsg: "Clicks on the page button were blocked after exiting selection mode",
      },
    );

    // Ordinary web page: No design tool bar appears; "Select Elements" and the design draft are the same set of clicks (11-06 unified):
    // The text of the element enters the input box and becomes token, and the original element label does not appear. The adjustment panel is read-only and the description is handed over to the Agent.
    await navigate(`${fixtureOrigin}/plain`, "E2E plain page");
    await browser.pause(1_000);
    const tokensBefore = await countElementTokens();
    await selectGuestElement(fixtureOrigin, "#plain", { plainPage: true });
    await waitForElementTokens(
      tokensBefore + 1,
      "Selecting on a regular web page should add the element to the composer as a token",
    );
    if ((await readDataCount(TID_WEB_ELEMENT_CONTEXT_CHIP)) !== null) {
      throw new Error(
        "The original element label must not reappear after selecting on a regular web page",
      );
    }
    if (await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).isExisting()) {
      throw new Error("A regular web page must not show the design toolbar");
    }
    // Clicking on an ordinary web page is only to join the chat: it does not enter the full view, and the adjustment panel does not pop up to block the page (11-11 user feedback)
    await browser.pause(1_000);
    await waitForFullView(false, "Selecting on a regular web page must not enter the full view");
    if (await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).isExisting()) {
      throw new Error("Selecting on a regular web page must not open the adjustment panel");
    }

    // Page change while clicking is enabled: Exit clicking, retract the panel, and new pages will no longer intercept clicks (!3548 CR-01)
    await navigate(fixtureUrl, "E2E design mode");
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForExist({
      reverse: true,
      timeout: 10_000,
      timeoutMsg: "The adjustment panel should collapse after changing pages",
    });
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`).getAttribute(
          "aria-pressed",
        )) === "false",
      { timeout: 5_000, timeoutMsg: "Changing pages should exit selection mode" },
    );

    // After selecting design draft A, switch to design draft B with the same structure and then refresh: You cannot push the selection of A back to B by pressing the selector (!3548 Second Round CR-01)
    await selectGuestElement(fixtureOrigin, "#cta");
    await navigate(`${fixtureOrigin}/design-b`, "E2E design mode");
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForExist({
      reverse: true,
      timeout: 10_000,
      timeoutMsg: "The adjustment panel should collapse after switching to design draft B",
    });
    await clickTestIdByDom(TID_BROWSER_REFRESH_BUTTON);
    await browser.pause(2_000);
    // Re-enter the selection and manually open the adjustment panel to see the selections remembered by the host: it can only be 0
    await clickTestIdByDom(TID_BROWSER_ELEMENT_PICKER_BUTTON);
    await clickTestIdByDom(TID_BROWSER_DESIGN_PANEL_BUTTON);
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForExist({
      timeout: 10_000,
      timeoutMsg: "The adjustment panel did not open after clicking it in the toolbar",
    });
    if ((await readInspectorSelectedCount()) !== "0") {
      throw new Error("The host still holds design draft A's selection after refreshing draft B");
    }

    // Single-page application routing (pushState) does not need to be re-injected: you must also exit the click and close the panel (!3548 third round)
    await selectGuestElement(fixtureOrigin, "#cta");
    await guestEval(fixtureOrigin, "history.pushState({}, '', '/design-c'); true");
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForExist({
      reverse: true,
      timeout: 10_000,
      timeoutMsg: "The adjustment panel should collapse after a single-page route change",
    });
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`).getAttribute(
          "aria-pressed",
        )) === "false",
      { timeout: 5_000, timeoutMsg: "A single-page route change should exit selection mode" },
    );

    // Forward/back (popstate) also exits: back /design-b
    await selectGuestElement(fixtureOrigin, "#cta");
    await guestEval(fixtureOrigin, "history.back(); true");
    await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).waitForExist({
      reverse: true,
      timeout: 10_000,
      timeoutMsg: "The adjustment panel should collapse after going back",
    });
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_BROWSER_ELEMENT_PICKER_BUTTON}"]`).getAttribute(
          "aria-pressed",
        )) === "false",
      { timeout: 5_000, timeoutMsg: "Going back should exit selection mode" },
    );
  });
});

const navigate = (url: string, title: string) => navigateBrowser(url, title, fixtureOrigin);

async function waitForWritable(expected: "true" | "false", timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      (await $(`[data-testid="${TID_BROWSER_DESIGN_SOURCE_STATUS}"]`).getAttribute(
        "data-writable",
      )) === expected,
    { timeout: 10_000, timeoutMsg },
  );
}

/** Enter the value in the panel field and press Enter to submit (the focus remains on the field) */
async function fillField(selector: string, value: string): Promise<void> {
  const field = await $(selector);
  await field.waitForEnabled({ timeout: 10_000, timeoutMsg: `${selector} is not editable` });
  // When the color-picking pop-up layer that has just been closed with Esc is retracted, the focus will be returned to its trigger button: wait until the pop-up layer is actually removed before focusing, so as not to take away the focus halfway.
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        () => document.querySelector("[data-radix-popper-content-wrapper]") === null,
      )) as boolean,
    { timeout: 5_000, timeoutMsg: "The color popover did not collapse" },
  );
  // In the full view, the floating input box may cover the lower edge of the panel. Press DOM to focus and select all, without clicking on coordinates.
  // The focus may have just been taken away by the page (webview) or the collapsed pop-up layer: pause after focusing, and then type again while the focus is still on this field.
  await browser.waitUntil(
    async () => {
      await browser.execute((target) => {
        const input = document.querySelector<HTMLInputElement>(target);
        input?.scrollIntoView({ block: "center" });
        input?.focus();
        input?.select();
      }, selector);
      await browser.pause(150);
      return (await browser.execute(
        (target) => document.activeElement === document.querySelector(target),
        selector,
      )) as boolean;
    },
    { timeout: 5_000, timeoutMsg: `${selector} cannot receive focus` },
  );
  await browser.keys(value.split(""));
  await browser.keys("Enter");
}

async function waitForFullView(expected: boolean, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const mode = await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HOST}"]`).getAttribute(
        "data-side-pane-full-view-host",
      );
      return (mode !== null && mode !== "normal") === expected;
    },
    { timeout: 10_000, timeoutMsg },
  );
}

async function waitForFieldValue(selector: string, value: string): Promise<void> {
  await browser.waitUntil(async () => (await $(selector).getValue()) === value, {
    timeout: 10_000,
    timeoutMsg: `${selector} should display ${value}`,
  });
}

async function waitForSource(
  predicate: (source: string) => boolean,
  timeoutMsg: string,
): Promise<void> {
  let last = "";
  try {
    await browser.waitUntil(
      async () => {
        last = await readFile(localFile, "utf-8");
        return predicate(last);
      },
      { timeout: 10_000 },
    );
  } catch {
    throw new Error(`${timeoutMsg}; current source file:\n${last}`);
  }
}

async function waitForGuest(expression: string, expected: string): Promise<void> {
  await browser.waitUntil(
    async () => (await guestEval(LOCAL_GUEST_PREFIX, expression)) === expected,
    { timeout: 10_000, timeoutMsg: `On the page, ${expression} should be ${expected}` },
  );
}
