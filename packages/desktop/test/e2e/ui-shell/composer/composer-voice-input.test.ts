import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_COMPOSER_VOICE_INPUT,
  TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE,
  TID_V4_COMPOSER_VOICE_PERMISSION_OPEN_SETTINGS,
  TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE,
  TID_V4_COMPOSER_VOICE_PERMISSION_RELAUNCH,
  TID_V4_COMPOSER_VOICE_WAVEFORM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clickTestIdByDom,
  readSettings,
  seedSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  startAsrFrameDroppingProxy,
  type AsrMockScenario,
  type AsrMockSession,
} from "#e2e/helpers/asr-mock-server";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import {
  clickV4Send,
  denyV4PermissionWithFeedback,
  hasV4PermissionDialog,
  getV4Messages,
  getV4PaneSnapshot,
  pasteV4ComposerFileAttachment,
  waitForV4RowAttachments,
  selectV4TaskById,
  sendV4Prompt,
  setV4ComposerText,
  startNewV4Draft,
  switchV4Mode,
  waitForV4Pane,
  waitForV4PermissionDialogInComposerDock,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { getToastMessages, waitForToastContaining } from "#e2e/helpers/conversation-session-toast";

// Spec: docs/chat/composer-voice-input.md. The microphone is provided by the Chromium fake device wdio appArgs (sustained sine tone).

type LexicalInputE2EElement = HTMLElement & {
  __pixcodeLexicalInputE2E?: {
    getText: () => string;
    focus: () => void;
    setText: (text: string) => void;
  };
};

const PREFIX = "Prefix";

const byId = (id: string) => $(`[data-testid="${id}"]`);

// The double is started by wdio beforeSession before Electron starts (prepareVoiceInputFixture).
function mockOrigin(): string {
  const value = process.env.PIXCODE_E2E_ASR_MOCK_URL;
  if (!value) throw new Error("Missing the voice-input ASR stand-in");
  return value;
}

async function resetMock(scenario: AsrMockScenario) {
  await fetch(`${mockOrigin()}/__e2e/asr/reset`, {
    method: "POST",
    body: JSON.stringify(scenario),
  });
}

async function mockState(): Promise<{
  ticketRequests: Array<{ authorization?: string; body: string }>;
  sessions: AsrMockSession[];
}> {
  return (await (await fetch(`${mockOrigin()}/__e2e/asr/state`)).json()) as never;
}

async function voiceState(): Promise<string | null> {
  const button = await byId(TID_V4_COMPOSER_VOICE_INPUT);
  return (await button.isExisting()) ? button.getAttribute("data-voice-state") : null;
}

async function waitForVoiceState(state: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await voiceState()) === state, {
    timeout: 15_000,
    timeoutMsg: `${timeoutMsg}; latest=${await voiceState()}`,
  });
}

async function editorText(): Promise<string> {
  return browser.execute((id) => {
    const root = document.querySelector<LexicalInputE2EElement>(`[data-testid="${id}"]`);
    return root?.__pixcodeLexicalInputE2E?.getText() ?? "";
  }, TID_V4_COMPOSER_INPUT);
}

/** Each use case starts with a fixed draft, with the cursor at the end and the input box maintaining focus. */
async function resetEditor() {
  await browser.execute(
    (id, text) => {
      const bridge = document.querySelector<LexicalInputE2EElement>(
        `[data-testid="${id}"]`,
      )?.__pixcodeLexicalInputE2E;
      bridge?.setText(text);
      bridge?.focus();
    },
    TID_V4_COMPOSER_INPUT,
    PREFIX,
  );
  await browser.waitUntil(async () => (await editorText()) === PREFIX, {
    timeout: 5_000,
    timeoutMsg: "Composer was not reset",
  });
}

