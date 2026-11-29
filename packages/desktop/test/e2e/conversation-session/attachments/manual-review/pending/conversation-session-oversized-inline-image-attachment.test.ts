import { join } from "node:path";
import { TID_V4_COMPOSER_INPUT, TID_V4_COMPOSER_SEND } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { UPSTREAM_MODEL } from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Send,
  getV4Messages,
  setV4ComposerText,
  getV4ComposerAttachments,
  pickV4ComposerFiles,
  prepareV4ConversationE2E,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { countUpstreamRequestsContaining } from "#e2e/helpers/conversation-session-network";
import { writeOversizedComposerPrefillPngFixture } from "#e2e/helpers/conversation-session-composer-prefill";

const OVERSIZED_INLINE_IMAGE_TIMEOUT_MS = 180000;
const OVERSIZED_IMAGE_BYTES = 21 * 1024 * 1024;

describe("Session area oversized image attachment border E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("T04: Very large images without localPath are intercepted before sending, retaining the draft and not sending provider requests.", async function () {
    this.timeout(OVERSIZED_INLINE_IMAGE_TIMEOUT_MS);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const marker = `E2E_OVERSIZED_INLINE_IMAGE_${runId}`;
    const filename = `oversized-inline-${runId}.png`;
    const prompt = `${marker}: this prompt must stay in composer because the inline image is too large.`;
    await setV4ComposerText(prompt);
    // Attachments are now managed by the upload owner and the old Session Store prefill has been removed.
    // Really paste a File without a local path and enter production serialization and size verification. The ready reference cannot be forged.
    await browser.execute(
      (testId, name, bytes) => {
        const input = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], name, { type: "image/png" }));
        input.dispatchEvent(
          new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
        );
      },
      TID_V4_COMPOSER_INPUT,
      filename,
      OVERSIZED_IMAGE_BYTES,
    );
    const requestCountBefore = await countUpstreamRequestsContaining(marker);
    await waitForOversizedImageError(filename);
    await waitForAttachment(filename, "failed");
    expect(await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled()).toBe(false);
    await waitForV4ComposerText(
      prompt,
      "Prompt text was not retained after blocking an oversized image without a path",
    );
    await waitForAttachment(filename, "failed");

    const requestCountAfter = await countUpstreamRequestsContaining(marker);
    expect(requestCountAfter).toBe(requestCountBefore);
    const userMessages = await getV4Messages("user");
    expect(userMessages.some((message) => message.text.includes(marker))).toBe(false);
  });

  it("T05: Very large images with localPath should be sent as path references without dataBase64", async function () {
    this.timeout(OVERSIZED_INLINE_IMAGE_TIMEOUT_MS);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const marker = `E2E_OVERSIZED_LOCAL_PATH_IMAGE_${runId}`;
    const filename = `oversized-local-path-${runId}.png`;
    const localPath = join(DEFAULT_WORKSPACE, filename);
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await writeOversizedComposerPrefillPngFixture(localPath, OVERSIZED_IMAGE_BYTES);
    // Fix the verification reason: the agent will determine whether the local image is inline based on the disk stat.size.
    // Therefore, T05 must use a file that is actually larger than 20MiB to prove that the provider request does not carry the data URL.
    await setV4ComposerText(prompt);
    await pickV4ComposerFiles([localPath]);
    await waitForAttachment(filename, "ready");

    await clickV4Send();
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending an oversized image with a path",
    );
    await waitForV4UserMessageContaining(marker);

    const record = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(record, {
      expectedText: prompt,
      model: UPSTREAM_MODEL,
    });
    assertLocalPathImageAttachmentRequest(record.requestJson, { filename, localPath });

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Did not return to idle after sending an oversized image with a path",
      90000,
    );
  });
});

async function waitForAttachment(filename: string, status: string) {
  // Native path attachments do not generate objectURLs, cards only have type icons; the exact filename/path is reconciled in the actual request.
  await browser.waitUntil(
    async () => {
      const attachments = await getV4ComposerAttachments();
      return (
        attachments.length === 1 &&
        attachments[0]?.kind === "image" &&
        attachments[0]?.uploadStatus === status
      );
    },
    { timeout: 15000, timeoutMsg: `${filename} did not enter ${status}` },
  );
}

function assertLocalPathImageAttachmentRequest(
  requestJson: unknown,
  expected: { filename: string; localPath: string },
) {
  expect(containsText(requestJson, expected.filename)).toBe(true);
  expect(containsText(requestJson, expected.localPath)).toBe(true);
  expect(containsObjectKey(requestJson, "dataBase64")).toBe(false);
  expect(containsText(requestJson, "data:image")).toBe(false);
}

function containsText(value: unknown, expected: string): boolean {
  if (typeof value === "string") {
    return value.includes(expected);
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsText(item, expected));
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  return Object.values(value).some((child) => containsText(child, expected));
}

function containsObjectKey(value: unknown, expectedKey: string): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => containsObjectKey(item, expectedKey));
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    Object.prototype.hasOwnProperty.call(record, expectedKey) ||
    Object.values(record).some((child) => containsObjectKey(child, expectedKey))
  );
}

async function waitForOversizedImageError(filename: string) {
  let latestText = "";
  try {
    await browser.waitUntil(
      async () => {
        latestText = await getAttachmentErrorText();
        return latestText.includes(filename) && latestText.includes("20 MB");
      },
      {
        timeout: 10000,
        timeoutMsg: "Oversized image attachment error was not shown",
      },
    );
  } catch (error) {
    console.log(
      "E2E_OVERSIZED_ATTACHMENT_STATE",
      await browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLElement>("[data-composer-attachment-kind]")).map(
          (element) => ({
            status: element.dataset.uploadStatus,
            html: element.outerHTML.slice(0, 7000),
          }),
        ),
      ),
    );
    throw new Error(`Oversized image attachment error was not shown; latest=${latestText}`, {
      cause: error,
    });
  }
}

function getAttachmentErrorText() {
  return browser.execute(() => {
    // Upload errors are displayed on the attachment's accessibility status and retry button, no longer a paragraph below Composer.
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-upload-status="failed"] [role="alert"], [data-upload-status="failed"] [title]',
      ),
    );
    return (
      candidates
        .map((element) =>
          (element.getAttribute("aria-label") || element.getAttribute("title") || element.innerText)
            .replace(/\u00a0/g, " ")
            .trim(),
        )
        .find((text) => text.includes("20 MB")) ?? ""
    );
  });
}
