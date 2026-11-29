// PLG01 (wire half area) + PLG12/PLG15 (store trial) + S01 (plugins group half area) formal E2E:
// 1) The plugins group candidate appears in the @ panel. After selecting, composer inserts canonical `plugin://` markdown;
// 2) At the top of the Plugin store details page, Try now only prefills the canonical reference; the example prompt word continues to prefill the reference + prompt;
//    Neither entry is sent automatically;
// 3) After sending the message containing the canonical Plugin reference, the provider requests the identifiers-only
//    `plugin_reference` reminder (deterministic replay fixture with bodyIncludes "<plugin_reference>"
//    Only then the main response is released and a Read test tool call is driven), and the final reply marker appears on the timeline;
//    Reminder does not appear in the user-visible timeline, and the request does not contain forbidden injected fields such as path/env.
// The reference target uses the official pure content plug-in skill-creator enabled by default (stable id determined, no installation steps required).
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  TID_PROMPT_SUGGESTION_OPTION,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clickV4SlashOption,
  getV4ComposerText,
  hasV4SlashPanel,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4MentionOptionPrefix,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  clickPluginControl,
  openPluginCard,
  openPluginSettings,
} from "#e2e/helpers/plugin-management-lifecycle";

const PLUGIN_STABLE_ID = "skill-creator@pixcode-plugins-official";
const STORE_TRY_PLUGIN_STABLE_ID = "pixcode-guide@pixcode-plugins-official";
const STORE_TRY_PLUGIN_ICON = "https://pixcode.uthakkan.in/plugins/assets/pixcode-guide/icon.png";
const PROMPT_MARKER = "E2E_PLUGIN_REFERENCE";
const REPLY_MARKER = "PLUGIN_REFERENCE_REPLY_OK";
const NOTE_RELATIVE_PATH = "plugin-reference-e2e/note.md";
const NOTE_BODY = "PLUGIN_REFERENCE_NOTE_BODY";
const SCREENSHOT_DIR = join(process.cwd(), ".e2e-artifacts", "plugin-reference");

// Screenshots are only used as manual review artifacts and are not used for passing judgment (conversation-session-ui-testid-contract).
async function captureEvidence(label: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await browser.saveScreenshot(join(SCREENSHOT_DIR, `${label}.png`));
}

async function readPluginMentionPresentation(pluginId: string): Promise<{
  found: boolean;
  iconSrc: string | null;
  label: string;
}> {
  return browser.execute(
    (inputTestId, mentionId) => {
      const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
      const mention = Array.from(
        input?.querySelectorAll<HTMLElement>("[data-mention-category='plugins']") ?? [],
      ).find((element) => element.getAttribute("data-mention-id") === mentionId);
      // The mention icon has been changed to a CSS decoration to prevent the icon loading callback from destroying the Lexical selection.
      const image = mention?.style.getPropertyValue("--mention-image").trim();
      return {
        found: Boolean(mention),
        iconSrc: image?.startsWith("url(") ? (JSON.parse(image.slice(4, -1)) as string) : null,
        label: mention?.textContent ?? "",
      };
    },
    TID_V4_COMPOSER_INPUT,
    `plugin:${pluginId}`,
  );
}

// Take the product's own editor.focus() (the same path as Try now's requestFocus),
// Let the native selection feed back according to the real logic, and then send the real keys.
async function focusV4Composer(): Promise<void> {
  await browser.execute((inputTestId) => {
    const input = document.querySelector<
      HTMLElement & { __pixcodeLexicalInputE2E?: { focus: () => void } }
    >(`[data-testid="${inputTestId}"]`);
    input?.__pixcodeLexicalInputE2E?.focus();
  }, TID_V4_COMPOSER_INPUT);
}

