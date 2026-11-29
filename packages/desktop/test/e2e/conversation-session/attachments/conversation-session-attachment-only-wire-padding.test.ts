// T06W: Attachment-only query's UI/session fact keeps empty body and is only padded at provider wire boundaries (no content).
// Evidence layer L3: real paste → begin/chunk/commit → draft firstInput → Anthropic Messages request matcher.
import { TID_V4_COMPOSER_INPUT, TID_V4_ROW_ATTACHMENTS } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  waitForV4Pane,
  waitForV4RowAttachments,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 120_000;
const FILENAME = "e2e-attachment-wire-padding.txt";
const ATTACHMENT_CONTENT = "E2E_ATTACHMENT_WIRE_CONTEXT";
const REPLY_MARKER = "ATTACHMENT_WIRE_PADDING_OK";

describe("T06W：attachment-only provider wire padding", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Empty text attachments are first released only in provider wire user content. Fixed fallback", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    expect(await pasteTextAttachment()).toBe(true);
    await clickV4Send();

    const capture = await waitForUpstreamNetworkCapture(ATTACHMENT_CONTENT);
    // The current adapter contract uses a non-null fallback to prevent the Provider from trimming out old space occupancies.
    expect(
      readUserWireTextParts(capture.requestJson).filter((part) => part === "(no content)"),
    ).toHaveLength(1);
    await waitForV4TimelineContaining(REPLY_MARKER, 60_000);
    await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "T06W attachment-only first send did not return to a completed session",
      60_000,
    );

    // Bug root cause: After the attachment context is detached from the user query, the provider will receive empty user content and reject it.
    // Filling must only occur at the adapter wire boundary; the user row still only displays real attachments and does not add visible text.
    const attachmentsText = await waitForV4RowAttachments(30_000);
    expect(attachmentsText).toContain(FILENAME);
    const userRowText = await browser.execute(
      (prefix) =>
        document.querySelector(`[data-testid^="${prefix}-"]`)?.closest<HTMLElement>("[data-row-id]")
          ?.innerText ?? null,
      TID_V4_ROW_ATTACHMENTS,
    );
    expect(userRowText).not.toBeNull();
    expect(userRowText).not.toContain("(no content)");
  });
});

async function pasteTextAttachment(): Promise<boolean> {
  return browser.execute(
    (inputTestId, filename, content) => {
      const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
      const editable =
        input?.querySelector<HTMLElement>('[contenteditable="true"]') ??
        (input?.getAttribute("contenteditable") === "true" ? input : null);
      if (!editable) return false;

      const clipboard = new DataTransfer();
      clipboard.items.add(new File([content], filename, { type: "text/plain" }));
      // Bug root cause: text attachments will be split into prompt-attachment reminders, and the real user query will therefore be empty;
      // Only File must be provided here, without clipboard plain text, in order to stably hit the adapter padding branch.
      editable.focus();
      editable.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: clipboard,
          bubbles: true,
          cancelable: true,
        }),
      );
      return true;
    },
    TID_V4_COMPOSER_INPUT,
    FILENAME,
    ATTACHMENT_CONTENT,
  );
}

function readUserWireTextParts(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const messages = (value as { messages?: unknown }).messages;
  if (!Array.isArray(messages)) return [];

  const parts: string[] = [];
  for (const message of messages) {
    if (
      !message ||
      typeof message !== "object" ||
      (message as { role?: unknown }).role !== "user"
    ) {
      continue;
    }
    const content = (message as { content?: unknown }).content;
    if (typeof content === "string") {
      parts.push(content);
      continue;
    }
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        (part as { type?: unknown }).type === "text" &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        parts.push((part as { text: string }).text);
      }
    }
  }
  return parts;
}
