import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ServiceChannels } from "@pixcode/shared";
import {
  TID_PROMPT_SUGGESTION_OPTION,
  TID_PROMPT_SUGGESTION_PANEL,
  TID_PROMPT_SUGGESTION_SECTION,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { callHandoffHost, installHandoffRpcProbe } from "#e2e/helpers/remote-project-handoff-probe";

type LexicalInputE2EBridge = {
  focus: () => void;
  getText: () => string;
  setEditorStateJson: (editorStateJson: string) => void;
};

type LexicalInputE2EElement = HTMLElement & {
  __pixcodeLexicalInputE2E?: LexicalInputE2EBridge;
};

const FILE_MENTION_LABEL = "option-right-repro.ts";
const FILE_MENTION_PATH = "src/option-right-repro.ts";
const FILE_MENTION_MARKDOWN = `[${FILE_MENTION_LABEL}](${FILE_MENTION_PATH})`;
const TYPED_AFTER_MENTION = "continue typing";
const PLUGIN_NAME = "skill-creator";
const PLUGIN_STABLE_ID = "skill-creator@pixcode-plugins-official";
const PLUGIN_OPTION_ID = `plugin:${PLUGIN_STABLE_ID}`;
const SCROLL_ANCHOR_PREFIX = "e2e-scroll-anchor";
const SCROLL_ANCHOR_DIR = join(DEFAULT_WORKSPACE, SCROLL_ANCHOR_PREFIX);
const SCROLL_ANCHOR_FILE_COUNT = 40;
const PIXCODEIGNORE_PATH = join(DEFAULT_WORKSPACE, ".pixcodeignore");
const OPTION_ROW_HEIGHT = 34;
const LISTBOX_SELECTOR = `[data-testid="${TID_PROMPT_SUGGESTION_PANEL}"] [role="listbox"]`;

describe("chat input mention navigation", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("keeps a file mention when typing after Option+ArrowRight moves across it", async () => {
    await waitForDefaultWorkspaceReady(30000);
    await setChatInputFileMentionState();
    await placeSelectionBeforeFileMention();

    await pressOptionArrowRight();
    const afterMove = await getMentionNavigationSnapshot();
    expect(afterMove.mentionCount).toBe(1);

    await browser.keys(TYPED_AFTER_MENTION);
    const afterTyping = await getMentionNavigationSnapshot();
    expect(afterTyping.mentionCount).toBe(1);
    expect(afterTyping.bridgeText).toContain(FILE_MENTION_MARKDOWN);
    expect(afterTyping.bridgeText).toContain(TYPED_AFTER_MENTION);
  });

  it("keeps the Plugin candidates stable while ArrowLeft/ArrowRight moves inside the active token", async () => {
    await waitForDefaultWorkspaceReady(30000);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, `@${PLUGIN_NAME}`, {
      stabilizeLexicalCaretAtEnd: true,
      timeout: 15000,
    });
    await waitForPluginOption();
    await startPluginOptionStabilityProbe();

    await browser.keys("ArrowLeft");
    await waitForPluginOption();
    await browser.keys("ArrowRight");
    await waitForPluginOption();
    await browser.keys("ArrowLeft");
    await waitForPluginOption();

    expect(await finishPluginOptionStabilityProbe()).toEqual({
      optionDisconnected: false,
      panelDisconnected: false,
    });

    await browser.keys("Enter");
    await browser.waitUntil(
      async () => (await getComposerText()) === `[@${PLUGIN_NAME}](plugin://${PLUGIN_STABLE_ID}) `,
      {
        timeout: 10000,
        timeoutMsg:
          "After ArrowLeft, selecting Plugin did not replace the full token, or a duplicate suffix remained",
      },
    );
  });

  // Feedback ZCT-2122356778527907840 (3.18.2): After scrolling to the middle of the long list with the scroll wheel, the background task status change triggers candidate refresh.
  // The list is pulled back to the beginning. Here, real wheel scrolling is used, and then the state:projects broadcast refresh candidate that is the same as the background task change is used.
  it("keeps the wheel scroll position when candidates refresh, and ArrowDown scrolls the selection into view", async () => {
    await waitForDefaultWorkspaceReady(30000);
    await mkdir(SCROLL_ANCHOR_DIR, { recursive: true });
    try {
      for (let index = 0; index < SCROLL_ANCHOR_FILE_COUNT; index += 1) {
        await writeFile(
          join(SCROLL_ANCHOR_DIR, `${SCROLL_ANCHOR_PREFIX}-${String(index).padStart(2, "0")}.ts`),
          `export const value = ${index};\n`,
        );
      }
      await installHandoffRpcProbe();
      await installFileSearchResponseProbe();
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, `@${SCROLL_ANCHOR_PREFIX}`, {
        stabilizeLexicalCaretAtEnd: true,
        timeout: 15000,
      });
      await browser.waitUntil(
        async () =>
          ((await getListboxSnapshot())?.optionRowEstimate ?? 0) >= SCROLL_ANCHOR_FILE_COUNT,
        { timeout: 30000, timeoutMsg: "Not all candidates appeared for the long file list" },
      );
      const initial = await getListboxSnapshot();
      expect(initial!.scrollHeight).toBeGreaterThan(initial!.clientHeight * 3);

      await browser
        .action("wheel")
        .scroll({ origin: await $(LISTBOX_SELECTOR), deltaY: 520, duration: 0 })
        .perform();
      await browser.waitUntil(async () => ((await getListboxSnapshot())?.scrollTop ?? 0) > 200, {
        timeout: 5000,
        timeoutMsg: "The real wheel did not scroll the candidate list to the middle",
      });
      const beforeRefresh = await getListboxSnapshot();

      // There must be a visible difference between the refresh result and before the refresh to prove that the new result is really replaced: use .pixcodeignore to remove the last file
      // (Away from the viewport, does not affect the current scroll position). The modification time and size of .pixcodeignore belong to the Host file list cache signature,
      // This requery will not hit the old cache.
      await writeFile(
        PIXCODEIGNORE_PATH,
        `${SCROLL_ANCHOR_PREFIX}/${SCROLL_ANCHOR_PREFIX}-${String(SCROLL_ANCHOR_FILE_COUNT - 1).padStart(2, "0")}.ts\n`,
      );
      // Wait until the host response of the candidate refresh actually returns to the rendering layer, and then determine the position to avoid empty use cases when the refresh does not occur.
      const responsesBefore = await readFileSearchResponseCount();
      await callHandoffHost(ServiceChannels.Broadcast, "send", [
        { channel: "state:projects", payload: {} },
      ]);
      await browser.waitUntil(async () => (await readFileSearchResponseCount()) > responsesBefore, {
        timeout: 15000,
        timeoutMsg: "File candidates were not re-queried after the state:projects broadcast",
      });
      await browser.waitUntil(
        async () =>
          (await getListboxSnapshot())?.optionRowEstimate === beforeRefresh!.optionRowEstimate - 1,
        {
          timeout: 10000,
          timeoutMsg:
            "Refreshed results were not applied to the candidate list (ignored files are still present)",
        },
      );
      await waitForAnimationFrames(3);
      const afterRefresh = await getListboxSnapshot();
      expect(afterRefresh!.loadingCount).toBe(0);
      expect(Math.abs(afterRefresh!.scrollTop - beforeRefresh!.scrollTop)).toBeLessThanOrEqual(2);

      for (let step = 0; step < 15; step += 1) {
        await browser.keys("ArrowDown");
        await browser.waitUntil(
          async () => (await getListboxSnapshot())?.selectedIndex === step + 1,
          { timeout: 5000, timeoutMsg: `ArrowDown ${step + 1} did not move the selection` },
        );
        await waitForAnimationFrames(2);
        const snapshot = await getListboxSnapshot();
        expect(snapshot!.selectedVisible).toBe(true);
      }

      // Re-enter the keyword: the selected item returns to the first item and the list returns to the beginning.
      await browser
        .action("wheel")
        .scroll({ origin: await $(LISTBOX_SELECTOR), deltaY: 520, duration: 0 })
        .perform();
      await browser.keys(["-", "1"]);
      await browser.waitUntil(
        async () => {
          const snapshot = await getListboxSnapshot();
          return (
            snapshot?.scrollTop === 0 && snapshot.selectedIndex === 0 && snapshot.selectedVisible
          );
        },
        {
          timeout: 10000,
          timeoutMsg: "The candidate list did not return to the top after re-entering the keyword",
        },
      );

      // Multi-group panel: After each group is loaded, the first group title and first item are both in the viewport.
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "@", {
        stabilizeLexicalCaretAtEnd: true,
        timeout: 15000,
      });
      await browser.waitUntil(
        async () => {
          const snapshot = await getListboxSnapshot();
          return (
            snapshot !== null &&
            snapshot.loadingCount === 0 &&
            snapshot.firstSectionVisible &&
            snapshot.selectedIndex === 0 &&
            snapshot.selectedVisible &&
            snapshot.scrollTop === 0
          );
        },
        {
          timeout: 30000,
          timeoutMsg:
            "After grouped loading finished, the first group heading or first item is not in the viewport",
        },
      );
    } finally {
      await browser.keys("Escape");
      await rm(SCROLL_ANCHOR_DIR, { recursive: true, force: true });
      await rm(PIXCODEIGNORE_PATH, { force: true });
    }
  });
});

