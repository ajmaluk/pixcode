// PLG13/PLG14 provider-wire candidates:
// 1) Each real provider `messages` in a multi-round session can only be appended at the end;
// 2) Switching away and reopening the same process (hot recovery) shall not overwrite the history that has been sent;
// 3) Keep the profile and do not recalculate the historical reminder even after restarting Desktop/Host/CLI (cold recovery).
//
// Bug root cause defense line: only checking that the current request "also contains plugin_reference" cannot find that the old reminder has been deleted,
// Rearrange or rebuild. Here, the complete messages prefixes of adjacent requests are compared item by item, and the Prefix Cache contract is directly locked.
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  restartIntoWorkspacePreservingProfile,
  seedPersistedModelSelection,
  seedReplayProvider,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  switchV4Model,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PROVIDER_ID = "e2e-plugin-reference-append-only";
const PROVIDER_NAME = "Plugin Reference Append Only E2E";
const MODEL_ID = "plugin-reference-append-only-model";
const PLUGIN_STABLE_ID = "skill-creator@pixcode-plugins-official";
const U1_MARKER = "E2E_PLUGIN_APPEND_ONLY_U1";
const U2_MARKER = "E2E_PLUGIN_APPEND_ONLY_U2";
const U3_MARKER = "E2E_PLUGIN_APPEND_ONLY_U3_HOT";
const U4_MARKER = "E2E_PLUGIN_APPEND_ONLY_U4_COLD";
const PARKING_MARKER = "E2E_PLUGIN_APPEND_ONLY_PARKING";
const A1_MARKER = "PLUGIN_APPEND_ONLY_A1";
const A2_MARKER = "PLUGIN_APPEND_ONLY_A2";
const A3_MARKER = "PLUGIN_APPEND_ONLY_A3_HOT";
const A4_MARKER = "PLUGIN_APPEND_ONLY_A4_COLD";
const PARKING_REPLY = "PLUGIN_APPEND_ONLY_PARKING_OK";
const PLUGIN_REFERENCE_TAG = "<plugin_reference>";

type ProviderMessage = unknown;

describe("PLG13/PLG14 Plugin references multiple rounds of hot/cold recovery append-only", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Real provider messages remain strictly prefixed across multiple rounds, hot recovery, and cold recovery", async function () {
    this.timeout(360_000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      id: PROVIDER_ID,
      models: [MODEL_ID],
      name: PROVIDER_NAME,
    });
    await seedPersistedModelSelection({
      modelId: MODEL_ID,
      providerId: PROVIDER_ID,
      reasoningLevel: "disabled",
    });
    await restartIntoWorkspacePreservingProfile();
    await prepareV4ConversationE2E({ skipProvider: true });
    // The most recent selection does not determine the current model of the created draft; the prepend takes this example Provider via a real selector.
    await switchV4Model(PROVIDER_ID, MODEL_ID, "disabled");
    await waitForSelectedModel(PROVIDER_ID, MODEL_ID);

    const u1Prompt =
      `${U1_MARKER}: Use [@skill-creator](plugin://${PLUGIN_STABLE_ID}), ` +
      `then reply with exactly "${A1_MARKER}".`;
    const request1 = await sendAndCapture(u1Prompt, U1_MARKER, A1_MARKER);
    const messages1 = readProviderMessages(request1.requestJson, "Req1");
    const reminder1 = readSinglePluginReminder(messages1, "Req1");
    const targetSessionId = await readIdleBoundSession("U1 did not create the target session");

    const u2Prompt = `${U2_MARKER}: Reply with exactly "${A2_MARKER}".`;
    const request2 = await sendAndCapture(u2Prompt, U2_MARKER, A2_MARKER);
    const messages2 = readProviderMessages(request2.requestJson, "Req2");
    assertStrictMessagePrefix(messages1, messages2, "U1 → U2");
    expect(readSinglePluginReminder(messages2, "Req2")).toEqual(reminder1);

    // PLG13 hot recovery: In the same Desktop/Host/CLI process, first complete and stay in another task,
    // Then reopen the target task. Only switches the renderer selected state and does not create a new runtime process.
    // Global new will generate another cwd, and the cold restart helper will then switch back to the original project and automatically open the target task.
    // parking must be in the same project to override explicit recovery after hot switch and cold start of the same Host/CLI.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await switchV4Model(PROVIDER_ID, MODEL_ID, "disabled");
    await sendV4Prompt(`${PARKING_MARKER}: Reply with exactly "${PARKING_REPLY}".`);
    await waitForV4AssistantMessageContaining(PARKING_REPLY, 60_000);
    const parkingSessionId = await readIdleBoundSession("parking session did not complete");
    expect(parkingSessionId).not.toBe(targetSessionId);

    await selectV4TaskById(targetSessionId);
    await waitForV4TimelineContaining(U2_MARKER, 60_000);
    const u3Prompt = `${U3_MARKER}: Reply with exactly "${A3_MARKER}".`;
    const request3 = await sendAndCapture(u3Prompt, U3_MARKER, A3_MARKER);
    const messages3 = readProviderMessages(request3.requestJson, "Req3-hot");
    assertStrictMessagePrefix(messages2, messages3, "U2 → hot U3");
    expect(readSinglePluginReminder(messages3, "Req3-hot")).toEqual(reminder1);

    // PLG14 cold recovery: first switch back to parking to prevent the target task from being automatically opened before recording; then retain
    // profile to completely restart Electron, Host and CLI, and then reopen the target task from the sidebar.
    await selectV4TaskById(parkingSessionId);
    await restartIntoWorkspacePreservingProfile();
    await waitForSelectedModel(PROVIDER_ID, MODEL_ID);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== targetSessionId,
      "Target session was opened automatically before explicit selection after cold start",
      60_000,
    );
    await selectV4TaskById(targetSessionId, 30_000);
    await waitForV4TimelineContaining(U3_MARKER, 60_000);

    const u4Prompt = `${U4_MARKER}: Reply with exactly "${A4_MARKER}".`;
    const request4 = await sendAndCapture(u4Prompt, U4_MARKER, A4_MARKER);
    const messages4 = readProviderMessages(request4.requestJson, "Req4-cold");
    assertStrictMessagePrefix(messages3, messages4, "hot U3 → cold U4");
    expect(readSinglePluginReminder(messages4, "Req4-cold")).toEqual(reminder1);

    // History reminders are only allowed in model inputs; hot/cold recovery cannot project it as a user bubble.
    const timelineHasReminder = await browser.execute(
      (tag) => (document.body.textContent ?? "").includes(tag),
      PLUGIN_REFERENCE_TAG,
    );
    expect(timelineHasReminder).toBe(false);
  });
});

