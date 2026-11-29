import type { Server } from "node:http";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_BROWSER_DESIGN_SLIDE_COUNTER,
  TID_BROWSER_DESIGN_TOOLBAR,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
  TID_BROWSER_EXPORT_PDF_ITEM,
  TID_BROWSER_EXPORT_PNG_ITEM,
  TID_BROWSER_MORE_BUTTON,
  TID_BROWSER_OPEN_EXTERNAL_ITEM,
  TID_BROWSER_RESPONSIVE_BUTTON,
  TID_BROWSER_RESPONSIVE_PRESET_OPTION,
  TID_BROWSER_RESPONSIVE_PRESET_SELECT,
  TID_BROWSER_RESPONSIVE_TOOLBAR,
  TID_BROWSER_RESPONSIVE_VIEWPORT,
  TID_BROWSER_SITE_SETTINGS_ITEM,
  TID_SIDE_PANE_FULL_VIEW_TOGGLE,
  TID_SIDE_PANE_TOGGLE,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import {
  enableDesignPlugin,
  closeFixtureServer,
  guestEval,
  navigateBrowser,
  startFixtureServer,
  waitForTestIdText,
} from "#e2e/helpers/browser-design-mode";
import { prepareV4ConversationE2E, setV4ElectronWindowSize } from "#e2e/helpers/v4-conversation";

// BU-E2E-023: The built-in browser is a page tool for design drafts (without models).
// - Device presets (docs/browser-use/2026-10-16-browser-device-presets-and-export-spec.md): After selecting "Mobile Phone/Tablet"
//   Free-sized viewports and guest's innerWidth/innerHeight become default sizes.
// - Export PNG/PDF: The save box returns the path from the main side dialog mock, and asserts that the file is placed on disk and the magic number is correct (the native save box is not touched).
// - file:// auto-refresh (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md):
//   Change the CSS loaded on the page → the page will refresh and the new style will take effect; change the files in the same directory that are not loaded on the page → do not refresh.
// - guest preload design bridge (embeddedBrowserDesignBridge.ts): page main world postMessage construction message,
//   Legitimate messages change the page count; messages exceeding 256 KB UTF-8 bytes (within characters) and originating from child iframes are discarded.

type ElectronMock = Awaited<ReturnType<typeof browser.electron.mock>>;

const PAGE_TITLE = "E2E design page tools";
const SLIDE_COUNT = 3;

const SITE_TITLE = "E2E site settings";

let tempDir = "";
let site: { server: Server; origin: string };
let pagePrefix = "";

function pageHtml(): string {
  const slides = Array.from(
    { length: SLIDE_COUNT },
    (_, index) => `<section class="slide" id="s${index + 1}"><h2>Slide ${index + 1}</h2></section>`,
  ).join("");
  return `<!doctype html><html data-pixcode-design><head><title>${PAGE_TITLE}</title>
<link rel="stylesheet" href="style.css"></head><body><h1 id="title">E2E_PAGE_TOOLS</h1>${slides}</body></html>`;
}

function styleCss(color: string): string {
  return `body { margin: 0; font-family: sans-serif; }
section.slide { height: 100vh; box-sizing: border-box; padding: 40px; }
#title { color: ${color}; }`;
}

