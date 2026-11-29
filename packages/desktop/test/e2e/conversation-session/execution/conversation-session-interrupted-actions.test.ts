import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  editFirstV4UserQuery,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";
import { waitForQueueContaining, waitForQueueCount } from "#e2e/helpers/conversation-session-queue";

const PARTIAL = "E2E_INTERRUPTED_PARTIAL";

declare global {
  interface Window {
    __interruptedTurnIdentity?: { node: Element; turnId: string };
  }
}

describe("Session Area Interrupted Actions E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Edit is allowed after interrupted; fork is not allowed in empty queue and stopped assistant partial under held queue.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();
    // Reason: The old Stop/Edit/Fork selector has been retired and the fast completion branch skips the core assertion directly.
    // Playback remains connected after the real partial; V4 Stop must be clicked and natural completion cannot be used instead of interrupted.
    const source = "E2E_INTERRUPTED_EDIT_SOURCE";
    await startPartial(source);
    await clickV4Stop();
    await waitForV4Pane((pane) => !pane.canStop, "Stop did not finish the current turn");
    await assertStoppedTurnIdentity();
    await assertPartialCannotFork();
    const edited = "E2E_INTERRUPTED_EDIT_RERUN";
    expect((await getV4Messages("user")).at(-1)?.text).toContain(source);
    await editFirstV4UserQuery(edited);
    await waitForUpstreamRequestContaining(edited);
    await waitForV4UserMessageContaining(edited);
    await assertVisibleV4UserMessagesNotContaining(source);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4Pane((pane) => !pane.canStop, "Edit rerun did not complete");

    for (const held of [false, true]) {
      await startNewV4Draft();
      await startPartial(held ? "E2E_INTERRUPTED_NO_FORK_HELD" : "E2E_INTERRUPTED_NO_FORK_EMPTY");
      let queuedId: string | undefined;
      if (held) {
        await sendV4Prompt("E2E_INTERRUPTED_NO_FORK_HELD_QUEUE");
        await waitForQueueContaining("E2E_INTERRUPTED_NO_FORK_HELD_QUEUE");
        queuedId = (await waitForQueueCount(1))[0]?.id;
        expect(queuedId).toBeTruthy();
      }
      await clickV4Stop();
      await waitForV4Pane(
        (pane) => !pane.canStop,
        "Did not finish after stopping the partial turn",
      );
      await assertStoppedTurnIdentity();
      await assertPartialCannotFork();
      const queue = await waitForQueueCount(held ? 1 : 0);
      if (held) {
        expect(queue[0]?.id).toBe(queuedId);
        expect(queue[0]?.content).toContain("E2E_INTERRUPTED_NO_FORK_HELD_QUEUE");
      }
    }
  });
});

async function startPartial(marker: string) {
  await sendV4Prompt(
    `E2E_SLOW_STREAM ${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`,
  );
  await waitForV4UserMessageContaining(marker);
  await waitForV4AssistantMessageContaining(PARTIAL);
  await waitForV4Pane((pane) => pane.canStop, "Controlled partial did not keep the running window");
  await browser.execute(() => {
    const node = document.querySelector('[data-v4-running-live-tail="true"]');
    const turnId = node?.getAttribute("data-turn-id");
    if (!node || !turnId) throw new Error("No turn was running before Stop");
    window.__interruptedTurnIdentity = { node, turnId };
  });
}

async function assertStoppedTurnIdentity() {
  // Stop has moved the entire cycle to another parent container; just checking the text still misses rehangs and fade-ins.
  // canStop and the message final state may arrive in frames, and you must wait until the current round actually exits running before checking the identity.
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const before = window.__interruptedTurnIdentity;
        if (!before) return false;
        const current = document.querySelector(
          `[data-v4-turn-unit][data-turn-id="${before.turnId}"]`,
        );
        return current !== null && current.getAttribute("data-v4-running-live-tail") !== "true";
      }),
    { timeout: 10000, timeoutMsg: "The current turn has not shown a terminal state after Stop" },
  );
  const identity = await browser.execute(() => {
    const before = window.__interruptedTurnIdentity;
    if (!before) throw new Error("Turn identity was not recorded before Stop");
    const current = document.querySelector(`[data-v4-turn-unit][data-turn-id="${before.turnId}"]`);
    return { sameNode: current === before.node, connected: before.node.isConnected };
  });
  expect(identity).toEqual({ sameNode: true, connected: true });
}

async function assertPartialCannotFork() {
  const partial = (await getV4Messages("assistant")).find((message) =>
    message.text.includes(PARTIAL),
  );
  expect(partial?.id).toBeTruthy();
  const enabled = await browser.execute((rowId) => {
    const row = document.querySelector<HTMLElement>(`[data-row-id="${rowId}"]`);
    if (!row)
      throw new Error("The partial row does not exist, so fork prohibition cannot be proven");
    return Array.from(row.querySelectorAll<HTMLButtonElement>('[data-testid^="v4-fork-"]')).some(
      (button) => !button.disabled && button.getAttribute("aria-disabled") !== "true",
    );
  }, partial!.id);
  expect(enabled).toBe(false);
}