type ListboxSnapshot = {
  clientHeight: number;
  firstSectionVisible: boolean;
  loadingCount: number;
  optionRowEstimate: number;
  scrollHeight: number;
  scrollTop: number;
  selectedIndex: number | null;
  selectedVisible: boolean;
};

async function getListboxSnapshot(): Promise<ListboxSnapshot | null> {
  return browser.execute(
    (listboxSelector, optionRowHeight, sectionTestId) => {
      const listbox = document.querySelector<HTMLElement>(listboxSelector);
      if (!listbox) return null;
      const selected = listbox.querySelector<HTMLElement>('[data-selected="true"]');
      const listboxRect = listbox.getBoundingClientRect();
      const selectedRect = selected?.getBoundingClientRect();
      const firstSectionRect = listbox
        .querySelector<HTMLElement>(`[data-testid^="${sectionTestId}"]`)
        ?.getBoundingClientRect();
      return {
        // The virtual list only renders rows near the viewport; when a single group has no title, the total height / row height = the number of candidates.
        optionRowEstimate: Math.floor(listbox.scrollHeight / optionRowHeight),
        clientHeight: listbox.clientHeight,
        firstSectionVisible: Boolean(
          firstSectionRect && firstSectionRect.top >= listbox.getBoundingClientRect().top - 4,
        ),
        loadingCount: listbox.querySelectorAll('[data-status="loading"]').length,
        scrollHeight: listbox.scrollHeight,
        scrollTop: listbox.scrollTop,
        selectedIndex: selected ? Number(selected.dataset.optionIndex) : null,
        // The virtual list is positioned by row, excluding the 3px top and bottom padding of the list. The selected row can be pressed into the padding; the tolerance is based on the padding size.
        selectedVisible: Boolean(
          selectedRect &&
          selectedRect.top >= listboxRect.top - 4 &&
          selectedRect.bottom <= listboxRect.bottom + 4,
        ),
      };
    },
    LISTBOX_SELECTOR,
    OPTION_ROW_HEIGHT,
    TID_PROMPT_SUGGESTION_SECTION,
  );
}

