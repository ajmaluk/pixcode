import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";

// The English interface and dark theme of the main workflow link (docs/dynamic-workflow/launch.md "The confirmation window",
// docs/dynamic-workflow/presentation.md「The chat area」「The run pane」、
// docs/dynamic-workflow/transcript-and-notifications.md "The completion card", DESIGN.md "Theme Modes").
//
// Script names, stages, subagents, and playback answers are all in ASCII: if CJK appears on these interfaces, it is a missing translation and is not text of the model or script.
// The confirmation window and running state run card are instantaneous interfaces, so the theme switches and picks up colors locally on each interface (DWI-01 picks up wherever it goes).
// DWI-02 determines these color pickup results. Run through the entire interface in one run.
const RUN_NAME = "E2E Research Digest";
const AGENTS = ["Digester", "Researcher A", "Researcher B"];
const HELD_AGENT_FIXTURE = "dwi-agent-c";
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const COMPLETION_CARD = '[data-workflow-completion-card="true"]';
const RUN_LINE = '[data-workflow-run-line="true"]';
const NOTIFICATION_ROW = '[data-testid^="chat-workflow-notification-row-"]';
const RUN_PHASES = '[data-testid="workflow-run-phases"]';
// The confirmation window does not have its own testid: Get the popover that wraps the "Permission required" option list. aria-label itself is also an English assertion.
const PERMISSION_WINDOW = '.bg-popover:has([role="listbox"][aria-label="Permission required"])';

type ThemeName = "pixcode-light" | "pixcode-dark";
// There are three levels of DESIGN.md "Text colors": Primary is the main reading text, and the remaining two levels are auxiliary text that is intentionally weakened in design.
const TEXT_TOKENS = [
  "--color-foreground",
  "--color-foreground-subtle",
  "--color-foreground-subtlest",
] as const;
type TextToken = (typeof TEXT_TOKENS)[number];
type Rgb = [number, number, number];
interface Paint {
  background: Rgb;
  foreground: Rgb;
  /** The color that `--color-popover` is parsed into, the background of the confirmation window should be exactly it. */
  popoverToken: Rgb;
  /** The three-level text token is synthesized into the color of the current background. The interface text should be exactly one of the declared levels. */
  textTokens: Record<TextToken, Rgb>;
  rootClass: string;
}
type Surface = "window" | "run card" | "completion card" | "notification row" | "run pane";

const paints = new Map<Surface, { token: TextToken } & Record<ThemeName, Paint>>();
let runId = "";

function relativeLuminance(color: Rgb) {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: Rgb, b: Rgb) {
  const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}

/**
 * Read the text color of the darkest element the anchor text is on, and what background it actually falls on.
 * The calculated value may be oklab / lab / color(), which is uniformly handed over to canvas and converted into sRGB; the card background has transparency (`bg-card/70`),
 * It needs to be synthesized up the ancestor chain until it is opaque. The Electron root node is vibrancy and remains transparent, and it falls to `--color-background` after the chain is completed.
 */
