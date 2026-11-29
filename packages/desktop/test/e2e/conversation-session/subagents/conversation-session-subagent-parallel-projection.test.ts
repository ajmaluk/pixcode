import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { TID_V4_SUBAGENT_OPEN_SIDE_PANE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  getV4ComposerBackgroundWorkCounts,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const TIMEOUT_MS = 180000;
const CHILD_COUNT = 7;
const PARENT_MARKER = "E2E_SUBAGENT_PARALLEL_PROJECTION_PARENT";
const PARENT_DONE = "E2E_SUBAGENT_PARALLEL_PROJECTION_PARENT_DONE";

describe("Parallel subagent V4 authoritative projection manual review", () => {
  before(async function () {
    this.timeout(TIMEOUT_MS);
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SAT24: 7 parallel children keep full count before and after switching tasks", async function () {
    this.timeout(TIMEOUT_MS);

    await sendV4Prompt(
      `${PARENT_MARKER}: launch exactly seven foreground Agent calls in one parallel tool-use response, then reply ${PARENT_DONE} after all children finish.`,
    );
    const runningParent = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null && snapshot.sessionId !== "draft" && snapshot.canStop,
      "SAT24 did not enter the running parent session",
      60000,
    );
    if (!runningParent.sessionId || runningParent.sessionId === "draft") {
      throw new Error(`SAT24 is missing the parent session id: ${JSON.stringify(runningParent)}`);
    }

    // Bug reason: The old link is checked after SubagentSpawned by session/subagents; the 7th child
    // The query may only return 6 when it has not been persisted, and the in-flight refresh will swallow subsequent updates. Switch tasks
    // Re-query and "self-heal". Here, the two user-visible consumers of the projection are constrained at the same time, which must be 7 before switching.
    await waitForParallelSubagentCounts(CHILD_COUNT, "live-before-switch");
    // Fault probe: When the floating layer is missing a row, the capsule attribute is still 7; the cross assertion must reject this state.
    await browser.execute(() => {
      const row = document.querySelector(
        '[data-status-capsule-content="activity"] li[data-background-task-kind="agent"]',
      );
      row?.setAttribute("data-background-task-kind", "e2e-removed-agent");
    });
    try {
      const counts = await readParallelSubagentCounts();
      expect(counts.composer).toBe(CHILD_COUNT);
      expect(counts.statusPanel).toBe(CHILD_COUNT - 1);
      expect(hasExpectedCounts(counts, CHILD_COUNT)).toBe(false);
    } finally {
      await browser.execute(() =>
        document
          .querySelector('[data-background-task-kind="e2e-removed-agent"]')
          ?.setAttribute("data-background-task-kind", "agent"),
      );
    }

    const parentSessionId = runningParent.sessionId;
    await startNewV4Draft();
    await selectV4TaskById(parentSessionId);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === parentSessionId,
      "SAT24 did not restore the parent session after switching back",
      30000,
    );
    await waitForParallelSubagentCounts(CHILD_COUNT, "restored-after-switch");

    await waitForUpstreamRequest(
      {
        includes: [
          "toolu_e2e_parallel_subagent_01",
          "toolu_e2e_parallel_subagent_02",
          "toolu_e2e_parallel_subagent_03",
          "toolu_e2e_parallel_subagent_04",
          "toolu_e2e_parallel_subagent_05",
          "toolu_e2e_parallel_subagent_06",
          "toolu_e2e_parallel_subagent_07",
          "E2E_SUBAGENT_PARALLEL_PROJECTION_CHILD_DONE",
        ],
      },
      "SAT24 parent continuation did not receive all 7 child tool results simultaneously",
      90000,
    );
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === parentSessionId && !snapshot.canStop,
      "SAT24 parent session did not return to idle after all 7 children completed",
      90000,
    );
  });
});

interface ParallelSubagentCounts {
  composer: number;
  statusPanel: number;
  summaryActions: number;
}

async function readParallelSubagentCounts(): Promise<ParallelSubagentCounts> {
  const composerCounts = await getV4ComposerBackgroundWorkCounts();
  const surfaceCounts = await browser.execute(
    (panelTestId, sidePaneActionPrefix) => {
      const panel = document.querySelector<HTMLElement>(panelTestId);
      return {
        statusPanel: new Set(
          Array.from(
            panel?.querySelectorAll('li[data-background-task-kind="agent"]') ?? [],
            (row) => row.getAttribute("data-child-session-id"),
          ),
        ).size,
        summaryActions: document.querySelectorAll(`[data-testid^="${sidePaneActionPrefix}-"]`)
          .length,
      };
    },
    '[data-status-capsule-content="activity"]',
    TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  );
  return {
    composer: composerCounts?.subagentCount ?? 0,
    ...surfaceCounts,
  };
}

async function waitForParallelSubagentCounts(
  expected: number,
  stage: "live-before-switch" | "restored-after-switch",
): Promise<void> {
  await openStatusCapsule("activity");
  let latest: ParallelSubagentCounts | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readParallelSubagentCounts();
        return hasExpectedCounts(latest, expected);
      },
      {
        interval: 100,
        timeout: 30000,
        timeoutMsg: `${stage} did not fully show ${expected} parallel subagents`,
      },
    );
  } catch (error) {
    latest = await readParallelSubagentCounts();
    const pane = await getV4PaneSnapshot();
    throw new Error(
      `${stage} parallel subagent count is wrong; expected=${expected}; latest=${JSON.stringify(latest)}; pane=${JSON.stringify(pane)}`,
      { cause: error },
    );
  }
}

function hasExpectedCounts(counts: ParallelSubagentCounts, expected: number): boolean {
  return (
    counts.composer === expected &&
    counts.statusPanel === expected &&
    counts.summaryActions === expected
  );
}