/** Count Host responses received by the rendering layer that contain a long list of file names to confirm that the candidate refresh actually occurs. */
async function installFileSearchResponseProbe() {
  await browser.execute((marker) => {
    const probeWindow = window as Window & { __pixcodeMentionScrollProbe?: { responses: number } };
    const probe = { responses: 0 };
    const ports = new WeakSet<MessagePort>();
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
      if (message instanceof Uint8Array && !ports.has(this)) {
        ports.add(this);
        this.addEventListener("message", (event: MessageEvent) => {
          if (
            event.data instanceof Uint8Array &&
            new TextDecoder().decode(event.data).includes(marker)
          )
            probe.responses += 1;
        });
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
    probeWindow.__pixcodeMentionScrollProbe = probe;
  }, `${SCROLL_ANCHOR_PREFIX}-00`);
}

async function readFileSearchResponseCount(): Promise<number> {
  return browser.execute(
    () =>
      (window as Window & { __pixcodeMentionScrollProbe?: { responses: number } })
        .__pixcodeMentionScrollProbe?.responses ?? 0,
  );
}

async function waitForAnimationFrames(count: number) {
  await browser.execute(
    (frames) =>
      new Promise<void>((resolve) => {
        const step = (left: number) =>
          left <= 0 ? resolve() : requestAnimationFrame(() => step(left - 1));
        step(frames);
      }),
    count,
  );
}

async function waitForPluginOption() {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (panelTestId, optionTestId) =>
          Boolean(
            document.querySelector(`[data-testid="${panelTestId}"]`) &&
            document.querySelector(`[data-testid="${optionTestId}"]`),
          ),
        TID_PROMPT_SUGGESTION_PANEL,
        testId(TID_PROMPT_SUGGESTION_OPTION, PLUGIN_OPTION_ID),
      ),
    {
      timeout: 30000,
      timeoutMsg: "Plugin mention candidate did not become visible",
    },
  );
}