async function readPaint(selector: string, anchor: string): Promise<Paint | null> {
  return browser.execute(
    (scopeSelector: string, anchorText: string, tokenNames: readonly string[]) => {
      type Rgba = [number, number, number, number];
      const context = document.createElement("canvas").getContext("2d", {
        willReadFrequently: true,
      })!;
      const toRgba = (color: string): Rgba => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "#010203";
        context.fillStyle = color;
        if (context.fillStyle === "#010203" && color !== "#010203") {
          throw new Error(`canvas cannot parse color: ${color}`);
        }
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data as unknown as Rgba;
        return [r, g, b, a / 255];
      };
      const over = (top: Rgba, under: Rgba): Rgba => {
        const alpha = top[3] + under[3] * (1 - top[3]);
        if (alpha === 0) return [0, 0, 0, 0];
        const mix = (index: 0 | 1 | 2) =>
          (top[index] * top[3] + under[index] * under[3] * (1 - top[3])) / alpha;
        return [mix(0), mix(1), mix(2), alpha];
      };

      const scope = document.querySelector<HTMLElement>(scopeSelector);
      if (!scope || !(scope.textContent ?? "").includes(anchorText)) return null;
      let element: HTMLElement = scope;
      for (;;) {
        const child = Array.from(element.children).find((candidate) =>
          (candidate.textContent ?? "").includes(anchorText),
        );
        if (!(child instanceof HTMLElement)) break;
        element = child;
      }

      const rootStyle = getComputedStyle(document.documentElement);
      let background = toRgba(rootStyle.getPropertyValue("--color-background").trim());
      const chain: HTMLElement[] = [];
      for (let node: HTMLElement | null = element; node; node = node.parentElement) {
        chain.push(node);
      }
      for (const node of chain.reverse()) {
        background = over(toRgba(getComputedStyle(node).backgroundColor), background);
      }
      const foreground = over(toRgba(getComputedStyle(element).color), background);
      const rgb = (color: Rgba) =>
        [Math.round(color[0]), Math.round(color[1]), Math.round(color[2])] as [
          number,
          number,
          number,
        ];
      const popover = toRgba(rootStyle.getPropertyValue("--color-popover").trim());
      const textTokens = Object.fromEntries(
        tokenNames.map((name) => [
          name,
          rgb(over(toRgba(rootStyle.getPropertyValue(name).trim()), background)),
        ]),
      );
      return {
        background: rgb(background),
        foreground: rgb(foreground),
        popoverToken: rgb(popover),
        textTokens: textTokens as Record<TextToken, Rgb>,
        rootClass: document.documentElement.className,
      };
    },
    selector,
    anchor,
    TEXT_TOKENS,
  );
}

async function setThemeAndWait(theme: ThemeName) {
  await browser.execute((value: string) => {
    const actions = (
      window as typeof window & { __testActions?: { setTheme?: (next: string) => void } }
    ).__testActions;
    if (!actions?.setTheme) throw new Error("theme test entry point is missing");
    actions.setTheme(value);
  }, theme);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (expected: string) => document.documentElement.classList.contains(`theme-${expected}`),
        theme,
      ),
    { timeout: 15000, timeoutMsg: `theme did not switch to ${theme}` },
  );
}

/** Switch to a certain theme and wait for the color transition to stop (two adjacent readings are the same) before picking a color. */
async function readSettledPaint(selector: string, anchor: string, theme: ThemeName) {
  await setThemeAndWait(theme);
  let previous = "";
  let settled: Paint | null = null;
  await browser.waitUntil(
    async () => {
      const paint = await readPaint(selector, anchor);
      const current = JSON.stringify(paint);
      const stable = paint !== null && current === previous;
      previous = current;
      settled = paint;
      return stable;
    },
    {
      timeout: 15000,
      timeoutMsg: `${selector} color did not settle under ${theme} (anchor ${anchor})`,
    },
  );
  return settled as unknown as Paint;
}

/** Read the colors of the two themes in place on the current interface, and return to the light color after reading. The subsequent copywriting assertions will not be affected. */
async function captureThemes(surface: Surface, selector: string, anchor: string, token: TextToken) {
  const light = await readSettledPaint(selector, anchor, "pixcode-light");
  const dark = await readSettledPaint(selector, anchor, "pixcode-dark");
  await setThemeAndWait("pixcode-light");
  paints.set(surface, { token, "pixcode-light": light, "pixcode-dark": dark });
}

/** Collect all fragments containing CJK in the visible text and readable attributes of an interface; an empty array means there is no missing translation. */
async function readCjk(selector: string) {
  return browser.execute((scopeSelector: string) => {
    const cjk = /[⺀-鿿豈-﫿＀-￯]/;
    const scope = document.querySelector<HTMLElement>(scopeSelector);
    if (!scope) return [`surface does not exist: ${scopeSelector}`];
    const found: string[] = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent ?? "";
      if (cjk.test(text)) found.push(text.trim());
    }
    for (const element of [scope, ...Array.from(scope.querySelectorAll<HTMLElement>("*"))]) {
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const value = element.getAttribute(attribute) ?? "";
        if (cjk.test(value)) found.push(`[${attribute}] ${value}`);
      }
    }
    return found;
  }, selector);
}

