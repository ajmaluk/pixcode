import {
  TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
} from "@pixcode/shared/test-ids";

// For the reading convention of "processed" folding (ConversationTurnGroup's history collection), see docs/ui/chat-virtual-scroll.md.
//
// Reason for repair: After the latest round, the parent node is no longer changed and re-hanged (f207b93cda), but the folding animation is played in place.
// During the animation, the collapsed content (data-history-open="false") is still in the DOM and will not be unloaded until the animation ends. Only use
// When isExisting determines that "the row has appeared", the node that is about to be uninstalled will be obtained during the retracting process, and then all card readings will fail.
// (Container actual measurement: The first round of polling hits, and the node disappears and does not appear again after 300 ms). Therefore, "appearance" must be satisfied at the same time
// It is not in the folded fold; in the polling of card reading, the folded fold must be re-opened every round.

/** Clicking on all collapsed "Processed" folds is equivalent to the user clicking on them one by one. */
export async function openClosedHistoryFolds(): Promise<void> {
  await browser.execute((triggerPrefix: string) => {
    for (const trigger of document.querySelectorAll<HTMLElement>(
      `[data-testid^="${triggerPrefix}-"][data-history-open="false"]`,
    )) {
      trigger.click();
    }
  }, TID_CHAT_ASSISTANT_HISTORY_TRIGGER);
}

/** The node hit by the selector is in the DOM and is not in the collapsed (or being collapsed) "processed" fold. */
export async function isOutsideClosedHistory(selector: string): Promise<boolean> {
  return browser.execute(
    (target: string, contentPrefix: string) => {
      const node = document.querySelector(target);
      return (
        node !== null &&
        node.closest(`[data-testid^="${contentPrefix}-"][data-history-open="false"]`) === null
      );
    },
    selector,
    TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  );
}

/** Wait for the node to appear in the expanded fold or outside the fold: if it is not found in each round, open the collapsed fold. */
export async function revealOutsideClosedHistory(
  selector: string,
  timeoutMsg: string,
  timeout = 30_000,
): Promise<void> {
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(selector)) return true;
      await openClosedHistoryFolds();
      return false;
    },
    { timeout, timeoutMsg },
  );
}
