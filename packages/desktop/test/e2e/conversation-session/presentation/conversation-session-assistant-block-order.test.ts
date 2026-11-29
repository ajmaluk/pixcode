// I76: The interlaced thoughts, words and tools in a response are saved in flow order and played back according to the request rules.
// See apps/pixcode-cli/docs/design/v2/model/assistant-block-order.md for specifications.
// Specify PIXCODE_E2E_UPSTREAM_CONTEXT_WINDOW=128000 at runtime to avoid inserting automatic compression in the default small window pending review.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import {
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_TASK_ITEM,
  TID_V4_FEEDBACK_LIKE,
  TID_V4_TIMELINE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  expandAssistantHistoriesWithContent,
  expandVisibleSummaryGroups,
} from "#e2e/helpers/conversation-session-tool-diagnostics";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import { seedCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider-store";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import { E2E_NETWORK_CAPTURE_REDACTION_VALUE } from "#e2e/helpers/e2e-network-capture-redaction";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { assertProviderToolContracts } from "#e2e/helpers/provider-prefix";
import { selectUpstreamProviderModelById } from "#e2e/helpers/upstream-provider";
import {
  clickV4Stop,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";

const FOLLOW_LIVE = "E2E_BO_FOLLOW_LIVE";
const FOLLOW_COLD = "E2E_BO_FOLLOW_COLD";
const COLD_RESTORE_TIMEOUT_MS = 60_000;
const fixtureRoot = resolveE2ERuntimePath("conversation-session-assistant-block-order");

// Each form is a block sequence in a model response: A/B thinking, P/Q/R text, W plain white text, E empty text, 1/2 Read,
// 3 Write (not read-only, executed after the stream ends), 9 server tool (unknown name server_tool_use plus tool_result).
// expected is the block order of this assistant message in the next request.
const SHAPES = [
  { id: "s1", blocks: "A P B Q 1", expected: "A P B Q 1" },
  { id: "s2", blocks: "A P 1 Q", expected: "A P Q 1" },
  { id: "s3", blocks: "A 1 B 2", expected: "A 1 B 2" },
  { id: "s4", blocks: "A P 1 B 2", expected: "A P B 1 2" },
  { id: "s5", blocks: "P 1 A 2 B", expected: "P A 1 2 B" },
  { id: "s6", blocks: "A W B P 1", expected: "A W B P 1" },
  { id: "s7", blocks: "P A W B 1", expected: "P A B 1" },
  { id: "s8", blocks: "A P W 1", expected: "A P 1" },
  // Empty text blocks do not write to the library and do not enter requests; specification "known differences".
  { id: "s9", blocks: "A E B P 1", expected: "A B P 1" },
  { id: "s10", blocks: "A E P 1", expected: "A P 1" },
  { id: "s11", blocks: "W A P 1", expected: "A P 1" },
  { id: "s12", blocks: "A P B Q", expected: "A P B Q" },
  { id: "s13", blocks: "P A", expected: "P A" },
  { id: "s14", blocks: "1 A", expected: "A 1" },
  { id: "s15", blocks: "1 P 2", expected: "P 1 2" },
  { id: "s17", blocks: "P 1 Q 2 R", expected: "P Q R 1 2" },
  { id: "s18", blocks: "A P 3 Q", expected: "A P Q 3" },
  // The response stops due to the output upper limit, and the writing is automatically continued to return the text R; in subsequent requests, the two paragraphs of responses before and after are continued in flow order.
  { id: "s19", blocks: "A P B Q", expected: "A P B Q R" },
  // The server tool divides the response into two rounds: [A P 9] plus the tool result, then [B Q]; the sequence number is not reset across rounds.
  { id: "s20", blocks: "A P 9 B Q", expected: "A P 9 B Q" },
] as const;
// The automatic renewal mode ends with a renewal request; the other modes without local tools end with the first request.
const FINAL_FIXTURE: Partial<Record<(typeof SHAPES)[number]["id"], string>> = {
  s19: "block-order-s19-continue",
};

type RequestBlock = Record<string, unknown> & { type: string };
type RequestMessage = { role: string; content: unknown };
type RequestJson = { messages: RequestMessage[]; system?: unknown; tools?: unknown };

describe("I76 assistant block order", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  it("keeps stream order in rows and replays blocks by the request rules, live and after cold resume", async function () {
    this.timeout(600_000);
    await mkdir(fixtureRoot, { recursive: true });
    await writeFile(join(fixtureRoot, "a.txt"), "BO_FILE_A\n");
    await writeFile(join(fixtureRoot, "b.txt"), "BO_FILE_B\n");
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    let sessionId: string | undefined;
    for (const shape of SHAPES) {
      await runShapeTurn(shape);
      sessionId ??= (
        await waitForV4Pane(
          (state) => Boolean(state.sessionId) && state.sessionId !== "draft",
          "First round did not create a session",
        )
      ).sessionId!;
      // live: Each text block is on one line, and tool cards are sandwiched between the text in flow order.
      if (shape.id === "s1") expectRowOrder(await readRows(["S1_TEXT_P", "a.txt", "S1_TEXT_Q"]));
      // Write is executed and written to the library after the stream ends, and the Write card is still between two pieces of text.
      if (shape.id === "s18") expectBetween(await readRows(S18_ROW_MARKERS), S18_ROW_MARKERS);
      // The server tools card is between the two rounds of text.
      if (shape.id === "s20") expectBetween(await readRows(S20_ROW_MARKERS), S20_ROW_MARKERS);
    }
    const liveRows = await readRows(S17_ROW_MARKERS);
    expectS17RowOrder(liveRows);
    // The automatic continuation request brings back the output blocks in stream order, and the last one is the continuation prompt.
    const continued = await requestFor("block-order-s19-continue", "E2E_BO_S19 go");
    expect(assistantCodesByMarker(continued, "E2E_BO_S19_")).toEqual(["A", "P", "B", "Q"]);
    expect(JSON.stringify(continued.messages.at(-1))).toContain("Output token limit hit");

    await sendV4Prompt(`${FOLLOW_LIVE} follow-up before cold recovery.`);
    await waitForV4TimelineContaining(`${FOLLOW_LIVE}_DONE`, 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up before cold recovery did not finish");

    await restartAppAndRestoreSession(sessionId!);
    await waitForV4TimelineContaining(`${FOLLOW_LIVE}_DONE`, COLD_RESTORE_TIMEOUT_MS);
    // After cold recovery, the line order and line spacing remain unchanged: it will be discovered if two paragraphs of text are merged or the tool card is transposed.
    const coldRows = await readRows(S17_ROW_MARKERS);
    expectS17RowOrder(coldRows);
    expect(rowGaps(coldRows)).toEqual(rowGaps(liveRows));
    expectBetween(await readRows(S18_ROW_MARKERS), S18_ROW_MARKERS);
    expectBetween(await readRows(S20_ROW_MARKERS), S20_ROW_MARKERS);

    await sendV4Prompt(`${FOLLOW_COLD} follow-up after cold recovery.`);
    await waitForV4TimelineContaining(`${FOLLOW_COLD}_DONE`, 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up after cold recovery did not finish");

    // The follow fixture matches all think signatures on the original request; a hit proves that the signature bytes are brought back intact with the think block.
    const live = await requestFor("block-order-follow-live", FOLLOW_LIVE);
    const cold = await requestFor("block-order-follow-cold", FOLLOW_COLD);

    const expected = Object.fromEntries(
      SHAPES.map((shape) => [shape.id, shape.expected.split(" ")]),
    );
    expect(assistantBlocksByShape(live)).toEqual(expected);
    expect(assistantBlocksByShape(cold)).toEqual(expected);
    for (const block of assistantBlocks(cold).filter((item) => item.type === "thinking")) {
      expect(block.signature).toBe(E2E_NETWORK_CAPTURE_REDACTION_VALUE);
    }
    // Cold recovery rebuilds the asynchronous MCP directory; system, built-in tools, and sent messages must remain intact.
    expect(stripCacheControl(cold.system)).toEqual(stripCacheControl(live.system));
    assertProviderToolContracts(live.tools, cold.tools);
    expect(stripCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      stripCacheControl(live.messages),
    );
    // Each main request in the session is an append to the previous one. The warehouse tracking tool uses model-io digest to reconstruct the response, which cannot be represented by the server tool.
    // Split a response into three messages, so the captured requests are directly compared here.
    await expectEachRequestAppends("E2E_BO_S1 go");
  });

  it("keeps finished blocks on stop, feedback on the last row, the first text in search, and the order on the phone", async function () {
    this.timeout(600_000);
    await prepareV4ConversationE2E();

    // Stop: All four blocks are completed, and the flow stops before message_delta; after stopping, the two paragraphs of text occupy one line each.
    await sendV4Prompt("E2E_BO_STOP go");
    await waitForV4TimelineContaining("E2E_BO_STOP_TEXT_Q", 60_000);
    await clickV4Stop();
    await waitForV4Pane((state) => !state.canStop, "Conversation was still running after stop");
    const sessionId = (
      await waitForV4Pane(
        (state) => Boolean(state.sessionId) && state.sessionId !== "draft",
        "No session after stop",
      )
    ).sessionId!;

    await sendV4Prompt("E2E_BO_FB go");
    await waitForV4TimelineContaining("E2E_BO_FB_TEXT_Q", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Feedback round did not finish");
    const liveRows = await readRows(SF_ROW_MARKERS);
    expectSfRowOrder(liveRows);
    // The feedback button is only at the end of the wheel; this message has two lines of text, and the end of the wheel is the line where the text Q is.
    await clickFeedbackLike(liveRows, "E2E_BO_FB_TEXT_Q");

    await sendV4Prompt("E2E_BO_SF_FOLLOW_LIVE follow-up before cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_SF_FOLLOW_LIVE_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up before cold recovery did not finish");

    await restartAppAndRestoreSession(sessionId);
    await waitForV4TimelineContaining("E2E_BO_SF_FOLLOW_LIVE_DONE", COLD_RESTORE_TIMEOUT_MS);
    const coldRows = await readRows(SF_ROW_MARKERS);
    expectSfRowOrder(coldRows);
    // Feedback is written in the last text line of the message; cold recovery reads the same line and the button is still pressed.
    expect(await feedbackLikePressed(coldRows, "E2E_BO_FB_TEXT_Q")).toBe(true);

    await sendV4Prompt("E2E_BO_SF_FOLLOW_COLD follow-up after cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_SF_FOLLOW_COLD_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up after cold recovery did not finish");

    const live = await requestFor("block-order-sf-follow-live", "E2E_BO_SF_FOLLOW_LIVE");
    const cold = await requestFor("block-order-sf-follow-cold", "E2E_BO_SF_FOLLOW_COLD");
    // The stopped message retains the completed four blocks in the same order; the two paragraphs of text are not merged.
    expect(assistantCodesByMarker(cold, "E2E_BO_STOP_")).toEqual(["A", "P", "B", "Q"]);
    expect(assistantCodesByMarker(cold, "E2E_BO_FB_")).toEqual(["A", "P", "B", "Q"]);
    expect(stripCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      stripCacheControl(live.messages),
    );

    // The search index includes every text section of the message, not just the last section.
    await expectTaskSearchFinds("E2E_BO_FB_TEXT_P", sessionId);
    await expectPhoneRowOrder(sessionId);
  });

  it("drops a reply that has only reasoning and whitespace from later requests", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_BO_S16 go");
    await browser.waitUntil(
      async () =>
        (await getUpstreamRequestEvidence({ includes: ["E2E_BO_S16 go"] })).some(
          (record) => record.fixtureId === "block-order-s16" && record.status === "complete",
        ),
      { timeout: 60_000, interval: 500, timeoutMsg: "E2E_BO_S16 request did not complete" },
    );
    await waitForV4Pane((state) => !state.canStop, "E2E_BO_S16 round did not finish");
    const sessionId = (
      await waitForV4Pane(
        (state) => Boolean(state.sessionId) && state.sessionId !== "draft",
        "E2E_BO_S16 has no session",
      )
    ).sessionId!;

    await sendV4Prompt("E2E_BO_S16_FOLLOW_LIVE follow-up before cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_S16_FOLLOW_LIVE_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up before cold recovery did not finish");
    await restartAppAndRestoreSession(sessionId);
    await waitForV4TimelineContaining("E2E_BO_S16_FOLLOW_LIVE_DONE", COLD_RESTORE_TIMEOUT_MS);

    await sendV4Prompt("E2E_BO_S16_FOLLOW_COLD follow-up after cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_S16_FOLLOW_COLD_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up after cold recovery did not finish");

    const live = await requestFor("block-order-s16-follow-live", "E2E_BO_S16_FOLLOW_LIVE");
    const cold = await requestFor("block-order-s16-follow-cold", "E2E_BO_S16_FOLLOW_COLD");
    // Replies with only thoughts and blanks have no visible content, and are deleted in the first step of core projection just like replies with only thoughts.
    // (See specification "Reply without visible content"): Neither thoughts nor blanks are sent, and there is no assistant between the two users.
    const indexOf = (marker: string) =>
      live.messages.findIndex((message) => JSON.stringify(message.content).includes(marker));
    const promptIndex = indexOf("E2E_BO_S16 go");
    const followIndex = indexOf("E2E_BO_S16_FOLLOW_LIVE");
    expect(promptIndex).toBeGreaterThanOrEqual(0);
    expect(followIndex).toBeGreaterThanOrEqual(promptIndex);
    expect(
      live.messages
        .slice(promptIndex, followIndex + 1)
        .some((message) => message.role === "assistant"),
    ).toBe(false);
    expect(JSON.stringify(live.messages)).not.toContain("E2E_BO_S16_THINK_A");
    expect(stripCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      stripCacheControl(live.messages),
    );
  });

  it("splits text that continues after a tool call on an openai-compatible stream", async function () {
    this.timeout(300_000);
    await mkdir(fixtureRoot, { recursive: true });
    await writeFile(join(fixtureRoot, "a.txt"), "BO_FILE_A\n");
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedCustomOpenAIChatCompletionsProvider({
      modelId: OA_MODEL_ID,
      providerId: OA_PROVIDER_ID,
      providerName: OA_PROVIDER_NAME,
    });
    await refreshSeededOpenAIProvidersThroughSettings([OA_PROVIDER_NAME], {
      workspacePath: DEFAULT_WORKSPACE,
    });
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await selectUpstreamProviderModelById(OA_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: OA_PROVIDER_ID,
      providerName: OA_PROVIDER_NAME,
    });
    await ensureToolCrossProductFullAccessMode();

    await sendV4Prompt("E2E_BO_OA go");
    await waitForV4TimelineContaining("E2E_BO_OA_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "openai-compatible round did not finish");
    const sessionId = (
      await waitForV4Pane(
        (state) => Boolean(state.sessionId) && state.sessionId !== "draft",
        "No session",
      )
    ).sessionId!;
    // The provider block ids of text Q and text P are the same; a new block is opened after Read, and live is also divided into two lines.
    const liveRows = await readRows(OA_ROW_MARKERS);
    expectOaRowOrder(liveRows);

    await sendV4Prompt("E2E_BO_OA_FOLLOW_LIVE follow-up before cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_OA_FOLLOW_LIVE_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up before cold recovery did not finish");
    await restartAppAndRestoreSession(sessionId);
    await waitForV4TimelineContaining("E2E_BO_OA_FOLLOW_LIVE_DONE", COLD_RESTORE_TIMEOUT_MS);
    const coldRows = await readRows(OA_ROW_MARKERS);
    expectOaRowOrder(coldRows);
    expect(coldRows["E2E_BO_OA_TEXT_Q"]! - coldRows["E2E_BO_OA_TEXT_P"]!).toBe(
      liveRows["E2E_BO_OA_TEXT_Q"]! - liveRows["E2E_BO_OA_TEXT_P"]!,
    );

    await sendV4Prompt("E2E_BO_OA_FOLLOW_COLD follow-up after cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_OA_FOLLOW_COLD_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up after cold recovery did not finish");
    const live = await requestFor("block-order-oa-follow-live", "E2E_BO_OA_FOLLOW_LIVE");
    const cold = await requestFor("block-order-oa-follow-cold", "E2E_BO_OA_FOLLOW_COLD");
    expect(stripCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      stripCacheControl(live.messages),
    );
    // The assistant text of chat-completions is directly spliced ​​by the AI ​​SDK, and the tool calls a single field.
    const assistant = cold.messages.find(
      (message) => message.role === "assistant" && JSON.stringify(message).includes("call_bo_oa_1"),
    ) as { content: unknown; tool_calls?: Array<{ id: string }> } | undefined;
    expect(assistant?.content).toEqual("E2E_BO_OA_TEXT_PE2E_BO_OA_TEXT_Q");
    expect(assistant?.tool_calls?.map((call) => call.id)).toEqual(["call_bo_oa_1"]);
  });

  it("sends an old-format message in the old layout and only appends new messages after it", async function () {
    this.timeout(300_000);
    await mkdir(fixtureRoot, { recursive: true });
    await writeFile(join(fixtureRoot, "a.txt"), "BO_FILE_A\n");
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    await sendV4Prompt("E2E_BO_LEG go");
    await waitForV4TimelineContaining("E2E_BO_LEG_DONE", 60_000);
    await waitForV4Pane(
      (state) => !state.canStop,
      "Legacy-message conversation first round did not finish",
    );
    const sessionId = (
      await waitForV4Pane(
        (state) => Boolean(state.sessionId) && state.sessionId !== "draft",
        "Legacy-message conversation has no session",
      )
    ).sessionId!;

    // After the application exits and before restarting, the storage is rewritten. After restarting, this message is read according to the old data.
    await restartAppAndRestoreSession(sessionId, () => rewriteAsLegacyMessages(sessionId));
    await sendV4Prompt("E2E_BO_LEG_FOLLOW_OLD legacy-format follow-up.");
    await waitForV4TimelineContaining("E2E_BO_LEG_FOLLOW_OLD_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Legacy-format follow-up did not finish");

    await sendV4Prompt("E2E_BO_LEGNEW go");
    await browser.waitUntil(
      async () =>
        (await getUpstreamRequestEvidence({ includes: ["E2E_BO_LEGNEW go"] })).some(
          (record) => record.fixtureId === "block-order-legnew" && record.status === "complete",
        ),
      { timeout: 60_000, interval: 500, timeoutMsg: "E2E_BO_LEGNEW request did not complete" },
    );
    await waitForV4Pane((state) => !state.canStop, "New-message round did not finish");
    await sendV4Prompt("E2E_BO_LEG_FOLLOW_LIVE follow-up before cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_LEG_FOLLOW_LIVE_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up before cold recovery did not finish");
    await restartAppAndRestoreSession(sessionId);
    await waitForV4TimelineContaining("E2E_BO_LEG_FOLLOW_LIVE_DONE", COLD_RESTORE_TIMEOUT_MS);
    await sendV4Prompt("E2E_BO_LEG_FOLLOW_COLD follow-up after cold recovery.");
    await waitForV4TimelineContaining("E2E_BO_LEG_FOLLOW_COLD_DONE", 60_000);
    await waitForV4Pane((state) => !state.canStop, "Follow-up after cold recovery did not finish");

    const old = await requestFor("block-order-leg-follow-old", "E2E_BO_LEG_FOLLOW_OLD");
    const live = await requestFor("block-order-leg-follow-live", "E2E_BO_LEG_FOLLOW_LIVE");
    const cold = await requestFor("block-order-leg-follow-cold", "E2E_BO_LEG_FOLLOW_COLD");
    // Old layout: [all thoughts, one paragraph of text, all tool_use]; the two paragraphs of text in the old data have been directly spliced ​​into one paragraph.
    const legacyLayout = ["A", "B", "PE2E_BO_LEG_TEXT_Q", "toolu_bo_leg_1"];
    expect(assistantCodesByMarker(old, "E2E_BO_LEG_")).toEqual(legacyLayout);
    expect(assistantCodesByMarker(cold, "E2E_BO_LEG_")).toEqual(legacyLayout);
    // New messages are sent in stream order.
    expect(assistantCodesByMarker(cold, "E2E_BO_LEGNEW_")).toEqual(["A", "P", "B", "Q"]);
    // Appending new messages and cold recovery do not change the sent messages, and the bytes of the old messages remain unchanged.
    expect(stripCacheControl(live.messages.slice(0, old.messages.length))).toEqual(
      stripCacheControl(old.messages),
    );
    expect(stripCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      stripCacheControl(live.messages),
    );
  });
});

// Rewrite the assistant message in the session to the storage format before the change: part has no blockIndex, and multiple text blocks are directly spliced ​​into
// A text part, tool part with declarationIndex. node:sqlite only provides a synchronous interface; the application has exited when called, and there is no concurrent writing.
function rewriteAsLegacyMessages(sessionId: string) {
  const home = process.env.PIXCODE_E2E_HOME_DIR;
  if (!home) throw new Error("Missing PIXCODE_E2E_HOME_DIR");
  const database = new DatabaseSync(join(home, ".pixcode", "cli", "db", "db.sqlite"));
  try {
    database.exec("begin immediate");
    const messages = database
      .prepare("select id, data from message where session_id = ?")
      .all(sessionId) as Array<{ id: string; data: string }>;
    for (const message of messages) {
      if ((JSON.parse(message.data) as { role?: string }).role !== "assistant") continue;
      const parts = (
        database
          .prepare("select id, data from part where message_id = ?")
          .all(message.id) as Array<{
          id: string;
          data: string;
        }>
      )
        .map((row) => ({ id: row.id, data: JSON.parse(row.data) as Record<string, unknown> }))
        .filter((part) => Number.isInteger(part.data.blockIndex))
        .sort((left, right) => Number(left.data.blockIndex) - Number(right.data.blockIndex));
      const texts = parts.filter((part) => part.data.type === "text");
      for (const extra of texts.slice(1)) {
        database.prepare("delete from part where id = ?").run(extra.id);
      }
      if (texts[0]) texts[0].data.text = texts.map((part) => String(part.data.text)).join("");
      parts
        .filter((part) => part.data.type === "tool")
        .forEach((part, declarationIndex) => {
          part.data.declarationIndex = declarationIndex;
        });
      for (const part of parts.filter((item) => item.data.type !== "text" || item === texts[0])) {
        delete part.data.blockIndex;
        database
          .prepare("update part set data = ? where id = ?")
          .run(JSON.stringify(part.data), part.id);
      }
    }
    database.exec("commit");
  } catch (error) {
    database.exec("rollback");
    throw error;
  } finally {
    database.close();
  }
}

const OA_MODEL_ID = "e2e-bo-openai-model";
const OA_PROVIDER_ID = "e2e-bo-openai-provider";
const OA_PROVIDER_NAME = "Block Order Chat Completions";
const SF_ROW_MARKERS = [
  "E2E_BO_STOP_TEXT_P",
  "E2E_BO_STOP_TEXT_Q",
  "E2E_BO_FB_TEXT_P",
  "E2E_BO_FB_TEXT_Q",
];
const OA_ROW_MARKERS = ["E2E_BO_OA_TEXT_P", "E2E_BO_OA_TEXT_Q"];

function expectSfRowOrder(rows: Rows) {
  const order = SF_ROW_MARKERS.map((marker) => rows[marker]!);
  expect(order[0]).toBeGreaterThanOrEqual(0);
  expect(order).toEqual([...order].sort((left, right) => left - right));
  expect(new Set(order).size).toBe(order.length);
}

function expectOaRowOrder(rows: Rows) {
  const p = rows["E2E_BO_OA_TEXT_P"]!;
  const q = rows["E2E_BO_OA_TEXT_Q"]!;
  expect(p).toBeGreaterThanOrEqual(0);
  expect(q).toBeGreaterThan(p);
  expect(rows.texts[p]).not.toContain("E2E_BO_OA_TEXT_Q");
  expect(rows.texts.slice(p + 1, q).some((text) => text.includes("a.txt"))).toBe(true);
}

// Get the block of this message in the request according to the mark; the two messages of stop and feedback are independent.
function assistantCodesByMarker(request: RequestJson, marker: string): string[] {
  const message = request.messages.find(
    (item) => item.role === "assistant" && JSON.stringify(item.content).includes(marker),
  );
  return message ? blocksOf(message.content).map(describeBlock) : [];
}

async function rowIdOf(rows: Rows, marker: string): Promise<string> {
  const rowId = await browser.execute(
    (rowIndex) =>
      document
        .querySelectorAll<HTMLElement>("[data-row-id]")
        [rowIndex]?.getAttribute("data-row-id") ?? "",
    rows[marker]!,
  );
  expect(rowId).not.toBe("");
  return rowId;
}

async function clickFeedbackLike(rows: Rows, marker: string) {
  const button = await $(
    `[data-testid="${testId(TID_V4_FEEDBACK_LIKE, await rowIdOf(rows, marker))}"]`,
  );
  // Reason for repair: The trailing wheel of the expanded process area may stop under the input box; the scrolling built in moveTo is not available under Electron
  // (Browser.getWindowForTarget is not supported), the click will fall on the mode button of the input box. First use the page scroll button
  // Place it in the middle of the viewport and wait until it is not blocked before clicking.
  await browser.execute((element) => element.scrollIntoView({ block: "center" }), button);
  await button.moveTo();
  await button.waitForClickable({ timeout: 10_000 });
  await button.click();
  await browser.waitUntil(async () => (await button.getAttribute("aria-pressed")) === "true", {
    timeout: 10_000,
    timeoutMsg: "Feedback button did not become pressed after click",
  });
}

async function feedbackLikePressed(rows: Rows, marker: string): Promise<boolean> {
  const button = await $(
    `[data-testid="${testId(TID_V4_FEEDBACK_LIKE, await rowIdOf(rows, marker))}"]`,
  );
  await button.waitForExist({ timeout: 10_000 });
  return (await button.getAttribute("aria-pressed")) === "true";
}

async function expectTaskSearchFinds(query: string, sessionId: string) {
  await $('[data-testid="sidebar-search-open"]').click();
  const input = $('[role="dialog"] [cmdk-input]');
  await input.waitForDisplayed();
  await $('[role="dialog"]')
    .$('.//button[@role="tab" and (normalize-space(.)="任务" or normalize-space(.)="Tasks")]')
    .click();
  await input.setValue(query);
  await browser.waitUntil(
    async () =>
      (
        await $$('[role="dialog"] [cmdk-item][data-value^="task-result:"]').map((row) =>
          row.getAttribute("data-value"),
        )
      ).some((value) => value?.includes(sessionId)),
    { timeout: 15_000, timeoutMsg: `Search for ${query} did not find ${sessionId}` },
  );
  await browser.keys("Escape");
}

// Mobile phone remote control reads the same conversation: After expanding the process area, the text line order of the stop message and feedback message is the same as that on the desktop.
async function expectPhoneRowOrder(sessionId: string) {
  const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!endpoint || !artifactDir) throw new Error("Missing mobile fixture or artifact directory");
  const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
  const executablePath = process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE;
  const chrome = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    headless: true,
  });
  try {
    const context = await chrome.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await context.addInitScript({
      content:
        'globalThis.__name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true });',
    });
    await seedMobileFixtureLogin(context);
    const page = await context.newPage();
    await openMobilePairingPage(page, pairingUrl, {
      artifactDir,
      caseMarker: "I76",
      phase: "pairing",
      readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
    });
    await showMobileTaskHome(page);
    const toggles = page.getByTestId("virtual-project-toggle");
    for (let index = 0; index < (await toggles.count()); index += 1) {
      const toggle = toggles.nth(index);
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    }
    await page.getByTestId(testId(TID_TASK_ITEM, sessionId)).first().click();
    const handle = await page.waitForFunction(
      ({ markers, historyPrefix }) => {
        for (const trigger of document.querySelectorAll<HTMLElement>(
          `[data-testid^="${historyPrefix}-"]`,
        )) {
          const open =
            trigger.getAttribute("aria-expanded") === "true" ||
            trigger.getAttribute("data-history-open") === "true";
          if (trigger.getAttribute("data-history-has-content") !== "false" && !open) {
            trigger.click();
          }
        }
        const texts = Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]")).map(
          (row) => row.textContent ?? "",
        );
        const order = markers.map((marker) => texts.findLastIndex((text) => text.includes(marker)));
        return order.every((index) => index >= 0) ? order : null;
      },
      { markers: SF_ROW_MARKERS, historyPrefix: TID_CHAT_ASSISTANT_HISTORY_TRIGGER },
      { timeout: 30_000, polling: 500 },
    );
    const order = (await handle.jsonValue()) as number[];
    await page.screenshot({
      path: join(artifactDir, "assistant-block-order-mobile.png"),
      fullPage: true,
    });
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(new Set(order).size).toBe(order.length);
  } finally {
    await chrome.close();
  }
}

