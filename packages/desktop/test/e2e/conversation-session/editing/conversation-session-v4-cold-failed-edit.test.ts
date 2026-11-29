// PV4-06 × C07 pending: After the provider fails before the first token, it must start from the persistent transcript
// Cold hydration produces the addressable latest user row; editing and submission must hit the same transcript messageId.
import { TID_V4_EDIT, TID_V4_ROW } from "@pixcode/shared/test-ids";
import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import { openV4UserQueryEditInComposer } from "#e2e/helpers/v4-composer-edit";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const FAIL_MARKER = "E2E_V4_COLD_FAILED_EDIT_SOURCE";
const RERUN_MARKER = "E2E_V4_COLD_FAILED_EDIT_RERUN";
const RERUN_REPLY = "E2E_V4_COLD_FAILED_EDIT_OK";

describe("PV4-06 cold hydration: After the first token failed, edit latest user", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Provider fails before the first token → CLI restarts cold resume → edit is sent successfully", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();

    const runId = Date.now();
    const failingPrompt = `${FAIL_MARKER}_${runId}: fail before the first assistant token.`;
    await sendV4Prompt(failingPrompt);
    await waitForV4TimelineContaining(failingPrompt, 30000);

    const failureRequest = await waitForUpstreamNetworkCapture(FAIL_MARKER);
    expect(failureRequest.statusCode).toBe(400);
    const settled = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        !snapshot.canStop &&
        snapshot.timelineText.includes(FAIL_MARKER),
      "Provider failure before the first token did not keep the user row and finish",
      60000,
    );
    const sessionId = settled.sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(`No real sessionId after the failure: ${JSON.stringify(settled)}`);
    }

    // browser.reloadSession will restart Electron, host and CLI. Event memory disappears with the CLI,
    // Recovery can only rely on persistent message/part → transcript hydration and cannot be captured by live snapshot.
    await reloadAppAndRestoreV4Session(sessionId);
    await waitForV4TimelineContaining(FAIL_MARKER, 30000);

    // The entry comes from row.actions.canEdit of cold projection; successful submission also proves command target
    // Ability to parse back a persistent transcript messageId from this row atom.
    const rowId = await waitForEditableV4Row(FAIL_MARKER);
    await openV4UserQueryEditInComposer(rowId);
    const rerunPrompt = `${RERUN_MARKER}_${runId}: reply with ${RERUN_REPLY}.`;
    await setV4ComposerText(rerunPrompt);
    await clickV4Send();

    const rerunRequest = await waitForUpstreamNetworkCapture(RERUN_MARKER);
    expect(rerunRequest.statusCode).toBe(200);
    await waitForV4TimelineContaining(RERUN_REPLY, 60000);
    const completed = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop &&
        snapshot.timelineText.includes(rerunPrompt) &&
        snapshot.timelineText.includes(RERUN_REPLY) &&
        !snapshot.timelineText.includes(failingPrompt),
      "Cold-hydrated user edit sent the request but did not finish the rerun",
      60000,
    );
    expect(completed.sessionId).toBe(sessionId);
    // If edit is mistakenly routed to ordinary sendText, the old query will be retained; this must be
    // Prove that cold row parses to the original transcript messageId and executes rewind/rerun.
    expect(completed.timelineText).toContain(rerunPrompt);
    expect(completed.timelineText).not.toContain(failingPrompt);
  });
});

async function waitForEditableV4Row(marker: string) {
  let rowId: string | null = null;
  await browser.waitUntil(
    async () => {
      rowId = await browser.execute(
        (expectedMarker, rowPrefix, editPrefix) => {
          const rows = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid^="${rowPrefix}-"]`),
          );
          const row = rows.find((candidate) => candidate.innerText.includes(expectedMarker));
          const edit = row?.querySelector<HTMLElement>(`[data-testid^="${editPrefix}-"]`);
          const editTestId = edit?.dataset.testid ?? "";
          return editTestId.startsWith(`${editPrefix}-`)
            ? editTestId.slice(editPrefix.length + 1)
            : null;
        },
        marker,
        TID_V4_ROW,
        TID_V4_EDIT,
      );
      return Boolean(rowId);
    },
    {
      timeout: 30000,
      timeoutMsg: `Cold-hydrated latest user row has no authoritative canEdit action: ${marker}`,
    },
  );
  if (!rowId) throw new Error(`Could not resolve an editable v4 rowId: ${marker}`);
  return rowId;
}

async function reloadAppAndRestoreV4Session(sessionId: string) {
  await browser.reloadSession();
  await waitForRendererAfterReloadSession();
  await waitForDefaultWorkspaceReady(60000);
  await selectV4TaskById(sessionId);
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `Session ${sessionId} was not restored after the CLI cold restart`,
    60000,
  );
}

async function waitForRendererAfterReloadSession() {
  await browser.waitUntil(
    async () => {
      try {
        const puppeteer = await browser.getPuppeteer();
        const rendererTarget = puppeteer
          .targets()
          .filter((target) => isRendererUrl(target.url()))
          .at(-1);
        const targetId = rendererTarget
          ? ((rendererTarget as unknown as { _targetId?: string })._targetId ?? null)
          : null;
        if (!targetId) return false;
        await browser.switchToWindow(targetId);
        return true;
      } catch {
        // After reloadSession, the old CDP websocket will be disconnected briefly, waiting for the new renderer target.
        return false;
      }
    },
    {
      timeout: 30000,
      interval: 250,
      timeoutMsg: "No renderer target was found after the CLI cold restart",
    },
  );
}

function isRendererUrl(url: string) {
  try {
    return new URL(url).pathname.endsWith("/renderer/index.html");
  } catch {
    return false;
  }
}
