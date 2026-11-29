import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { TID_V4_COMPOSER_SEND, TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  startNewV4Draft,
  V4_MAIN_PANE_ID,
  waitForV4Pane,
  waitForV4TimelineContaining,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";

interface CreateGate {
  commands: Array<{ type: string; sessionId: string | null }>;
  release(): void;
  restore(): void;
}

declare global {
  interface Window {
    __draftCreateGate?: CreateGate;
  }
}

describe("A01 Draft initialization and warm-up sharing are created once", () => {
  afterEach(async () => {
    await browser.execute(() => window.__draftCreateGate?.restore());
  });

  it("Warm up creates in-flight click-to-send, ultimately only promoting the same session", async function () {
    this.timeout(150_000);
    await prepareV4ConversationE2E();
    // Enter the completed task first, and then enter the new draft from the real new task entrance to avoid reusing the warm-up of the previous draft.
    await sendV4Prompt("E2E_DRAFT_SINGLEFLIGHT_SETUP reply briefly");
    await waitForV4TimelineContaining("draft-singleflight-ok", 45_000);
    await waitForV4Pane(
      (pane) => !pane.canStop && pane.sessionId !== "draft",
      "Precondition task did not complete",
    );

    await browser.execute(() => {
      const original = MessagePort.prototype.postMessage;
      const held: Array<() => void> = [];
      let holding = true;
      const gate: CreateGate = {
        commands: [],
        release() {
          holding = false;
          held.splice(0).forEach((send) => send());
        },
        restore() {
          gate.release();
          MessagePort.prototype.postMessage = original;
          delete window.__draftCreateGate;
        },
      };
      // Only the upstream timing of the real RPC is paused, createSession/model results are not forged, and product test branches are not added.
      MessagePort.prototype.postMessage = function (
        this: MessagePort,
        ...args: [unknown, (Transferable[] | StructuredSerializeOptions)?]
      ) {
        const forward = () => Reflect.apply(original, this, args);
        const data: unknown = args[0];
        const bytes =
          data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : ArrayBuffer.isView(data)
              ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
              : null;
        const wire = bytes ? new TextDecoder().decode(bytes) : "";
        const type = wire.match(/"type":"(createSession|sendText)"/)?.[1];
        if (wire.includes("sendConversationCommandV4") && type) {
          // The envelope target can be null; it cannot be skipped and misread the new session ID pre-allocated in the payload.
          const sessionId = wire.match(/"sessionId":(?:null|"([^"]+)")/)?.[1] ?? null;
          gate.commands.push({ type, sessionId });
          if (type === "createSession" && holding) {
            held.push(forward);
            return;
          }
        }
        forward();
      };
      window.__draftCreateGate = gate;
    });
    await startNewV4Draft();
    await browser.waitUntil(
      () => browser.execute(() => Boolean(window.__draftCreateGate?.commands.length)),
      { timeout: 15_000, timeoutMsg: "Did not capture the draft warm-up createSession" },
    );
    await sendV4Prompt("E2E_DRAFT_SINGLEFLIGHT_FIRST reply briefly");
    const pending = await browser.execute(
      (paneId, sendId) => ({
        commands: window.__draftCreateGate!.commands,
        sending: document.querySelector<HTMLButtonElement>(
          `[data-testid="${paneId}"] [data-testid="${sendId}"]`,
        )?.disabled,
      }),
      testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
      TID_V4_COMPOSER_SEND,
    );
    expect(pending.sending).toBe(true);
    expect(pending.commands).toEqual([{ type: "createSession", sessionId: null }]);
    expect((await getV4PaneSnapshot()).sessionId).toBe("draft");
    // PD08: Continue typing while the first post is in progress, and the next text must be retained to accept the handover.
    await setV4ComposerText("E2E_PD08_NEXT_INPUT");

    await browser.execute(() => window.__draftCreateGate!.release());
    await waitForV4TimelineContaining("draft-singleflight-ok", 45_000);
    const pane = await waitForV4Pane(
      (value) => value.sessionId !== "draft" && value.sessionId !== null && !value.canStop,
      "First send did not enter the completed detail page",
    );
    const commands = await browser.execute(() => window.__draftCreateGate!.commands);
    expect(commands).toEqual([
      { type: "createSession", sessionId: null },
      { type: "sendText", sessionId: pane.sessionId },
    ]);
    expect(pane.timelineText).toContain("E2E_DRAFT_SINGLEFLIGHT_FIRST");
    await waitForV4ComposerText(
      "E2E_PD08_NEXT_INPUT",
      "First-send handoff lost the next input body",
    );
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "draft-create-commands.json"),
      JSON.stringify({ pending, commands, pane }, null, 2),
    );
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "draft-first-send.png"),
    );
  });
});
