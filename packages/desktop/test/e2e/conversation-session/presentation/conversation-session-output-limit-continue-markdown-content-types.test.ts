import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  countUpstreamRequests,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";
import {
  getV4CompactMarkers,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import {
  buildFixtureId,
  buildSubcaseMarker,
  COMPACT_REQUEST_QUERY,
  MARKDOWN_CONTINUE_CASES,
  removeMarkdownFixtures,
  writeMarkdownFixtures,
} from "#e2e/conversation-session/conversation-session-output-limit-continue-markdown-content-types.cases";
import {
  assertMarkdownCase,
  isMarkdownCaseReady,
  readMarkdownCaseSnapshot,
} from "#e2e/conversation-session/conversation-session-output-limit-continue-markdown-content-types.dom";

const CASE_MARKER = "E2E_OUTPUT_LIMIT_CONTINUE_MARKDOWN_CONTENT_TYPES";

describe("Output-limit Continue Markdown independent content type manual review", () => {
  before(async function () {
    this.timeout(180000);
    await writeMarkdownFixtures();
    await prepareV4ConversationE2E();
  });

  beforeEach(async () => {
    // Reason: Global new uses independent cwd and cannot read relative images and file fixtures in the project.
    await startDraftFromProject(DEFAULT_WORKSPACE);
  });

  after(async function () {
    const holdMs = readManualReviewHoldMs();
    this.timeout(30000 + holdMs);

    if (holdMs > 0) {
      await browser.pause(holdMs);
    }

    await browser.electron.restoreAllMocks();
    await clearAppData();
    await removeMarkdownFixtures();
  });

  for (const definition of MARKDOWN_CONTINUE_CASES) {
    it(`OTC10/${definition.id}: this type renders a single complete assistant message after crossing Continue independently`, async function () {
      this.timeout(120000);

      const marker = buildSubcaseMarker(definition.id);
      const mainRequestQuery = {
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
        includes: [CASE_MARKER, marker],
      };

      await sendV4Prompt(
        `${CASE_MARKER} ${marker}: Return the two-part cumulative body for this Markdown type exactly as defined by the provider fixture.`,
      );
      await waitForV4AssistantMessageContaining(definition.finalAnchor);
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
        `Did not return to idle after the OTC10/${definition.id} Continue recovery chain completed`,
        90000,
      );

      await browser.waitUntil(async () => (await countUpstreamRequests(mainRequestQuery)) === 2, {
        timeout: 30000,
        timeoutMsg: `OTC10/${definition.id} did not complete exactly one length and one stop main request`,
      });
      const evidence = await getUpstreamRequestEvidence(mainRequestQuery);
      expect(evidence.map((item) => item.fixtureId)).toEqual([
        buildFixtureId(definition.id, "partial"),
        buildFixtureId(definition.id, "final"),
      ]);
      expect(evidence.every((item) => item.status === "complete")).toBe(true);
      expect(evidence[0]?.responseTextPreview).toContain('"stop_reason":"max_tokens"');
      expect(evidence[1]?.responseTextPreview).toContain('"stop_reason":"end_turn"');
      expect(await countUpstreamRequests(COMPACT_REQUEST_QUERY)).toBe(0);
      expect(await getV4CompactMarkers()).toEqual([]);

      await browser.waitUntil(
        async () => isMarkdownCaseReady(definition.id, await readMarkdownCaseSnapshot(marker)),
        {
          timeout: 30000,
          timeoutMsg: `OTC10/${definition.id} final Markdown DOM did not settle`,
        },
      );

      const snapshot = await readMarkdownCaseSnapshot(marker);
      expect(snapshot.turnId).toBeTruthy();
      expect(snapshot.assistantRows).toHaveLength(1);
      expect(snapshot.assistantRows[0]?.inHistory).toBe(false);
      expect(snapshot.assistantRows[0]?.rowId).toBeTruthy();
      expect(snapshot.assistantRows[0]?.text).toContain(definition.finalAnchor);
      assertMarkdownCase(definition.id, snapshot);
    });
  }
});

function readManualReviewHoldMs(): number {
  const parsed = Number(process.env.PIXCODE_E2E_MANUAL_REVIEW_HOLD_MS ?? "0");
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}