async function waitForEditorText(expected: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await editorText()) === expected, {
    timeout: 10_000,
    timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(await editorText())}`,
  });
}

async function runtimeLogText(): Promise<string> {
  const logs = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  if (!logs) throw new Error("Missing worker runtime log directory");
  const names = (await readdir(logs)).filter((name) => name.endsWith(".log")).sort();
  return (await Promise.all(names.map((name) => readFile(join(logs, name), "utf8")))).join("\n");
}

/** The total number of bytes of the last collection recorded by the rendering layer (including the tail block flushed), from the runtime log. */
async function lastCapturedBytes(): Promise<number | null> {
  const text = await runtimeLogText();
  const matches = [...text.matchAll(/\[voice-input\] capture stopped .*?"bytes":(\d+)/gu)];
  return matches.length > 0 ? Number(matches.at(-1)![1]) : null;
}

/** The text of user messages sent in the timeline. */
async function sentUserMessages(): Promise<string[]> {
  return (await getV4Messages("user")).map((message) => message.text);
}

async function releaseHeldCompletions() {
  await fetch(`${mockOrigin()}/__e2e/asr/release`, { method: "POST" });
}

/** Send a message in a new draft, get a real conversation and return its id. */
async function createSession(seed: string): Promise<string> {
  await startNewV4Draft();
  await setV4ComposerText(seed);
  await clickV4Send();
  await waitForV4Pane(
    (snapshot) => Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
    `Sending ${seed} did not create a session`,
    30_000,
  );
  return (await getV4PaneSnapshot()).sessionId!;
}

async function mockMicrophonePermission(status: "granted" | "denied") {
  const mock = await browser.electron.mock("systemPreferences", "getMediaAccessStatus");
  await mock.mockReturnValue(status);
}

/** When system permission is denied, click the microphone and wait for the boot layer to appear. */
async function openPermissionGuide() {
  await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
  await byId(TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE).waitForDisplayed({
    timeout: 5_000,
    timeoutMsg: "The permission guide overlay did not appear after permission was denied",
  });
}

async function startRecording() {
  await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
  await waitForVoiceState("recording", "Clicking the microphone did not enter recording state");
}

/** Default voice input shortcut key: platform main modifier key + Shift + D. browser.keys takes the CDP real input pipeline. */
async function pressVoiceShortcut() {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await browser.keys([isMac ? "Command" : "Control", "Shift", "d"]);
}

/** Platform main modifier key + single key (Command for macOS). */
async function pressPrimaryKey(key: string) {
  const isMac = await browser.execute(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await browser.keys([isMac ? "Command" : "Control", key]);
}

// The search within the task is the in-line search bar with aria-modal="false", and the input box is the only input in it.
async function isFindInputFocused(): Promise<boolean> {
  return browser.execute(() => {
    const active = document.activeElement;
    return active instanceof HTMLInputElement && Boolean(active.closest('[role="dialog"]'));
  });
}

async function waitForFindInputFocused() {
  await browser.waitUntil(isFindInputFocused, {
    timeout: 5_000,
    timeoutMsg: "In-task search did not open or the find box did not receive focus",
  });
}

async function findInputValue(): Promise<string | null> {
  return browser.execute(
    () => document.querySelector<HTMLInputElement>('[role="dialog"] input')?.value ?? null,
  );
}

async function waitForVoiceButtonAfterRefresh() {
  await byId(TID_V4_COMPOSER_VOICE_INPUT).waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: "The voice-input button was not shown after refresh",
  });
}

async function isFocusInComposerInput(): Promise<boolean> {
  return browser.execute((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    return Boolean(root && document.activeElement && root.contains(document.activeElement));
  }, TID_V4_COMPOSER_INPUT);
}

describe("Composer voice input", () => {
  let originalSettings: Awaited<ReturnType<typeof readSettings>>;

  before(async () => {
    await waitForDefaultWorkspaceReady(30_000);
    originalSettings = await readSettings();
    await seedSettings({ locale: "zh-CN", localePreference: "zh-CN" });
    await browser.refresh();
    await waitForDefaultWorkspaceReady(30_000);
  });

  beforeEach(async () => {
    await resetMock({ kind: "normal", partial: "mock interim", final: "Hello world" });
    await mockMicrophonePermission("granted");
    await byId(TID_V4_COMPOSER_VOICE_INPUT).waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "The signed-in desktop did not show the voice-input button",
    });
    await resetEditor();
  });

  afterEach(async () => {
    await browser.keys("Escape");
    await browser.electron.restoreAllMocks();
  });

  after(async () => {
    await seedSettings(originalSettings);
  });

  it("VI-01: The recognition result is written directly to the cursor, and is replaced by the final text after the end and is not automatically sent.", async () => {
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written at the caret during recording",
    );
    // The volume dot matrix is ​​displayed during recording; if the device continues to output sine tones, there should be points with volume in the dot matrix.
    const waveform = await byId(TID_V4_COMPOSER_VOICE_WAVEFORM);
    await waveform.waitForDisplayed({
      timeout: 5_000,
      timeoutMsg: "The volume dot matrix was not shown during recording",
    });
    await browser.waitUntil(
      async () => Number(await waveform.getAttribute("data-voice-active-dots")) > 0,
      { timeout: 5_000, timeoutMsg: "The volume dot matrix did not change with microphone input" },
    );
    const visual = await browser.execute(
      (buttonId, waveformId) => {
        const button = document.querySelector<HTMLElement>(`[data-testid="${buttonId}"]`)!;
        const wave = document.querySelector<HTMLElement>(`[data-testid="${waveformId}"]`)!;
        // The shared Button basic class itself has aria-invalid:border-destructive, which cannot be judged by the class name; compare the actual rendering color.
        const colorOf = (className: string) => {
          const probe = document.createElement("span");
          probe.className = className;
          document.body.append(probe);
          const color = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return color;
        };
        const iconBlue = colorOf("bg-voice-input-wave");
        const accent = colorOf("bg-voice-input-surface");
        return {
          expandTransition: getComputedStyle(wave.parentElement!.parentElement!).transitionProperty,
          destructiveColors: [colorOf("bg-destructive"), colorOf("bg-destructive-surface")],
          buttonBackground: getComputedStyle(button).backgroundColor,
          stopColor: getComputedStyle(button.querySelector("span")!).backgroundColor,
          iconBlue,
          accent,
          pillBackground: getComputedStyle(button.parentElement!).backgroundColor,
          barColor: getComputedStyle(wave.firstElementChild!).backgroundColor,
          waveWidth: wave.getBoundingClientRect().width,
          buttonWidth: button.getBoundingClientRect().width,
        };
      },
      TID_V4_COMPOSER_VOICE_INPUT,
      TID_V4_COMPOSER_VOICE_WAVEFORM,
    );
    // The stop button is a ghost (the mouse is still on the button after clicking, possibly the hover background color) and no destructive color is used;
    // The dot matrix should be no more than 3 times the width of the button.
    expect(visual.destructiveColors).not.toContain(visual.buttonBackground);
    // The capsule background color, waveform, and stop block use the sky color voice input token of DESIGN.md.
    expect(visual.stopColor).toBe(visual.iconBlue);
    expect(visual.barColor).toBe(visual.iconBlue);
    expect(visual.pillBackground).toBe(visual.accent);
    expect(visual.waveWidth).toBeLessThanOrEqual(visual.buttonWidth * 3);
    // The capsule expands with a width transition rather than appearing directly.
    expect(visual.expandTransition).toContain("grid-template-columns");
    // If the collection exceeds 300ms, the speech time will not be judged as too short.
    await browser.pause(1_000);
    await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
    await waitForVoiceState("idle", "Did not return to idle after recognition finished");

    // The final text replaces the temporary result instead of appending; the input box still has content indicating that it was not sent automatically.
    await waitForEditorText(
      `${PREFIX}Hello world`,
      "Final text did not replace the interim result",
    );
    expect(await byId(TID_V4_COMPOSER_VOICE_WAVEFORM).isExisting()).toBe(false);
    const state = await mockState();
    expect(state.ticketRequests).toHaveLength(1);
    expect(state.ticketRequests[0]!.authorization).toMatch(/^Bearer \S+/u);
    expect(JSON.parse(state.ticketRequests[0]!.body)).toEqual({ mode: "realtime" });
    const session = state.sessions[0]!;
    expect(session.start).toMatchObject({
      type: "start",
      audio: { encoding: "pcm_s16le", sample_rate: 16000, channels: 1 },
      language: "zh-CN",
    });
    // Fake device outputs audio continuously; at least 1 second of 16kHz PCM16.
    expect(session.audioBytes).toBeGreaterThan(16_000);
    expect(session.audioBytes % 2).toBe(0);
    expect(session.controls).toEqual(["finish"]);
    // Tail block regression: The audio that is less than 100ms flushed during stop should also be sent out, and all of it reaches the server before finish.
    let capturedBytes: number | null = null;
    await browser.waitUntil(
      async () => {
        capturedBytes = await lastCapturedBytes();
        return capturedBytes !== null;
      },
      { timeout: 5_000, timeoutMsg: "Runtime logs have no capture statistics" },
    );
    expect(session.audioBytesAtFinish).toBe(capturedBytes);
    expect(session.audioAfterFinish).toBe(0);
  });

  it("VI-02: Press Escape during recording to cancel and delete the voice text.", async () => {
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    await browser.keys("Escape");
    await waitForVoiceState("idle", "Did not return to idle after Escape");
    await browser.waitUntil(async () => (await mockState()).sessions[0]?.closed === true, {
      timeout: 5_000,
      timeoutMsg: "The server connection was not closed after cancel",
    });
    expect((await mockState()).sessions[0]!.controls).toEqual(["cancel"]);
    expect(await editorText()).toBe(PREFIX);
  });

  it("VI-06: In the recording, the user starts typing and clicks to stop. The final text replaces the voice text and the user input is retained.", async () => {
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    // If the collection exceeds 300ms, the speech time will not be judged as too short.
    await browser.pause(1_000);
    await browser.keys("abc");
    await waitForVoiceState("idle", "Voice input did not end after user input");
    // Use finish instead of cancel: get the final text replacement temporary result from the server, and the characters entered by the user afterwards will be retained.
    expect((await mockState()).sessions[0]!.controls).toEqual(["finish"]);
    await waitForEditorText(
      `${PREFIX}Hello worldabc`,
      "Final text did not replace the interim result or user input was lost",
    );
  });

  it("VI-07: When clicking Send during recording, wait for the final text before sending it.", async () => {
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    await browser.pause(1_000);
    await (await byId(TID_V4_COMPOSER_SEND)).click();
    let sent: string[] = [];
    await browser.waitUntil(
      async () => {
        sent = await sentUserMessages();
        return sent.some((text) => text.includes(`${PREFIX}Hello world`));
      },
      {
        timeout: 15_000,
        timeoutMsg: `The sent message is not the final speech-recognition text; sent=${JSON.stringify(sent)}`,
      },
    );
    expect((await mockState()).sessions[0]!.controls).toEqual(["finish"]);
    expect(sent.some((text) => text.includes("mock interim"))).toBe(false);
  });

  it("VI-08: Switch the session while waiting for the recognition result, abort this sending, and do not connect the session.", async () => {
    const sessionA = await createSession("VI08-A");
    const sessionB = await createSession("VI08-B");
    // B has an independent draft: switching back to B will restore it.
    await setV4ComposerText("Draft B");
    await selectV4TaskById(sessionA);
    const userMessagesA = await sentUserMessages();

    await resetMock({
      kind: "normal",
      partial: "mock interim",
      final: "must not appear after switching",
      holdFinal: true,
    });
    await resetEditor();
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    await browser.pause(1_000);
    await (await byId(TID_V4_COMPOSER_SEND)).click();
    // The server has received finish, but the final result is withheld: the send is pending recognition.
    await browser.waitUntil(
      async () => (await mockState()).sessions[0]?.controls.includes("finish") === true,
      { timeout: 5_000, timeoutMsg: "Clicking send did not emit finish" },
    );

    await selectV4TaskById(sessionB);
    await releaseHeldCompletions();
    await browser.pause(1_500);
    // After the old commit is restored, it recognizes that the target has changed and aborts it (without relying on subsequent guards to stop it by chance).
    expect(await runtimeLogText()).toContain("[voice-input] submit aborted");
    // B: The draft is still there, and the content from A has not been received, nor has it been sent to be cleared.
    expect(await editorText()).toBe("Draft B");
    expect(await sentUserMessages()).toEqual(
      expect.not.arrayContaining([expect.stringContaining("Draft B")]),
    );

    await selectV4TaskById(sessionA);
    // A: No submission occurs after cutting; the temporary voice text remains in A's draft. Wait for the timeline to load first.
    await browser.waitUntil(async () => (await sentUserMessages()).length > 0, {
      timeout: 15_000,
      timeoutMsg: "The timeline did not load after switching back to A",
    });
    expect(await sentUserMessages()).toEqual(userMessagesA);
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "A's draft did not keep the interim speech text",
    );
  });

  it("VI-09: The user has started typing before the first recognition result, and the final text is inserted at the beginning of the recording without moving the cursor.", async () => {
    await resetMock({ kind: "normal", partial: "", final: "Hello world" });
    await startRecording();
    await browser.pause(1_000);
    await browser.keys("abc");
    await waitForVoiceState("idle", "Voice input did not end after user input");
    await waitForEditorText(
      `${PREFIX}Hello worldabc`,
      "Final text was not inserted at the recording start position",
    );
    // The cursor is still after abc entered by the user: the characters entered immediately follow abc.
    await browser.keys("d");
    await waitForEditorText(
      `${PREFIX}Hello worldabcd`,
      "The caret moved after the final text was written",
    );
  });

  it("VI-10: Before the first recognition result, the user inputs before the recording start point. The start point becomes invalid and the final text is appended to the end.", async () => {
    await resetMock({ kind: "normal", partial: "", final: "Hello world" });
    await startRecording();
    await browser.pause(1_000);
    // Move the cursor to the beginning of the line and then enter: the content before the recording start point (after the "prefix") has changed, and the old offset can no longer be used.
    // Move the cursor to the beginning of the line using a DOM selection: Cmd+← issued by WebDriver under macOS does not move the contenteditable cursor.
    await browser.execute((id) => {
      const root = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode();
      if (first) window.getSelection()?.collapse(first, 0);
    }, TID_V4_COMPOSER_INPUT);
    await browser.pause(100);
    await browser.keys("ab");
    await waitForVoiceState("idle", "Voice input did not end after user input");
    // Without splitting the "prefix", press spec to append to the end; the cursor is still after the ab entered by the user.
    await waitForEditorText(
      `ab${PREFIX}Hello world`,
      "Final text was not appended at the end when the start position became invalid",
    );
    await browser.keys("c");
    await waitForEditorText(
      `abc${PREFIX}Hello world`,
      "The caret moved after the final text was written",
    );
  });

  it("VI-11: Add attachments while waiting for recognition, send them with the message and clear them from the input box after sending.", async () => {
    // Start with a new draft: The session from the previous use case may still have rounds in progress and the voice message will be queued but not appear on the timeline.
    await startNewV4Draft();
    await resetMock({
      kind: "normal",
      partial: "mock interim",
      final: "Hello world",
      holdFinal: true,
    });
    await resetEditor();
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    await browser.pause(1_000);
    await (await byId(TID_V4_COMPOSER_SEND)).click();
    await browser.waitUntil(
      async () => (await mockState()).sessions[0]?.controls.includes("finish") === true,
      { timeout: 5_000, timeoutMsg: "Clicking send did not emit finish" },
    );
    // Sending is waiting for recognition: Add an attachment at this time and wait for it to be uploaded.
    await pasteV4ComposerFileAttachment("vi11-added.png");
    await $("[data-composer-attachment-remove]").waitForExist({
      timeout: 15_000,
      timeoutMsg: "The attachment did not appear in the composer",
    });
    await browser.waitUntil(
      async () =>
        browser.execute(
          () =>
            document.querySelector(
              '[data-composer-file-attachments-row="true"] [aria-busy="true"]',
            ) === null,
        ),
      { timeout: 15_000, timeoutMsg: "The attachment did not finish uploading" },
    );
    await releaseHeldCompletions();

    let sent: { id: string | null; text: string } | undefined;
    await browser.waitUntil(
      async () => {
        sent = (await getV4Messages("user")).find((message) =>
          message.text.includes(`${PREFIX}Hello world`),
        );
        return sent !== undefined;
      },
      { timeout: 15_000, timeoutMsg: "The final speech text was not sent" },
    );
    // The attachment belongs to this sending: include it in the message and it will no longer remain in the input box after sending.
    expect(await waitForV4RowAttachments(15_000, ["vi11-added.png"])).toContain("vi11-added.png");
    await browser.waitUntil(
      async () => !(await $("[data-composer-attachment-remove]").isExisting()),
      { timeout: 5_000, timeoutMsg: "The attachment is still in the composer after sending" },
    );
  });

  it("VI-12: The user adds input after the voice text and then presses Escape. Only the voice text is deleted and the user input is retained.", async () => {
    await resetMock({
      kind: "normal",
      partial: "mock interim",
      final: "late result",
      holdFinal: true,
    });
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    await browser.pause(1_000);
    // The cursor is at the end of the voice text: the additional characters enter the same text node, and the recording enters recognition.
    await browser.keys("abc");
    await waitForEditorText(`${PREFIX}mock interimabc`, "User input was not written");
    await waitForVoiceState("finishing", "Did not enter recognizing state after user input");
    await browser.keys("Escape");
    await waitForVoiceState("idle", "Did not return to idle after Escape");
    await waitForEditorText(
      `${PREFIX}abc`,
      "Speech text was not removed after Escape, or user input was lost",
    );
    await browser.waitUntil(
      async () => (await mockState()).sessions[0]?.controls.includes("cancel") === true,
      { timeout: 5_000, timeoutMsg: "The server did not receive cancel after Escape" },
    );
    // Late final results cannot be written back to the input box.
    await releaseHeldCompletions();
    await browser.pause(1_000);
    expect(await editorText()).toBe(`${PREFIX}abc`);
    // The cursor is still after abc.
    await browser.keys("d");
    await waitForEditorText(
      `${PREFIX}abcd`,
      "The caret position is wrong after deleting the speech text",
    );
  });

  it("VI-03: Prompt to try again later when the server is busy", async () => {
    await resetMock({ kind: "ticket-error", status: 429, errorCode: "rate_limited" });
    await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
    // zh-CN locale copy: voice-input toast copy is asserted against the seeded zh-CN locale.
    await waitForToastContaining(
      "语音识别繁忙，请稍后再试",
      "No notice appeared after rate limiting",
    );
    await waitForVoiceState("idle", "Did not return to idle after rate limiting");
    expect((await mockState()).sessions).toHaveLength(0);
  });

  it("VI-04: When the server returns empty text, it prompts that the content is not recognized.", async () => {
    await resetMock({ kind: "empty-final" });
    await startRecording();
    await browser.pause(1_000);
    const before = await editorText();
    await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
    await waitForToastContaining("没有识别到内容", "No notice appeared after the empty result");
    expect(await editorText()).toBe(before);
  });

  it("VI-05: When the system denies microphone permission, the boot overlay is displayed and the button opens the system microphone settings.", async function () {
    if (process.platform === "linux") this.skip();
    await browser.electron.restoreAllMocks();
    await mockMicrophonePermission("denied");
    const openExternal = await browser.electron.mock("shell", "openExternal");
    await openExternal.mockResolvedValue(undefined);

    await openPermissionGuide();
    // When system permission is denied, no ticket will be applied for, and toast prompt will no longer be used.
    expect((await mockState()).ticketRequests).toHaveLength(0);
    expect((await getToastMessages()).some((message) => message.includes("没有麦克风权限"))).toBe(
      false,
    );
    // When the floating layer is opened, the focus does not move: the focus is still on the input box (beforeEach has focused on the input box).
    expect(
      await browser.execute(
        (id) =>
          document.querySelector(`[data-testid="${id}"]`)?.contains(document.activeElement) ??
          false,
        TID_V4_COMPOSER_INPUT,
      ),
    ).toBe(true);
    // "Reauthorization" is only available on macOS.
    expect(await byId(TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE).isExisting()).toBe(
      process.platform === "darwin",
    );
    await (await byId(TID_V4_COMPOSER_VOICE_PERMISSION_OPEN_SETTINGS)).click();
    const expectedUrl =
      process.platform === "darwin"
        ? "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"
        : "ms-settings:privacy-microphone";
    await browser.waitUntil(
      async () => {
        try {
          await expect(openExternal).toHaveBeenCalledWith(expectedUrl);
          return true;
        } catch {
          return false;
        }
      },
      { timeout: 5_000, timeoutMsg: `Did not open ${expectedUrl}` },
    );
    // After opening the settings, the floating layer is retained, and the user can continue the operation after returning.
    expect(await byId(TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE).isDisplayed()).toBe(true);
  });

  // The packaged version will actually execute tccutil to reset the microphone record of the local PixCode, and will only run on the development version of Electron (the development version skips tccutil).
  describe("macOS reauthorization", () => {
    before(function () {
      if (process.platform !== "darwin" || process.env.PIXCODE_E2E_PACKAGED_APP_PATH?.trim()) {
        this.skip();
      }
    });

    it("VI-15: After reset, the status changes to not asked. After the system pop-up box allows, the overlay is closed and prompted that it has been turned on.", async () => {
      await browser.electron.restoreAllMocks();
      const status = await browser.electron.mock("systemPreferences", "getMediaAccessStatus");
      await status.mockReturnValue("denied");
      await openPermissionGuide();

      // Simulate tccutil reset successfully: After reading that no question was asked, the user clicks "Allow" in the system pop-up box.
      await status.mockReturnValue("not-determined");
      const ask = await browser.electron.mock("systemPreferences", "askForMediaAccess");
      await ask.mockResolvedValue(true);
      await (await byId(TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE)).click();

      await byId(TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE).waitForExist({
        reverse: true,
        timeout: 5_000,
        timeoutMsg: "The overlay did not close after re-authorization succeeded",
      });
      await waitForToastContaining(
        "已开启麦克风权限",
        "No notice appeared after re-authorization succeeded",
      );
      await expect(ask).toHaveBeenCalledWith("microphone");
      // Recording does not start automatically.
      expect(await voiceState()).toBe("idle");
      expect((await mockState()).ticketRequests).toHaveLength(0);
    });

    it("VI-16: After reset, the current process still reads denied, and the floating layer needs to be restarted instead.", async () => {
      await browser.electron.restoreAllMocks();
      await mockMicrophonePermission("denied");
      const ask = await browser.electron.mock("systemPreferences", "askForMediaAccess");
      await ask.mockResolvedValue(false);
      await openPermissionGuide();

      await (await byId(TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE)).click();
      await browser.waitUntil(
        async () =>
          (await byId(TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE).getAttribute(
            "data-voice-permission-phase",
          )) === "restart-required",
        {
          timeout: 5_000,
          timeoutMsg: "No restart notice appeared when permission was still denied after reset",
        },
      );
      expect(await byId(TID_V4_COMPOSER_VOICE_PERMISSION_RELAUNCH).isDisplayed()).toBe(true);
      // The system pop-up box will not be called when the status does not change to not asked.
      await expect(ask).not.toHaveBeenCalled();
    });
  });

  it("VI-17: When the floating layer is opened, the window regains focus. If the permission is enabled, the floating layer is closed.", async function () {
    if (process.platform === "linux") this.skip();
    await browser.electron.restoreAllMocks();
    const status = await browser.electron.mock("systemPreferences", "getMediaAccessStatus");
    await status.mockReturnValue("denied");
    await openPermissionGuide();

    // The user returns to PixCode after turning on the switch in the system settings.
    await status.mockReturnValue("granted");
    // The focus monitor of the floating layer is hung up in the React effect, one frame later than the floating layer appears; focus is sent repeatedly until the floating layer is closed.
    await browser.waitUntil(
      async () => {
        await browser.execute(() => window.dispatchEvent(new Event("focus")));
        return !(await byId(TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE).isExisting());
      },
      {
        timeout: 5_000,
        interval: 300,
        timeoutMsg:
          "The overlay did not close after returning to the window with permission enabled",
      },
    );
    await waitForToastContaining(
      "已开启麦克风权限",
      "No notice appeared after permission was enabled",
    );
    expect(await voiceState()).toBe("idle");
  });

  it("VI-18: Press the shortcut key when the focus is outside the input box. The focus moves into the input box and starts recording. Press it again to end.", async () => {
    // Focus leaves the input box: The event target is the body, not in any dialog area, and is handled by the Composer of the main area focus pane.
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await isFocusInComposerInput()).toBe(false);

    await pressVoiceShortcut();
    await waitForVoiceState("recording", "Pressing the shortcut did not enter recording state");
    expect(await isFocusInComposerInput()).toBe(true);
    // The cursor returns to the last selection (end) of the editor, and the recognition result is written after the original text.
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Recognition result was not written after starting recording with the shortcut",
    );

    // If the collection exceeds 300ms, the speech time will not be judged as too short.
    await browser.pause(1_000);
    await pressVoiceShortcut();
    await waitForVoiceState("idle", "Recognition did not end after pressing the shortcut again");
    await waitForEditorText(
      `${PREFIX}Hello world`,
      "Final text did not replace the interim result after ending recording with the shortcut",
    );
    expect((await mockState()).sessions[0]!.controls).toEqual(["finish"]);
  });

  it("VI-19: When the shortcut key has been explicitly bound to other commands by the user, voice input gives way and the settings page displays Unassigned", async () => {
    // The settings file is only read on startup or refresh. A session was created in the previous use case, and the sessions in other workspaces may be restored after refreshing.
    // So don’t wait for the default workspace, just wait for Composer’s microphone button to appear.
    await seedSettings({ shortcutBindings: { findInTask: ["CmdOrCtrl+Shift+d"] } });
    await browser.refresh();
    try {
      await waitForVoiceButtonAfterRefresh();
      await resetEditor();
      await pressVoiceShortcut();
      // Keystrokes only trigger searches within user-bound tasks.
      await browser.waitUntil(
        async () =>
          browser.execute(() =>
            [...document.querySelectorAll('[role="dialog"] h2')].some(
              (title) => title.textContent === "在任务中查找",
            ),
          ),
        { timeout: 5_000, timeoutMsg: "The key press did not open in-task search" },
      );
      // Wait long enough: If the voice input also responds to the key press, a ticket has been applied for.
      await browser.pause(1_000);
      expect(await voiceState()).toBe("idle");
      expect((await mockState()).ticketRequests).toHaveLength(0);
      await browser.keys("Escape");

      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
        timeout: 15_000,
        timeoutMsg: "Settings entry button was not found",
      });
      await byId(TID_SETTINGS_PAGE).waitForDisplayed({ timeout: 15_000 });
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "shortcuts"), {
        timeout: 15_000,
        timeoutMsg: "Settings page did not show the Shortcuts section entry",
      });
      const unassigned = await byId("settings-shortcut-bind-toggleVoiceInput-unassigned");
      await unassigned.waitForDisplayed({
        timeout: 10_000,
        timeoutMsg: "Settings page did not show the voice-input shortcut as unassigned",
      });
      expect((await unassigned.getText()).trim()).toBe("未分配");
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
        timeout: 15_000,
        timeoutMsg: "Settings page did not show the back button",
      });
    } finally {
      await seedSettings({ shortcutBindings: originalSettings.shortcutBindings ?? {} });
      await browser.refresh();
      await waitForVoiceButtonAfterRefresh();
    }
  });

  it("VI-20: When binding to pure Shift characters, input normally in editable elements and start recording in non-editable areas.", async () => {
    await seedSettings({ shortcutBindings: { toggleVoiceInput: ["Shift+d"] } });
    await browser.refresh();
    try {
      await waitForVoiceButtonAfterRefresh();
      await resetEditor();
      // After refreshing, the focus() of the test bridge may not be able to get the DOM focus (the measured focus is still on the body).
      // The key will fall into the non-editing area. Use real clicks to put focus into the input box and confirm before pressing the key.
      await (await byId(TID_V4_COMPOSER_INPUT)).click();
      await browser.waitUntil(isFocusInComposerInput, {
        timeout: 5_000,
        timeoutMsg: "Focus did not enter the Composer input after clicking",
      });
      // Enter a capital D in Composer: the character is written and the voice does not start.
      await browser.keys(["Shift", "d"]);
      await browser.waitUntil(async () => (await editorText()).includes("D"), {
        timeout: 5_000,
        timeoutMsg: `The uppercase D in the Composer was swallowed by the shortcut; latest=${JSON.stringify(await editorText())}`,
      });
      expect(await voiceState()).toBe("idle");
      // Enter a capital D in the search box: enter normally.
      await pressPrimaryKey("f");
      await waitForFindInputFocused();
      await browser.keys(["Shift", "d"]);
      await browser.waitUntil(async () => (await findInputValue()) === "D", {
        timeout: 5_000,
        timeoutMsg: `The uppercase D in the find box was swallowed by the shortcut; latest=${await findInputValue()}`,
      });
      // Wait long enough: If the voice input responds to the key press, a ticket has been applied for.
      await browser.pause(1_000);
      expect(await voiceState()).toBe("idle");
      expect((await mockState()).ticketRequests).toHaveLength(0);
      await browser.keys("Escape");

      // Non-editing area keys: Start recording as usual.
      await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
      await browser.keys(["Shift", "d"]);
      await waitForVoiceState(
        "recording",
        "Shift+D outside an editable area did not start recording",
      );
      await browser.keys("Escape");
      await waitForVoiceState("idle", "Did not return to idle after Escape");
    } finally {
      await seedSettings({ shortcutBindings: originalSettings.shortcutBindings ?? {} });
      await browser.refresh();
      await waitForVoiceButtonAfterRefresh();
    }
  });

  it("VI-21: During recognition, if the shortcut key is consistent with the button, there will be no response, the key will not be intercepted, and the focus will not move.", async () => {
    await resetMock({
      kind: "normal",
      partial: "mock interim",
      final: "Hello world",
      holdFinal: true,
    });
    await startRecording();
    await waitForEditorText(
      `${PREFIX}mock interim`,
      "Interim recognition result was not written during recording",
    );
    // If the collection exceeds 300ms, the speech time will not be judged as too short.
    await browser.pause(1_000);
    await pressVoiceShortcut();
    // The server holds the final result and the status stops in recognition.
    await waitForVoiceState(
      "finishing",
      "Did not enter recognizing state after ending recording with the shortcut",
    );

    // Move the focus to the search box and press the shortcut key again.
    await pressPrimaryKey("f");
    await waitForFindInputFocused();
    await pressVoiceShortcut();
    await browser.pause(500);
    expect(await isFindInputFocused()).toBe(true);
    expect(await voiceState()).toBe("finishing");
    expect((await mockState()).sessions[0]!.controls).toEqual(["finish"]);

    await releaseHeldCompletions();
    await waitForVoiceState("idle", "Did not return to idle after releasing the final result");
    await waitForEditorText(
      `${PREFIX}Hello world`,
      "Final text did not replace the interim result",
    );
  });

  it("VI-22: Cancel the recording and retain the text when the approval card appears. The shortcut key will not start recording while the card is displayed.", async () => {
    // The fixture (fixtures/upstream/ui-shell/composer-voice-input.json) delays 4 seconds to return Bash calls that require approval.
    // Recursive deletion in guarded mode will definitely pop up an approval card; recording starts within these 4 seconds.
    await startNewV4Draft();
    await switchV4Mode("guarded");
    await sendV4Prompt("E2E_VOICE_BLOCKED Execute the fixture command once.");
    // Converting the draft to regular will change the sessionId, and switching the session itself will cancel the recording; wait until the conversion is completed and the button is available.
    // Make sure the cancellation observed below comes from the approval card.
    await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
      "VI-22 did not create a session after sending",
      30_000,
    );
    await browser.waitUntil(
      async () =>
        (await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).getAttribute("disabled")) === null,
      {
        timeout: 10_000,
        timeoutMsg: "The microphone button did not become available after the session connected",
      },
    );
    await startRecording();
    await waitForEditorText(
      "mock interim",
      "Interim recognition result was not written during recording",
    );

    // Approval card replaces and hides Composer: the recording is canceled, the server receives cancel, and the button is disabled.
    await waitForV4PermissionDialogInComposerDock();
    try {
      await waitForVoiceState(
        "idle",
        "Recording was not cancelled after the approval card appeared",
      );
      await browser.waitUntil(async () => (await mockState()).sessions[0]?.closed === true, {
        timeout: 5_000,
        timeoutMsg: "The server connection was not closed after cancel",
      });
      expect((await mockState()).sessions[0]!.controls).toEqual(["cancel"]);
      expect(
        await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).getAttribute("disabled"),
      ).not.toBeNull();

      // Press the shortcut key while the card is displayed: Do not start recording or apply for a new ticket.
      await pressVoiceShortcut();
      await browser.pause(1_000);
      expect(await voiceState()).toBe("idle");
      expect((await mockState()).ticketRequests).toHaveLength(1);
    } finally {
      // The approval must also end when the assertion fails, otherwise the card will always be hidden from Composer and subsequent use cases will not be able to find the microphone button.
      if (await hasV4PermissionDialog()) {
        await denyV4PermissionWithFeedback("VI-22: do not execute.");
      }
    }

    // After rejection, the round ends and Composer returns to display, with the temporary text still in the draft.
    await waitForV4TimelineContaining("E2E_VOICE_BLOCKED_DONE");
    await byId(TID_V4_COMPOSER_INPUT).waitForDisplayed({
      timeout: 10_000,
      timeoutMsg: "The Composer did not reappear after the approval was denied",
    });
    expect(await editorText()).toBe("mock interim");
  });

  // The Host network transport only reads the proxy settings at startup, so this set of use cases requires restarting the application; it is placed at the end and the original proxy settings are restored at the end.
  describe("Via HTTP proxy", () => {
    let proxy: Awaited<ReturnType<typeof startAsrFrameDroppingProxy>>;
    let originalNetwork: { httpProxy?: string; httpProxyNoProxy?: string };

    const restartWithNetwork = async (network: {
      httpProxy?: string;
      httpProxyNoProxy?: string;
    }) => {
      await reloadElectronSessionSafely(browser, {
        afterElectronProcessExit: async () => {
          await seedSettings(network);
        },
      });
      // To resume the last session after a reboot, the active workspace does not have to be the default workspace; this set of use cases only requires Composer and the Voice Button.
      await byId(TID_V4_COMPOSER_VOICE_INPUT).waitForDisplayed({
        timeout: 30_000,
        timeoutMsg: "The voice-input button was not shown after restart",
      });
    };

    /** Host failure logs added after this click (in order of appearance) */
    const failureLogsSince = async (before: number) =>
      [...(await runtimeLogText()).matchAll(/voice input failed (\{.*\})/gu)]
        .slice(before)
        .map((match) => JSON.parse(match[1]!) as Record<string, unknown>);

    before(async () => {
      proxy = await startAsrFrameDroppingProxy();
      // The capture mode will preset the proxy (No Proxy includes 127.0.0.1), and restore it to the original value when it ends.
      const { httpProxy, httpProxyNoProxy } = await readSettings();
      originalNetwork = { httpProxy, httpProxyNoProxy };
      // httpProxyNoProxy cannot write an empty string (the schema must be non-empty, otherwise the entire setting will fall back to the default value), so use undefined to delete it.
      await restartWithNetwork({ httpProxy: proxy.url, httpProxyNoProxy: undefined });
    });

    after(async () => {
      await restartWithNetwork(originalNetwork);
      await proxy.close();
    });

    it("VI-13: Agent drops WS data frame after handshake, prompts agent problem and records handshake result", async () => {
      const before = (await failureLogsSince(0)).length;
      await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
      await waitForToastContaining(
        "无法通过 HTTP 代理连接语音识别服务",
        "No proxy problem notice appeared after the proxy disconnected",
      );
      await waitForVoiceState("idle", "Did not return to idle after the proxy disconnected");
      // The ticket passed through the proxy successfully; the WS handshake was completed through the proxy, the start was discarded by the proxy, and the server did not receive it.
      expect(proxy.upgradedSockets).toBe(1);
      const state = await mockState();
      expect(state.ticketRequests).toHaveLength(1);
      expect(state.sessions).toHaveLength(1);
      expect(state.sessions[0]?.start).toBeUndefined();
      expect(await runtimeLogText()).toMatch(/voice input socket open .*"viaProxy":true/u);
      // The same line may appear in multiple log files, the latest one after this click will be taken.
      expect((await failureLogsSince(before)).at(-1)).toMatchObject({
        code: "proxy",
        stage: "socket",
        opened: true,
        viaProxy: true,
        closeCode: 1006,
        wasClean: false,
      });
    });

    it("VI-14: The server prompts a general failure when rejecting during the handshake phase, which is not classified as a proxy issue.", async () => {
      await resetMock({ kind: "ws-reject", status: 403 });
      const upgradedBefore = proxy.upgradedSockets;
      const before = (await failureLogsSince(0)).length;
      await (await byId(TID_V4_COMPOSER_VOICE_INPUT)).click();
      await waitForToastContaining(
        "语音识别失败，请重试",
        "No generic failure notice appeared after the handshake was rejected",
      );
      await waitForVoiceState("idle", "Did not return to idle after the handshake was rejected");
      // The handshake was unsuccessful: the proxy only forwarded a 403, no dropped frames were entered, and the server did not establish a session.
      expect(proxy.upgradedSockets).toBe(upgradedBefore);
      expect((await mockState()).sessions).toHaveLength(0);
      // The agent toast of the previous use case may still be there, and the classification is based on the Host log.
      await browser.waitUntil(async () => (await failureLogsSince(before)).length > 0, {
        timeout: 5_000,
        timeoutMsg: "Host did not record the failure after the handshake was rejected",
      });
      expect((await failureLogsSince(before)).at(-1)).toMatchObject({
        code: "failed",
        stage: "handshake",
        opened: false,
        viaProxy: true,
      });
    });
  });
});