const S17_ROW_MARKERS = ["S17_TEXT_P", "S17_TEXT_Q", "S17_TEXT_R"];
const S18_ROW_MARKERS = ["S18_TEXT_P", "w.txt", "S18_TEXT_Q"];
// The server tool card displays the formatted tool name.
const S20_ROW_MARKERS = ["S20_TEXT_P", "Analyze image", "S20_TEXT_Q"];

// The three markers each occupy a line and are arranged in the given order.
function expectBetween(rows: Rows, [before, middle, after]: string[]) {
  expect(rows[before!]).toBeGreaterThanOrEqual(0);
  expect(rows[middle!]).toBeGreaterThan(rows[before!]!);
  expect(rows[after!]).toBeGreaterThan(rows[middle!]!);
}

async function runShapeTurn(shape: (typeof SHAPES)[number]) {
  const marker = `E2E_BO_${shape.id.toUpperCase()}`;
  await sendV4Prompt(`${marker} go`);
  if (/[123]/.test(shape.blocks)) {
    await waitForV4TimelineContaining(`${marker}_DONE`, 60_000);
  } else {
    // There is no closing reply for forms without local tools; wait for the last request to be completed and then wait for the round to end.
    const finalFixture = FINAL_FIXTURE[shape.id] ?? `block-order-${shape.id}`;
    await browser.waitUntil(
      async () =>
        (await getUpstreamRequestEvidence({ includes: [`${marker} go`] })).some(
          (record) => record.fixtureId === finalFixture && record.status === "complete",
        ),
      { timeout: 60_000, interval: 500, timeoutMsg: `${marker} request did not complete` },
    );
  }
  await waitForV4Pane((state) => !state.canStop, `${marker} round did not finish`);
}

