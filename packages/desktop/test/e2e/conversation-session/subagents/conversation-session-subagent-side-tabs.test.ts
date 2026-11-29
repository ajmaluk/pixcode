import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { TID_V4_PANE_SHELL, TID_V4_SUBAGENT_OPEN_SIDE_PANE } from "@pixcode/shared/test-ids";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { ensureReadonlyToolFixtureFile } from "#e2e/helpers/conversation-session-readonly-tool";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";

const PARENT_MARKER = "E2E_SUBAGENT_SIDE_TABS_PARENT";
const PARENT_DONE = "E2E_SUBAGENT_SIDE_TABS_PARENT_DONE";
const CHILD_COUNT = 6;
const BACKGROUND_PARENT_MARKER = "E2E_RUNNING_SUBAGENT_SIDE_TAB_PARENT";
const BACKGROUND_LAUNCHED = "E2E_RUNNING_SUBAGENT_SIDE_TAB_LAUNCHED";
const BACKGROUND_PARENT_DONE = "E2E_RUNNING_SUBAGENT_SIDE_TAB_PARENT_DONE";

describe("Right side of subagent tabs manual review", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SAT12: Running subagent summary line reuses child right tab", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    await ensureReadonlyToolFixtureFile();
    const prompt = [
      `${BACKGROUND_PARENT_MARKER}: launch exactly one Agent with run_in_background true.`,
      `The child must read the readonly fixture and reply with exactly E2E_SIDE_TAB_BACKGROUND_CHILD_DONE.`,
      `After the background launch tool returns, reply with exactly ${BACKGROUND_LAUNCHED} without waiting.`,
      `After its task notification arrives, reply with exactly ${BACKGROUND_PARENT_DONE}.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the running subagent side-tab send",
    );
    await waitForV4AssistantMessageContaining(`${BACKGROUND_LAUNCHED}`);
    await waitForRunningSubagentTrigger(90000);

    await clickRunningSubagentTrigger();
    await waitForVisibleSubagentTabCount(1, 30000);
    await clickRunningSubagentTrigger();
    expect(await countVisibleSubagentTabs()).toBe(1);

    // First observe the deduplication of running tabs, and then release the upstream stream to avoid relying on fixed sleep timing.
    await releaseControlledReplay("side-tab-child-background");
    await waitForV4AssistantMessageContaining(BACKGROUND_PARENT_DONE);
  });

  it("SAT01-SAT03: 6 running children use the right tabs and continue to update after opening", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    await ensureReadonlyToolFixtureFile();
    const prompt = [
      `${PARENT_MARKER}: In one assistant turn launch exactly ${CHILD_COUNT} foreground Agent tool calls in parallel.`,
      `Use subagent_type "general-purpose" for every child.`,
      `Give child N this exact instruction: E2E_SIDE_TAB_CHILD_N: read the readonly fixture, then reply with E2E_SIDE_TAB_CHILD_N_DONE.`,
      `Do not finish the parent response until every child completes; then reply with exactly ${PARENT_DONE}.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the subagent side tabs send",
    );
    await waitForSubagentSummaryActions(CHILD_COUNT, 90000);
    await expectSubagentSummariesToOpenSidePaneDirectly();

    await openAllSubagentTabs();
    // Streaming incremental update of the same row; the virtual list of hidden tabs may also unload the main text, and all DOM cannot be required to be visible at the same time.
    // First verify the projection of the keep-alive pane, and then activate and read the text one by one, covering the "switch back to directly display the latest content" of SAT03.
    await browser.waitUntil(
      async () => {
        const children = await readChildTimelineStates();
        return children.length === CHILD_COUNT && children.every((child) => child.seq > 0);
      },
      { timeout: 30000, timeoutMsg: "six child tabs did not retain the initial projection" },
    );
    const initialChildren: Awaited<ReturnType<typeof readChildTimelineStates>> = [];
    for (const child of await readChildTimelineStates()) {
      initialChildren.push(
        await readVisibleChildTimelineState(child, /^E2E_SIDE_TAB_CHILD_\d+_$/u),
      );
    }
    expect(new Set(initialChildren.map((child) => child.sessionId)).size).toBe(CHILD_COUNT);
    expect(
      initialChildren
        .map((child) => child.assistantText.match(/E2E_SIDE_TAB_CHILD_\d+_/u)?.[0])
        .sort(),
    ).toEqual(
      Array.from({ length: CHILD_COUNT }, (_, index) => `E2E_SIDE_TAB_CHILD_${index + 1}_`).sort(),
    );
    await waitForVisibleSubagentTabCount(CHILD_COUNT, 30000);
    expect(await countWorkbenchPanes()).toBe(1);

    await clickFirstSubagentSummaryAction();
    expect(await countVisibleSubagentTabs()).toBe(CHILD_COUNT);

    for (let index = 1; index <= CHILD_COUNT; index++) {
      await releaseControlledReplay(`side-tab-child-${index}`);
    }
    await browser.waitUntil(
      async () => {
        const current = await readChildTimelineStates();
        return (
          current.length === CHILD_COUNT &&
          current.every((child) => {
            const initial = initialChildren.find((item) => item.sessionId === child.sessionId);
            return Boolean(initial && child.seq > initial.seq);
          })
        );
      },
      {
        timeout: 120000,
        timeoutMsg: "open child tabs did not keep updating the projection sequence",
      },
    );
    for (const initial of initialChildren) {
      const current = await readVisibleChildTimelineState(
        initial,
        new RegExp(`^${initial.assistantText}DONE$`, "u"),
      );
      expect(current.seq).toBeGreaterThan(initial.seq);
    }
    expect((await readChildTimelineStates()).map((child) => child.sessionId).sort()).toEqual(
      initialChildren.map((child) => child.sessionId).sort(),
    );

    await waitForV4AssistantMessageContaining(`${PARENT_DONE}`);
  });
});

