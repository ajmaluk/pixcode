import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  TID_BROWSER_DESIGN_INSPECTOR,
  TID_BROWSER_ELEMENT_PICKER_BUTTON,
  TID_WEB_ELEMENT_CONTEXT_CHIP,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { clickGuestElement, waitForDataCount } from "#e2e/helpers/browser-design-mode";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForSuccessfulToolCallByToolCallId } from "#e2e/helpers/conversation-session-tool";

// After the "select elements" of the human tab are unified into design clicks, only the Agent's Browser Use tab is left in use of the original element chip selector (!3548 SG-01)
const TURN_MARKER = "E2E_AGENT_ELEMENT_PICKER_TURN";
const OPEN_TOOL_CALL_ID = "toolu_e2e_agent_element_picker_open";

let fixtureServer: Server | null = null;
let fixtureRootUrl = "";
let fixtureOrigin = "";

describe("Agent Browser Use tab's element selector E2E", () => {
  before(async () => {
    fixtureServer = createServer((_request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(`<!doctype html>
<html>
  <head><title>E2E Agent picker</title></head>
  <body><main><h1 id="agent-title">E2E_AGENT_PICKER_TITLE</h1><button id="agent-cta">Go</button></main></body>
</html>`);
    });
    await new Promise<void>((resolve, reject) => {
      fixtureServer?.once("error", reject);
      fixtureServer?.listen(0, "127.0.0.1", () => resolve());
    });
    const address = fixtureServer.address() as AddressInfo;
    fixtureOrigin = `http://127.0.0.1:${address.port}`;
    fixtureRootUrl = `${fixtureOrigin}/root`;
  });

  after(async () => {
    await new Promise<void>((resolve) =>
      fixtureServer ? fixtureServer.close(() => resolve()) : resolve(),
    );
    fixtureServer = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('Agent tab Click "Select Element" and then click on the page element: the element label appears above the input box, but the adjustment panel does not appear.', async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E();
    await sendV4Prompt(
      `${TURN_MARKER}: open one in-app Browser tab for me. E2E_BROWSER_FIXTURE_URL:${fixtureRootUrl}`,
    );
    await waitForV4UserMessageContaining(TURN_MARKER);
    await approveBrowserPermissionOnce();
    await waitForSuccessfulToolCallByToolCallId(
      OPEN_TOOL_CALL_ID,
      ["E2E_AGENT_ELEMENT_PICKER_OPEN_OK"],
      90_000,
    );
    await waitForV4AssistantMessageContaining("E2E_AGENT_ELEMENT_PICKER_DONE");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The turn did not finish after the Agent opened the page",
      90_000,
    );

    // After the Agent tab appears in the sidebar, click its own "Select Element"
    await browser.waitUntil(
      async () =>
        (await browser.execute((pickerId) => {
          const pane = [
            ...document.querySelectorAll<HTMLElement>("[data-browser-use-tab-id]"),
          ].find((element) => element.getAttribute("aria-hidden") !== "true");
          const picker = pane?.querySelector<HTMLButtonElement>(`[data-testid="${pickerId}"]`);
          if (!picker || picker.disabled) return false;
          if (picker.getAttribute("aria-pressed") !== "true") picker.click();
          return picker.getAttribute("aria-pressed") === "true";
        }, TID_BROWSER_ELEMENT_PICKER_BUTTON)) as boolean,
      {
        timeout: 30_000,
        timeoutMsg: 'The Agent tab did not show a usable "Select element" control',
      },
    );
    await browser.waitUntil(
      async () => {
        await clickGuestElement(fixtureOrigin, "#agent-cta");
        return (
          (await browser.execute(
            (id) =>
              document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-count") ?? null,
            TID_WEB_ELEMENT_CONTEXT_CHIP,
          )) === "1"
        );
      },
      {
        timeout: 20_000,
        interval: 1_000,
        timeoutMsg: "No element chip appeared above the input after picking in the Agent tab",
      },
    );
    await waitForDataCount(
      TID_WEB_ELEMENT_CONTEXT_CHIP,
      "1",
      "The Agent tab should add exactly one element chip",
    );
    if (await $(`[data-testid="${TID_BROWSER_DESIGN_INSPECTOR}"]`).isExisting()) {
      throw new Error("The Agent tab should not show the inspector panel");
    }
  });
});

async function approveBrowserPermissionOnce(): Promise<void> {
  await browser.waitUntil(
    async () =>
      (await browser.execute(() => {
        const option = [...document.querySelectorAll<HTMLElement>('[role="listbox"]')]
          .filter((listbox) => {
            const label = listbox.getAttribute("aria-label")?.trim();
            // The Chinese alternative below matches the zh-CN locale resource.
            return label === "Permission required" || label === "需要权限";
          })
          .flatMap((listbox) => [
            ...listbox.querySelectorAll<HTMLButtonElement>(
              'button[role="option"][data-permission-option-kind="allowOnce"]',
            ),
          ])[0];
        if (!option) return false;
        option.click();
        return true;
      })) as boolean,
    {
      timeout: 90_000,
      timeoutMsg: "No permission prompt appeared when the Agent opened the browser",
    },
  );
}