// Compare adjacent main requests of the same session in order of sending: the previous messages must appear unchanged at the beginning of the next one.
// The continuation prompt writes the history as a hidden record, and requests after the continuation are only appended, without exception.
async function expectEachRequestAppends(firstPrompt: string) {
  const requests = (await getUpstreamRequestEvidence({ includes: [firstPrompt] })).map(
    (record) => stripCacheControl((record.requestJson as RequestJson).messages) as RequestMessage[],
  );
  expect(requests.length).toBeGreaterThan(SHAPES.length);
  for (const [index, next] of requests.slice(1).entries()) {
    const previous = requests[index]!;
    expect(next.slice(0, previous.length)).toEqual(previous);
  }
}

async function requestFor(fixtureId: string, marker: string): Promise<RequestJson> {
  const record = (await getUpstreamRequestEvidence({ includes: [marker] })).find(
    (entry) => entry.fixtureId === fixtureId,
  );
  expect(record?.status).toBe("complete");
  return record!.requestJson as RequestJson;
}

function blocksOf(content: unknown): RequestBlock[] {
  return Array.isArray(content)
    ? (content as RequestBlock[])
    : [{ type: "text", text: String(content) }];
}

function assistantBlocks(request: RequestJson): RequestBlock[] {
  return request.messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => blocksOf(message.content));
}

