import { readFile } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { restartIntoWorkspace, seedReplayProvider } from "#e2e/helpers/model-provider-restart";

const AGENT_TYPE = "e2e-team-scope-reviewer";
const PARENT_MARKER = "E2E_SUBAGENT_TEAM_SCOPE_PARENT";
const CHILD_MARKER = "E2E_SUBAGENT_TEAM_SCOPE_CHILD";
const PARENT_DONE = "E2E_SUBAGENT_TEAM_SCOPE_PARENT_DONE";
const TEAM_PROVIDER_ID = "team-plan:e2e-missing-scope";
const TEAM_MODEL_ID = "team-model";

/** When the Team child is missing organization/project, the request fails before the child provider and the parent session can still continue. */
describe("Subagent Team scope missing E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("F-PLAN-007/F-SUBAGENT-019: Team child shows permission error and does not degrade silently when unscoped", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      enabled: false,
      id: TEAM_PROVIDER_ID,
      models: [TEAM_MODEL_ID],
      name: "E2E Team Plan (missing organization scope)",
    });
    await restartIntoWorkspace();
    await prepareV4ConversationE2E({ skipProvider: true });

    const marker = `${PARENT_MARKER}_${Date.now()}`;
    await sendV4PromptAndWaitAccepted(
      `${marker}: invoke the Agent tool with subagent_type "${AGENT_TYPE}" for ${CHILD_MARKER}, then reply exactly ${PARENT_DONE}.`,
      marker,
      "Team scope parent prompt was not accepted",
    );
    await waitForToolCallBlockByToolName("Agent", 60000);
    await waitForV4AssistantMessageContaining(PARENT_DONE, 90000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "parent session did not return to idle after the Team scope child failed",
      90000,
    );

    const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
    const artifact = capturePath
      ? (JSON.parse(await readFile(capturePath, "utf8")) as {
          records?: Array<{ requestJson?: { model?: string } }>;
        })
      : { records: [] };
    // The parent prompt itself contains CHILD_MARKER, and the full text cannot be used to determine whether the child actually makes a request.
    expect(
      (artifact.records ?? []).some((record) => record.requestJson?.model === TEAM_MODEL_ID),
    ).toBe(false);
    const failedChild = await getLatestUpstreamToolResultByToolCallId(
      "toolu_e2e_subagent_team_scope",
    );
    expect(failedChild?.isError).toBe(true);
    // The CJK alternatives below match zh-CN content; keep them byte-identical.
    expect(failedChild?.content).toMatch(/Team|组织|项目|scope|permission|权限/u);
    expect((await getV4PaneSnapshot()).timelineText).toMatch(
      /Team|组织|项目|scope|permission|权限/u,
    );
  });
});
