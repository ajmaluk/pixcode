import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, join } from "node:path";
import {
  TID_WORKSPACE_MORE_BUTTON,
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl } from "#e2e/helpers/web-remote-unread";
import { DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
  getV4ConversationState,
  setV4ComposerText,
  getV4Messages,
  getV4ComposerAttachments,
  getV4ComposerBackgroundWorkCounts,
  pasteV4ComposerImageAttachment,
  E2E_REPLY_TOKEN,
  waitForV4AssistantMessageContaining,
  waitForV4PermissionDialog,
  approveV4Permission,
} from "#e2e/helpers/v4-conversation";

describe("Restart a single task running instance", () => {
  let webBrowser: Browser | undefined;
  let mobile: Page | undefined;
  let fixtureServer: Server;
  let fixtureUrl: string;
  before(async () => {
    fixtureServer = createServer((_request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(
        '<!doctype html><title>Session Browser Restart</title><label>State <input id="state"></label>',
      );
    });
    await new Promise<void>((resolve) => fixtureServer.listen(0, "127.0.0.1", resolve));
    fixtureUrl = `http://127.0.0.1:${(fixtureServer.address() as AddressInfo).port}/restart`;
  });
  after(async () => {
    if (mobile && process.env.PIXCODE_E2E_ARTIFACT_DIR)
      await mobile
        .screenshot({ path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "SLR-mobile.png") })
        .catch(() => undefined);
    await webBrowser?.close();
    await browser.electron.execute((electron, url) => {
      for (const guest of electron.webContents.getAllWebContents()) {
        if (!guest.isDestroyed() && guest.getURL() === url)
          guest.close({ waitForBeforeUnload: false });
      }
    }, fixtureUrl);
    if (fixtureServer?.listening)
      await new Promise<void>((resolve, reject) =>
        fixtureServer.close((error) => (error ? reject(error) : resolve())),
      );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it("SLR01–03/05/06/09–11 Menu, /reload and phone restart to retain history and web pages, close related tasks", async function () {
    this.timeout(480000);
    await prepareV4ConversationE2E();
    const marker = `E2E_SESSION_RESTART_${Date.now()}`;
    await sendV4Prompt(`${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    await waitForUpstreamNetworkCapture(marker);
    await waitForV4ConversationState(
      (s) => s.state === "idle",
      "First turn did not complete",
      90000,
    );
    const sessionId = (await getV4ConversationState()).taskId;
    if (!sessionId) throw new Error("Missing persistent task identity");
    const selector = `[data-session-id="${sessionId}"]`;
    const pairingUrl = await obtainUnreadPairingUrl(
      new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
    );
    webBrowser = await chromium.launch({
      executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE,
      headless: true,
      args: ["--no-sandbox"],
    });
    const context = await webBrowser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(context);
    mobile = await context.newPage();
    const project = `[data-project-name="${basename(DEFAULT_WORKSPACE)}"]`;
    await openMobilePairingPage(mobile, pairingUrl, {
      artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
      caseMarker: "SLR03",
      phase: "restart",
      readySelector: project,
    });
    const toggle = mobile.locator(project).getByTestId("virtual-project-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.tap();
    await mobile.getByTestId(testId(TID_TASK_ITEM, sessionId)).first().tap();
    await mobile.locator(selector).waitFor();
    await browser.execute(observeLifecycleBanners);
    await mobile.evaluate(observeLifecycleBanners);
    // The title entry remains in the existing draft; both real clients must switch to the new instance.
    await setV4ComposerText("draft retained during restart");
    await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
    // The window where the title is still flying must be hit, and the restart after normal completion cannot be counted as canceling the overwrite.
    const titleRequests = await getUpstreamRequestEvidence({
      includeTitle: true,
      includes: [marker, "Generate a concise title"],
    });
    expect(titleRequests).toHaveLength(1);
    expect(titleRequests[0]?.status).toBe("pending");
    expect(titleRequests[0]?.fixtureId).toBe("conversation-session-stop-empty-title-sidecar");
    await $('[data-testid="task-restart"]').click();
    await browser.waitUntil(
      async () =>
        (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(selector).getAttribute("data-session-generation")) >= 2,
      { timeout: 60000 },
    );
    await waitForV4ComposerText("draft retained during restart", "Menu restart lost the draft");
    await mobile.waitForFunction((query) => {
      const pane = document.querySelector(query);
      return (
        pane?.getAttribute("data-session-lifecycle") === "ready" &&
        Number(pane.getAttribute("data-session-generation")) >= 2
      );
    }, selector);
    // AppSlashCommand is an operation menu: the text and attachments are not used as parameters, and the restart option should not be hidden.
    const userRows = await getV4Messages("user");
    const requestsBeforeReload = await getUpstreamRequestRecordCount();
    await pasteV4ComposerImageAttachment("e2e-reload-draft.png");
    await browser.waitUntil(
      async () => (await getV4ComposerAttachments())[0]?.uploadStatus === "ready",
      { timeout: 30000 },
    );
    const attachments = await getV4ComposerAttachments();
    await setV4ComposerText("retained body /reload");
    const reloadOption = $('[data-option-id="app-slash:reload"]');
    await reloadOption.waitForDisplayed({ timeout: 10000 });
    expect(await reloadOption.getText()).toContain("/reload");
    expect(await reloadOption.getText()).toContain(
      "Reload the task runtime, preserving history and stopping current execution.",
    );
    await reloadOption.click();
    await browser.waitUntil(
      async () =>
        (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(selector).getAttribute("data-session-generation")) >= 3,
      { timeout: 60000 },
    );
    await waitForV4ComposerText("retained body ", "Panel restart did not retain the body");
    expect(await getV4ComposerAttachments()).toEqual(attachments);
    expect(await getV4Messages("user")).toEqual(userRows);
    await setV4ComposerText("keyboard retained body /reload");
    await reloadOption.waitForDisplayed({ timeout: 10000 });
    await browser.keys("Enter");
    await browser.waitUntil(
      async () =>
        (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(selector).getAttribute("data-session-generation")) >= 4,
      { timeout: 60000 },
    );
    await waitForV4ComposerText(
      "keyboard retained body ",
      "Keyboard-selected restart did not retain the body",
    );
    expect(await getV4ComposerAttachments()).toEqual(attachments);
    await $("[data-composer-attachment-remove]").click();
    await setV4ComposerText("");
    await sendV4Prompt("/reload");
    await waitForV4ComposerText("", "Local restart command was not consumed");
    await browser.waitUntil(
      async () => {
        const current = await $(selector);
        return (
          (await current.getAttribute("data-session-id")) === sessionId &&
          (await current.getAttribute("data-session-lifecycle")) === "ready" &&
          Number(await current.getAttribute("data-session-generation")) >= 5
        );
      },
      { timeout: 60000, timeoutMsg: "New instance of the same task is not ready" },
    );
    await mobile.waitForFunction((query) => {
      const pane = document.querySelector(query);
      return (
        pane?.getAttribute("data-session-lifecycle") === "ready" &&
        Number(pane.getAttribute("data-session-generation")) >= 5
      );
    }, selector);
    // The phone selects the same AppSlashCommand using a real touch screen; drafts belong to the phone and should not be synced to the desktop.
    const mobileInput = mobile.getByTestId(TID_V4_COMPOSER_INPUT);
    await mobileInput.fill("mobile retained body /reload");
    const mobileReload = mobile.locator('[data-option-id="app-slash:reload"]');
    await mobileReload.waitFor();
    expect(await mobileReload.innerText()).toContain("/reload");
    expect(await mobileReload.innerText()).toContain(
      "Reload the task runtime, preserving history and stopping current execution.",
    );
    await mobileReload.tap();
    await mobile.waitForFunction((query) => {
      const pane = document.querySelector(query);
      return (
        pane?.getAttribute("data-session-lifecycle") === "ready" &&
        Number(pane.getAttribute("data-session-generation")) >= 6
      );
    }, selector);
    expect(await mobileInput.innerText()).toBe("mobile retained body ");
    await mobileInput.fill("");
    await browser.waitUntil(
      async () =>
        (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(selector).getAttribute("data-session-generation")) >= 6,
      { timeout: 60000 },
    );
    expect(await getV4Messages("user")).toEqual(userRows);
    expect(await getUpstreamRequestRecordCount()).toBe(requestsBeforeReload);
    // The actual running model streams and queues belong to old instances; the mobile phone initiates a restart and the desktop is passively restored.
    await sendV4Prompt(`E2E_SESSION_RESTART_RUNNING: Keep streaming until cancelled.`);
    await waitForUpstreamNetworkRequestStarted("E2E_SESSION_RESTART_RUNNING");
    await waitForV4ConversationState(
      (s) => s.state === "streaming",
      "Did not enter generating",
      30000,
    );
    await sendV4Prompt("E2E_SESSION_RESTART_QUEUED: this input must be discarded by restart.");
    await waitForV4ConversationState((s) => s.queueCount === 1, "Input was not queued", 30000);
    await mobile.getByTestId(TID_WORKSPACE_MORE_BUTTON).tap();
    await mobile.getByTestId("task-restart").tap();
    await browser.waitUntil(
      async () =>
        (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(selector).getAttribute("data-session-generation")) >= 7,
      { timeout: 60000 },
    );
    await waitForV4ConversationState(
      (s) => s.state === "idle" && s.queueCount === 0,
      "Old execution or queue is still active after restart",
      30000,
    );
    await mobile.waitForFunction((query) => {
      const pane = document.querySelector(query);
      return (
        pane?.getAttribute("data-session-lifecycle") === "ready" &&
        Number(pane.getAttribute("data-session-generation")) >= 7
      );
    }, selector);
    const next = `${marker}_NEXT`;
    await sendV4Prompt(`${next}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    const nextRequest = await waitForUpstreamNetworkCapture(next);
    expect(JSON.stringify(nextRequest.requestJson)).not.toContain("/reload");
    expect(JSON.stringify(nextRequest.requestJson)).not.toContain("E2E_SESSION_RESTART_QUEUED");
    await waitForV4ConversationState(
      (s) => s.state === "idle",
      "Follow-up after restart failed",
      90000,
    );
    await expect($("body")).toHaveText(expect.stringContaining(marker));
    // The fact that the parent turn has ended does not mean that the background subagent has ended; both client portals must close it.
    for (const [index, source] of ["desktop", "mobile"].entries()) {
      const ownerMarker = `E2E_OWNED_RESTART_${source.toUpperCase()}`;
      await sendV4Prompt(`${ownerMarker}: start the requested background agent.`);
      await waitForUpstreamNetworkRequestStarted(`${ownerMarker}_CHILD`);
      await waitForV4ConversationState(
        (state) => state.state === "idle",
        "Parent task did not finish",
        60000,
      );
      await browser.waitUntil(
        async () => (await getV4ComposerBackgroundWorkCounts())?.subagentCount === 1,
        { timeout: 30000, timeoutMsg: "Background subagent did not stay running" },
      );
      // row id is the projection serial number, which can be changed after the snapshot is reconstructed; verify that the text and sequence are visible to the user.
      const history = (await getV4Messages("user")).map(({ text }) => text);
      if (source === "desktop") {
        await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
        await $('[data-testid="task-restart"]').click();
      } else {
        await mobile.getByTestId(TID_WORKSPACE_MORE_BUTTON).tap();
        await mobile.getByTestId("task-restart").tap();
      }
      const generation = 8 + index;
      await browser.waitUntil(
        async () =>
          (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
          Number(await $(selector).getAttribute("data-session-generation")) >= generation,
        { timeout: 60000, timeoutMsg: "Did not recover after the owning work closed" },
      );
      await browser.waitUntil(
        async () => ((await getV4ComposerBackgroundWorkCounts())?.subagentCount ?? 0) === 0,
        { timeout: 30000, timeoutMsg: "A running subagent is still shown after restart" },
      );
      await mobile.waitForFunction(
        ({ query, generation }) => {
          const pane = document.querySelector(query);
          const counter = pane?.querySelector("[data-background-subagent-count]");
          return (
            pane?.getAttribute("data-session-lifecycle") === "ready" &&
            Number(pane.getAttribute("data-session-generation")) >= generation &&
            Number(counter?.getAttribute("data-background-subagent-count") ?? 0) === 0
          );
        },
        { query: selector, generation },
      );
      expect((await getV4Messages("user")).map(({ text }) => text)).toEqual(history);
      const previousReply = (await getV4Messages("assistant")).at(-1)?.id;
      await sendV4Prompt(`${marker}_NEXT: Reply with exactly "${E2E_REPLY_TOKEN}".`);
      // It may also be temporarily idle before being sent into the queue; new replies must be observed, and old idle cannot be regarded as completion of renewal.
      await browser.waitUntil(
        async () => {
          const reply = (await getV4Messages("assistant")).at(-1);
          return Boolean(
            reply && reply.id !== previousReply && reply.text.includes(E2E_REPLY_TOKEN),
          );
        },
        { timeout: 60000, timeoutMsg: "No new reply was received after closing the subagent" },
      );
      await waitForV4ConversationState(
        (state) => state.state === "idle",
        "Cannot send a follow-up after closing the subagent",
        60000,
      );
    }
    // Three real Browser JS calls span desktop and mobile phone restarts, proving that the web page is retained and the new instance can continue to be controlled.
    let guestId: number | undefined;
    for (const source of ["desktop", "mobile", "after"] as const) {
      const browserMarker = `E2E_BROWSER_RESTART_${source.toUpperCase()}`;
      await sendV4Prompt(
        `${browserMarker}: use the browser. E2E_BROWSER_FIXTURE_URL:${fixtureUrl}`,
      );
      await waitForV4PermissionDialog();
      await approveV4Permission();
      await waitForV4AssistantMessageContaining(`${browserMarker}_DONE`, 90000);
      await waitForV4ConversationState(
        (state) => state.state === "idle",
        "Browser operation did not complete",
        60000,
      );
      const before = await readRestartBrowser(fixtureUrl);
      expect(before).toHaveLength(1);
      expect(before[0]?.value).toBe(source);
      if (guestId !== undefined) expect(before[0]?.id).toBe(guestId);
      guestId = before[0]?.id;
      if (source === "desktop") {
        // Must be renewed before restarting/releasing; explicit user tab re-claiming cannot override ambient queries for controlled pages.
        const ambientMarker = "E2E_BROWSER_AMBIENT_NEXT";
        await sendV4Prompt(`${ambientMarker}: report browser context.`);
        await waitForV4AssistantMessageContaining(`${ambientMarker}_DONE`, 60000);
        await waitForV4ConversationState(
          (state) => state.state === "idle",
          "Ambient follow-up did not complete",
          60000,
        );
        await waitForUpstreamNetworkCapture(ambientMarker);
        const requests = await getUpstreamRequestEvidence({
          lastUserMessageIncludes: [ambientMarker],
        });
        const request = requests.find((entry) => entry.fixtureId === "browser-ambient-next");
        expect(request).toBeDefined();
        const wire = JSON.stringify(request!.requestJson);
        expect(wire).toContain("ambient-ui-state");
        expect(wire).toContain("browser open with 1 tab");
        expect(wire).toContain(`Current URL: ${fixtureUrl}`);
        expect(await readRestartBrowser(fixtureUrl)).toEqual(before);
      }
      if (source === "after") break;
      const generation = Number(await $(selector).getAttribute("data-session-generation"));
      if (source === "desktop") {
        await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
        await $('[data-testid="task-restart"]').click();
      } else {
        await mobile.getByTestId(TID_WORKSPACE_MORE_BUTTON).tap();
        await mobile.getByTestId("task-restart").tap();
      }
      await browser.waitUntil(
        async () =>
          (await $(selector).getAttribute("data-session-lifecycle")) === "ready" &&
          Number(await $(selector).getAttribute("data-session-generation")) > generation,
        { timeout: 60000, timeoutMsg: "Failed to release browser control resources" },
      );
      await mobile.waitForFunction(
        ({ query, generation }) => {
          const pane = document.querySelector(query);
          return (
            pane?.getAttribute("data-session-lifecycle") === "ready" &&
            Number(pane.getAttribute("data-session-generation")) > generation
          );
        },
        { query: selector, generation },
      );
      expect(await readRestartBrowser(fixtureUrl)).toEqual(before);
    }
    await setV4ComposerText("/plan");
    const planOption = $('[data-option-id="app-slash:plan"]');
    await planOption.waitForDisplayed();
    expect(await planOption.getText()).toContain("/plan");
    await browser.keys("Escape");
    await setV4ComposerText("");
    expect(await browser.execute(readLifecycleBannerCount)).toBe(0);
    expect(await mobile.evaluate(readLifecycleBannerCount)).toBe(0);
    for (const theme of ["light", "dark"]) {
      await browser.execute((value) => {
        const actions = (
          window as typeof window & { __testActions?: { setTheme?: (theme: string) => void } }
        ).__testActions;
        if (!actions?.setTheme) throw new Error("Missing theme test entry");
        actions.setTheme(value);
      }, theme);
      await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
      await $('[data-testid="task-restart"]').waitForDisplayed();
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `SLR-menu-${theme}.png`),
      );
      // Modal menus disable page hits; click outside the menu with a real pointer to close, and then wait for the close state.
      await browser.action("pointer").move({ x: 1100, y: 400 }).down().up().perform();
      await $('[data-testid="task-restart"]').waitForDisplayed({ reverse: true });
      await setV4ComposerText("/reload");
      await reloadOption.waitForDisplayed();
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `SLR-reload-${theme}.png`),
      );
      await browser.keys("Escape");
      await setV4ComposerText("");
    }
  });
});

// Observe the entire real restart process and cannot just assert that the prompt has disappeared after ready.
function observeLifecycleBanners() {
  const target = window as typeof window & { __lifecycleBannerCount?: number };
  target.__lifecycleBannerCount = 0;
  new MutationObserver(() => {
    if (document.querySelector('[data-testid="session-restarting"]'))
      target.__lifecycleBannerCount! += 1;
  }).observe(document.body, { childList: true, subtree: true });
  if (document.querySelector('[data-testid="session-restarting"]'))
    target.__lifecycleBannerCount! += 1;
}
function readLifecycleBannerCount() {
  return (window as typeof window & { __lifecycleBannerCount?: number }).__lifecycleBannerCount;
}

function readRestartBrowser(url: string): Promise<Array<{ id: number; value: string }>> {
  return browser.electron.execute(async (electron, targetUrl) => {
    const guests = electron.webContents
      .getAllWebContents()
      .filter((guest) => !guest.isDestroyed() && guest.getURL() === targetUrl);
    return await Promise.all(
      guests.map(async (guest) => ({
        id: guest.id,
        value: (await guest.executeJavaScript("document.querySelector('#state')?.value")) as string,
      })),
    );
  }, url) as unknown as Promise<Array<{ id: number; value: string }>>;
}