// Grouped by shape tags in blocks; closing reply (_DONE) is not part of the message under test.
function assistantBlocksByShape(request: RequestJson): Record<string, string[]> {
  const result: Record<string, string[]> = Object.fromEntries(
    SHAPES.map((shape) => [shape.id, []]),
  );
  for (const message of request.messages) {
    if (message.role !== "assistant") continue;
    const blocks = blocksOf(message.content);
    const shape = blocks.map(shapeOfBlock).find(Boolean);
    const codes = blocks.map(describeBlock);
    if (!shape || codes.every((code) => code === "DONE")) continue;
    result[shape] = [...result[shape]!, ...codes];
  }
  return result;
}

function shapeOfBlock(block: RequestBlock): string | undefined {
  const source = String(block.thinking ?? block.text ?? block.id ?? "");
  return /E2E_BO_(S\d+)_/.exec(source)?.[1]?.toLowerCase() ?? /toolu_bo_(s\d+)_/.exec(source)?.[1];
}

function describeBlock(block: RequestBlock): string {
  if (block.type === "thinking")
    return String(block.thinking).replace(/^E2E_BO_[A-Z0-9]+_THINK_/, "");
  if (block.type === "tool_use") return String(block.id).replace(/^toolu_bo_s\d+_/, "");
  if (block.type !== "text") return block.type;
  const text = String(block.text);
  if (/^E2E_BO_S\d+_DONE$/.test(text)) return "DONE";
  if (text.trim() === "") return "W";
  return text.replace(/^E2E_BO_[A-Z0-9]+_TEXT_/, "");
}