async function sendAndCapture(prompt: string, marker: string, reply: string) {
  await sendV4Prompt(prompt);
  await waitForV4AssistantMessageContaining(reply, 60_000);
  await waitForV4Pane(
    (snapshot) =>
      Boolean(snapshot.sessionId && snapshot.sessionId !== "draft") && !snapshot.canStop,
    `${marker} did not complete and return to idle`,
    90_000,
  );
  const request = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(request, { expectedText: prompt, model: MODEL_ID });
  return request;
}

async function readIdleBoundSession(timeoutMsg: string): Promise<string> {
  const snapshot = await waitForV4Pane(
    (current) => Boolean(current.sessionId && current.sessionId !== "draft") && !current.canStop,
    timeoutMsg,
    90_000,
  );
  if (!snapshot.sessionId || snapshot.sessionId === "draft") {
    throw new Error(`${timeoutMsg}; sessionId=${snapshot.sessionId}`);
  }
  return snapshot.sessionId;
}

function readProviderMessages(requestJson: unknown, label: string): ProviderMessage[] {
  if (!requestJson || typeof requestJson !== "object" || Array.isArray(requestJson)) {
    throw new Error(`${label} provider request is not a JSON object`);
  }
  const messages = (requestJson as Record<string, unknown>).messages;
  if (!Array.isArray(messages)) {
    throw new Error(`${label} provider request is missing the messages array`);
  }
  return messages;
}

function assertStrictMessagePrefix(
  previous: readonly ProviderMessage[],
  next: readonly ProviderMessage[],
  label: string,
) {
  expect(next.length).toBeGreaterThan(previous.length);
  expect(next.slice(0, previous.length)).toEqual(previous);
  if (next.length <= previous.length) {
    throw new Error(
      `${label} did not append a message at the history tail: previous=${previous.length}, next=${next.length}`,
    );
  }
}

function readSinglePluginReminder(
  messages: readonly ProviderMessage[],
  label: string,
): ProviderMessage {
  const reminders = messages.filter((message) =>
    JSON.stringify(message).includes(PLUGIN_REFERENCE_TAG),
  );
  expect(reminders).toHaveLength(1);
  if (reminders.length !== 1) {
    throw new Error(`${label} plugin_reference count is not 1: ${reminders.length}`);
  }
  expect(JSON.stringify(reminders[0])).toContain(PLUGIN_STABLE_ID);
  return reminders[0];
}