async function startPluginOptionStabilityProbe() {
  const started = await browser.execute(
    (panelTestId, optionTestId) => {
      type StabilityProbe = {
        observer: MutationObserver;
        option: Element;
        optionDisconnected: boolean;
        panel: Element;
        panelDisconnected: boolean;
      };
      const probeWindow = window as Window & {
        __pixcodeMentionStabilityProbe?: StabilityProbe;
      };
      const panel = document.querySelector(`[data-testid="${panelTestId}"]`);
      const option = document.querySelector(`[data-testid="${optionTestId}"]`);
      if (!panel || !option) {
        return false;
      }

      const probe: StabilityProbe = {
        observer: new MutationObserver(() => {
          probe.optionDisconnected ||= !document.contains(probe.option);
          probe.panelDisconnected ||= !document.contains(probe.panel);
        }),
        option,
        optionDisconnected: false,
        panel,
        panelDisconnected: false,
      };
      probe.observer.observe(document.body, { childList: true, subtree: true });
      probeWindow.__pixcodeMentionStabilityProbe = probe;
      return true;
    },
    TID_PROMPT_SUGGESTION_PANEL,
    testId(TID_PROMPT_SUGGESTION_OPTION, PLUGIN_OPTION_ID),
  );
  expect(started).toBe(true);
}

async function finishPluginOptionStabilityProbe() {
  return browser.execute(() => {
    const probeWindow = window as Window & {
      __pixcodeMentionStabilityProbe?: {
        observer: MutationObserver;
        optionDisconnected: boolean;
        panelDisconnected: boolean;
      };
    };
    const probe = probeWindow.__pixcodeMentionStabilityProbe;
    probe?.observer.disconnect();
    delete probeWindow.__pixcodeMentionStabilityProbe;
    return {
      optionDisconnected: probe?.optionDisconnected ?? true,
      panelDisconnected: probe?.panelDisconnected ?? true,
    };
  });
}

function getComposerText() {
  return browser.execute((inputTestId) => {
    const input = document.querySelector<LexicalInputE2EElement>(`[data-testid="${inputTestId}"]`);
    return input?.__pixcodeLexicalInputE2E?.getText() ?? "";
  }, TID_V4_COMPOSER_INPUT);
}

