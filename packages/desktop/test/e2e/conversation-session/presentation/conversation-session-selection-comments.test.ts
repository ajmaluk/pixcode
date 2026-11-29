import { join } from "node:path";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequests,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  clickSelectionAction,
  dragSelectMainTimelineText,
  openMainTimelineAnnotation,
  readMainComposerSelectionChip,
  readMainTimelineAnnotationMarks,
  typeSelectionComment,
} from "#e2e/helpers/conversation-selection-comment";
import {
  clickV4Send,
  editFirstV4UserQuery,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const artifacts = () => process.env.PIXCODE_E2E_ARTIFACT_DIR!;
const ANSWER_ONE = "E2E_SCM_ANSWER_ONE";
const ANSWER_TWO = "E2E_SCM_ANSWER_TWO";
const COMMENT_KEEP = "E2E_SCM_COMMENT_KEEP";
const COMMENT_DROP = "E2E_SCM_COMMENT_DROP";
const COMMENT_ADDED = "E2E_SCM_COMMENT_ADDED";
/** The text before the table in the first round of answers is used to verify the "original text only" comment (just press enter without writing a comment). */
const QUOTE_ONLY = "Here is the result";
const COMMENT_GUIDANCE = "user annotation on that exact quoted text";

async function waitForIdle(message: string): Promise<void> {
  await waitForV4ConversationState(
    (state) => state.state === "idle" && state.activeInputId === null,
    message,
    60000,
  );
}

/**
 * Wait for composer to annotate chip as count items, and the shape of the text number tag is consistent with variants
 * (comment = filled with comments, quote = empty with original text only, in numbered order).
 */
async function waitForAnnotations(count: number, variants: readonly string[]): Promise<void> {
  await browser.waitUntil(
    async () => {
      const chip = await readMainComposerSelectionChip();
      const marks = await readMainTimelineAnnotationMarks();
      return (
        chip.count === count &&
        // Chip count and Undo toast copy below are zh-CN locale strings; this suite pins the zh-CN locale.
        (chip.label ?? "").includes(`${count} 条注释`) &&
        JSON.stringify(marks.map((mark) => mark.variant)) === JSON.stringify(variants) &&
        marks.every((mark, index) => mark.number === index + 1)
      );
    },
    {
      timeout: 15000,
      timeoutMsg: `Annotation state mismatch: expected ${count} items ${JSON.stringify(variants)}: ${JSON.stringify(
        {
          chip: await readMainComposerSelectionChip(),
          marks: await readMainTimelineAnnotationMarks(),
        },
      )}`,
    },
  );
}

describe("Selection annotation manual review", () => {
  after(async () => {
    await clearAppData();
  });

  it("SCM01-06, SCM10: New selection comment/original text only/edit/delete undo, rewind delete source comment, comment sent to model with message, hover sent mark", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await pinE2ELocale("zh-CN");

    await sendV4Prompt("E2E_SCM_SEED_ONE: answer with a markdown table");
    await waitForV4AssistantMessageContaining(ANSWER_ONE, 60000);
    await waitForIdle("First round answer did not finish");
    await sendV4Prompt("E2E_SCM_SEED_TWO: answer with a code block");
    await waitForV4AssistantMessageContaining(ANSWER_TWO, 60000);
    await waitForIdle("Second round answer did not finish");

    // SCM01: Answer text in the table cell → Comment floating layer → Enter the comment on the keyboard and press Enter to save.
    await dragSelectMainTimelineText(ANSWER_ONE);
    await browser.saveScreenshot(join(artifacts(), "scm01-selection-menu.png"));
    await clickSelectionAction("comment");
    await typeSelectionComment(COMMENT_KEEP);
    await browser.saveScreenshot(join(artifacts(), "scm01-comment-editor.png"));
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await waitForAnnotations(1, ["comment"]);

    // The second comment was hung on the second round of answers, and the source was subsequently removed by rewind.
    await dragSelectMainTimelineText(ANSWER_TWO);
    await clickSelectionAction("comment");
    await typeSelectionComment(COMMENT_DROP);
    await $("[data-conversation-selection-comment-save]").click();
    await waitForAnnotations(2, ["comment", "comment"]);

    // SCM04: Enter without writing a comment = only add the original text (replacing the original "Add to current task"), and the text should be numbered in a hollow space.
    await dragSelectMainTimelineText(QUOTE_ONLY);
    expect(await $('[data-conversation-selection-action="add-to-task"]').isExisting()).toBe(false);
    await clickSelectionAction("comment");
    await $("[data-conversation-selection-comment-input]").waitForDisplayed({ timeout: 5000 });
    await browser.saveScreenshot(join(artifacts(), "scm04-pending-mark.png"));
    await browser.keys("Enter");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await waitForAnnotations(3, ["comment", "comment", "quote"]);
    await $("[data-conversation-selection-reference-count]").moveTo();
    await $("[data-conversation-annotation-add-comment]").waitForDisplayed({ timeout: 5000 });
    await browser.saveScreenshot(join(artifacts(), "scm04-composer-chip-hover.png"));

    // SCM05: Click on the text ③ → Edit the floating layer to add comments, and change the hollow to solid.
    await openMainTimelineAnnotation(3);
    await typeSelectionComment(COMMENT_ADDED);
    await browser.saveScreenshot(join(artifacts(), "scm05-edit-annotation.png"));
    await browser.keys("Enter");
    await waitForAnnotations(3, ["comment", "comment", "comment"]);

    // SCM06: Edit the floating layer to delete the entire comment. It will be restored to the original position after undoing within 6 seconds, and the number will remain unchanged.
    await openMainTimelineAnnotation(3);
    await $("[data-conversation-selection-comment-delete]").click();
    await waitForAnnotations(2, ["comment", "comment"]);
    await browser.saveScreenshot(join(artifacts(), "scm06-deleted-toast.png"));
    // Toast has a fade-in animation. Press the text to find "Undo" in the toast host and click it. If it fails, it will bring the host content for easy location.
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const button = Array.from(
            document.querySelectorAll<HTMLButtonElement>("#pixcode-toast-host button"),
          ).find((candidate) => candidate.textContent?.trim() === "撤销");
          if (!button) return false;
          button.click();
          return true;
        }),
      {
        timeout: 5000,
        timeoutMsg: `Deleting the comment did not show the Undo action: ${await browser.execute(
          () => document.querySelector("#pixcode-toast-host")?.textContent ?? "<no toast host>",
        )}`,
      },
    );
    await waitForAnnotations(3, ["comment", "comment", "comment"]);

    // Review the floating layer, comment input and chip under the light theme; Esc cancels without changing the existing comments.
    await browser.execute(() => {
      (
        window as typeof window & { __testActions: { setTheme(value: string): void } }
      ).__testActions.setTheme("pixcode-light");
    });
    await browser.waitUntil(() =>
      browser.execute(() => document.documentElement.classList.contains("theme-pixcode-light")),
    );
    await dragSelectMainTimelineText(ANSWER_ONE);
    await browser.saveScreenshot(join(artifacts(), "scm01-light-selection-menu.png"));
    await clickSelectionAction("comment");
    await typeSelectionComment("E2E_SCM_CANCELLED");
    await browser.saveScreenshot(join(artifacts(), "scm01-light-comment-editor.png"));
    await browser.keys("Escape");
    await $("[data-conversation-selection-comment-editor]").waitForDisplayed({ reverse: true });
    await waitForAnnotations(3, ["comment", "comment", "comment"]);
    await $("[data-conversation-selection-reference-count]").moveTo();
    await $("[data-conversation-selection-comment]").waitForDisplayed({ timeout: 5000 });
    await browser.saveScreenshot(join(artifacts(), "scm01-light-composer-chip-hover.png"));

    // SCM02: Editing the latest question will delete the line containing the second round of answers; the comments in this line will be removed simultaneously, and the two lines from the first round will be retained and renumbered.
    await editFirstV4UserQuery("E2E_SCM_SEED_TWO_REWOUND: answer again");
    await waitForV4UserMessageContaining("E2E_SCM_SEED_TWO_REWOUND");
    await waitForV4AssistantMessageContaining("E2E_SCM_REWOUND_DONE", 60000);
    await waitForIdle("Answer did not finish after rewind");
    await waitForAnnotations(2, ["comment", "comment"]);
    await browser.saveScreenshot(join(artifacts(), "scm02-after-rewind.png"));

    // SCM03: The comment is sent to the model as a structured reference with the next message, along with the comment description; the body mark turns gray after sending.
    await setV4ComposerText("E2E_SCM_SEND: answer using the annotations");
    await clickV4Send();
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [
          "E2E_SCM_SEND",
          ANSWER_ONE,
          COMMENT_KEEP,
          QUOTE_ONLY,
          COMMENT_ADDED,
          COMMENT_GUIDANCE,
        ],
      },
      "Model request with annotations was not sent",
      60000,
    );
    expect(
      await countUpstreamRequests({ lastUserMessageIncludes: ["E2E_SCM_SEND", COMMENT_DROP] }),
    ).toBe(0);
    await waitForV4AssistantMessageContaining("E2E_SCM_SEND_DONE", 60000);
    await waitForIdle("Message with annotations did not finish");
    expect((await readMainComposerSelectionChip()).count).toBeNull();
    await browser.waitUntil(
      async () =>
        JSON.stringify((await readMainTimelineAnnotationMarks()).map((mark) => mark.variant)) ===
        JSON.stringify(["sent-comment", "sent-comment"]),
      { timeout: 10000, timeoutMsg: "Sent annotation marks did not turn gray in the sent state" },
    );
    await browser.saveScreenshot(join(artifacts(), "scm03-sent.png"));

    // SCM10: Hover over the sent gray number to see the original text and comments sent at that time.
    await $('[data-annotation-sent-mark="1"]').moveTo();
    const sentDetail = await $("[data-annotation-sent-detail]");
    await sentDetail.waitForDisplayed({ timeout: 5000 });
    const sentDetailText = await sentDetail.getText();
    expect(sentDetailText).toContain(ANSWER_ONE);
    expect(sentDetailText).toContain(COMMENT_KEEP);
    await browser.saveScreenshot(join(artifacts(), "scm10-sent-hover.png"));
    // Only the part of the corner mark that is exposed above the text line receives the mouse; if it reaches the bottom of the text line without blocking the main text, you can still start scribing words from there.
    const hit = await browser.execute(() => {
      const badge = document
        .querySelector('[data-annotation-sent-mark="1"]')!
        .parentElement!.getBoundingClientRect();
      const inOverlay = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest("[data-conversation-annotation-marks]") != null;
      const x = badge.left + badge.width / 2;
      return { upper: inOverlay(x, badge.top + 4), lowerEdge: inOverlay(x, badge.bottom - 1) };
    });
    expect(hit).toEqual({ upper: true, lowerEdge: false });
  });
});