async function waitForSubagentSummaryActions(expected: number, timeout: number): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (prefix, count) => document.querySelectorAll(`[data-testid^="${prefix}-"]`).length >= count,
        TID_V4_SUBAGENT_OPEN_SIDE_PANE,
        expected,
      ),
    {
      timeout,
      timeoutMsg: `did not wait for ${expected} subagent summary direct-open entries`,
    },
  );
}

async function waitForRunningSubagentTrigger(timeout: number): Promise<void> {
  await openStatusCapsule("activity", timeout);
  await $(
    '[data-status-capsule-content="activity"] [data-running-subagent-session-trigger="true"]',
  ).waitForDisplayed({ timeout });
}

async function clickRunningSubagentTrigger(): Promise<void> {
  await browser.execute(() => {
    document
      .querySelector<HTMLButtonElement>('[data-running-subagent-session-trigger="true"]')
      ?.click();
  });
}

async function expectSubagentSummariesToOpenSidePaneDirectly(): Promise<void> {
  const summaries = await browser.execute(
    (prefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`)).map(
        (summary) => ({
          ariaExpanded: summary.getAttribute("aria-expanded"),
          hasChevron: Boolean(summary.querySelector(".lucide-chevron-right")),
          hasInlineDetails: Boolean(
            summary.parentElement?.querySelector('[data-slot="collapsible-content"]'),
          ),
        }),
      ),
    TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  );

  expect(summaries).toHaveLength(CHILD_COUNT);
  expect(summaries.every((summary) => summary.ariaExpanded === null)).toBe(true);
  expect(summaries.every((summary) => !summary.hasChevron)).toBe(true);
  expect(summaries.every((summary) => !summary.hasInlineDetails)).toBe(true);
}

async function openAllSubagentTabs(): Promise<void> {
  await browser.execute(
    (prefix, expected) => {
      const summaries = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`),
      ).slice(0, expected);
      for (const summary of summaries) summary.click();
    },
    TID_V4_SUBAGENT_OPEN_SIDE_PANE,
    CHILD_COUNT,
  );
  await waitForVisibleSubagentTabCount(CHILD_COUNT, 30000);
}

async function clickFirstSubagentSummaryAction(): Promise<void> {
  await browser.execute((prefix) => {
    document.querySelector<HTMLElement>(`[data-testid^="${prefix}-"]`)?.click();
  }, TID_V4_SUBAGENT_OPEN_SIDE_PANE);
}

async function waitForVisibleSubagentTabCount(expected: number, timeout: number): Promise<void> {
  await browser.waitUntil(async () => (await countVisibleSubagentTabs()) === expected, {
    timeout,
    timeoutMsg: `the right side did not show ${expected} subagent tabs`,
  });
}

async function countVisibleSubagentTabs(): Promise<number> {
  return browser.execute(
    () => document.querySelectorAll('[data-side-pane-tab-id^="subagent-session:"]').length,
  );
}

async function countWorkbenchPanes(): Promise<number> {
  return browser.execute(
    (testId) => document.querySelectorAll(`[data-testid^="${testId}"]`).length,
    TID_V4_PANE_SHELL,
  );
}

async function readChildTimelineStates() {
  return browser.execute(() => {
    // The old pane may still be kept alive after switching tasks; only the children corresponding to the current tabs are counted and cannot be mixed into the previous case.
    const tabs = Array.from(
      document.querySelectorAll<HTMLElement>('[data-side-pane-tab-id^="subagent-session:"]'),
    );
    return tabs.map((tab) => {
      const pane = document.querySelector<HTMLElement>(
        `[data-testid=${JSON.stringify(`v4-session-pane-${tab.dataset.sidePaneTabId}`)}]`,
      );
      const timeline = pane?.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
      return {
        tabId: tab.dataset.sidePaneTabId ?? null,
        sessionId: pane?.dataset.sessionId ?? null,
        seq: Number(pane?.dataset.projectionSeq ?? 0),
        // Do not read the user prompt to avoid false positive completion status caused by DONE marker in the command.
        assistantText: Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
          .filter((row) => row.classList.contains("group/assistant-row"))
          .map((row) => row.textContent ?? "")
          .join("\n"),
      };
    });
  });
}

async function readVisibleChildTimelineState(
  child: Awaited<ReturnType<typeof readChildTimelineStates>>[number],
  expectedText: RegExp,
) {
  const { sessionId, tabId } = child;
  if (!sessionId || !tabId) throw new Error("child tab has no session identity");
  await browser.execute((id) => {
    // The tab ID also contains the root/Host scope, and the real DOM identity must be read and cannot be spliced ​​with just the child ID.
    const tab = document.querySelector<HTMLElement>(
      `[data-side-pane-tab-id=${JSON.stringify(id)}]`,
    );
    if (!tab) throw new Error(`child tab was lost: ${id}`);
    tab.click();
  }, tabId);
  let state: Awaited<ReturnType<typeof readChildTimelineStates>>[number] | undefined;
  await browser.waitUntil(
    async () => {
      state = (await readChildTimelineStates()).find((child) => child.sessionId === sessionId);
      return Boolean(state && expectedText.test(state.assistantText));
    },
    {
      timeout: 30000,
      timeoutMsg: `did not show the expected assistant body after switching back to ${sessionId}`,
    },
  );
  if (!state) throw new Error(`child pane was lost: ${sessionId}`);
  return state;
}
