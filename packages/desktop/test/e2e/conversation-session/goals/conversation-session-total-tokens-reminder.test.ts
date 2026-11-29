// TT01–TT10 token budget reminder is turned off by default (docs/conversation-session-case-catalog.md "token budget reminder").
// For specifications, see apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md "Total-tokens reminder".
// The use case follows the process covering each collection point: round head, tool batch, output continuation, cold recovery, three types of compression, sub-agent, old snapshot,
// chat completions. All assertions read the upstream request body: there is no `<total_tokens>` in system and messages.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";
import { ensureReadonlyToolFixtureFile } from "#e2e/helpers/conversation-session-readonly-tool";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import { seedCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider-store";
import { prepareIncomingMessageCapability } from "#e2e/helpers/incoming-message-capability";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { selectUpstreamProviderModelById } from "#e2e/helpers/upstream-provider";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

type Block = Record<string, unknown> & { type?: string };
type Message = { role: string; content: unknown };
type Request = { messages: Message[]; system?: unknown };

const TAG = "<total_tokens>";
// The budget line written at the end of system when the switch is on; TT09 uses this to simulate the old snapshot written when the switch is on.
const LINE = "<total_tokens>15000000 tokens left</total_tokens>";
// When the switch is off, the default system dynamic section ends with the `# Memory, notes and feedback` section.
const SYSTEM_END = "work from the context, not intermediate files.";

describe("TT token budget reminder is turned off by default", () => {
  before(async () => {
    await ensureReadonlyToolFixtureFile();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const mcs of [true, false]) {
    const M = mcs ? "MCS" : "PLAIN";
    const id = (step: number) => `tt-a${step}-${M.toLowerCase()}`;

    it(`TT01–TT04 ${M}: no reminder at turn start, after tool batches, on output continuation, or after cold restore`, async function () {
      this.timeout(480_000);
      await prepareIncomingMessageCapability(mcs);

      await runTurn(`E2E_TT_A1_${M} Read the readonly fixture twice.`, `TT_A1_DONE_${M}`);
      const sessionId = await idleSessionId("A first turn did not complete");
      await runTurn(`E2E_TT_A2_${M} Read it once more.`, `TT_A2_DONE_${M}`);
      await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
      await selectV4TaskById(sessionId, 30_000);
      await waitForV4TimelineContaining(`TT_A2_DONE_${M}`);
      await runTurn(`E2E_TT_A3_${M} Read it after resume.`, `TT_A3_DONE_${M}`);

      // tt-a6 is output continuation, and tt-a7 and above are requests after cold recovery.
      const requests = await requestsByFixture([1, 2, 3, 4, 5, 6, 7, 8].map(id));
      expectNoReminder(requests);
    });
  }

  it("TT05–TT07: There are no reminders before and after auto, manual and reactive compaction.", async function () {
    this.timeout(480_000);
    await prepareIncomingMessageCapability(true);

    // The usage of the second request exceeds the automatic compression threshold for the MCS model 1000000 window.
    await runTurn("E2E_TT_C1 Read the readonly fixture three times.", "TT_C1_DONE");
    await waitForV4CompactMarker({ origin: "auto", status: "success" }, 90_000);
    await idleSessionId("C first turn did not complete");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15_000,
      timeoutMsg: "Composer input did not appear",
    });
    await clickV4Send();
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90_000);
    await idleSessionId("Did not return to idle after manual compact");
    await runTurn("E2E_TT_C2 Read it after the manual compact.", "TT_C2_DONE");
    // Requests after the tool batch return prompt is too long, retry after reactive compaction.
    await runTurn("E2E_TT_C3 Read it before the reactive compact.", "TT_C3_DONE");

    const requests = await requestsByFixture([
      "tt-c1",
      "tt-c2",
      "tt-c-auto-summary",
      "tt-c3",
      "tt-c4",
      "tt-c-manual-summary",
      "tt-c5",
      "tt-c6",
      "tt-c7",
      "tt-c8-too-long",
      "tt-c-reactive-summary",
      "tt-c9",
      "tt-c10",
    ]);
    expectNoReminder(requests, { summaries: [2, 5, 10] });
  });

  it("TT08: There is no reminder in the notification wheel of Explore child agent and parent session.", async function () {
    this.timeout(300_000);
    await prepareIncomingMessageCapability(true);

    await sendV4Prompt("E2E_TT_S_PARENT Explore the readonly fixture in a subagent.");
    await waitForV4TimelineContaining("TT_S_PARENT_DONE", 120_000);
    await idleSessionId("S notification turn did not complete");

    const requests = await requestsByFixture([
      "tt-s-parent-agent",
      "tt-s-child-1",
      "tt-s-child-2",
      "tt-s-parent-launched",
      "tt-s-parent-notified",
    ]);
    // The child agent's system ends with Notes and also has no budget line.
    for (const child of [requests[1]!, requests[2]!])
      expect(systemText(child).endsWith("this note is about report files.)")).toBe(true);
    expectNoReminder(requests, { children: [1, 2] });
  });

  it("TT09: Old snapshots with budget lines are used unchanged until the next compaction", async function () {
    this.timeout(360_000);
    await prepareIncomingMessageCapability(true);

    await runTurn("E2E_TT_N1 hello.", "TT_N1_DONE");
    const sessionId = await idleSessionId("N first turn did not complete");
    // Rewrite the snapshot after the application exits: add a budget line at the end of the dynamic segment to simulate the snapshot written when the switch is turned on.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => rewriteSnapshotWithLine(sessionId),
    });
    await selectV4TaskById(sessionId, 30_000);
    await waitForV4TimelineContaining("TT_N1_DONE");
    await runTurn("E2E_TT_N2 hello again.", "TT_N2_DONE");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15_000,
      timeoutMsg: "Composer input did not appear",
    });
    await clickV4Send();
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90_000);
    await idleSessionId("Did not return to idle after N manual compact");
    await runTurn("E2E_TT_N3 after compact.", "TT_N3_DONE");

    const [n1, n2, n3] = await requestsByFixture(["tt-n1", "tt-n2", "tt-n3"]);
    expect(systemText(n1!).endsWith(SYSTEM_END)).toBe(true);
    // Use the old snapshot as it is: system is the first round of system plus the budget line, and the cache prefix remains unchanged; no reminder is added to the message.
    expect(systemText(n2!)).toBe(`${systemText(n1!)}\n\n${LINE}`);
    expect(messagesText(n2!)).not.toContain(TAG);
    // After compaction, the system will be rebuilt according to the current code without budget lines.
    expectNoReminder([n1!, n3!]);
  });

  it("TT10: There is no reminder in the system or message of openai chat completions", async function () {
    this.timeout(300_000);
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

    await runTurn("E2E_TT_O1 Read the readonly fixture.", "TT_O1_DONE");
    await runTurn("E2E_TT_O2 hello again.", "TT_O2_DONE");

    expectNoReminder(await requestsByFixture(["tt-o1", "tt-o2", "tt-o3"]));
  });
});

