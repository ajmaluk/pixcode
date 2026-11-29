// STR01–STR02 Silent reminders are timed by time (docs/conversation-session-case-catalog.md "Silent Reminder (STR)"). See specifications
// apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md "Silent-turn reminder".
// Assert to read the upstream request body: a request after a slow response of 60 seconds will have a reminder, and the original byte will be played back at the original position after cold recovery; a quick and continuous silent response will not have a reminder.
import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

type Request = { messages: unknown[]; system?: unknown };

const REMINDER =
  "The user hasn't heard from you in a while. As you continue, keep them updated when there's something to tell — a finding, a change of plan.";
const SLOW_MARKER = "E2E_SILENT_REMINDER_SLOW";
const SLOW_DONE = "E2E_SILENT_REMINDER_SLOW_DONE";
const COLD_MARKER = "E2E_SILENT_REMINDER_COLD_REPLAY";
const COLD_DONE = "E2E_SILENT_REMINDER_COLD_OK";
const FAST_MARKER = "E2E_SILENT_REMINDER_FAST";
const FAST_DONE = "E2E_SILENT_REMINDER_FAST_DONE";

describe("STR silent reminder is timed", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("STR01: After two 31-second silent responses, a 60-second request will be reminded; after cold recovery, the original byte will be played back at the original position.", async function () {
    this.timeout(360000);
    await prepareV4ConversationE2E();

    const runId = Date.now();
    await sendV4Prompt(`${SLOW_MARKER}_${runId}: inspect quietly with the slow fixture.`);
    const completed = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        !snapshot.canStop &&
        snapshot.timelineText.includes(SLOW_DONE),
      "The slow-response turn did not complete",
      180000,
    );
    const sessionId = completed.sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(`Silent reminder case is missing a real sessionId: ${sessionId ?? "null"}`);
    }

    // Approximately 31 seconds after the first tool batch and less than 60 seconds before the second: no reminder; at least 62 seconds after the second: one reminder.
    expect(reminderCount(await requestByFixture("silent-reminder-slow-1"))).toBe(0);
    expect(reminderCount(await requestByFixture("silent-reminder-slow-2"))).toBe(0);
    const live = await requestByFixture("silent-reminder-slow-3");
    expect(reminderCount(live)).toBe(1);

    // Full restart of Electron, Host and CLI: reminder and its location from persistent history.
    await reloadElectronSessionSafely(browser);
    await waitForDefaultWorkspaceReady(60000);
    await selectV4TaskById(sessionId, 60000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId && !snapshot.canStop,
      `Session ${sessionId} was not restored after the CLI cold restart`,
      60000,
    );
    await sendV4Prompt(`${COLD_MARKER}_${runId}: reply with exactly ${COLD_DONE}.`);
    await waitForV4AssistantMessageContaining(COLD_DONE, 60000);
    const cold = await requestByFixture("silent-reminder-cold-followup");
    // The first request in a new round does not collect silent reminders; the reminders before restarting remain in the prefix.
    expect(reminderCount(cold)).toBe(1);
    expect(withoutCacheControl(cold.messages.slice(0, live.messages.length))).toEqual(
      withoutCacheControl(live.messages),
    );
  });

  it("STR02: Six silent responses in rapid succession without reminder", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();

    const runId = Date.now();
    await sendV4Prompt(`${FAST_MARKER}_${runId}: inspect quietly with the fast fixture.`);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop && snapshot.timelineText.includes(FAST_DONE),
      "The fast silent-response turn did not complete",
      120000,
    );
    for (let step = 1; step <= 7; step++) {
      expect(reminderCount(await requestByFixture(`silent-reminder-fast-${step}`))).toBe(0);
    }
  });
});

async function requestByFixture(fixtureId: string): Promise<Request> {
  const evidence = (await getUpstreamRequestEvidence({})).filter(
    (record) => record.fixtureId === fixtureId,
  );
  expect(evidence).toHaveLength(1);
  return evidence[0]!.requestJson as Request;
}

function reminderCount(request: Request): number {
  // The reminder is the system message when MCS is on, and the user side <system-reminder> when it is off; both are in messages.
  return JSON.stringify(request.messages).split(JSON.stringify(REMINDER).slice(1, -1)).length - 1;
}

function withoutCacheControl(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCacheControl);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "cache_control")
      .map(([key, item]) => [key, withoutCacheControl(item)]),
  );
}
