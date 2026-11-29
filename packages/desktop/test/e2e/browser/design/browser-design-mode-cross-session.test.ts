import type { Server } from "node:http";
import { TID_BROWSER_DESIGN_TOOLBAR, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import {
  enableDesignPlugin,
  closeFixtureServer,
  countAttachments,
  navigateBrowser,
  countElementTokens,
  deleteLastElementToken,
  selectGuestElement,
  waitForElementTokens,
  startFixtureServer,
  waitForReadyAttachment,
} from "#e2e/helpers/browser-design-mode";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

// BU-E2E-022 (docs/browser-use/2026-11-03-browser-design-mode-spec.md Section 4):
// Click the screenshot of the reference of the element to follow the reference: the same input box will not be repeated when switching between sessions, and will not remain after removing the reference.
// Click on session A → create a new session B (not in B) → switch back to A: still 1 element reference + 1 element-1.png;
// Cutting back and forth again has the same result; there is no screenshot after A removes the reference. A round after round the ambient block declares that design mode is available (desktop input).
// When the screen is split, the two input boxes each have a picture attachment hook, and the switching path here is not used (see the description of the coverage matrix BU-E2E-022).

const PIN_SHOT = "element-1.png";

const FIXTURE_HTML = `<!doctype html>
<html data-pixcode-design><head><title>E2E design cross session</title></head>
<body><button id="cta">E2E_CROSS_SESSION_CTA</button></body></html>`;

let fixtureServer: Server | null = null;
let fixtureOrigin = "";

describe("BU-E2E-022: The screenshots referenced by clicking on the design tool are switched across sessions without duplication or residue.", () => {
  before(async () => {
    ({ server: fixtureServer, origin: fixtureOrigin } = await startFixtureServer(
      (_request, response) => {
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.end(FIXTURE_HTML);
      },
    ));
  });

  after(async () => {
    await closeFixtureServer(fixtureServer);
    fixtureServer = null;
    await clearAppData();
  });

  it("Click A, switch to B and then switch back to A. There is only one screenshot; after removing the reference, all screenshots will be removed.", async function () {
    this.timeout(300_000);
    await prepareV4ConversationE2E();
    await enableDesignPlugin();

    // Session A: Play one round first and get a formal session in the sidebar that you can switch back to.
    const sessionA = await startSessionWithOneTurn("E2E_DESIGN_CROSS_SESSION_A");

    await openFirstBrowserTab();
    await navigateBrowser(`${fixtureOrigin}/design`, "E2E design cross session", fixtureOrigin);
    await waitForDesignToolbar();

    // A click: 1 element reference + element-1.png.
    await selectGuestElement(fixtureOrigin, "#cta");
    await waitForElementTokens(
      1,
      "No element token appeared in the composer after selecting in session A",
    );
    await waitForReadyAttachment(PIN_SHOT);

    // Create a new session B: There is no such reference in B.
    await startNewV4Draft();
    const sessionB = await startSessionWithOneTurn("E2E_DESIGN_CROSS_SESSION_B");
    await expectComposer({ contexts: null, shots: 0 }, "After creating session B");

    // Switch back to A: There is still 1 context + 1 screenshot, no repetition; it will be the same if you switch back and forth again.
    await openSession(sessionA);
    await expectComposer(
      { contexts: "1", shots: 1 },
      "After switching back to session A (must not duplicate)",
    );
    await openSession(sessionB);
    await expectComposer({ contexts: null, shots: 0 }, "After switching to session B again");
    await openSession(sessionA);
    await expectComposer(
      { contexts: "1", shots: 1 },
      "After switching back to session A a second time (must not duplicate)",
    );

    // Remove the reference in the input box of A: the reference and the screenshot are removed together, leaving no one (including the extra one during the switch).
    await deleteLastElementToken();
    await expectComposer(
      { contexts: null, shots: 0 },
      "After removing the reference in A (must not leave an orphan screenshot)",
    );

    // The ambient block declares that design mode is available for desktop input (Host injects inputOrigin desktop by clientMode,
    // This line is not included in the same session of mobile phone remote control). A's browser tab belongs to A, and A's next round of sendText will include an ambient block.
    await sendV4Prompt('E2E_DESIGN_AMBIENT_DESKTOP: Reply with exactly "upstream-e2e-ok".');
    await waitForUpstreamRequest(
      {
        includes: [
          "E2E_DESIGN_AMBIENT_DESKTOP",
          "- The user has the in-app browser open with",
          "- Design mode: available.",
        ],
      },
      "Desktop-input upstream request has no built-in-browser ambient block or 'Design mode: available'",
      45_000,
    );
  });
});

async function startSessionWithOneTurn(marker: string): Promise<string> {
  await sendV4Prompt(`${marker}: Reply with exactly "upstream-e2e-ok".`);
  await waitForV4Pane(
    (snapshot) =>
      snapshot.sessionId !== "draft" &&
      !snapshot.canStop &&
      snapshot.timelineText.includes(marker) &&
      snapshot.timelineText.includes("upstream-e2e-ok"),
    `${marker} first round did not finish`,
    60_000,
  );
  const sessionId = (await getV4PaneSnapshot()).sessionId;
  if (!sessionId || sessionId === "draft") throw new Error(`${marker} did not obtain a sessionId`);
  return sessionId;
}

async function waitForDesignToolbar(): Promise<void> {
  await $(`[data-testid="${TID_BROWSER_DESIGN_TOOLBAR}"]`).waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: "Design draft page did not show the design toolbar",
  });
}

async function openSession(sessionId: string): Promise<void> {
  await clickTestIdByDom(testId(TID_TASK_ITEM, sessionId), {
    timeout: 15_000,
    timeoutMsg: `Sidebar has no session ${sessionId}`,
  });
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `Did not switch back to session ${sessionId}`,
  );
}

/**
 * Read the input box after 3 seconds of stability: the number of context items (data-count, null if not available) and the number of design-pin-1.png attachments.
 * Wait until the expected value appears, then stop for 3 seconds to reread to confirm that it is not an instantaneous value during the switching process (repeated attachments are added asynchronously).
 */
async function expectComposer(
  expected: { contexts: string | null; shots: number },
  label: string,
): Promise<void> {
  const read = async () => ({
    contexts: (await countElementTokens()) === 0 ? null : String(await countElementTokens()),
    shots: await countAttachments(PIN_SHOT),
  });
  let last = await read();
  try {
    await browser.waitUntil(
      async () => {
        last = await read();
        return last.contexts === expected.contexts && last.shots === expected.shots;
      },
      { timeout: 15_000 },
    );
    await browser.pause(3_000);
    last = await read();
  } catch {
    // Fall to the bottom and report an error uniformly
  }
  if (last.contexts !== expected.contexts || last.shots !== expected.shots) {
    throw new Error(
      `${label}: expected ${expected.contexts ?? "no"} context entries and ${expected.shots} ${PIN_SHOT} screenshots; actual ${last.contexts ?? "no"} context entries and ${last.shots} screenshots`,
    );
  }
}