describe("BU-E2E-023: Built-in browser device preset, export, file:// automatic refresh and design bridge verification", () => {
  let saveDialog: ElectronMock;

  before(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "pixcode-e2e-design-page-"));
    await writeFile(join(tempDir, "index.html"), pageHtml(), "utf8");
    await writeFile(join(tempDir, "style.css"), styleCss("rgb(255, 0, 0)"), "utf8");
    await writeFile(join(tempDir, "unrelated.txt"), "v1", "utf8");
    // Native HTML is loaded via the pixcode-html:// preview protocol, and the guest's address is not file://
    pagePrefix = "pixcode-html://";
    site = await startFixtureServer((_request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(`<!doctype html><title>${SITE_TITLE}</title><p>site</p>`);
    });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await closeFixtureServer(site?.server ?? null);
    await rm(tempDir, { recursive: true, force: true });
    await clearAppData();
  });

  it("Default viewport change, export to disk, automatic refresh only for loaded resources, design bridge rejects over-limit and off-page messages", async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();
    // Run the entire use case on Windows Preview 1280×800 screen at 150% zoom (~853 DIP wide): the right panel is about 260px wide.
    // The minimum height of the macOS window is 640, and the height is 640.
    await setV4ElectronWindowSize(853, 640);
    await openFirstBrowserTab();
    const pageUrl = pathToFileURL(join(tempDir, "index.html")).href;
    await navigateBrowser(pageUrl, PAGE_TITLE, pagePrefix);
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "The file:// design draft page did not show the design toolbar",
    });

    // In a narrow panel, the address bar cannot cover the button on the right: the center point of the button hits the button itself (the px-14 once overflowed and covered three buttons after the address bar was out of focus).
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    await expectToolbarButtonsOnTop();

    // Device default: 390×844 for mobile phones, and 834×1112 for tablets.
    await clickTestIdByWebDriver(TID_BROWSER_RESPONSIVE_BUTTON);
    await selectPreset("phone", 390, 844);
    await selectPreset("tablet", 834, 1112);

    // Export PNG/PDF: dialog mock gives the path, main writes to disk.
    saveDialog = await browser.electron.mock("dialog", "showSaveDialog");
    const pngPath = join(tempDir, "export.png");
    const pdfPath = join(tempDir, "export.pdf");
    await saveDialog.mockResolvedValueOnce({ canceled: false, filePath: pngPath });
    await openMoreMenu();
    await clickTestIdByWebDriver(TID_BROWSER_EXPORT_PNG_ITEM);
    await waitForFileHead(pngPath, [0x89, 0x50, 0x4e, 0x47], "PNG export did not write a PNG file");
    await saveDialog.mockResolvedValueOnce({ canceled: false, filePath: pdfPath });
    await openMoreMenu();
    await clickTestIdByWebDriver(TID_BROWSER_EXPORT_PDF_ITEM);
    await waitForFileHead(pdfPath, [0x25, 0x50, 0x44, 0x46], "PDF export did not write a PDF file");
    // The default name of the save box is the page title
    const calls = (saveDialog.mock.calls as unknown[][]).map((args) =>
      JSON.stringify(args[args.length - 1]),
    );
    if (!calls.some((call) => call.includes(`${PAGE_TITLE}.png`))) {
      throw new Error(`Suggested PNG filename is not the page title: ${calls.join(" | ")}`);
    }

    // The disk writing is completed before the success toast appears; in a narrow window it will block the preset, wait for the last prompt to appear and exit before testing the continuous operation.
    await browser.waitUntil(
      () => browser.execute((path) => document.body.innerText.includes(path), pdfPath),
      { timeout: 10_000, timeoutMsg: "No success notice appeared after PDF export" },
    );
    await browser.waitUntil(
      () =>
        browser.execute(
          (paths) => paths.every((path) => !document.body.innerText.includes(path)),
          [pngPath, pdfPath],
        ),
      { timeout: 10_000, timeoutMsg: "The export success notice did not dismiss" },
    );
    // After selecting the menu item, click "More"/Default drop-down immediately. It must be able to open (do not wait for the last closing animation to end).
    // Before repair: During the closing animation, the old menu's "click outside to close" is still monitoring, and the new menu opened by clicking the trigger is closed on the spot.
    await saveDialog.mockResolvedValueOnce({ canceled: true, filePath: "" });
    await openMoreMenu();
    await clickTestIdByWebDriver(TID_BROWSER_EXPORT_PNG_ITEM);
    await openMoreMenu();
    await closeMoreMenu();
    await clickTestIdByWebDriver(TID_BROWSER_RESPONSIVE_PRESET_SELECT);
    await clickTestIdByWebDriver(`${TID_BROWSER_RESPONSIVE_PRESET_OPTION}-phone`);
    await clickTestIdByWebDriver(TID_BROWSER_RESPONSIVE_PRESET_SELECT);
    await $(`[data-testid="${TID_BROWSER_RESPONSIVE_PRESET_OPTION}-tablet"]`).waitForDisplayed({
      timeout: 5_000,
      timeoutMsg: "Clicking the preset dropdown right after picking a preset did not open it",
    });
    await clickTestIdByWebDriver(`${TID_BROWSER_RESPONSIVE_PRESET_OPTION}-tablet`);

    // file:// automatic refresh: If the files in the same directory that have not been loaded by the page have changed, they will not be refreshed.
    await setReloadMarker();
    await writeFile(join(tempDir, "unrelated.txt"), "v2", "utf8");
    await browser.pause(3_000);
    if ((await guestEval(pagePrefix, "window.__e2eReloadMarker === 1")) !== true) {
      throw new Error("The page refreshed after changing a file it does not load");
    }
    // Change the CSS loaded on the page: refresh and the new style will take effect.
    await writeFile(join(tempDir, "style.css"), styleCss("rgb(0, 128, 0)"), "utf8");
    await browser.waitUntil(
      async () =>
        (await guestEval(
          pagePrefix,
          "window.__e2eReloadMarker === undefined && getComputedStyle(document.getElementById('title')).color",
        )) === "rgb(0, 128, 0)",
      { timeout: 20_000, timeoutMsg: "The page did not auto-refresh after changing CSS it loads" },
    );

    // Design Bridge: Change the page turning count of legitimate messages (positive comparison).
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, `1 / ${SLIDE_COUNT}`);
    await postSlideChanged(2);
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, `3 / ${SLIDE_COUNT}`);
    // The number of characters is 90,000 (less than 256K) but UTF-8 is about 270,000 bytes: exceeds the limit in bytes and is discarded.
    await postSlideChanged(0, "中".repeat(90_000));
    // The child iframe is sent to the parent page: the source is not the window of this page and is discarded.
    await guestEval(
      pagePrefix,
      `(() => { const frame = document.createElement("iframe");
        frame.srcdoc = ${JSON.stringify(
          `<script>parent.postMessage({ __pixcodeDesign: 1, events: [{ type: "slide-changed", index: 1, count: ${SLIDE_COUNT} }] }, "*");</script>`,
        )};
        document.body.appendChild(frame); return true; })()`,
    );
    await browser.pause(2_000);
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, `3 / ${SLIDE_COUNT}`);
    // The channel is still available: send another legitimate message.
    await postSlideChanged(0);
    await waitForTestIdText(TID_BROWSER_DESIGN_SLIDE_COUNTER, `1 / ${SLIDE_COUNT}`);

    // Site settings entrance (narrow panel): The entrance in the address bar is hidden and is instead provided by the "More" menu. Click to open the same site permissions setting page.
    // The address bar is so narrow that it is difficult to type in, and the page jumps to the http page by itself (file:// does not have site permissions).
    await guestEval(pagePrefix, `location.href = ${JSON.stringify(`${site.origin}/`)}; true`);
    await browser.waitUntil(
      async () => (await guestEval(site.origin, "document.title")) === SITE_TITLE,
      {
        timeout: 15_000,
        timeoutMsg: "Built-in browser did not navigate to the http test page",
      },
    );
    await expectSiteSettingsInMoreMenu(true);
    await closeMoreMenu();
    // Wide panel (full-screen view on the right panel): There is an entry in the address bar, and the "More" menu is not repeated.
    await clickTestIdByDom(TID_SIDE_PANE_FULL_VIEW_TOGGLE);
    await $(`[data-testid="browser-permission-trigger"]`).waitForDisplayed({
      timeout: 10_000,
      timeoutMsg: "The site settings entry did not appear in the address bar in full view",
    });
    await expectSiteSettingsInMoreMenu(false);
    await closeMoreMenu();
    await clickTestIdByDom(TID_SIDE_PANE_FULL_VIEW_TOGGLE);
    await expectSiteSettingsInMoreMenu(true);
    await clickTestIdByWebDriver(TID_BROWSER_SITE_SETTINGS_ITEM);
    await browser.waitUntil(
      async () =>
        (await browser.execute(
          () =>
            document.querySelector('[data-testid="browser-site-permissions"] h1')?.textContent ??
            null,
        )) === site.origin,
      {
        timeout: 10_000,
        timeoutMsg:
          "Clicking Site permissions in More did not open the permission settings page for this site",
      },
    );
    // Return to the Browser tab to continue the narrow window inspection.
    await browser.execute(() => {
      document.querySelector<HTMLElement>('[data-side-pane-tab-id^="browser:"]')?.click();
    });
    await $(`[data-testid="${TID_BROWSER_RESPONSIVE_TOOLBAR}"]`).waitForDisplayed({
      timeout: 10_000,
      timeoutMsg:
        "The size toolbar did not show after returning from site permissions to the Browser tab",
    });

    // The size controls on the design draft page are placed in the same row as the design toolbar; when a narrow window (such as 1366 widescreen 150% zoom) cannot fit, the row will be folded.
    // The leftmost default drop-down must fall entirely into the toolbar, cannot be cropped, and cannot be reached by scrolling horizontally.
    // The design toolbar only appears on the design draft page: first go back to the design draft page and check again.
    await navigateBrowser(pageUrl, PAGE_TITLE, pagePrefix);
    await setV4ElectronWindowSize(760, 720);
    // If the dialog is too narrow after resize, the sidebar will be closed asynchronously; wait for this state and then manually expand it to avoid measuring the hidden zero-size control.
    const sidePaneToggle = $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`);
    await browser.waitUntil(
      async () =>
        // zh-CN locale copy: the side-pane toggle aria-label matcher accepts the localized zh-CN text.
        ["Expand side pane", "展开侧边面板"].includes(
          (await sidePaneToggle.getAttribute("aria-label")) ?? "",
        ),
      {
        timeout: 10_000,
        timeoutMsg: "The sidebar did not auto-collapse after narrowing the window",
      },
    );
    await sidePaneToggle.click();
    await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed();
    let presetReach = "unknown";
    try {
      await browser.waitUntil(
        async () => {
          presetReach = (await browser.execute(
            (toolbarId, controlsId, presetId) => {
              const toolbar = document.querySelector<HTMLElement>(`[data-testid="${toolbarId}"]`);
              const preset = document.querySelector<HTMLElement>(`[data-testid="${presetId}"]`);
              if (!toolbar || !preset) return "missing";
              if (!toolbar.contains(document.querySelector(`[data-testid="${controlsId}"]`)))
                return "not-merged";
              if (toolbar.scrollWidth > toolbar.clientWidth)
                return `overflowing ${toolbar.scrollWidth}/${toolbar.clientWidth}`;
              const bar = toolbar.getBoundingClientRect();
              const rect = preset.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) return "hidden";
              return rect.left >= bar.left && rect.right <= bar.right ? "reachable" : "clipped";
            },
            TID_BROWSER_DESIGN_TOOLBAR,
            TID_BROWSER_RESPONSIVE_TOOLBAR,
            TID_BROWSER_RESPONSIVE_PRESET_SELECT,
          )) as string;
          return presetReach === "reachable";
        },
        { timeout: 10_000 },
      );
    } catch {
      throw new Error(
        `The preset dropdown in the design toolbar is invisible or clipped in a narrow window: ${presetReach}`,
      );
    }
    await selectPreset("phone", 390, 844);
  });
});

/** Click "More" and wait for the menu item to appear (no retry: the menu must be able to be opened again immediately during the last closed animation) */
async function openMoreMenu(): Promise<void> {
  await clickTestIdByWebDriver(TID_BROWSER_MORE_BUTTON);
  await $(`[data-testid="${TID_BROWSER_OPEN_EXTERNAL_ITEM}"]`).waitForDisplayed({
    timeout: 10_000,
    timeoutMsg: "The menu did not open after clicking More",
  });
}

/** Open the "More" menu and assert that the site permissions item is/is not present; the menu remains open */
async function expectSiteSettingsInMoreMenu(present: boolean): Promise<void> {
  await openMoreMenu();
  // Menu items appear with the address bar width (ResizeObserver), giving the layout some time to stabilize
  await browser.pause(500);
  const exists = await $(`[data-testid="${TID_BROWSER_SITE_SETTINGS_ITEM}"]`).isExisting();
  if (exists !== present) {
    throw new Error(
      present
        ? "The narrow panel More menu has no Site permissions item"
        : "The wide panel More menu must not duplicate Site permissions",
    );
  }
}

async function closeMoreMenu(): Promise<void> {
  await browser.keys("Escape");
  await $(`[data-testid="${TID_BROWSER_OPEN_EXTERNAL_ITEM}"]`).waitForExist({
    reverse: true,
    timeout: 10_000,
  });
}

async function selectPreset(
  id: string,
  width: number,
  height: number,
  urlPrefix: string = pagePrefix,
): Promise<void> {
  await clickTestIdByWebDriver(TID_BROWSER_RESPONSIVE_PRESET_SELECT);
  await clickTestIdByWebDriver(`${TID_BROWSER_RESPONSIVE_PRESET_OPTION}-${id}`);
  await browser.waitUntil(
    async () =>
      (await browser.execute((viewportTestId) => {
        const viewport = document.querySelector<HTMLElement>(`[data-testid="${viewportTestId}"]`);
        return `${viewport?.dataset.responsiveWidth}x${viewport?.dataset.responsiveHeight}`;
      }, TID_BROWSER_RESPONSIVE_VIEWPORT)) === `${width}x${height}`,
    {
      timeout: 10_000,
      timeoutMsg: `Viewport did not become ${width}x${height} after selecting preset ${id}`,
    },
  );
  await browser.waitUntil(
    async () =>
      (await guestEval(urlPrefix, "`${window.innerWidth}x${window.innerHeight}`")) ===
      `${width}x${height}`,
    {
      timeout: 10_000,
      timeoutMsg: `Page innerWidth/innerHeight is not ${width}x${height} after selecting preset ${id}`,
    },
  );
}

async function expectToolbarButtonsOnTop(): Promise<void> {
  const ids = [
    TID_BROWSER_RESPONSIVE_BUTTON,
    TID_BROWSER_ELEMENT_PICKER_BUTTON,
    TID_BROWSER_MORE_BUTTON,
  ];
  let covered: string[] = [];
  try {
    await browser.waitUntil(
      async () => {
        covered = (await browser.execute((testIds: string[]) => {
          return testIds.filter((id) => {
            const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
            if (!element) return true;
            const box = element.getBoundingClientRect();
            const hit = document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            );
            return !element.contains(hit);
          });
        }, ids)) as string[];
        return covered.length === 0;
      },
      { timeout: 10_000 },
    );
  } catch {
    throw new Error(
      `Browser toolbar buttons are covered in the narrow panel: ${covered.join(", ")}`,
    );
  }
}

async function setReloadMarker(): Promise<void> {
  await guestEval(pagePrefix, "window.__e2eReloadMarker = 1");
}

async function postSlideChanged(index: number, padding?: string): Promise<void> {
  const event = {
    type: "slide-changed",
    index,
    count: SLIDE_COUNT,
    ...(padding ? { padding } : {}),
  };
  await guestEval(
    pagePrefix,
    `window.postMessage({ __pixcodeDesign: 1, events: [${JSON.stringify(event)}] }, "*"); true`,
  );
  if (padding) {
    await browser.pause(2_000);
  }
}

async function waitForFileHead(path: string, head: number[], timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      try {
        if ((await stat(path)).size < head.length) return false;
        const bytes = await readFile(path);
        return head.every((value, index) => bytes[index] === value);
      } catch {
        return false;
      }
    },
    { timeout: 20_000, timeoutMsg },
  );
}
