import { clearAppData } from "#e2e/helpers/desktop-app";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import {
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  settleAccountProviderIdentityOnboarding,
} from "#e2e/helpers/model-provider-restart";
import {
  prepareV4ConversationE2E,
  switchV4Model,
  sendV4Prompt,
  waitForV4TimelineContaining,
  getV4PaneSnapshot,
  selectV4TaskById,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  readToolSearchRequests,
  TOOLSEARCH_DEFERRED_TOOL,
  TOOLSEARCH_TODO_CALL_ID,
  TOOLSEARCH_DONE,
} from "#e2e/helpers/toolsearch-provider";
import { expectToolSearchDisabled } from "#e2e/helpers/toolsearch-desktop";

describe("ToolSearch Desktop default shutdown and cold recovery", () => {
  const providerId = "e2e-account-individual-coding-plan";
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("TS01/TS04: Coding Plan defaults to the complete directory, and cold recovery remains closed after executing TodoRead directly.", async function () {
    this.timeout(180_000);
    // The test account will be retained when running in batches, but the new renderer profile still needs to complete career induction.
    await skipOccupationOnboardingIfPresent();
    await prepareV4ConversationE2E({ skipProvider: true });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
      },
    });
    // After changing to the account provider identity, the boot will be re-determined according to the new identity. Wait for the determination to be finalized before operating the main interface.
    await settleAccountProviderIdentityOnboarding();
    await switchV4Model(providerId, "GLM-5.3", "");
    await sendV4Prompt(
      `E2E_TOOLSEARCH_INITIAL search ${TOOLSEARCH_DEFERRED_TOOL}, then read the current todo list.`,
    );
    await waitForV4TimelineContaining(TOOLSEARCH_DONE, 60_000);
    const requests = await readToolSearchRequests();
    expectToolSearchDisabled(requests[0]!);
    assertTodoResult(requests);
    await waitForV4Pane((s) => !s.canStop, "Search turn did not finish", 30_000);
    const sessionId = (await getV4PaneSnapshot()).sessionId;
    expect(sessionId).toBeTruthy();
    await restartIntoWorkspace();
    await selectV4TaskById(sessionId!);
    const before = (await readToolSearchRequests()).length;
    await sendV4Prompt("E2E_TOOLSEARCH_COLD continue verifying the loaded tools.");
    await waitForV4TimelineContaining(TOOLSEARCH_DONE, 60_000);
    await browser.waitUntil(async () => (await readToolSearchRequests()).length > before, {
      timeout: 30_000,
    });
    await waitForV4Pane((s) => !s.canStop, "Cold-restore turn did not finish", 30_000);
    const coldRequests = (await readToolSearchRequests()).slice(before);
    expect(coldRequests).toHaveLength(1);
    const coldRequest = coldRequests[0]!;
    expectToolSearchDisabled(coldRequest);
    assertTodoResult([coldRequest]);
  });
});

function assertTodoResult(requests: Awaited<ReturnType<typeof readToolSearchRequests>>) {
  const result = requests
    .flatMap(({ requestJson }) =>
      requestJson.messages.flatMap((message) =>
        Array.isArray(message.content) ? message.content : [],
      ),
    )
    .find((block) => block.type === "tool_result" && block.tool_use_id === TOOLSEARCH_TODO_CALL_ID);
  expect(result).toBeDefined();
  expect(result?.is_error).not.toBe(true);
  // The new session has no to-dos, and the actual execution output of TodoRead is an empty list.
  expect(JSON.parse(String(result?.content))).toEqual({ todos: [] });
}
