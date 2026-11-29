// T06 + T07 + D12 access control: only attachments are first released; image previews are sent; latest query branches cut after deleting attachments.
// Evidence layer L3:
// 1) The two PNGs are truly paste + eager begin/chunk/commit, and the text remains an empty string;
// 2) The first release allows only AttachmentRef[], and the user row retains two ordered refs;
// 3) Delete the first one in composer editing mode and submit it. Both UI active branch and provider-visible request only contain the second ref.
import { TID_V4_ROW_ATTACHMENTS } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { removeV4ComposerAttachmentAt } from "#e2e/helpers/v4-composer-edit";
import {
  beginFirstV4UserQueryEdit,
  clickV4Send,
  pasteV4ComposerImageAttachment,
  prepareV4ConversationE2E,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 T06 + D12: Attachment only sending and edit to delete attachments", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Only attachments are first published → edit deletes one → active branch and provider only keep the remaining ref", async () => {
    await prepareV4ConversationE2E();

    // 1) Both attachments use real chunk transactions; the composer body is always empty.
    const removedFilename = await pasteV4ComposerImageAttachment("e2e-remove-me.png");
    const keptFilename = await pasteV4ComposerImageAttachment("e2e-keep-me.png");

    // 2) After eager upload is ready, the send button is available due to attachments; the upload will no longer be started when clicked.
    await clickV4Send();

    await waitForV4TimelineContaining("V4_ATTACHMENT_ONLY_SEND_OK", 45000);
    await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "Attachment-only first send did not return to idle and bind a session",
      45000,
    );

    await waitForV4ImageAttachments([removedFilename, keptFilename], 30000);

    // T07: The sent picture is no longer just a static chip with a fake hand; it must pass after being clicked
    // v4/attachment/read pulls the artifact and actually renders the Blob image preview.
    const clickedPreview = await browser.execute(
      (attachmentsPrefix, filename) => {
        const cards = Array.from(
          document.querySelectorAll<HTMLElement>(
            `[data-testid^="${attachmentsPrefix}-"] [data-v4-user-input-media-attachment="true"]`,
          ),
        );
        const target = cards.find(
          (candidate) => candidate.querySelector<HTMLImageElement>("img")?.alt === filename,
        );
        target?.click();
        return Boolean(target);
      },
      TID_V4_ROW_ATTACHMENTS,
      keptFilename,
    );
    expect(clickedPreview).toBe(true);
    await browser.waitUntil(
      async () =>
        browser.execute((filename) => {
          const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
          const image = dialog?.querySelector<HTMLImageElement>(`img[alt="${filename}"]`);
          return Boolean(image?.src.startsWith("blob:"));
        }, keptFilename),
      { timeout: 15000, timeoutMsg: "Clicking the sent image did not open the Blob image preview" },
    );
    await browser.keys(["Escape"]);

    // 3) Load the original ordered refs in the composer editing state; delete index 0 (the first attachment) and submit using the original send button.
    await beginFirstV4UserQueryEdit("");
    await removeV4ComposerAttachmentAt(0);
    await clickV4Send();

    // The fixture uses provider placeholder to simultaneously prove that the new request contains kept and does not contain removed.
    await waitForV4TimelineContaining("V4_ATTACHMENT_EDIT_ONE_OK", 45000);
    await waitForV4ImageAttachments([keptFilename], 30000);
  });
});

async function waitForV4ImageAttachments(expectedFilenames: string[], timeout: number) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (attachmentsPrefix, expected) => {
          const cards = Array.from(
            document.querySelectorAll<HTMLElement>(
              `[data-testid^="${attachmentsPrefix}-"] [data-v4-user-input-media-attachment="true"]`,
            ),
          );
          return (
            cards.length === expected.length &&
            cards.every((card, index) => {
              const image = card.querySelector<HTMLImageElement>("img");
              return (
                card.getAttribute("role") === "button" &&
                image?.alt === expected[index] &&
                image?.src.startsWith("blob:") === true
              );
            })
          );
        },
        TID_V4_ROW_ATTACHMENTS,
        expectedFilenames,
      ),
    {
      timeout,
      timeoutMsg: `User-row image attachments did not settle in their original order: ${expectedFilenames.join(", ")}`,
    },
  );
}