// The cache breakpoint moves with the tail of the request and does not belong to the content; the remaining fields are compared one by one.
function stripCacheControl(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value ?? null, (key, item: unknown) =>
      key === "cache_control" ? undefined : item,
    ),
  );
}

type Rows = Record<string, number> & { texts: string[] };

function expectRowOrder(rows: Rows) {
  expect(rows["S1_TEXT_P"]).toBeGreaterThanOrEqual(0);
  // S1: Thinking A, text P, thinking B, text Q, Read, the Read card is after the text Q.
  expect(rows["S1_TEXT_Q"]).toBeGreaterThan(rows["S1_TEXT_P"]!);
  expect(rows["a.txt"]).toBeGreaterThan(rows["S1_TEXT_Q"]!);
}

// S17: Text P, Read a.txt, Text Q, Read b.txt, Text R, the interface maintains the flow order.
function expectS17RowOrder(rows: Rows) {
  const p = rows["S17_TEXT_P"]!;
  const q = rows["S17_TEXT_Q"]!;
  const r = rows["S17_TEXT_R"]!;
  expect(p).toBeGreaterThanOrEqual(0);
  expect(q).toBeGreaterThan(p);
  expect(r).toBeGreaterThan(q);
  expect(rows.texts.slice(p + 1, q).some((text) => text.includes("a.txt"))).toBe(true);
  expect(rows.texts.slice(q + 1, r).some((text) => text.includes("b.txt"))).toBe(true);
}

