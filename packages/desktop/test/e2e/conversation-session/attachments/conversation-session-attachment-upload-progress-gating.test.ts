// AP02/AP06: Ring progress and send/queue gate control for browser File eager upload.
// Evidence layer L3: real paste File → renderer begin/chunk/commit → ready AttachmentRef → sendText.
// If the attachment is still queued/uploading/committing in the observation window, the send button must be disabled; it must be disabled before the official upgrade.
// Record the network/log evidence of the mobile phone's Web attached-host and real SSH to confirm that there is no sendText/task command in advance.
import {
  TID_V4_ATTACHMENT,
  TID_V4_ATTACHMENT_UPLOAD_PROGRESS,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("AP02/AP06: Attachment upload progress and sending access control", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("During large image upload, the percentage is displayed and disabled is sent. Submission is allowed only after ready.", async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();

    const observed = (await browser.executeAsync(
      (inputTestId, attachmentPrefix, progressPrefix, sendTestId, done) => {
        const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
        const editable =
          input?.querySelector<HTMLElement>('[contenteditable="true"]') ??
          (input?.getAttribute("contenteditable") === "true" ? input : null);
        if (!editable) {
          done({ ok: false, reason: "composer-input-missing" });
          return;
        }

        let settled = false;
        const finish = (value: {
          ariaLabel?: string | null;
          ok: boolean;
          reason?: string;
          sendDisabled?: boolean;
          status?: string;
          text?: string;
        }) => {
          if (settled) return;
          settled = true;
          observer.disconnect();
          window.clearTimeout(timeout);
          done(value);
        };
        const capture = () => {
          const attachment = document.querySelector<HTMLElement>(
            `[data-testid^="${attachmentPrefix}-"]`,
          );
          const progress = document.querySelector<HTMLElement>(
            `[data-testid^="${progressPrefix}-"]`,
          );
          const send = document.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
          if (!attachment || !progress || !send) return;
          finish({
            ariaLabel: progress.getAttribute("aria-label"),
            ok: true,
            sendDisabled: send.disabled,
            status: attachment.dataset.uploadStatus,
            text: progress.innerText,
          });
        };
        const observer = new MutationObserver(capture);
        observer.observe(document.body, {
          attributes: true,
          childList: true,
          subtree: true,
        });
        const timeout = window.setTimeout(
          () => finish({ ok: false, reason: "progress-not-observed" }),
          15000,
        );

        // Large Files close to the upper limit of the protocol stretch the chunking window; the content does not need to be decodable PNG, and the attachment link is only uploaded in bytes.
        const file = new File([new Uint8Array(16 * 1024 * 1024)], "ap02-large.png", {
          type: "image/png",
        });
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        editable.dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: dataTransfer,
          }),
        );
        capture();
      },
      TID_V4_COMPOSER_INPUT,
      TID_V4_ATTACHMENT,
      TID_V4_ATTACHMENT_UPLOAD_PROGRESS,
      TID_V4_COMPOSER_SEND,
    )) as {
      ariaLabel?: string | null;
      ok: boolean;
      reason?: string;
      sendDisabled?: boolean;
      status?: string;
      text?: string;
    };

    expect(observed).toMatchObject({ ok: true, sendDisabled: true });
    expect(["waitingSession", "queued", "uploading", "committing"]).toContain(observed.status);
    // The Chinese alternative below matches localized upload copy.
    expect(`${observed.ariaLabel ?? ""}${observed.text ?? ""}`).toMatch(/%|上传|upload/iu);

    await browser.waitUntil(
      async () =>
        browser.execute(
          (attachmentPrefix, progressPrefix, sendTestId) => {
            const attachment = document.querySelector<HTMLElement>(
              `[data-testid^="${attachmentPrefix}-"]`,
            );
            const progress = document.querySelector<HTMLElement>(
              `[data-testid^="${progressPrefix}-"]`,
            );
            const send = document.querySelector<HTMLButtonElement>(`[data-testid="${sendTestId}"]`);
            return (
              attachment?.dataset.uploadStatus === "ready" && !progress && send?.disabled === false
            );
          },
          TID_V4_ATTACHMENT,
          TID_V4_ATTACHMENT_UPLOAD_PROGRESS,
          TID_V4_COMPOSER_SEND,
        ),
      {
        timeout: 60000,
        timeoutMsg: "Attachment did not finish eager upload or the send button stayed gated",
      },
    );

    await sendV4Prompt("E2E_AP02_ATTACHMENT_GATE send after ready");
    await waitForV4TimelineContaining("AP02_ATTACHMENT_GATE_OK", 45000);
  });
});
