import { TID_V4_TIMELINE } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequests,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  getV4CompactMarkers,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_OUTPUT_LIMIT_CONTINUE_UI";
const PARTIAL_ONE_ANCHOR = "even if underneath it has already ";
const PARTIAL_TWO_ANCHOR = "for example here it lets the sentence stop at ";
const FINAL_ANCHOR = "an unfinished position";
const MAIN_REQUEST_QUERY = {
  excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
  includes: [CASE_MARKER],
};
const COMPACT_REQUEST_QUERY = {
  includes: ["CRITICAL: Respond with TEXT ONLY"],
};

describe("Output-limit Continue truncate mid-sentence UI manual review", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("OTC08: Only one cumulative assistant is rendered after the same natural paragraph is truncated twice in the sentence.", async function () {
    const holdMs = readManualReviewHoldMs();
    this.timeout(120000 + holdMs);

    await prepareV4ConversationE2E();
    await sendV4Prompt(
      `${CASE_MARKER}: Return one continuous body as defined by the provider fixture, hitting output-limit twice in the middle of a sentence.`,
    );

    await waitForV4AssistantMessageContaining(FINAL_ANCHOR);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Did not return to idle after the OTC08 Continue recovery chain completed",
      90000,
    );

    await browser.waitUntil(async () => (await countUpstreamRequests(MAIN_REQUEST_QUERY)) === 3, {
      timeout: 30000,
      timeoutMsg:
        "OTC08 did not complete exactly p1(length) to p2(length) to p3(stop) main requests",
    });

    const evidence = await getUpstreamRequestEvidence(MAIN_REQUEST_QUERY);
    expect(evidence.map((item) => item.fixtureId)).toEqual([
      "output-limit-continue-ui-partial-p1",
      "output-limit-continue-ui-partial-p2",
      "output-limit-continue-ui-final-p3",
    ]);
    expect(evidence.every((item) => item.status === "complete")).toBe(true);
    expect(evidence[0]?.responseTextPreview).toContain('"stop_reason":"max_tokens"');
    expect(evidence[1]?.responseTextPreview).toContain('"stop_reason":"max_tokens"');
    expect(evidence[2]?.responseTextPreview).toContain('"stop_reason":"end_turn"');
    expect(await countUpstreamRequests(COMPACT_REQUEST_QUERY)).toBe(0);
    expect(await getV4CompactMarkers()).toEqual([]);

    const rendered = await readContinueTurnSnapshot();
    expect(rendered.turnId).toBeTruthy();
    expect(rendered.assistantRows).toHaveLength(1);
    expect(rendered.assistantRows[0]?.inHistory).toBe(false);
    expect(rendered.assistantRows[0]?.rowId).toBeTruthy();
    const renderedText = rendered.assistantRows[0]?.text ?? "";
    const partialOneIndex = renderedText.indexOf(PARTIAL_ONE_ANCHOR);
    const partialTwoIndex = renderedText.indexOf(PARTIAL_TWO_ANCHOR);
    const finalIndex = renderedText.indexOf(FINAL_ANCHOR);
    expect(partialOneIndex).toBeGreaterThanOrEqual(0);
    expect(partialTwoIndex).toBeGreaterThan(partialOneIndex);
    expect(finalIndex).toBeGreaterThan(partialTwoIndex);
    expect(renderedText).toContain(`${PARTIAL_ONE_ANCHOR}started a new provider request`);
    expect(renderedText).toContain(`${PARTIAL_TWO_ANCHOR}${FINAL_ANCHOR}`);

    if (holdMs > 0) {
      await browser.pause(holdMs);
    }
  });
});

interface ContinueAssistantRowSnapshot {
  inHistory: boolean;
  rowId: string | null;
  text: string;
}

interface ContinueTurnSnapshot {
  assistantRows: ContinueAssistantRowSnapshot[];
  turnId: string | null;
}

function readContinueTurnSnapshot(): Promise<ContinueTurnSnapshot> {
  return browser.execute(
    (timelineTestId, userMarker) => {
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      const userRow = Array.from(
        timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [],
      ).find(
        (row) =>
          row.classList.contains("group/user-row") &&
          (row.innerText || row.textContent || "").includes(userMarker),
      );
      const turn = userRow?.closest<HTMLElement>("[data-turn-id]") ?? null;
      const assistantRows = Array.from(turn?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
        .filter((row) => row.classList.contains("group/assistant-row"))
        .map((row) => ({
          inHistory: Boolean(row.closest("[data-slot='collapsible-content']")),
          rowId: row.getAttribute("data-row-id"),
          text: (row.innerText || row.textContent || "").replace(/\u00a0/g, " "),
        }));
      return {
        assistantRows,
        turnId: turn?.getAttribute("data-turn-id") ?? null,
      };
    },
    TID_V4_TIMELINE,
    CASE_MARKER,
  );
}

function readManualReviewHoldMs(): number {
  const parsed = Number(process.env.PIXCODE_E2E_MANUAL_REVIEW_HOLD_MS ?? "0");
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}