const OA_MODEL_ID = "e2e-tt-openai-model";
const OA_PROVIDER_ID = "e2e-tt-openai-provider";
const OA_PROVIDER_NAME = "Total Tokens Chat Completions";

async function runTurn(prompt: string, done: string) {
  await sendV4Prompt(prompt);
  await waitForV4TimelineContaining(done, 120_000);
  await idleSessionId(`${prompt.split(" ")[0]} did not complete`);
}

async function idleSessionId(timeoutMsg: string): Promise<string> {
  const snapshot = await waitForV4Pane(
    (current) => Boolean(current.sessionId && current.sessionId !== "draft") && !current.canStop,
    timeoutMsg,
    120_000,
  );
  return snapshot.sessionId!;
}

/** Get upstream requests by fixture id; each fixture is matched only once. */
async function requestsByFixture(ids: string[]): Promise<Request[]> {
  const records = await getUpstreamRequestEvidence({});
  return ids.map((fixtureId) => {
    const record = records.find((item) => item.fixtureId === fixtureId);
    const request = record?.requestJson as Request | undefined;
    if (!request || !Array.isArray(request.messages))
      throw new Error(`${fixtureId} had no upstream request`);
    return request;
  });
}

/**
 * There is no budget reminder for each requested system and messages. The system of the main session ends with the `# Memory, notes and feedback` section;
 * The system of the summary request is a compression-specific prompt. The system of the subagent ends with Notes, which only checks without reminders.
 */
function expectNoReminder(
  requests: Request[],
  options: { summaries?: number[]; children?: number[] } = {},
) {
  requests.forEach((request, index) => {
    expect(systemText(request)).not.toContain(TAG);
    expect(messagesText(request)).not.toContain(TAG);
    if (options.summaries?.includes(index) || options.children?.includes(index)) return;
    expect(systemText(request).endsWith(SYSTEM_END)).toBe(true);
  });
}

function systemText(request: Request): string {
  if (Array.isArray(request.system)) {
    return (request.system as Block[]).map((block) => String(block.text ?? "")).join("\u0000");
  }
  if (typeof request.system === "string") return request.system;
  const first = request.messages[0];
  return first?.role === "system" ? blocksText(first.content) : "";
}

/** The entire text of messages and the blocks within tool_result are also counted; the system of chat completions in messages[0] is not counted. */
function messagesText(request: Request): string {
  const skipFirst = request.system === undefined && request.messages[0]?.role === "system";
  return request.messages
    .filter((_, index) => !(skipFirst && index === 0))
    .map((message) => blocksText(message.content))
    .join("\n");
}

function blocksText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Block[])
    .map((block) =>
      block.type === "tool_result" ? blocksText(block.content) : String(block.text ?? ""),
    )
    .join("");
}

// Append the budget line at the end of the dynamic segment of the snapshot system. node:sqlite only provides a synchronous interface; the application has exited when called, and there is no concurrent writing.
function rewriteSnapshotWithLine(sessionId: string) {
  const home = process.env.PIXCODE_E2E_HOME_DIR;
  if (!home) throw new Error("Missing PIXCODE_E2E_HOME_DIR");
  const database = new DatabaseSync(join(home, ".pixcode", "cli", "db", "db.sqlite"));
  try {
    const id = `${sessionId}:runtime-prompt-snapshot`;
    const row = database.prepare("select data from session_entry where id = ?").get(id) as
      | { data: string }
      | undefined;
    if (!row) throw new Error(`Missing ${id}`);
    // The JSON string for a dynamic segment ends with SYSTEM_END, followed by the closing quote.
    const needle = `${SYSTEM_END}"`;
    if (row.data.split(needle).length !== 2)
      throw new Error("The snapshot has no unique dynamic-segment tail");
    if (row.data.includes(TAG)) throw new Error("The snapshot already contains a budget line");
    const line = JSON.stringify(`\n\n${LINE}`).slice(1, -1);
    database
      .prepare("update session_entry set data = ? where id = ?")
      .run(row.data.replace(needle, `${SYSTEM_END}${line}"`), id);
  } finally {
    database.close();
  }
}
