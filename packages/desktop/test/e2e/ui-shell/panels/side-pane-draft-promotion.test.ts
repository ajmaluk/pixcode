import { createServer } from "node:http";
import { TID_BROWSER_ADDRESS_INPUT, TID_SIDE_PANE_TOGGLE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { clickCloseButton, openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const PAGE_MARKER = "__pixcodeDraftPromotionMarker";

describe("Side pane draft first migration (manual review)", () => {
  let fixture: Awaited<ReturnType<typeof startPageFixture>>;
  before(async () => {
    fixture = await startPageFixture();
    await prepareV4ConversationE2E();
  });
  after(async () => {
    await fixture?.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SPT-E2E-009: Browser opened in draft remains in new task after launch, sidebar expands, page does not reload and can be closed", async function () {
    this.timeout(150000);
    await openFirstBrowserTab();
    const input = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    await input.waitForDisplayed();
    await input.setValue(fixture.url);
    await browser.keys("Enter");
    await browser.waitUntil(async () => fixture.hits() >= 1, {
      timeoutMsg: "Draft Browser did not load the fixture page",
    });
    const tabId = await activeBrowserTabId();
    const guestId = await markFixtureGuest(fixture.url);
    const hitsBeforeSend = fixture.hits();

    await sendV4Prompt(`E2E_SIDE_PANE_DRAFT_PROMOTION_${Date.now()}`);
    const promoted = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
      "The pane did not switch to the new task after the draft's first input",
      60000,
    );
    expect(promoted.sessionId).toBeTruthy();

    await $(`[data-side-pane-tab-id="${tabId}"]`).waitForDisplayed({
      timeoutMsg: "The draft Browser tab is no longer visible after the first input",
    });
    expect(await activeBrowserTabId()).toBe(tabId);
    expect(await readGuestMarker(guestId)).toBe(true);
    expect(fixture.hits()).toBe(hitsBeforeSend);

    // Main closes the entry and checks owner; the UI shell will remain when the owner is not upgraded.
    await clickCloseButton(tabId);
    await browser.waitUntil(
      async () => !(await $(`[data-side-pane-tab-id="${tabId}"]`).isExisting()),
      {
        timeoutMsg:
          "The Browser tab after the first input cannot be closed; the main owner was not upgraded",
      },
    );
    expect(fixture.hits()).toBe(hitsBeforeSend);
  });

  it("SPT-E2E-010: After the draft is opened in the Browser, the sidebar is closed and then published, the tab is moved to a new task and the sidebar remains closed.", async function () {
    this.timeout(150000);
    await startNewV4Draft();
    const collapsedLabel = await readSidePaneToggleLabel();
    await openFirstBrowserTab();
    const tabId = await activeBrowserTabId();
    await waitForSidePaneToggleLabel(
      (label) => label !== collapsedLabel,
      "The side pane did not expand after opening Browser in the draft",
    );
    await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
    await waitForSidePaneToggleLabel(
      (label) => label === collapsedLabel,
      "Failed to collapse the side pane in the draft",
    );

    await sendV4Prompt(`E2E_SIDE_PANE_DRAFT_PROMOTION_COLLAPSED_${Date.now()}`);
    await waitForPromotedSessionIdle();
    // The Browser instance remains mounted when collapsed; the tab shell appears indicating that the migration and collapsed state have been completed in the same scope submission.
    await $(`[data-side-pane-tab-id="${tabId}"]`).waitForExist({
      timeoutMsg: "The draft Browser tab did not migrate to the new task after the first input",
    });
    expect(await readSidePaneToggleLabel()).toBe(collapsedLabel);

    await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
    await $(`[data-side-pane-tab-id="${tabId}"]`).waitForDisplayed({
      timeoutMsg: "The migrated Browser tab is not visible after expanding",
    });
    expect(await activeBrowserTabId()).toBe(tabId);
    await clickCloseButton(tabId);
    await browser.waitUntil(
      async () => !(await $(`[data-side-pane-tab-id="${tabId}"]`).isExisting()),
      {
        timeoutMsg:
          "The collapsed Browser tab after the first input cannot be closed; the main owner was not upgraded",
      },
    );
  });

  it("SPT-E2E-011: The draft is first launched when there is only a new tab page, the new task does not have any tabs and the sidebar is collapsed", async function () {
    this.timeout(150000);
    await startNewV4Draft();
    const collapsedLabel = await readSidePaneToggleLabel();
    expect(await readSidePaneTabIds()).toEqual([]);
    // Expanding an empty panel will add a new tab to the draft.
    await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
    await browser.waitUntil(async () => (await readSidePaneTabIds()).length === 1, {
      timeoutMsg: "Expanding the empty draft panel did not create a new tab",
    });

    await sendV4Prompt(`E2E_SIDE_PANE_DRAFT_PROMOTION_NEW_TAB_${Date.now()}`);
    await waitForPromotedSessionIdle();
    expect(await readSidePaneTabIds()).toEqual([]);
    expect(await readSidePaneToggleLabel()).toBe(collapsedLabel);
  });
});

async function waitForPromotedSessionIdle(): Promise<void> {
  await waitForV4Pane(
    (snapshot) =>
      Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft" && !snapshot.canStop,
    "The pane did not switch to the new task after the draft's first input and finish the reply",
    60000,
  );
}

async function readSidePaneToggleLabel(): Promise<string> {
  const toggle = $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`);
  await toggle.waitForExist({ timeoutMsg: "The side pane toggle does not exist" });
  const label = await toggle.getAttribute("aria-label");
  if (!label) throw new Error("The side pane toggle is missing its aria-label");
  return label;
}

async function waitForSidePaneToggleLabel(
  predicate: (label: string) => boolean,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(async () => predicate(await readSidePaneToggleLabel()), { timeoutMsg });
}

function readSidePaneTabIds(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-side-pane-tab-id]")).map(
      (element) => element.dataset.sidePaneTabId ?? "",
    ),
  );
}

async function activeBrowserTabId(): Promise<string> {
  const id = await $('[data-side-pane-tab-id^="browser:"][data-state="active"]').getAttribute(
    "data-side-pane-tab-id",
  );
  if (!id) throw new Error("No active Browser tab");
  return id;
}

async function markFixtureGuest(url: string): Promise<number> {
  let guestId = 0;
  await browser.waitUntil(
    async () => {
      guestId = (await browser.electron.execute(
        async (electron, fixtureUrl, marker) => {
          const guest = electron.webContents
            .getAllWebContents()
            .find(
              (contents) =>
                !contents.isDestroyed() &&
                contents.getType() === "webview" &&
                contents.getURL().startsWith(fixtureUrl),
            );
          if (!guest) return 0;
          await guest.executeJavaScript(`window[${JSON.stringify(marker)}] = true`);
          return guest.id;
        },
        url,
        PAGE_MARKER,
      )) as number;
      return guestId > 0;
    },
    { timeoutMsg: "Could not find the fixture page webview guest" },
  );
  return guestId;
}

function readGuestMarker(guestId: number): Promise<boolean> {
  return browser.electron.execute(
    async (electron, id, marker) => {
      const guest = electron.webContents.fromId(id);
      if (!guest || guest.isDestroyed()) return false;
      return Boolean(await guest.executeJavaScript(`window[${JSON.stringify(marker)}] === true`));
    },
    guestId,
    PAGE_MARKER,
  ) as unknown as Promise<boolean>;
}

async function startPageFixture() {
  let hits = 0;
  const server = createServer((request, response) => {
    if (request.url === "/" || request.url?.startsWith("/?")) hits += 1;
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
    });
    response.end("<!doctype html><title>Draft promotion</title><h1>Draft promotion</h1>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  return {
    url: `http://127.0.0.1:${address.port}/`,
    hits: () => hits,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