async function setChatInputFileMentionState() {
  await browser.waitUntil(
    async () =>
      browser.execute((inputTestId) => {
        const input = document.querySelector<LexicalInputE2EElement>(
          `[data-testid="${inputTestId}"]`,
        );
        return Boolean(input?.__pixcodeLexicalInputE2E);
      }, TID_V4_COMPOSER_INPUT),
    {
      timeout: 15000,
      timeoutMsg: "chat input lexical e2e bridge was not attached",
    },
  );

  const result = (await browser.execute((inputTestId) => {
    try {
      const fileMentionPath = "src/option-right-repro.ts";
      const fileMentionMarkdown = "[option-right-repro.ts](src/option-right-repro.ts)";
      const stateJson = JSON.stringify({
        root: {
          children: [
            {
              children: [
                {
                  category: "files",
                  data: {
                    kind: "file",
                    path: fileMentionPath,
                    relativePath: fileMentionPath,
                    scope: "workspace",
                  },
                  description: "",
                  detail: 0,
                  format: 0,
                  mentionId: "e2e-option-right-file",
                  mode: "token",
                  markdown: fileMentionMarkdown,
                  style: "",
                  text: "option-right-repro.ts",
                  type: "prompt-mention",
                  value: fileMentionPath,
                  version: 1,
                },
                {
                  detail: 0,
                  format: 0,
                  mode: "normal",
                  style: "",
                  text: " ",
                  type: "text",
                  version: 1,
                },
              ],
              direction: null,
              format: "",
              indent: 0,
              type: "paragraph",
              version: 1,
            },
          ],
          direction: null,
          format: "",
          indent: 0,
          type: "root",
          version: 1,
        },
      });

      const input = document.querySelector<LexicalInputE2EElement>(
        `[data-testid="${inputTestId}"]`,
      );
      const bridge = input?.__pixcodeLexicalInputE2E;
      if (!input || !bridge) {
        return { ok: false, reason: "bridge-missing" };
      }
      bridge.setEditorStateJson(stateJson);
      bridge.focus();
      return {
        mentionCount: input.querySelectorAll("[data-mention-id]").length,
        ok: bridge.getText().includes(fileMentionMarkdown),
        text: bridge.getText(),
      };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }, TID_V4_COMPOSER_INPUT)) as {
    mentionCount?: number;
    ok: boolean;
    reason?: string;
    text?: string;
  };

  if (!result.ok || result.mentionCount !== 1) {
    throw new Error(`failed to seed file mention: ${JSON.stringify(result)}`);
  }
}

async function placeSelectionBeforeFileMention() {
  const result = (await browser.execute((inputTestId) => {
    const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    const mention = input?.querySelector<HTMLElement>(`[data-mention-id="e2e-option-right-file"]`);
    if (!input || !mention) {
      return { ok: false, reason: "mention-missing" };
    }

    input.focus();
    const range = document.createRange();
    range.setStartBefore(mention);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return { ok: true };
  }, TID_V4_COMPOSER_INPUT)) as { ok: boolean; reason?: string };

  if (!result.ok) {
    throw new Error(`failed to place selection before mention: ${JSON.stringify(result)}`);
  }
}

async function pressOptionArrowRight() {
  await browser.performActions([
    {
      id: "keyboard",
      type: "key",
      actions: [
        { type: "keyDown", value: "\uE00A" },
        { type: "keyDown", value: "\uE014" },
        { type: "keyUp", value: "\uE014" },
        { type: "keyUp", value: "\uE00A" },
      ],
    },
  ]);
  await browser.releaseActions();
}

function getMentionNavigationSnapshot() {
  return browser.execute((inputTestId) => {
    // Reason for repair: Lexical bridge hangs on composer v4 testid after v4 hard cut.
    // Continuing to check legacy chat-input will falsely report "node does not exist" as a keyboard navigation regression.
    const input = document.querySelector<LexicalInputE2EElement>(`[data-testid="${inputTestId}"]`);
    const selection = window.getSelection();
    return {
      bridgeText: input?.__pixcodeLexicalInputE2E?.getText() ?? "",
      domText: input?.innerText ?? input?.textContent ?? "",
      mentionCount: input?.querySelectorAll("[data-mention-id]").length ?? 0,
      selection: {
        anchorNodeName: selection?.anchorNode?.nodeName ?? null,
        anchorOffset: selection?.anchorOffset ?? null,
      },
    };
  }, TID_V4_COMPOSER_INPUT);
}