async function readTextContent(selector: string) {
  return browser.execute(
    (scopeSelector: string) => document.querySelector(scopeSelector)?.textContent ?? "",
    selector,
  );
}

async function readPillStatuses(scopeSelector: string) {
  return browser.execute((selector: string) => {
    const statuses: Record<string, string> = {};
    for (const pill of Array.from(
      document.querySelectorAll<HTMLElement>(`${selector} [data-testid="workflow-agent-pill"]`),
    )) {
      // Reason for failure: a6fb6916a8 added sr-only "completed" text to the completed sub-agent pill, and the entire pill
      // The text becomes "name + status". The name only reads `.wf-pill-name`, the status still reads data-agent-status.
      const name = pill.querySelector(".wf-pill-name")?.textContent ?? "";
      statuses[name.trim()] = pill.dataset.agentStatus ?? "";
    }
    return statuses;
  }, scopeSelector);
}

describe("Dynamic workflow · English interface and dark theme", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // This spec specifically verifies English copywriting: the interface language is fixed and does not follow the host system language.
    await pinE2ELocale("en-US");
    await setThemeAndWait("pixcode-light");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWI-01 Confirmation window, run card, sidebar running line, notification line, completion card and run side panel are all written in English, with no missing CJK translations", async function () {
    this.timeout(420000);
    // Reverse comparison: The scan must really capture the Chinese characters in text nodes and attributes, otherwise the empty array behind will prove nothing.
    await browser.execute(() => {
      const control = document.createElement("div");
      control.id = "dwi-cjk-control";
      control.setAttribute("aria-label", "漏翻译属性");
      control.textContent = "漏翻译文字";
      document.body.append(control);
    });
    expect(await readCjk("#dwi-cjk-control")).toEqual(["漏翻译文字", "[aria-label] 漏翻译属性"]);
    await browser.execute(() => document.getElementById("dwi-cjk-control")?.remove());

    await sendV4Prompt("E2E_DWI_START Study two sources with a workflow and merge the findings.");

    // Confirmation window.
    await waitForV4PermissionDialog();
    await browser.waitUntil(
      async () => (await readTextContent(PERMISSION_WINDOW)).includes("2 phases"),
      {
        timeout: 30000,
        timeoutMsg: "the confirmation window did not write the English phase count 2 phases",
      },
    );
    const windowText = await readTextContent(PERMISSION_WINDOW);
    expect(windowText).toContain("Run this workflow?");
    expect(windowText).toContain(RUN_NAME);
    expect(windowText).toContain("Show full script");
    expect(await readCjk(PERMISSION_WINDOW)).toEqual([]);
    await captureThemes("window", PERMISSION_WINDOW, "Run this workflow?", "--color-foreground");
    await approveV4Permission();

    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwi_create"))?.isError === false,
      { timeout: 60000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dwi_create");
    runId = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "")![1]!;

    // Running state run card: The aggregator's answer is suspended by the controlled flow and stops in the second stage.
    const digestSelector = `${RUN_DIGEST}[data-workflow-run-id="${runId}"]`;
    const digest = await $(digestSelector);
    await digest.waitForDisplayed({ timeout: 120000 });
    await browser.waitUntil(
      async () => {
        const pills = await readPillStatuses(digestSelector);
        return (
          pills["Researcher A"] === "done" &&
          pills["Researcher B"] === "done" &&
          pills["Digester"] === "running"
        );
      },
      {
        timeout: 120000,
        timeoutMsg: "the first phase did not finish, or Digester did not enter the running state",
      },
    );
    expect(Object.keys(await readPillStatuses(digestSelector)).sort()).toEqual(AGENTS);
    expect(await readTextContent(`${digestSelector} [data-testid="workflow-card-kind"]`)).toContain(
      "Workflow running",
    );
    expect(await readTextContent(`${digestSelector} [data-testid="workflow-card-name"]`)).toContain(
      RUN_NAME,
    );
    const stationTexts = await browser.execute(
      (selector: string) =>
        Array.from(
          document.querySelectorAll(`${selector} [data-testid="workflow-timeline-station"]`),
        ).map((station) => station.textContent ?? ""),
      digestSelector,
    );
    expect(stationTexts).toEqual([
      expect.stringContaining("Research"),
      expect.stringContaining("Digest"),
    ]);
    expect(await readCjk(digestSelector)).toEqual([]);
    await captureThemes("run card", digestSelector, RUN_NAME, "--color-foreground-subtle");

    // Write the current stage name in the running line of the sidebar.
    await $(RUN_LINE).waitForDisplayed({ timeout: 60000 });
    await browser.waitUntil(async () => (await readTextContent(RUN_LINE)).includes("Digest"), {
      timeout: 60000,
      timeoutMsg: "the sidebar run line did not write the current phase Digest",
    });
    expect(await readCjk(RUN_LINE)).toEqual([]);

    await releaseControlledReplay(HELD_AGENT_FIXTURE);
    await browser.waitUntil(
      async () => (await digest.getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the run did not reach the completed state" },
    );
    expect(await readTextContent(`${digestSelector} [data-testid="workflow-card-kind"]`)).toContain(
      "Workflow completed",
    );
    expect(await readCjk(digestSelector)).toEqual([]);
    await waitForV4AssistantMessageContaining("E2E_DWI_DONE", 120000);

    // Originating line summary. The tool rows that have completed a round are folded, and the initiating rows are in the first round: expand first.
    await browser.execute(() => {
      const first = document.querySelector<HTMLElement>(
        '[data-testid^="chat-assistant-history-trigger-"]',
      );
      if (first?.dataset.historyOpen === "false") first.click();
    });
    const summarySelector = `[data-testid="workflow-tool-summary"][data-workflow-run-id="${runId}"]`;
    await browser.waitUntil(
      async () => /3 subagents/.test(await readTextContent(summarySelector)),
      {
        timeout: 30000,
        timeoutMsg: "the launch row summary did not write the English subagent count",
      },
    );
    expect(await readCjk(summarySelector)).toEqual([]);

    // Notification line: kindLabel + name, the expanded body is the return value.
    const row = await $(NOTIFICATION_ROW);
    await row.waitForDisplayed({ timeout: 60000 });
    const rowText = await readTextContent(NOTIFICATION_ROW);
    expect(rowText).toContain("Workflow completed");
    expect(rowText).toContain(RUN_NAME);
    await row.$('[role="button"]').click();
    const result = await row.$('[data-testid="workflow-notification-result"]');
    await result.waitForDisplayed({ timeout: 10000 });
    // The JSON result is drawn in the shadow DOM of CodeViewer, and the textContent cannot be read: getText is used here.
    await expect(result).toHaveText(expect.stringContaining("E2E_DWI_ANSWER_C"));
    expect(await readCjk(NOTIFICATION_ROW)).toEqual([]);
    // Reason for failure: d6b55b9d5e Unified tool line summary color matching, non-running kindLabel changed to Secondary
    // (text-foreground-subtle); The notification row reuses ToolLayout, which is the same family as the tool row and is no longer a Tertiary.
    await captureThemes(
      "notification row",
      NOTIFICATION_ROW,
      "Workflow completed",
      "--color-foreground-subtle",
    );

    // Complete the card: kind, name, four-digit number label. Read after the number counting animation ends.
    const card = await $(COMPLETION_CARD);
    await card.waitForDisplayed({ timeout: 60000 });
    await browser.waitUntil(
      async () =>
        (await card
          .$('[data-testid="workflow-completion-figure-subagents"]')
          .getAttribute("data-value")) === "3" &&
        (await card
          .$('[data-testid="workflow-completion-figure-phases"]')
          .getAttribute("data-value")) === "2",
      { timeout: 10000, timeoutMsg: "the completion card subagent / phase numbers are not 3 / 2" },
    );
    const cardText = await readTextContent(COMPLETION_CARD);
    expect(cardText).toContain("Workflow completed");
    expect(cardText).toContain(RUN_NAME);
    expect(
      await readTextContent(`${COMPLETION_CARD} [data-testid="workflow-completion-figures"]`),
    ).toEqual(expect.stringMatching(/time[\s\S]*tokens[\s\S]*subagents[\s\S]*phases/i));
    expect(await readCjk(COMPLETION_CARD)).toEqual([]);
    await captureThemes(
      "completion card",
      COMPLETION_CARD,
      "Workflow completed",
      "--color-foreground",
    );

    // run side panel: two paragraphs in English, the result panel says "Result".
    await card.$('[data-testid="workflow-card-open-details"]').click();
    await $(RUN_PHASES).waitForDisplayed({ timeout: 60000 });
    const paneSelector = `div[data-workflow-run-id="${runId}"]:has(${RUN_PHASES})`;
    const toggles = await browser.execute(
      (selector: string) =>
        Array.from(
          document.querySelectorAll(`${selector} [data-testid="workflow-run-phase-toggle"]`),
        ).map((toggle) => toggle.textContent ?? ""),
      RUN_PHASES,
    );
    expect(toggles).toEqual([
      expect.stringContaining("Research"),
      expect.stringContaining("Digest"),
    ]);
    expect(await readTextContent(paneSelector)).toContain("Result");
    expect(await readCjk(paneSelector)).toEqual([]);
    await captureThemes("run pane", RUN_PHASES, "Research", "--color-foreground");
  });

  it("DWI-02 The same batch of interfaces draw dark tokens under a dark theme: the background and text are different from the light color, and the contrast of the text is enough to read.", async function () {
    expect([...paints.keys()].sort()).toEqual([
      "completion card",
      "notification row",
      "run card",
      "run pane",
      "window",
    ]);
    const failures: string[] = [];
    for (const [surface, { token, "pixcode-light": light, "pixcode-dark": dark }] of paints) {
      const describePaint = JSON.stringify({ light, dark });
      if (!dark.rootClass.split(" ").includes("dark")) {
        failures.push(`${surface}: root node has no dark class in dark mode ${describePaint}`);
      }
      if (light.rootClass.split(" ").includes("dark")) {
        failures.push(
          `${surface}: root node still has the dark class in light mode ${describePaint}`,
        );
      }
      if (relativeLuminance(dark.background) >= 0.1) {
        failures.push(`${surface}: dark background is not dark enough ${describePaint}`);
      }
      if (relativeLuminance(light.background) <= 0.6) {
        failures.push(`${surface}: light background is not light enough ${describePaint}`);
      }
      if (relativeLuminance(dark.foreground) <= relativeLuminance(dark.background)) {
        failures.push(
          `${surface}: text is not brighter than the background in dark mode ${describePaint}`,
        );
      }
      for (const [theme, paint] of [
        ["light", light],
        ["dark", dark],
      ] as const) {
        // The text drawn is the declared token (the tolerance after synthesis is 3, and there is a rounding error in canvas conversion).
        const expected = paint.textTokens[token];
        if (paint.foreground.some((channel, index) => Math.abs(channel - expected[index]!) > 3)) {
          failures.push(`${surface}: ${theme} text is not ${token} ${describePaint}`);
        }
        // Primary is the main reading text, which must be enough to read; Secondary/Tertiary is a weakened text in design, and does not apply to this lower limit.
        const ratio = contrastRatio(paint.foreground, paint.background);
        if (token === "--color-foreground" && ratio < 4.5) {
          failures.push(`${surface}: ${theme} contrast ${ratio.toFixed(2)} < 4.5 ${describePaint}`);
        }
      }
    }
    // The confirmation window is opaque `bg-popover`: the background should be resolved exactly to the token of the current theme, rather than a hard-coded color.
    const windowPaint = paints.get("window")!;
    for (const paint of [windowPaint["pixcode-light"], windowPaint["pixcode-dark"]]) {
      if (paint.background.some((channel, index) => channel !== paint.popoverToken[index])) {
        failures.push(`window: background does not equal --color-popover ${JSON.stringify(paint)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
