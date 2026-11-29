// PLM-EXT-2B: Extension view, context composition and generation rate (docs/plugins/extension-host.md §7.2, §8, §9, §10, §15, §16.11).
// Isolated HOME: The fixture plug-in is copied to E2E HOME and loaded via plugins.dirs in ~/.pixcode/cli/config.json.
// Send the message to replay: E2E_PROVIDER_REPLAY_FIXTURE_PATH points to common.json and plugin-extension-views.json,
// The prompt word contains E2E_SLOW_STREAM, which hits the existing controlled slow flow (8s / 16s / 24s, one paragraph of text each, and ends in 90s).
// Runtime evidence is taken from the Main log (E2E_VIEW_* written with the [extension-host] / [extensions] prefix and fixture) and the DOM of the view page.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { TID_CHAT_CONTEXT_USAGE_TRIGGER, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  getE2EAppDataPaths,
  setCurrentElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  clickSlot,
  closeActiveSidePaneTab,
  createExtensionLog,
  openLauncher,
  openLauncherView,
  readActiveSidePaneTab,
  readSlot,
  readViewPane,
  waitForSlot,
  waitForViewPage,
  waitForViewPane,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
  ensureUpstreamModelForE2E,
} from "#e2e/helpers/upstream-provider";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Model,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-2B";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(process.cwd(), "test/e2e/fixtures/fs/plugins/plugin-extension-views");
const PLUGINS = ["e2e-ext-view", "e2e-ext-factory"];
const VIEW_PLUGIN = "e2e-ext-view@inline";
const CONTEXT_VIEW = `${VIEW_PLUGIN}/context`;
const FACTORY_VIEW = "e2e-ext-factory@inline/factory";
const TPS_ITEM = `${VIEW_PLUGIN}/tps`;
const SILENT_ITEM = `${VIEW_PLUGIN}/silent`;
/** usage reported by slow flow fixtures for provider-basic (same as original PLM-EXT-2C). */
const SLOW_STREAM_USAGE = { input: 120, output: 12 };
const PROMPT = `E2E_SLOW_STREAM E2E_EXT_VIEW_TPS: Reply with exactly "deepseek-e2e-ok" and no other text.`;

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();

/** "Used" of the App input box usage circle: the first number in aria-label "Context usage N / total amount M" / "Context usage N of M". */
async function readComposerContextUsed(): Promise<number | null> {
  const label = await browser.execute(
    (id) =>
      document.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.getAttribute("aria-label"),
    TID_CHAT_CONTEXT_USAGE_TRIGGER,
  );
  const first = label?.match(/\d[\d,.\s]*/)?.[0];
  return first ? Number(first.replace(/\D/g, "")) : null;
}

function fixtureHome(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-views");
}

async function seedExtensionFixtures(): Promise<void> {
  const target = fixtureHome();
  await mkdir(target, { recursive: true });
  for (const name of PLUGINS) {
    await cp(join(FIXTURE_ROOT, name), join(target, name), { recursive: true, force: true });
  }
  await writePluginDirsConfig(
    PLUGINS.map((name) => join(target, name)),
    PLUGINS.map((name) => `${name}@inline`),
  );
}

/** Renderer's screen session report log (`[extension-slots] workbench report {...}`), in order of appearance. */
function parseWorkbenchReports(
  lines: readonly string[],
): Array<{ sessions: number; drafts: number }> {
  const marker = "[extension-slots] workbench report ";
  return lines
    .filter((line) => line.includes(marker))
    .map((line) => JSON.parse(line.slice(line.indexOf(marker) + marker.length)));
}

/** Rendering results reported by the fixture page (JSON after E2E_VIEW_RENDERED). */
async function readRenderedReports(): Promise<Array<Record<string, unknown>>> {
  return (await log.lines())
    .filter((line) => line.includes("E2E_VIEW_RENDERED "))
    .map((line) => JSON.parse(line.slice(line.indexOf("{", line.indexOf("E2E_VIEW_RENDERED")))));
}