function rowGaps(rows: Rows) {
  return {
    pToQ: rows["S17_TEXT_Q"]! - rows["S17_TEXT_P"]!,
    qToR: rows["S17_TEXT_R"]! - rows["S17_TEXT_Q"]!,
  };
}

// The process area of ​​the completed round is collapsed by default, and the sub-items are not mounted; only after expanding can the text lines and tool cards in front of the tools be read.
// The mark takes the last occurrence of the line. Cards with the same file name in previous rounds do not affect the judgment.
// Reason for repair: The timeline is a virtual list, and only the rows near the viewport are mounted; the viewport stops at the bottom after cold recovery, and the rows in previous rounds are not in the DOM.
// If you can't read everything, scroll half the screen and read again: go up first, then change to down when you reach the top.
async function readRows(markers: string[]): Promise<Rows> {
  let rows = { texts: [] as string[] } as Rows;
  let direction = -1;
  try {
    await browser.waitUntil(
      async () => {
        await expandAssistantHistoriesWithContent();
        await expandVisibleSummaryGroups();
        const texts = await browser.execute(() =>
          Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]")).map(
            (element) => element.textContent ?? "",
          ),
        );
        rows = { texts } as Rows;
        for (const marker of markers) {
          rows[marker] = texts.findLastIndex((text) => text.includes(marker));
        }
        if (markers.every((marker) => rows[marker]! >= 0)) return true;
        direction = await scrollTimelineHalfPage(direction);
        return false;
      },
      {
        timeout: 30_000,
        interval: 500,
        timeoutMsg: "Did not read rows for all blocks after expanding the process area",
      },
    );
  } catch (error) {
    throw new Error(`${String(error)}; rows=${JSON.stringify(rows)}`, { cause: error });
  }
  return rows;
}

