// PLG16 formal E2E: The model-only system reminder referenced by the Plugin must put the Plugin
// The canonical Subagent identifier of the current Session that is actually successfully loaded is sent to the provider together;
// Profile descriptions, system prompts, or file paths must not be injected, and reminders must not be displayed on the timeline.
import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  PLUGIN_INLINE_ID,
  PLUGIN_INLINE_SUBAGENT_NAME,
  restartPluginLifecycleApp,
  seedInlineLifecyclePlugin,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PROMPT_MARKER = "E2E_PLUGIN_REFERENCE_SUBAGENT";
const REPLY_MARKER = "PLUGIN_REFERENCE_SUBAGENT_REPLY_OK";
const PLUGIN_REFERENCE_TAG = "<plugin_reference>";

describe("PLG16 Plugin reference reminder contains the corresponding Subagent", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The provider receives the live canonical Subagent identifier, and neither the UI nor reminder leaks the profile content.", async function () {
    this.timeout(240_000);

    await seedInlineLifecyclePlugin();
    await restartPluginLifecycleApp();
    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const prompt =
      `${PROMPT_MARKER}: use [@${PLUGIN_INLINE_ID}](plugin://${PLUGIN_INLINE_ID}) ` +
      `and reply with exactly ${REPLY_MARKER}.`;
    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(REPLY_MARKER, 60_000);
    await waitForV4Pane(
      (state) => !state.canStop && Boolean(state.sessionId && state.sessionId !== "draft"),
      "Plugin Subagent reference turn did not return to idle",
      60_000,
    );

    const capture = await waitForUpstreamNetworkCapture(PROMPT_MARKER);
    const reminderMessages = readPluginReminderMessages(capture.requestJson);
    expect(reminderMessages).toHaveLength(1);
    const reminder = reminderMessages[0]!;
    expect(reminder).toContain(PLUGIN_INLINE_ID);
    expect(reminder).toContain(`subagents: ["${PLUGIN_INLINE_SUBAGENT_NAME}"]`);
    expect(reminder).not.toContain("E2E inline Plugin reviewer profile");
    expect(reminder).not.toContain("Review the requested files");
    expect(reminder).not.toContain("inline-reviewer.md");

    const timelineHasReminder = await browser.execute(
      (tag) => (document.body.textContent ?? "").includes(tag),
      PLUGIN_REFERENCE_TAG,
    );
    expect(timelineHasReminder).toBe(false);
  });
});

function readPluginReminderMessages(requestJson: unknown): string[] {
  if (!requestJson || typeof requestJson !== "object" || Array.isArray(requestJson)) {
    throw new Error("Plugin Subagent provider request is not a JSON object");
  }
  const messages = (requestJson as { messages?: unknown }).messages;
  if (!Array.isArray(messages)) {
    throw new Error("Plugin Subagent provider request is missing the messages array");
  }
  // Provider merges adjacent user text; legal Subagent catalog descriptions for other reminders
  // Does not belong to plugin_reference. Only checking this block still prevents profile content from entering plugin reference metadata.
  return messages.flatMap((message) => {
    const content = message?.content;
    const texts =
      typeof content === "string"
        ? [content]
        : Array.isArray(content)
          ? content.flatMap((block: { type?: string; text?: string }) =>
              block.type === "text" && typeof block.text === "string" ? [block.text] : [],
            )
          : [];
    return texts.flatMap((text: string) =>
      [...text.matchAll(/<plugin_reference>[\s\S]*?<\/plugin_reference>/g)].map(
        (match) => match[0],
      ),
    );
  });
}
