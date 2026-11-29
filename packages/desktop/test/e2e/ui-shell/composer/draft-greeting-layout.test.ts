import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { clearRendererViewport, setRendererViewport } from "#e2e/helpers/renderer-viewport";

const artifacts = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/draft-greeting");
type Sample = { width: number; height: number; font: number; lineHeight: number; inputTop: number };
type TraceWindow = Window & { __finishGreetingTrace?: () => Sample[] };

describe("DGJ01 draft title adaptation does not push the input box to rebound", () => {
  before(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    await setRendererViewport(1500, 900);
    // Short morning/noon greetings may not trigger abbreviations; only the renderer timezone is adjusted, keeping the real clock running.
    const offset = 14 - new Date().getUTCHours();
    await setRendererTimezone(`Etc/GMT${offset >= 0 ? "-" : "+"}${Math.abs(offset)}`);
    await browser.execute(() => {
      (
        window as Window & { __testActions?: { setLocale(locale: string): void } }
      ).__testActions!.setLocale("en-US");
    });
    await frames();
    await mkdir(artifacts, { recursive: true });
  });
  after(async () => {
    await browser.execute(() => (window as TraceWindow).__finishGreetingTrace?.());
    await setRendererTimezone("");
    await clearRendererViewport();
    await clearAppData();
  });

  it("During the switching and dragging of the left and right sidebars, there is no temporary line break in both Chinese and English themes.", async function () {
    this.timeout(120000);
    for (const theme of ["pixcode-light", "pixcode-dark"]) {
      for (const locale of ["zh-CN", "en-US"]) {
        await browser.execute(
          (theme, locale) => {
            const actions = (
              window as Window & {
                __testActions?: { setTheme(value: string): void; setLocale(value: string): void };
              }
            ).__testActions!;
            actions.setTheme(theme);
            actions.setLocale(locale);
          },
          theme,
          locale,
        );
        await browser.waitUntil(() =>
          browser.execute(() => {
            const title = document.querySelector<HTMLElement>("[data-v4-draft-greeting]");
            const pane = title?.closest<HTMLElement>("[data-session-lifecycle]");
            return (
              title &&
              title.getBoundingClientRect().width > 0 &&
              document.fonts.status === "loaded" &&
              pane?.dataset.sessionLifecycle === "ready" &&
              pane.dataset.projectionSeq !== ""
            );
          }),
        );
        await frames();
        // Prepare the width separately for each language; you cannot let English inherit the narrow layout of Chinese and count legal line breaks as dithering.
        await setSidePaneOpen(true);
        await resizeGreeting(1.1);
        await setSidePaneOpen(false);
        await browser.execute(() => {
          const title = document.querySelector<HTMLElement>("[data-v4-draft-greeting]")!;
          const input = document.querySelector<HTMLElement>('[data-testid="v4-composer"]')!;
          const samples: Sample[] = [];
          // The registration order is later than the real component: read the layout of this drawing after ResizeObserver completes the font size adaptation.
          const capture = () => {
            const rect = title.getBoundingClientRect(),
              style = getComputedStyle(title);
            samples.push({
              width: rect.width,
              height: rect.height,
              font: parseFloat(style.fontSize),
              lineHeight: parseFloat(style.lineHeight),
              inputTop: input.getBoundingClientRect().top,
            });
          };
          const observer = new ResizeObserver(capture);
          observer.observe(title);
          observer.observe(input);
          capture();
          (window as TraceWindow).__finishGreetingTrace = () => {
            observer.disconnect();
            capture();
            delete (window as TraceWindow).__finishGreetingTrace;
            return samples;
          };
        });
        await setSidePaneOpen(true);
        await resizeGreeting(0.85);
        for (let i = 0; i < 2; i++) {
          await browser.execute(() =>
            document
              .querySelector<HTMLElement>(
                // zh-CN locale copy: the sidebar toggle aria-label matcher accepts the localized zh-CN text.
                'button[aria-label="切换侧边栏"], button[aria-label="Toggle sidebar"]',
              )!
              .click(),
          );
          await waitForPanelMotion();
        }
        await frames();
        await browser.saveScreenshot(join(artifacts, `greeting-narrow-${theme}-${locale}.png`));
        await setSidePaneOpen(false);
        await setSidePaneOpen(true);
        await setSidePaneOpen(false);
        const samples = await browser.execute(() =>
          (window as TraceWindow).__finishGreetingTrace!(),
        );
        await writeFile(
          join(artifacts, `greeting-${theme}-${locale}.json`),
          JSON.stringify(samples, null, 2),
        );
        await browser.saveScreenshot(join(artifacts, `greeting-wide-${theme}-${locale}.png`));
        expect(samples.length).toBeGreaterThan(2);
        expect(samples.some((sample) => sample.font < 30)).toBe(true);
        expect(samples.every((sample) => sample.height <= sample.lineHeight + 1)).toBe(true);
        const movement =
          Math.max(...samples.map((sample) => sample.inputTop)) -
          Math.min(...samples.map((sample) => sample.inputTop));
        expect(movement).toBeLessThanOrEqual(13);
        expect(samples.at(-1)!.font).toBe(30);
      }
    }
  });
});

