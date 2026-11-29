// PLM-EXT-H2: The extension opens with a pre-filled draft via workbench.startDraft (docs/plugins/extension-host.md §18.1 H2, §18.4 GitLab step 3).
// Isolation HOME: Pure JS fixture extension e2e-ext-draft (test/e2e/fixtures/fs/plugins/plugin-extension-start-draft/)
// plugins.dirs loaded. composer.status entry draft Click to execute the command, and the command calls ctx.workbench.startDraft.
// Assertion: The input box of the new draft is pre-filled with text, it is not sent (no user message, the text is still in the input box), and there are no new tasks in the task list;
// The same applies to the second explicit transfer of the workspace; overlong and blank text will report invalid-input. No model is required.
// Runtime evidence: Main log (E2E_START_DRAFT* of [extensions] / [extension-slots] / fixture), input box and task list DOM.
import { cp, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DEFAULT_WORKSPACE, clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  clickSlot,
  createExtensionLog,
  waitForSlot,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import {
  getV4ComposerText,
  getV4Messages,
  prepareV4ConversationE2E,
  setV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-H2";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-start-draft",
);
const PLUGIN = "e2e-ext-draft";
const PLUGIN_ID = `${PLUGIN}@inline`;
const SLOT_ITEM = `${PLUGIN_ID}/draft`;
const DRAFT_TEXT =
  "E2E_START_DRAFT review https://gitlab.example.com/group/project/-/merge_requests/7";

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();

async function seedFixture(): Promise<void> {
  const target = join(getE2EAppDataPaths().homeDir, "fixtures", "extension-start-draft");
  await mkdir(target, { recursive: true });
  await cp(join(FIXTURE_ROOT, PLUGIN), join(target, PLUGIN), { recursive: true, force: true });
  await writePluginDirsConfig([join(target, PLUGIN)], [PLUGIN_ID]);
}

/** The number of task lines in the task list (the draft is not in the list, and the task will appear after it is sent). */
async function countTaskItems(): Promise<number> {
  return browser.execute(() => document.querySelectorAll('[data-testid^="task-item-"]').length);
}

async function waitForComposerText(expected: string, message: string): Promise<void> {
  let latest: string | null = null;
  await browser.waitUntil(
    async () => {
      latest = await getV4ComposerText();
      return latest === expected;
    },
    { timeout: 30000, interval: 300, timeoutMsg: `${message}: ${JSON.stringify(latest)}` },
  );
}

describe("PLM-EXT-H2 workbench.startDraft opens a pre-filled draft", () => {
  after(async () => {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-h2-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await clearAppData();
  });

  it("Command to issue a pre-filled draft: do not send or create a new task; invalid-input will be reported if the input parameters are not compliant.", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    await seedFixture();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    await waitForSlot(SLOT_ITEM, (slot) => slot.text.includes("E2E draft"), "draft slot");
    await setV4ComposerText("");
    const tasksBefore = await countTaskItems();
    evidence.tasksBefore = tasksBefore;

    // (a) Current workspace: The input box is pre-filled with text and is not sent. The task list remains unchanged.
    const linesBeforeFirst = (await log.lines()).length;
    await clickSlot(SLOT_ITEM);
    evidence.firstLog = await log.waitFor(
      (line) => line.includes("E2E_START_DRAFT ") && line.includes("click=1"),
      "the first startDraft call should finish",
    );
    expect(String(evidence.firstLog)).toContain("E2E_START_DRAFT ok click=1 workspace=current");
    await waitForComposerText(`${DRAFT_TEXT} (click 1)`, "the new draft should be prefilled");
    evidence.firstWindowLogs = (await log.lines())
      .slice(linesBeforeFirst)
      .filter((line) => line.includes("workbench.startDraft"));
    expect(JSON.stringify(evidence.firstWindowLogs)).toContain(
      `workbench.startDraft acked plugin=${PLUGIN_ID} ok=true`,
    );
    // The log does not carry text itself.
    expect(JSON.stringify(evidence.firstWindowLogs)).not.toContain("E2E_START_DRAFT review");
    expect(await getV4Messages("user")).toEqual([]);
    expect(await countTaskItems()).toBe(tasksBefore);
    await capturePluginManualReview(CASE_ID, "draft-prefilled-zh-CN-pixcode-light");

    // (b) Input parameters are not compliant: invalid-input will be reported in the expansion process if it is too long or blank, and the input box remains unchanged.
    evidence.tooLongLog = await log.waitFor(
      (line) => line.includes("E2E_START_DRAFT_INVALID too-long"),
      "the too-long text should be rejected",
    );
    expect(String(evidence.tooLongLog)).toContain("code=invalid-input");
    evidence.blankLog = await log.waitFor(
      (line) => line.includes("E2E_START_DRAFT_INVALID blank"),
      "the blank text should be rejected",
    );
    expect(String(evidence.blankLog)).toContain("code=invalid-input");
    expect(await getV4ComposerText()).toBe(`${DRAFT_TEXT} (click 1)`);

    // (c) Explicitly pass the work area (the work area of ​​the command scope): also pre-filled and not sent.
    await setV4ComposerText("");
    await clickSlot(SLOT_ITEM);
    evidence.secondLog = await log.waitFor(
      (line) => line.includes("E2E_START_DRAFT ") && line.includes("click=2"),
      "the second startDraft call should finish",
    );
    expect(String(evidence.secondLog)).toContain("E2E_START_DRAFT ok click=2 workspace=explicit");
    await waitForComposerText(
      `${DRAFT_TEXT} (click 2)`,
      "the explicit-workspace draft should be prefilled",
    );
    expect(await getV4Messages("user")).toEqual([]);
    expect(await countTaskItems()).toBe(tasksBefore);
    evidence.tasksAfter = await countTaskItems();
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await capturePluginManualReview(CASE_ID, "draft-prefilled-en-US-pixcode-dark");
  });
});
