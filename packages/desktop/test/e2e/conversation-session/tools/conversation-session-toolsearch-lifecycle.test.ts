import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool-diagnostics";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspace } from "#e2e/helpers/model-provider-restart";
import {
  clickFirstV4Fork,
  editFirstV4UserQuery,
  getFirstV4ForkRowId,
  getV4PaneSnapshot,
  selectV4TaskById,
  switchV4Model,
  waitForV4Edit,
  waitForV4Fork,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  readToolSearchRequests,
  TOOLSEARCH_TODO_CALL_ID,
  TOOLSEARCH_NOTICE,
} from "#e2e/helpers/toolsearch-provider";
import {
  compactToolSearchTask,
  expectToolResultPair,
  expectToolSearchDisabled,
  newToolSearchTask,
  setupToolSearchDesktop,
  TOOLSEARCH_MODEL,
  TOOLSEARCH_PLAIN_PROVIDER,
  TOOLSEARCH_PLAN_PROVIDER,
  toolSearchTurn,
} from "#e2e/helpers/toolsearch-desktop";

describe("ToolSearch provider, continuation and historical life cycle", () => {
  before(async () => {
    await setupToolSearchDesktop();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("TS03: Two-way provider switching in the same session, ToolSearch is continuously closed by default", async function () {
    this.timeout(180_000);
    await newToolSearchTask();
    await toolSearchTurn("E2E_TOOLSEARCH_INITIAL search TodoRead and execute.");
    const sessionId = (await getV4PaneSnapshot()).sessionId;
    await switchV4Model(TOOLSEARCH_PLAIN_PROVIDER, TOOLSEARCH_MODEL, "");
    const [off] = await toolSearchTurn("E2E_TOOLSEARCH_OFF continue.");
    expectToolSearchDisabled(off!);
    expectToolResultPair(off!, TOOLSEARCH_TODO_CALL_ID);
    expect(JSON.stringify(off!.requestJson.messages)).not.toContain("tool_reference");
    await switchV4Model(TOOLSEARCH_PLAN_PROVIDER, TOOLSEARCH_MODEL, "");
    const [on] = await toolSearchTurn("E2E_TOOLSEARCH_ON continue.");
    expectToolSearchDisabled(on!);
    expectToolResultPair(on!, TOOLSEARCH_TODO_CALL_ID);
    expect(JSON.stringify(on!.requestJson.messages)).not.toContain('"type":"tool_reference"');
    expect((await getV4PaneSnapshot()).sessionId).toBe(sessionId);
  });

  it("TS09: When closed by default, no new tool announcement will be added in three Continue and cold recovery operations.", async function () {
    this.timeout(120_000);
    await newToolSearchTask();
    const requests = await toolSearchTurn(
      "E2E_TOOLSEARCH_CONTINUE finish after three continuations.",
    );
    expect(requests).toHaveLength(4);
    for (const request of requests) expectToolSearchDisabled(request);
    const [next] = await toolSearchTurn("E2E_TOOLSEARCH_AFTER_CONTINUE normal next turn.");
    expectToolSearchDisabled(next!);
    const text = JSON.stringify(next!.requestJson.messages);
    expect(text).toContain("E2E_TOOLSEARCH_PARTIAL_1");
    expect(text).toContain("E2E_TOOLSEARCH_PARTIAL_3");
    // The continuation prompt is to write the history as a hidden record: the next round and the cold recovery will play back the three records as they are.
    expect(countContinue(text)).toBe(3);
    const sessionId = (await getV4PaneSnapshot()).sessionId!;
    await restartIntoWorkspace();
    await selectV4TaskById(sessionId);
    const [cold] = await toolSearchTurn(
      "E2E_TOOLSEARCH_COLD_CONTINUE check cold restore of the continuation.",
    );
    expectToolSearchDisabled(cold!);
    const coldText = JSON.stringify(cold!.requestJson.messages);
    expect(coldText).toContain("E2E_TOOLSEARCH_PARTIAL_1");
    expect(coldText).toContain("E2E_TOOLSEARCH_PARTIAL_3");
    expect(countContinue(coldText)).toBe(3);
  });

  for (const disabledDuringCompact of [false, true]) {
    it(`TS04: cold restore after compact while disabled by default with ${disabledDuringCompact ? "a regular provider" : "Coding Plan"}`, async function () {
      this.timeout(240_000);
      await newToolSearchTask();
      await toolSearchTurn("E2E_TOOLSEARCH_INITIAL search, execute, then compact.");
      const sessionId = (await getV4PaneSnapshot()).sessionId!;
      if (disabledDuringCompact)
        await switchV4Model(TOOLSEARCH_PLAIN_PROVIDER, TOOLSEARCH_MODEL, "");
      await compactToolSearchTask();
      const [after] = await toolSearchTurn(
        "E2E_TOOLSEARCH_AFTER_COMPACT verify the request after compaction.",
      );
      if (disabledDuringCompact) expectToolSearchDisabled(after!);
      else {
        expectToolSearchDisabled(after!);
      }
      // Digest removes old calls; still sends the full schema according to the current directory when turned off by default.
      expect(JSON.stringify(after!.requestJson.messages)).not.toContain(TOOLSEARCH_TODO_CALL_ID);
      await restartIntoWorkspace();
      await selectV4TaskById(sessionId);
      await switchV4Model(TOOLSEARCH_PLAN_PROVIDER, TOOLSEARCH_MODEL, "");
      const cold = await toolSearchTurn("E2E_TOOLSEARCH_COLD_COMPACT check the first request.");
      expect(cold).toHaveLength(1);
      expectToolSearchDisabled(cold[0]!);
      expect(JSON.stringify(cold[0]!.requestJson.messages)).not.toContain(TOOLSEARCH_TODO_CALL_ID);
    });
  }

  it("TS05: Forking old stable wheels does not inherit future tool calls when turned off by default", async function () {
    this.timeout(180_000);
    await newToolSearchTask();
    await toolSearchTurn("E2E_TOOLSEARCH_SEED stable turn before any search.");
    const parentId = (await getV4PaneSnapshot()).sessionId!;
    await waitForV4Fork();
    const forkRowId = await getFirstV4ForkRowId();
    await toolSearchTurn("E2E_TOOLSEARCH_INITIAL search TodoRead now.");
    // The history wheel will be collapsed; the "first visible button" may belong to the latest wheel, and older stable wheels that have been recorded must be clicked.
    await expandAssistantHistoriesWithContent();
    // Reason for repair: Direct click only clicks on the trigger; when the workspace is in the git warehouse, fork is a drop-down menu, and you need to select "fork here" again.
    // The helper is also compatible with non-git workspaces and supports specifying lines.
    expect(await clickFirstV4Fork(forkRowId)).toBe(true);
    await waitForV4Pane(
      (s) => !!s.sessionId && s.sessionId !== "draft" && s.sessionId !== parentId,
      "Fork did not switch to the child branch",
      30_000,
    );
    const [child] = await toolSearchTurn(
      "E2E_TOOLSEARCH_FORK check the tool pool at the fork point.",
    );
    expectToolSearchDisabled(child!);
    await selectV4TaskById(parentId);
    const [parent] = await toolSearchTurn("E2E_TOOLSEARCH_AFTER_FORK parent-branch check.");
    expectToolSearchDisabled(parent!);
    expectToolResultPair(parent!, TOOLSEARCH_TODO_CALL_ID);
  });

  it("TS05: When turned off by default, the first round of editing does not bring back old tool calls.", async function () {
    this.timeout(120_000);
    await newToolSearchTask();
    await toolSearchTurn("E2E_TOOLSEARCH_INITIAL original search turn.");
    const before = (await readToolSearchRequests()).length;
    await waitForV4Edit();
    await editFirstV4UserQuery("E2E_TOOLSEARCH_EDITED new branch without searching.");
    await browser.waitUntil(async () => (await readToolSearchRequests()).length > before, {
      timeout: 45_000,
    });
    await waitForV4Pane((s) => !s.canStop, "Edit rerun did not finish", 30_000);
    const edited = (await readToolSearchRequests())[before]!;
    expectToolSearchDisabled(edited);
    expect(JSON.stringify(edited.requestJson.messages)).not.toContain(TOOLSEARCH_TODO_CALL_ID);
    expect(JSON.stringify(edited.requestJson.messages)).not.toContain(TOOLSEARCH_NOTICE);
  });
});

function countContinue(text: string): number {
  return text.split("Output token limit hit. Resume directly").length - 1;
}
