import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { waitForControlledReplay } from "#e2e/helpers/controlled-replay";
// M4 Access control:sendGoalCommand(v4 composer slash `/goal <Target>`).
// Evidence layer L3: Establish session → composer `/goal E2E_V4_GOAL_OBJECTIVE …` → handleSlashCommand →
// dispatchCommand("sendGoalCommand") → v4-bridge goalSession(set) → TargetChanged event →
// reducer updates goal status → unified status-panel shell projection objective + active.
// Prove goal slash entry + goal state projection + summary timer/pause/resume UI full link.
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { selectUpstreamThoughtLevelValue } from "#e2e/helpers/upstream-provider";
import {
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  clickV4Send,
  getV4GoalProjection,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
  waitForLatestV4CommandAck,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: sendGoalCommand (/goal slash)", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create session → /goal → status panel projection → independent pause/resume", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_GOAL_SEED establish a session");
    await waitForV4TimelineContaining("V4_GOAL_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Session was not established",
      45000,
    );

    // composer sets the target (objective contains fixture matching sentinel)
    // Merge recovery: /goal and normal send should consume the same commit slot, rather than re-reading or using the old session slot.
    await selectUpstreamThoughtLevelValue("low");
    await setInputValueByTestIdDom(
      TID_V4_COMPOSER_INPUT,
      "/goal E2E_V4_GOAL_OBJECTIVE complete the vertical-cut goal",
      { timeout: 15000, timeoutMsg: "Composer input did not appear" },
    );
    await clickV4Send();

    // The goal banner appears, objective contains sentinel, and the status is active (continuation slow flow retention window)
    await browser.waitUntil(
      async () => {
        const banner = await getV4GoalProjection();
        return banner !== null && (banner.objective ?? "").includes("E2E_V4_GOAL_OBJECTIVE");
      },
      {
        timeout: 45000,
        timeoutMsg:
          "Goal status panel projection did not appear or the objective lacks the sentinel",
      },
    );
    const banner = await getV4GoalProjection();
    expect(banner?.objective).toContain("E2E_V4_GOAL_OBJECTIVE");
    expect(["active", "verifying"]).toContain(banner?.status);
    const goalRequest = await waitForUpstreamNetworkRequestStarted("E2E_V4_GOAL_OBJECTIVE");
    assertUpstreamThoughtLevelCapture(goalRequest, "low");

    // The first output will add a new message line and increment revision; just wait for the request to start and click, and you will receive it occasionally.
    // proto.staleRevision. Wait for the real output projection first, and then keep the level running, without relying on a fixed slow-flow window.
    await waitForControlledReplay("v4-goal-continuation-slow");
    await waitForV4TimelineContaining("V4_GOAL_STREAMING", 15000);

    await openStatusCapsule("goal", 15000);

    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const button = document.querySelector<HTMLButtonElement>('[data-goal-action="pause"]');
          return Boolean(button && !button.disabled);
        }),
      { timeout: 15000, timeoutMsg: "Active goal has no usable pauseGoal button" },
    );
    const activeElapsed = await browser.execute(() => {
      const metric = document.querySelector<HTMLElement>("[data-goal-elapsed-seconds]");
      return Number(metric?.getAttribute("data-goal-elapsed-seconds") ?? -1);
    });
    expect(activeElapsed).toBeGreaterThanOrEqual(0);
    const paused = await browser.execute(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-goal-action="pause"]');
      if (!button || button.disabled) return false;
      button.click();
      return true;
    });
    expect(paused).toBe(true);
    // Successful clicking does not mean that the command has been accepted; ACK is retained to distinguish version conflicts and projections that have not been updated.
    expect(await waitForLatestV4CommandAck("pauseGoal")).toMatchObject({ status: "accepted" });
    await browser.waitUntil(async () => (await getV4GoalProjection())?.status === "paused", {
      timeout: 15000,
      timeoutMsg: "Goal did not enter paused after pauseGoal",
    });

    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const button = document.querySelector<HTMLButtonElement>('[data-goal-action="resume"]');
          return Boolean(button && !button.disabled);
        }),
      {
        timeout: 15000,
        timeoutMsg: "Paused goal has no usable triangle resumeGoal button",
      },
    );
    const resumed = await browser.execute(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-goal-action="resume"]');
      if (!button || button.disabled) return false;
      button.click();
      return true;
    });
    expect(resumed).toBe(true);
    expect(await waitForLatestV4CommandAck("resumeGoal")).toMatchObject({ status: "accepted" });
    await browser.waitUntil(
      async () => {
        const status = (await getV4GoalProjection())?.status;
        return status === "active" || status === "verifying" || status === "verified";
      },
      { timeout: 45000, timeoutMsg: "Goal did not resume or complete after resumeGoal" },
    );
  });
});