// Scroll half the screen according to the direction and return to the actual direction: up to the top, then down, and down to the bottom, then up.
// Send the wheel event first to let the timeline treat this scroll as user scroll and no longer follow the bottom.
async function scrollTimelineHalfPage(direction: number): Promise<number> {
  return browser.execute(
    (timelineTestId, current) => {
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      if (!timeline) return current;
      const atTop = timeline.scrollTop <= 0;
      const atBottom = timeline.scrollTop + timeline.clientHeight >= timeline.scrollHeight - 1;
      const next = current < 0 && atTop ? 1 : current > 0 && atBottom ? -1 : current;
      timeline.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: next * 600 }),
      );
      timeline.scrollTop += (next * timeline.clientHeight) / 2;
      timeline.dispatchEvent(new Event("scroll"));
      return next;
    },
    TID_V4_TIMELINE,
    direction,
  );
}

async function restartAppAndRestoreSession(sessionId: string, afterExit?: () => void) {
  // Use restart with exit barrier when storage needs to be overwritten during application exit.
  if (afterExit) {
    await reloadElectronSessionSafely(browser, { afterElectronProcessExit: afterExit });
  } else {
    await browser.reloadSession();
  }
  await browser.waitUntil(
    async () => {
      try {
        const puppeteer = await browser.getPuppeteer();
        const rendererTarget = puppeteer
          .targets()
          .filter((target) => isRendererUrl(target.url()))
          .at(-1);
        const targetId = rendererTarget
          ? ((rendererTarget as unknown as { _targetId?: string })._targetId ?? null)
          : null;
        if (!targetId) return false;
        await browser.switchToWindow(targetId);
        return true;
      } catch {
        return false;
      }
    },
    {
      timeout: 30_000,
      interval: 250,
      timeoutMsg: "Did not find a renderer target after cold recovery",
    },
  );
  await waitForDefaultWorkspaceReady(COLD_RESTORE_TIMEOUT_MS);
  await selectV4TaskById(sessionId);
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId && !snapshot.canStop,
    `Cold recovery did not restore session ${sessionId}`,
    COLD_RESTORE_TIMEOUT_MS,
  );
}

function isRendererUrl(url: string) {
  try {
    return new URL(url).pathname.endsWith("/renderer/index.html");
  } catch {
    return false;
  }
}
