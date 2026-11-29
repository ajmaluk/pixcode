import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TID_BROWSER_ADDRESS_INPUT,
  TID_SIDE_PANE_FULL_VIEW_TOGGLE,
  TID_SIDE_PANE_FULL_VIEW_MINIMIZE,
  TID_V4_COMPOSER_INPUT,
  TID_WORKSPACE_FILE_TREE_ROW,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { openProjectFileTree } from "#e2e/helpers/project-sidebar";

const ROOT = join(DEFAULT_WORKSPACE, "E2E_OFFICE_SECURITY");
const FIXTURES = fileURLToPath(
  new URL("../../../../fixtures/fs/office-preview-security/", import.meta.url),
);

// Only the composite document is opened; the markup script does not read the file, execute commands, or transfer data out.
describe("Built-in Office preview security boundaries", () => {
  before(async () => {
    await mkdir(ROOT, { recursive: true });
    for (const name of ["tooltip.pptx", "links.xlsx"]) {
      await copyFile(join(FIXTURES, name), join(ROOT, name));
    }
    await waitForDefaultWorkspaceReady();
    await openProjectFileTree(DEFAULT_WORKSPACE);
    await clickFile(ROOT);
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_TOGGLE}"]`).click();
    // The operation bar in full view only appears when the input box is focused. You can operate the document toolbar after closing the floating window.
    await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).click();
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_MINIMIZE}"]`).waitForClickable();
    await $(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_MINIMIZE}"]`).click();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(ROOT, { recursive: true, force: true });
  });

  afterEach(async function () {
    if (this.currentTest?.state !== "failed") return;
    await browser.saveScreenshot(
      join(
        process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ROOT,
        `${this.currentTest.title.slice(0, 5)}-failure.png`,
      ),
    );
    console.info(
      "[office-preview DOM]",
      await browser.execute(() => ({
        text: document.body.innerText,
        tabs: [...document.querySelectorAll<HTMLElement>("[data-side-pane-tab-id]")].map((el) => ({
          id: el.dataset.sidePaneTabId,
          state: el.dataset.state,
        })),
      })),
    );
  });

  it("OPS01: PPTX bubble tooltip displays HTML series name as text", async () => {
    await clickFile(join(ROOT, "tooltip.pptx"));
    const chart = $(
      '[data-pixcode-pptx-render-surface="true"].pointer-events-auto [_echarts_instance_]',
    );
    await chart.waitForDisplayed({ timeout: 30000 });
    // The fixture has only one blue bubble; it is positioned from the real Canvas pixels to avoid missing the bubble with fixed coordinates after fit scaling.
    let bubble: { x: number; y: number } | null = null;
    await browser.waitUntil(
      async () => {
        bubble = await browser.execute(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            '[data-pixcode-pptx-render-surface="true"].pointer-events-auto [_echarts_instance_] canvas',
          );
          if (!canvas) return null;
          const pixels = canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height).data;
          let x = 0,
            y = 0,
            count = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i + 3]! > 100 &&
              pixels[i + 2]! > pixels[i]! + 40 &&
              pixels[i + 2]! > pixels[i + 1]! + 20
            ) {
              x += (i / 4) % canvas.width;
              y += Math.floor(i / 4 / canvas.width);
              count++;
            }
          }
          if (count < 100) return null;
          const rect = canvas.getBoundingClientRect();
          return {
            x: rect.left + (x / count / canvas.width) * rect.width,
            y: rect.top + (y / count / canvas.height) * rect.height,
          };
        });
        return bubble !== null;
      },
      { timeout: 10000, timeoutMsg: "The bubble did not finish painting" },
    );
    const point = bubble! as { x: number; y: number };
    await browser.performActions([
      {
        type: "pointer",
        id: "office-pointer",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", x: Math.round(point.x), y: Math.round(point.y), duration: 0 },
        ],
      },
    ]);
    await browser.waitUntil(
      () =>
        browser.execute(() => document.body.innerText.includes('<img src="office-preview-probe"')),
      {
        timeout: 5000,
        timeoutMsg:
          "The literal-text tooltip did not appear; an untriggered tooltip must not count as a pass",
      },
    );
    expect(
      await browser.execute(() => ({
        injected: Boolean(document.querySelector('img[src="office-preview-probe"]')),
        executed: (window as Window & { __officePreviewXss?: number }).__officePreviewXss ?? 0,
      })),
    ).toEqual({ injected: false, executed: 0 });
    // Only replaces system path selection; actually performs printing and file writing, covering the export entry of the same renderer.
    const exportedPath = join(
      process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ROOT,
      "office-preview-export.pdf",
    );
    const saveDialog = await browser.electron.mock("dialog", "showSaveDialog");
    await saveDialog.mockResolvedValueOnce({ canceled: false, filePath: exportedPath });
    try {
      // zh-CN locale copy: the export button aria-label matcher accepts the localized zh-CN text.
      await $('button[aria-label="Export as PDF"], button[aria-label="导出为 PDF"]').click();
      await browser.waitUntil(
        async () => {
          try {
            const pdf = await readFile(exportedPath);
            return pdf.length > 1000 && pdf.subarray(0, 5).toString() === "%PDF-";
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
            throw error;
          }
        },
        { timeout: 20000, timeoutMsg: "PPTX did not export a valid PDF" },
      );
    } finally {
      await saveDialog.mockRestore();
    }
    expect(
      await browser.execute(
        () => (window as Window & { __officePreviewXss?: number }).__officePreviewXss ?? 0,
      ),
    ).toBe(0);
  }).timeout(60000);

  it("OPS02: XLSX Canvas, shape, and image external links are uniformly verified", async () => {
    await clickFile(join(ROOT, "links.xlsx"));
    await $('[data-office-preview-kind="excel"] canvas').waitForDisplayed({ timeout: 30000 });
    const fileTab = await $('[data-side-pane-tab-id][data-state="active"]').getAttribute(
      "data-side-pane-tab-id",
    );
    await browser.execute(() => {
      const state = window as Window & {
        __officeNativeOpens?: string[];
        __officeOriginalOpen?: typeof window.open;
      };
      state.__officeNativeOpens = [];
      state.__officeOriginalOpen = window.open;
      // Only logging if the host callback is bypassed; dangerous requests do not actually open windows.
      window.open = (url) => {
        state.__officeNativeOpens!.push(String(url));
        return null;
      };
    });
    try {
      for (let row = 0; row < 5; row++) await clickCell(row);
      await $('[title="OPS_UNSAFE_SHAPE"]').click();
      const image = $('[data-office-preview-kind="excel"] img');
      await image.waitForExist();
      const location = await image.getLocation();
      const size = await image.getSize();
      await clickPoint(location.x + size.width / 2, location.y + size.height / 2);
      expect(
        await browser.execute(
          () => (window as Window & { __officeNativeOpens?: string[] }).__officeNativeOpens,
        ),
      ).toEqual([]);
      expect(await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`).isExisting()).toBe(false);
      await clickCell(6);
      await waitForBrowserUrl("127.0.0.1:9/office-preview");
      expect(
        await browser.execute(
          () => (window as Window & { __officeNativeOpens?: string[] }).__officeNativeOpens,
        ),
      ).toEqual([]);
      await $(`[data-side-pane-tab-id="${fileTab}"]`).click();
      await $('[title="OPS_UNSAFE_SHAPE"]').waitForDisplayed();
      await clickCell(7);
      await browser.waitUntil(
        async () =>
          (await $(
            '[data-office-preview-kind="excel"] [role="tab"][aria-selected="true"]',
          ).getText()) === "Details",
      );
    } finally {
      await browser.execute(() => {
        const state = window as Window & { __officeOriginalOpen?: typeof window.open };
        if (state.__officeOriginalOpen) window.open = state.__officeOriginalOpen;
      });
    }
  }).timeout(60000);

  it("OPS03: The main window rejects dangerous popups, and legitimate external links do not create native windows.", async () => {
    const initialUrl = await browser.getUrl();
    const initialWindows = await browser.electron.execute((electron) =>
      electron.BrowserWindow.getAllWindows().map((win) => win.id),
    );
    for (const url of [
      "javascript:window.__officePreviewXss=1",
      "data:text/html,blocked",
      "file:///office-preview-blocked",
      "pixcode://office-preview-blocked",
    ]) {
      await browser.execute((target) => {
        window.open(target, "_blank");
      }, url);
    }
    await browser.execute(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(await browser.getUrl()).toBe(initialUrl);
    expect(
      await browser.electron.execute((electron) =>
        electron.BrowserWindow.getAllWindows().map((win) => win.id),
      ),
    ).toEqual(initialWindows);
    await browser.execute(() => {
      window.open("http://127.0.0.1:9/office-popup", "_blank");
    });
    await waitForBrowserUrl("127.0.0.1:9/office-popup");
    expect(
      await browser.electron.execute((electron) =>
        electron.BrowserWindow.getAllWindows().map((win) => win.id),
      ),
    ).toEqual(initialWindows);
    expect(
      await browser.execute(
        () => (window as Window & { __officePreviewXss?: number }).__officePreviewXss ?? 0,
      ),
    ).toBe(0);
  }).timeout(30000);
});

async function waitForBrowserUrl(url: string) {
  await browser.waitUntil(
    async () => {
      for (const input of await $$(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`)) {
        if ((await input.isDisplayed()) && (await input.getValue()).includes(url)) return true;
      }
      return false;
    },
    { timeout: 10000, timeoutMsg: `Controlled browser address was not shown: ${url}` },
  );
}

async function clickFile(path: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (id) => {
          const row = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (element) => element.dataset.testid === id,
          );
          row?.click();
          return Boolean(row);
        },
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    { timeout: 15000, timeoutMsg: `File tree does not contain ${path}` },
  );
}

async function clickCell(row: number) {
  const point = await browser.execute((index) => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-office-preview-kind="excel"] canvas',
    )!;
    // Canvas has a pre-drawn area that extends out of the viewport, and click coordinates must be relative to the actual scrolling viewport.
    let viewport = canvas.parentElement;
    while (viewport && !["auto", "scroll"].includes(getComputedStyle(viewport).overflowY)) {
      viewport = viewport.parentElement;
    }
    const rect = viewport!.getBoundingClientRect();
    // The clamp fixes the row height to 30pt (40px) plus 1px grid lines, and the column headers to 24px.
    return { x: rect.left + 85, y: rect.top + 24 + index * 41 + 20 };
  }, row);
  await clickPoint(point.x, point.y);
}

async function clickPoint(x: number, y: number) {
  await browser.performActions([
    {
      type: "pointer",
      id: "office-pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: Math.round(x), y: Math.round(y), duration: 0 },
        { type: "pointerDown", button: 0 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
}