describe("PLM-EXT-2B extended view, context composition and generation rate", () => {
  after(async () => {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-2b-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await clearAppData();
  });

  it("Draft preview, model change, generation rate, views.open, writing method 2 and extended process replacement", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedExtensionFixtures();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setCurrentElectronRendererContentSize(1400, 900);
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await log.waitFor(
      (line) => line.includes(`[${VIEW_PLUGIN}] activated in`),
      "the view fixture should activate",
      60000,
    );
    evidence.notDeclared = await log.waitFor(
      (line) => line.includes("E2E_VIEW_OPEN_NOT_DECLARED"),
      "views.open with an undeclared id should fail locally",
    );
    expect(evidence.notDeclared).toContain("E2E_VIEW_OPEN_NOT_DECLARED not-declared");
    await waitForSlot(TPS_ITEM, (slot) => slot.text.includes("E2E tps"), "tps slot idle text");
    // Caused by PLM-EXT-2C Assertion: Slot entries declared in the manifest but with extensions that never set text are not shown (§6).
    expect(await readSlot(SILENT_ITEM)).toBeNull();

    // (a) Draft: Open the view from the "Extended" section of the startup page, and the tab displays the preview of the first request.
    await openLauncherView(`${VIEW_PLUGIN}/open-view`);
    const pane = await waitForViewPane(
      CONTEXT_VIEW,
      (item) => item.phase === "running" && item.displayed,
      "context view should be running",
    );
    evidence.draftPane = pane;
    expect(pane.scope).toBe("session");
    expect(pane.gen).toBe("1");
    // The first way to write the open callback (§16.11): it is called once when the instance is opened, and the scope is consistent with the tab page.
    evidence.didOpen = await log.waitFor(
      (line) => line.includes(`E2E_VIEW_DID_OPEN instance=${pane.instance}`),
      "onDidOpen should run when the view instance opens",
    );
    expect(evidence.didOpen).toContain("scope=session");
    const draftPage = await waitForViewPage(
      CONTEXT_VIEW,
      (page) => page.dataset.phase === "draft-preview",
      "the draft view should show the draft preview",
    );
    evidence.draftPage = draftPage;
    const categories = (draftPage.dataset.categories ?? "").split(",");
    expect(categories).toContain("system_prompt");
    expect(categories).toContain("system_tool_schemas");
    // Reason: PLM-EXT-2C asserts: the category of context.get has entries (tool name, skill name, instruction file).
    evidence.draftItems = draftPage.dataset.items;
    expect(Number(draftPage.dataset.items)).toBeGreaterThan(0);
    const draftReport = (await readRenderedReports()).find(
      (report) => report.phase === "draft-preview",
    );
    evidence.draftReport = draftReport;
    expect(Number(draftReport?.systemPromptTokens)).toBeGreaterThan(0);
    expect(Number(draftReport?.systemToolTokens)).toBeGreaterThan(0);
    const draftSessionId = draftPage.dataset.sessionId ?? "";
    expect(draftSessionId).toMatch(/^sess_/);
    // Rehearsing has no side effects: the draft is still a draft, and the session is not in the task list.
    const afterPreview = await getV4PaneSnapshot();
    evidence.afterPreviewPane = afterPreview.sessionId;
    expect(afterPreview.sessionId === null || afterPreview.sessionId === "draft").toBe(true);
    expect(await $(`[data-testid="${testId(TID_TASK_ITEM, draftSessionId)}"]`).isExisting()).toBe(
      false,
    );
    expect(await readActiveSidePaneTab()).toBe(`extension-view:${CONTEXT_VIEW}`);

    // (b) Changing the model in the draft: Window Host sends a new context.onDidChange, and the view re-previews based on the new model.
    const firstModel = draftPage.dataset.model ?? "";
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "");
    const switchedPage = await waitForViewPage(
      CONTEXT_VIEW,
      (page) => page.dataset.model === UPSTREAM_SECONDARY_MODEL,
      "the view should show the newly selected draft model",
    );
    evidence.modelSwitch = { from: firstModel, to: switchedPage.dataset.model };
    expect(switchedPage.dataset.phase).toBe("draft-preview");
    expect(firstModel).not.toBe(UPSTREAM_SECONDARY_MODEL);
    evidence.draftModelChangeLog = await log.waitFor(
      (line) => line.includes("context changed by draft model"),
      "the window host should report the draft model change",
    );

    // (c) Send a message: composer.status displays the estimated tok/s during the streaming phase, and changes to the exact value after the end.
    // At the same time, the handover of the first forensic draft: from sending to the pane to a formal session, the session remains in the screen session report (§16.11).
    const linesBeforeSend = (await log.lines()).length;
    await sendV4Prompt(PROMPT);
    const streaming = await waitForSlot(
      TPS_ITEM,
      (slot) => slot.label.includes("E2E_TPS streaming"),
      "composer.status should show a streaming tok/s",
      90000,
    );
    evidence.streaming = streaming;
    expect(streaming.text).toMatch(/\d+\.\d{2} tok\/s/);
    // During the streaming period, the contribution table only performs increments: record the number of snapshot log lines at this moment and compare them at the end.
    const snapshotLinesBefore = (await log.lines()).filter((line) =>
      line.includes("contributions snapshot"),
    ).length;
    const final = await waitForSlot(
      TPS_ITEM,
      (slot) => slot.label.includes("E2E_TPS final"),
      "composer.status should switch to the final tok/s",
      150000,
    );
    evidence.final = final;
    expect(final.text).toMatch(/\d+\.\d{2} tok\/s/);
    // The reason is that PLM-EXT-2C asserts that the final event contains the model of this request (the model changed in the draft), the service provider's output token, and the first token time.
    expect(final.label).toContain(UPSTREAM_SECONDARY_MODEL);
    expect(final.label).toMatch(new RegExp(`out=${SLOW_STREAM_USAGE.output} ttft=\\d+`));
    const snapshotLinesAfter = (await log.lines()).filter((line) =>
      line.includes("contributions snapshot"),
    ).length;
    evidence.snapshotLinesDuringStream = snapshotLinesAfter - snapshotLinesBefore;
    expect(snapshotLinesAfter - snapshotLinesBefore).toBe(0);
    evidence.tpsLog = (await log.lines()).filter((line) => line.includes("E2E_VIEW_TPS"));
    await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "the draft should become a session after the first send",
      60000,
    );
    await log.waitFor(
      (line) => line.includes('[extension-slots] workbench report {"sessions":1,"drafts":0}'),
      "the workbench report should switch from the draft to the session",
    );
    const handoffLines = (await log.lines()).slice(linesBeforeSend);
    const handoffReports = parseWorkbenchReports(handoffLines);
    evidence.handoffReports = handoffReports;
    evidence.handoffWorkbenchEvents = handoffLines.filter((line) =>
      line.includes("E2E_VIEW_WORKBENCH"),
    );
    // Before fix: After the warm-up session is promoted and about 260ms before the official sessionId arrives, the report is empty (sessions=0).
    expect(handoffReports.length).toBeGreaterThan(0);
    expect(handoffReports.every((report) => report.sessions === 1)).toBe(true);
    expect(handoffLines.some((line) => line.includes("E2E_VIEW_WORKBENCH []"))).toBe(false);
    const requestPage = await waitForViewPage(
      CONTEXT_VIEW,
      (page) =>
        page.dataset.phase === "request" && (page.dataset.categories ?? "").includes("messages"),
      "the view should refresh to the request composition with messages",
      120000,
    );
    evidence.requestPage = requestPage;
    expect(requestPage.dataset.sessionId).toBe(draftSessionId);
    // Originally due to PLM-EXT-2C assertion (§11 total alignment): providerContextTokens of context.get is equal to the "used" of the input box ring,
    // Both are calculated by the CLI using the same function and the same service provider usage (input + output of this reply).
    const providerPage = await waitForViewPage(
      CONTEXT_VIEW,
      (page) => page.dataset.phase === "request" && Boolean(page.dataset.providerContextTokens),
      "context.get should carry providerContextTokens after the provider usage arrives",
      120000,
    );
    let ringUsed: number | null = null;
    await browser.waitUntil(
      async () => {
        ringUsed = await readComposerContextUsed();
        return ringUsed === SLOW_STREAM_USAGE.input + SLOW_STREAM_USAGE.output;
      },
      { timeout: 30000, interval: 300, timeoutMsg: "the composer ring should show the usage" },
    );
    evidence.providerContextTokens = { page: providerPage.dataset.providerContextTokens, ringUsed };
    expect(Number(providerPage.dataset.providerContextTokens)).toBe(ringUsed);
    const afterSend = await readViewPane(CONTEXT_VIEW);
    // The tab is retained after the first message is sent from the draft and the instance is not rebuilt (same session).
    expect(afterSend?.instance).toBe(pane.instance);

    // (d) Call views.open in the command: first switch to another tab, then click composer.status, and the tab page will return to the foreground.
    await openLauncher();
    expect(await readActiveSidePaneTab()).not.toBe(`extension-view:${CONTEXT_VIEW}`);
    await clickSlot(TPS_ITEM);
    await browser.waitUntil(
      async () => (await readActiveSidePaneTab()) === `extension-view:${CONTEXT_VIEW}`,
      { timeout: 20000, timeoutMsg: "views.open should focus the context view tab" },
    );
    evidence.openedByCommand = await log.waitFor(
      (line) => line.includes("E2E_VIEW_OPENED_BY_COMMAND"),
      "the command should finish after the ack",
    );
    expect(evidence.openedByCommand).toContain("scope=session");
    evidence.openAck = await log.waitFor(
      (line) => line.includes("views.open acked") && line.includes("ok=true"),
      "the window host should log the views.open ack",
    );

    // App environment (§16.11): When activated, env.get gets the language reported by Renderer; env.onDidChange after subscription
    // The first event is this current value; it will be received again after the use case switches to zh-CN.
    const envGet = await log.waitFor(
      (line) => line.includes("E2E_VIEW_ENV_GET"),
      "env.get should settle during activation",
    );
    evidence.envGet = envGet;
    const envEvents = (await log.lines()).filter((line) => line.includes("E2E_VIEW_ENV_CHANGED"));
    evidence.envInitial = envEvents[0];
    if (envGet.includes("locale=")) {
      const activationLocale = envGet.slice(envGet.indexOf("locale=") + "locale=".length).trim();
      expect(envEvents[0]).toContain(`E2E_VIEW_ENV_CHANGED locale=${activationLocale}`);
    } else {
      // env.get throws host-unavailable when the Renderer has not yet reported, and the first event is pushed when the report arrives.
      expect(envGet).toContain("E2E_VIEW_ENV_GET error=host-unavailable");
      expect(envEvents.length).toBeGreaterThan(0);
    }
    expect(envEvents.some((line) => line.includes("E2E_VIEW_ENV_CHANGED locale=zh-CN"))).toBe(true);

    // (g) Dark and light themes, Chinese and English screenshots: view label and composer.status.
    const linesBeforeLocaleSwitch = (await log.lines()).length;
    const screenshots: string[] = [];
    for (const [locale, theme] of [
      ["zh-CN", "pixcode-light"],
      ["zh-CN", "pixcode-dark"],
      ["en-US", "pixcode-light"],
      ["en-US", "pixcode-dark"],
    ] as const) {
      await setPluginPresentation({ locale, theme, width: 1400, height: 900 });
      // Cause PLM-EXT-2C Assert: The page follows the host's theme and language via hostContext.
      await waitForViewPage(
        CONTEXT_VIEW,
        (page) =>
          page.dataset.phase === "request" &&
          page.dataset.locale === locale &&
          page.dataset.theme === (theme === "pixcode-dark" ? "dark" : "light"),
        `the view should follow ${locale} ${theme}`,
      );
      screenshots.push(await capturePluginManualReview(CASE_ID, `view-${locale}-${theme}`));
    }
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    // After switching the App language, the extension receives env.onDidChange: en-US first, then zh-CN after switching back (only look at the log after the switch).
    await browser.waitUntil(
      async () => {
        const events = (await log.lines())
          .slice(linesBeforeLocaleSwitch)
          .filter((line) => line.includes("E2E_VIEW_ENV_CHANGED"))
          .map((line) => line.slice(line.indexOf("locale=") + "locale=".length).trim());
        evidence.envSwitched = events;
        return events.join(",") === "en-US,zh-CN";
      },
      {
        timeout: 20000,
        interval: 500,
        timeoutMsg: "env.onDidChange should follow the app language",
      },
    );

    // (e) Writing method 2: Plug-in its own MCP server, activate it by pressing onView when opening it for the first time.
    await openLauncherView("e2e-ext-factory@inline/open-factory");
    await waitForViewPane(
      FACTORY_VIEW,
      (item) => item.phase === "running" && item.displayed,
      "factory view should be running",
    );
    const factoryPage = await waitForViewPage(
      FACTORY_VIEW,
      (page) => page.text.includes("E2E factory pong"),
      "factory view page should call its own server",
    );
    evidence.factoryPage = factoryPage;
    expect(factoryPage.dataset.scope).toBe("session");
    await log.waitFor(
      (line) => line.includes("[e2e-ext-factory@inline] activating (onView:factory)"),
      "the factory extension should activate on view",
    );
    screenshots.push(await capturePluginManualReview(CASE_ID, "factory-zh-CN-pixcode-light"));

    // (f) Kill the extension process: gen + 1 restart, and the view label is rebuilt according to the new generation.
    await browser.execute((id) => {
      document
        .querySelector<HTMLElement>(`[data-side-pane-tab-id="extension-view:${id}"]`)
        ?.click();
    }, CONTEXT_VIEW);
    const state = JSON.parse(
      await readFile(join(fixtureHome(), "e2e-ext-view-state.json"), "utf8"),
    ) as { pid: number };
    evidence.gen1Pid = state.pid;
    process.kill(state.pid, "SIGKILL");
    const rebuilt = await waitForViewPane(
      CONTEXT_VIEW,
      (item) => item.gen === "2" && item.phase === "running",
      "the view should be rebuilt with gen 2",
      60000,
    );
    evidence.rebuiltPane = rebuilt;
    expect(rebuilt.instance).not.toBe(pane.instance);
    const rebuiltPage = await waitForViewPage(
      CONTEXT_VIEW,
      (page) => page.dataset.phase === "request",
      "the rebuilt view should render the composition again",
    );
    evidence.rebuiltPage = rebuiltPage.dataset;
    screenshots.push(await capturePluginManualReview(CASE_ID, "rebuilt-gen2-zh-CN-pixcode-light"));
    evidence.screenshots = screenshots;

    // Caused by PLM-JARVIS-2 assertion: Turn off the view label and there is no such view in the panel; the extension received onDidClose of this instance.
    await closeActiveSidePaneTab();
    await browser.waitUntil(async () => (await readViewPane(CONTEXT_VIEW)) === null, {
      timeout: 15000,
      interval: 300,
      timeoutMsg: "the context view should close",
    });
    evidence.viewClosed = await log.waitFor(
      (line) => line.includes(`E2E_VIEW_CLOSED instance=${rebuilt.instance}`),
      "the extension should see onDidClose for the closed view",
    );

    evidence.lifecycle = (await log.lines()).filter((line) =>
      /status=|paired|activated|snapshot|static table|declarations|view prepared|view closed|view opened|pump|views\.open|workbench report|env report|E2E_VIEW_(CONTEXT_CHANGED|WORKBENCH|CLOSED|DID_OPEN|ENV)|E2E_FACTORY/.test(
        line,
      ),
    );
  });
});