describe("PLG plugin reference: @ panel plugins grouped with plugin_reference reminder", () => {
  beforeEach(async () => {
    // Try now uses global new semantics; return to the project where the folder is located in the next scene.
    await prepareV4ConversationE2E();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("@ Panel displays plugins group candidates, select and insert canonical plugin:// markdown", async () => {
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "@pixcode-guide", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    const pluginOptionId = await waitForV4MentionOptionPrefix(
      `plugin:${STORE_TRY_PLUGIN_STABLE_ID}`,
      30000,
    );
    expect(pluginOptionId).toBe(`plugin:${STORE_TRY_PLUGIN_STABLE_ID}`);
    const pickerIcon = await browser.execute(
      (optionTestId) =>
        document
          .querySelector<HTMLElement>(`[data-testid="${optionTestId}"]`)
          ?.querySelector<HTMLImageElement>("img")?.src ?? null,
      testId(TID_PROMPT_SUGGESTION_OPTION, pluginOptionId),
    );
    expect(pickerIcon).toBe(STORE_TRY_PLUGIN_ICON);
    await captureEvidence("01-picker-plugins-group");

    expect(await clickV4SlashOption(pluginOptionId)).toBe(true);
    await browser.waitUntil(async () => ((await getV4ComposerText()) ?? "").includes("plugin://"), {
      timeout: 15000,
      timeoutMsg:
        "Composer did not insert the canonical plugin:// markdown after selecting the plugin mention",
    });
    await browser.waitUntil(async () => !(await hasV4SlashPanel()), {
      timeout: 15000,
      timeoutMsg: "Panel did not close after selecting the plugin mention",
    });
    expect(await readPluginMentionPresentation(STORE_TRY_PLUGIN_STABLE_ID)).toEqual({
      found: true,
      iconSrc: STORE_TRY_PLUGIN_ICON,
      label: "pixcode-guide",
    });
    await captureEvidence("02-composer-plugin-chip");

    // Clear the draft to avoid affecting subsequent use cases.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
  });

  it("Plugin store top Try now only prefills canonical references and does not send automatically", async () => {
    await openPluginSettings();
    await openPluginCard(STORE_TRY_PLUGIN_STABLE_ID);
    await captureEvidence("03-plugin-store-try-now-detail");
    await clickPluginControl("plugin-store-try-now", {
      pluginId: STORE_TRY_PLUGIN_STABLE_ID,
    });

    await waitForV4Pane(
      (state) => state.sessionId === "draft" && !state.canStop,
      "Plugin store Try now did not enter an idle draft through the standard new-task flow",
      30000,
    );
    await browser.waitUntil(
      async () =>
        ((await getV4ComposerText()) ?? "").includes(`plugin://${STORE_TRY_PLUGIN_STABLE_ID}`),
      {
        timeout: 30000,
        timeoutMsg: "Plugin store Try now did not prefill the canonical Plugin reference",
      },
    );
    const tryNowText = (await getV4ComposerText()) ?? "";
    for (const prompt of [
      "How do I configure MCP servers in PixCode?",
      "Diagnose my current PixCode setup",
      // The Chinese prompts and product labels below are canonical plugin content matched byte-for-byte.
      "PixCode 里怎么配置 MCP 服务器？",
      "帮我诊断当前的 PixCode 配置",
    ]) {
      expect(tryNowText).not.toContain(prompt);
    }
    const tryNowMention = await readPluginMentionPresentation(STORE_TRY_PLUGIN_STABLE_ID);
    expect(tryNowMention.found).toBe(true);
    expect(tryNowMention.iconSrc).toBe(STORE_TRY_PLUGIN_ICON);
    expect(["PixCode Guide", "PixCode 使用指南"]).toContain(tryNowMention.label);
    await captureEvidence("04-plugin-store-try-now-draft");

    // Return guard: When Try now only prefills the reference and no trailing text, the cursor will fall inside the mention token.
    // Really pressing the space will cause Lexical to replace the entire node according to token semantics, and the reference will disappear directly (v3.7.1~v3.7.6).
    // Real keystrokes must be used here, and the jsdom structure assertion cannot cover the native selection feedback loop.
    await focusV4Composer();
    await browser.keys(" ");
    const afterSpaceMention = await readPluginMentionPresentation(STORE_TRY_PLUGIN_STABLE_ID);
    expect(afterSpaceMention.found).toBe(true);
    expect((await getV4ComposerText()) ?? "").toContain(`plugin://${STORE_TRY_PLUGIN_STABLE_ID}`);
    await captureEvidence("04b-plugin-store-try-now-after-space");

    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "v4 composer is not editable after Plugin store Try now",
    });
  });

  it("Plugin store example prompt word pre-filled canonical quote and prompt word but not automatically sent", async () => {
    await openPluginSettings();
    await openPluginCard(STORE_TRY_PLUGIN_STABLE_ID);
    await clickPluginControl("plugin-store-example-prompt", {
      pluginId: STORE_TRY_PLUGIN_STABLE_ID,
    });

    await waitForV4Pane(
      (state) => state.sessionId === "draft" && !state.canStop,
      "Plugin store trial did not enter an idle draft through the standard new-task flow",
      30000,
    );
    await browser.waitUntil(
      async () => {
        const text = (await getV4ComposerText()) ?? "";
        return (
          text.includes(`plugin://${STORE_TRY_PLUGIN_STABLE_ID}`) &&
          [
            "How do I configure MCP servers in PixCode?",
            "Diagnose my current PixCode setup",
            // The Chinese prompts and product labels below are canonical plugin content matched byte-for-byte.
            "PixCode 里怎么配置 MCP 服务器？",
            "帮我诊断当前的 PixCode 配置",
          ].some((prompt) => text.includes(prompt))
        );
      },
      {
        timeout: 30000,
        timeoutMsg:
          "Plugin store trial did not prefill the canonical Plugin reference and sample prompts",
      },
    );
    const storeMention = await readPluginMentionPresentation(STORE_TRY_PLUGIN_STABLE_ID);
    expect(storeMention.found).toBe(true);
    expect(storeMention.iconSrc).toBe(STORE_TRY_PLUGIN_ICON);
    expect(["PixCode Guide", "PixCode 使用指南"]).toContain(storeMention.label);
    await captureEvidence("03-plugin-store-try-draft");

    // The trial is only pre-filled and not automatically sent; keep the draft and clear it manually to avoid affecting the wire use case.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "v4 composer is not editable after the Plugin store trial",
    });
  });

  it("After sending the canonical plugin reference the provider receives the identifiers-only reminder and drives the test harness", async function () {
    this.timeout(240000);
    // Read the target file of the test tool (workspace relative path, comply with the e2e runtime path contract).
    await mkdir(join(DEFAULT_WORKSPACE, "plugin-reference-e2e"), { recursive: true });
    await writeFile(join(DEFAULT_WORKSPACE, "plugin-reference-e2e", "note.md"), NOTE_BODY, "utf8");

    await sendV4Prompt(
      `${PROMPT_MARKER} read ${NOTE_RELATIVE_PATH} with [@skill-creator](plugin://${PLUGIN_STABLE_ID})`,
    );
    await waitForV4TimelineContaining(REPLY_MARKER, 60000);
    await waitForV4Pane(
      (state) => !state.canStop && state.sessionId !== "draft" && state.sessionId !== null,
      "Plugin reference turn did not return to idle",
      60000,
    );
    await captureEvidence("04-timeline-plugin-reference-reply");

    // wire assertion: The main request contains exactly one identifiers-only plugin_reference reminder.
    const capture = await waitForUpstreamNetworkCapture("<plugin_reference>");
    const serialized = JSON.stringify(capture.requestJson);
    expect(serialized).toContain(PLUGIN_STABLE_ID);
    expect((serialized.match(/<plugin_reference>/g) ?? []).length).toBe(1);
    // identifiers-only: Forbidden injected fields (path, plug-in environment variable, rootPath field name) must not enter the provider input.
    expect(serialized).not.toContain("PIXCODE_PLUGIN_ROOT");
    expect(serialized).not.toContain('"rootPath"');

    // reminder is model-only: user-visible timelines must not render plugin_reference tags.
    const timelineHasReminder = await browser.execute(() =>
      (document.body.textContent ?? "").includes("<plugin_reference>"),
    );
    expect(timelineHasReminder).toBe(false);
  });
});