async function setRendererTimezone(timezoneId: string) {
  const url = await browser.getUrl();
  await browser.electron.execute(
    async (electron, url, timezoneId) => {
      const target = electron.BrowserWindow.getAllWindows().find(
        (window) => !window.isDestroyed() && window.webContents.getURL() === url,
      );
      if (!target) throw new Error("Could not find the window that owns the test");
      const debuggerApi = target.webContents.debugger;
      if (!debuggerApi.isAttached()) debuggerApi.attach("1.3");
      await debuggerApi.sendCommand("Emulation.setTimezoneOverride", { timezoneId });
    },
    url,
    timezoneId,
  );
}

async function setSidePaneOpen(open: boolean) {
  await browser.execute((open) => {
    const visible = document.querySelector("#browser")!.getBoundingClientRect().width > 1;
    if (visible === open) return;
    Array.from(document.querySelectorAll<HTMLElement>('[data-testid="side-pane-toggle"]'))
      .find((button) => button.getBoundingClientRect().width > 0)!
      .click();
  }, open);
  await browser.waitUntil(() =>
    browser.execute(
      (open) => document.querySelector("#browser")!.getBoundingClientRect().width > 1 === open,
      open,
    ),
  );
  await waitForPanelMotion();
}

function frames() {
  return browser.executeAsync((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });
}

async function resizeGreeting(ratio: number) {
  const drag = await browser.execute((ratio) => {
    const title = document.querySelector<HTMLElement>("[data-v4-draft-greeting]")!;
    const range = document.createRange();
    range.selectNodeContents(title.querySelector('[aria-hidden="true"]')!);
    const natural = range.getBoundingClientRect().width;
    const content = title.closest("[data-v4-timeline-scroll]")!.firstElementChild!;
    const contentStyle = getComputedStyle(content);
    // Headings are capped at 672px; the drag distance must be based on the available width of the entire column, otherwise the heading cannot really be narrowed in widescreen.
    const availableWidth =
      content.getBoundingClientRect().width -
      parseFloat(contentStyle.paddingLeft) -
      parseFloat(contentStyle.paddingRight);
    const rect = document
      .querySelector("[data-workspace-side-pane-resize-handle]")!
      .getBoundingClientRect();
    return {
      x: Math.round(rect.x + rect.width / 2),
      y: Math.round(rect.y + rect.height / 2),
      delta: Math.round(natural * ratio + 32 - availableWidth),
    };
  }, ratio);
  await browser.performActions([
    {
      type: "pointer",
      id: "greeting-resize",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", duration: 0, x: drag.x, y: drag.y },
        { type: "pointerDown", button: 0 },
        { type: "pointerMove", duration: 300, x: drag.x + drag.delta, y: drag.y },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  await frames();
}

async function waitForPanelMotion() {
  await frames();
  await browser.waitUntil(() =>
    browser.execute(
      () =>
        !document
          .getAnimations()
          .some(
            (animation) =>
              animation instanceof CSSTransition &&
              /^(width|flex-grow)$/.test(animation.transitionProperty),
          ),
    ),
  );
}
