import { waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

function origin() {
  const value = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
  if (!value) throw new Error("Missing marketing fixture");
  return value;
}
async function queryCount() {
  const state = (await (await fetch(`${origin()}/__e2e/marketing/state`)).json()) as {
    requestDetails: Array<{ method: string; path: string }>;
  };
  return state.requestDetails.filter(
    (r) => r.method === "GET" && r.path === "/api/v1/marketing/touch",
  ).length;
}

describe("The task is successfully completed and the marketing delivery is refreshed.", () => {
  it("MTC-TASK-COMPLETE: Pull the activity immediately after the real task is successfully completed", async function () {
    this.timeout(120_000);
    await fetch(`${origin()}/__e2e/marketing/reset`, {
      method: "POST",
      body: JSON.stringify({ popup: false, banner: false }),
    });
    await browser.reloadSession();
    // Quarantine accounts may be booted for the first time; closed by public Esc behavior, the account record will not be rewritten.
    await browser.waitUntil(
      async () =>
        (await $('[data-testid="onboarding-page"]').isDisplayed()) ||
        (await $('[data-testid^="v4-session-pane-"]').isDisplayed()),
      { timeout: 30000 },
    );
    if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
    try {
      await waitForDefaultWorkspaceReady(30000);
    } catch (error) {
      throw new Error(
        `Workspace initialization failed: ${await browser.execute(() => document.body.innerText)}`,
        { cause: error },
      );
    }
    await prepareV4ConversationE2E({ keepCloudDialog: true });
    await sendV4Prompt("E2E_MARKETING_TASK_COMPLETE: Reply exactly E2E_MARKETING_TASK_DONE.");
    await waitForV4ConversationState(
      (s) => s.runtimeStatus === "streaming",
      "Task did not enter running",
    );
    // Retime to exclude 30 second timed refresh: completion assertions after baseline must end within 15 seconds.
    const before = await queryCount();
    await browser.execute(() => window.dispatchEvent(new Event("online")));
    await browser.waitUntil(async () => (await queryCount()) > before, { timeout: 5000 });
    const baseline = await queryCount();
    const started = Date.now();
    await waitForV4AssistantMessageContaining("E2E_MARKETING_TASK_DONE");
    await browser.waitUntil(async () => (await queryCount()) > baseline, {
      timeout: 8000,
      timeoutMsg:
        "The activity endpoint was not re-requested after the task completed successfully",
    });
    expect(Date.now() - started).toBeLessThan(15_000);
  });
});
