import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  TID_AUTOMATIONS_PAGE_TAB,
  TID_CHAT_WORKFLOW_RUN_DIGEST,
  TID_WORKFLOW_ACTION_DELETE,
  TID_WORKFLOW_ACTION_MOVE,
  TID_WORKFLOW_ARTIFACT_CARD,
  TID_WORKFLOW_ARTIFACT_PANE,
  TID_WORKFLOW_CARD,
  TID_WORKFLOW_CARD_MENU,
  TID_WORKFLOW_CARD_RUN,
  TID_WORKFLOW_DETAIL,
  TID_WORKFLOW_DETAIL_DESCRIPTION,
  TID_WORKFLOW_DETAIL_MENU,
  TID_WORKFLOW_DETAIL_PROJECT,
  TID_WORKFLOW_GLOBAL_GROUP,
  TID_WORKFLOW_LAUNCH_ARG,
  TID_WORKFLOW_LAUNCH_DIALOG,
  TID_WORKFLOW_LAUNCH_ERROR,
  TID_WORKFLOW_LAUNCH_FIELDS,
  TID_WORKFLOW_LAUNCH_SUBMIT,
  TID_WORKFLOW_META_SAVE,
  TID_WORKFLOW_MOVE_DIALOG,
  TID_WORKFLOW_MOVE_DIALOG_SUBMIT,
  TID_WORKFLOW_PROJECT_GROUP,
  TID_WORKFLOWS_CREATE_VIA_CHAT,
  TID_WORKFLOWS_EMPTY,
} from "@pixcode/shared";
import {
  TID_AUTOMATIONS_OPEN,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_TASK_ITEM,
  TID_V4_TIMELINE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  pinE2ELocale,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  getMessages,
  prepareConversationE2E,
  waitForUserMessageContaining,
} from "#e2e/helpers/conversation-session";
import { getV4ComposerBackgroundWorkCounts } from "#e2e/helpers/v4-conversation";
import { readDynamicWorkflowGrayMockStatus } from "#e2e/helpers/dynamic-workflow-gray";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

const WORKFLOW_NAME = "release-check";
const WORKFLOWS_DIR = join(DEFAULT_WORKSPACE, ".pixcode", "workflows");
const WORKFLOW_FILE = join(WORKFLOWS_DIR, `${WORKFLOW_NAME}.dwf.ts`);
const EDITED_DESCRIPTION = "Pre-release check (edited by E2E)";
// Script text: Metadata editing only changes the frontmatter at the top of the file, and this section must be preserved byte by byte (invariant 4).
const SCRIPT = [
  "export default async ({ agent }) => {",
  '  await agent("Run the tests and write up the release notes");',
  "};",
  "",
].join("\n");
const SEED = [
  "/* pixcode-workflow",
  "description: Pre-release check",
  "whenToUse: Before a release",
  "args:",
  "  branch:",
  "    type: string",
  "    required: true",
  "*/",
  SCRIPT,
].join("\n");

interface GroupHeaderInfo {
  groupTestId: string | null;
  text: string;
  createTestId: string | null;
}

beforeEach(async () => {
  // Reason for the bug: The worker is delayed for unified cleanup, and the automation page and compilation failure pop-up window of the previous case are still there.
  // First close the pop-up window and create a new task from the default project; the global new entry will enter a draft without a project, which cannot meet the preparation process.
  const launchDialog = $(`[data-testid="${TID_WORKFLOW_LAUNCH_DIALOG}"]`);
  if (await launchDialog.isDisplayed()) {
    await browser.keys("Escape");
    await launchDialog.waitForDisplayed({ reverse: true });
  }
  const automationsOpen = await browser.execute(() =>
    Boolean(document.querySelector("[data-automations-content]")),
  );
  if (automationsOpen) {
    await startDraftFromProject(DEFAULT_WORKSPACE);
  }
});

/**
 * Preparation for each case: As long as the workspace is ready, no account or model provider is required.
 * Assert Chinese copywriting, so the interface language is fixed immediately and does not follow the host system language (the default is English in the container);
 * It must be called after the workspace is ready (the renderer has not registered __testActions before), and every case is called:
 * The after of each describe will clearAppData, clearing the language settings together.
 */
async function prepareHubCase(): Promise<void> {
  await prepareConversationE2E({ skipProvider: true });
  await pinE2ELocale("zh-CN");
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function readTestIdText(currentTestId: string): Promise<string | null> {
  return browser.execute((tid) => {
    const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid === tid && item.checkVisibility(),
    );
    return element?.textContent?.trim() ?? null;
  }, currentTestId);
}

async function clickRunSidePaneControl(currentTestId: string): Promise<void> {
  // Bug reason: The inactive sidebar page is still mounted; taking the first item globally by test id will operate the run of the previous case.
  // Limit the active tab and click through the real pointer to avoid hidden controls causing false passes or contaminating other runs.
  const control = $(`[role="tabpanel"][data-state="active"] [data-testid="${currentTestId}"]`);
  await control.waitForClickable();
  await control.click();
}

/**
 * The saved workflow hub "List → Details → Change Metadata → Delete" end-to-end (docs/dynamic-workflow/launch.md).
 *
 * Only touch `.pixcode/workflows/` in the UI + project directory: no prompts are sent, no reliance on model playback, so it is deterministic.
 * The use case for "running" a conversation is to place an independent case in conversation-session/ (requires a playback provider).
 */
describe("Saved Workflow Hub E2E", () => {
  before(async () => {
    await mkdir(WORKFLOWS_DIR, { recursive: true });
    await writeFile(WORKFLOW_FILE, SEED, "utf-8");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(WORKFLOWS_DIR, { recursive: true, force: true });
    await clearAppData();
  });

  it("The preset workflow is visible. Change the description to only rewrite the frontmatter. After deleting it, it will return to the empty state.", async function () {
    this.timeout(150000);

    // You only need the workspace to be ready to enter the automation page, no account or model provider configuration is required.
    await prepareHubCase();

    const configStatus = await readDynamicWorkflowGrayMockStatus();
    expect(configStatus.mode).toBe("alwaysOn");
    expect(configStatus.configRequests).toBeGreaterThan(0);

    // 1) Open the automation page and switch to "Workflow" in the page title.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });

    // 2) The global view is grouped by project: the default workspace (folder name PixCodeProject) is a group of its own, and the group header has a name.
    //    The "Create via conversation" button within the group has a test id ending in workspaceKey.
    //    The test id suffix for group/create is workspaceKey (local usually = workspacePath), but
    //    resolveWorkspaceKey If the local path is normalized (uppercase and lowercase / trailing slash / realpath) the suffix is ​​not equal to
    //    DEFAULT_WORKSPACE - so only wait and assert by prefix, without nailing the entire string.
    const readGroupInfo = () =>
      browser.execute(
        (groupPrefix: string, createPrefix: string) => {
          const group = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (item) => item.dataset.testid?.startsWith(groupPrefix),
          );
          if (!group) return null;
          const createButton = group.querySelector<HTMLElement>(`[data-testid^="${createPrefix}"]`);
          return {
            groupTestId: group.dataset.testid ?? null,
            text: group.textContent ?? "",
            createTestId: createButton?.dataset.testid ?? null,
          };
        },
        TID_WORKFLOW_PROJECT_GROUP,
        // testId(base, "") = `${base}-`: The prefix of the create button test id.
        testId(TID_WORKFLOWS_CREATE_VIA_CHAT, ""),
      ) as Promise<GroupHeaderInfo | null>;

    let groupInfo: GroupHeaderInfo | null = null;
    await browser.waitUntil(
      async () => {
        groupInfo = await readGroupInfo();
        return Boolean(groupInfo && groupInfo.createTestId);
      },
      {
        timeout: 20000,
        timeoutMsg: "Workflows page did not show the default workspace project group",
      },
    );
    const seen = groupInfo as GroupHeaderInfo | null;
    expect(seen?.groupTestId?.startsWith(TID_WORKFLOW_PROJECT_GROUP)).toBe(true);
    expect(seen?.text).toContain("PixCodeProject");
    expect(seen?.createTestId?.startsWith(testId(TID_WORKFLOWS_CREATE_VIA_CHAT, ""))).toBe(true);
    expect(seen?.createTestId).toContain("PixCodeProject");

    // 3) The preset file appears as a card: name + description in frontmatter.
    const cardTestId = testId(TID_WORKFLOW_CARD, WORKFLOW_NAME);
    await waitForTestIdByDom(cardTestId, {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the seeded release-check card",
    });
    expect(await readTestIdText(cardTestId)).toContain("Pre-release check");

    // 4) Click the card to enter details, change the description and save.
    await clickTestIdByDom(cardTestId, {
      timeoutMsg: "Could not click the workflow card to open its details",
    });
    await waitForTestIdByDom(TID_WORKFLOW_DETAIL, {
      timeoutMsg: "Did not open the workflow details page",
    });

    // 4a) Breadcrumbs only have two levels: "Automation › Workflow Name": the project is not a page and should not occupy one level of unmovable breadcrumbs;
    //     Project attribution is written in a small label next to the title.
    await waitForTestIdByDom(TID_WORKFLOW_DETAIL_PROJECT, {
      timeoutMsg: "Details page header is missing the project ownership badge",
    });
    expect(await readTestIdText(TID_WORKFLOW_DETAIL_PROJECT)).toBe("PixCodeProject");
    const crumbs = (await browser.execute(() => {
      const nav = document.querySelector('[data-testid="automations-main-drag-region"] nav');
      return nav
        ? Array.from(nav.querySelectorAll("li")).map((item) => ({
            text: item.textContent?.trim() ?? "",
            clickable: item.querySelector("button") !== null,
          }))
        : null;
    })) as { text: string; clickable: boolean }[] | null;
    expect(crumbs).toHaveLength(2);
    expect(crumbs?.[1]?.text).toBe(WORKFLOW_NAME);
    expect(crumbs?.map((crumb) => crumb.clickable)).toEqual([true, false]);

    // 4b) The first-level breadcrumbs return to the list, and the card is still there; click on the card again to return to the details.
    await clickTestIdByDom("settings-breadcrumb-section", {
      timeoutMsg: "Details page has no clickable top-level breadcrumb",
    });
    await waitForTestIdByDom(cardTestId, {
      timeoutMsg: "Clicking the top-level breadcrumb did not return to the workflow list",
    });
    await clickTestIdByDom(cardTestId, {
      timeoutMsg: "Could not click the workflow card again to open its details",
    });
    await waitForTestIdByDom(TID_WORKFLOW_DETAIL, {
      timeoutMsg: "Did not reopen the workflow details page",
    });

    await setInputValueByTestIdDom(TID_WORKFLOW_DETAIL_DESCRIPTION, EDITED_DESCRIPTION, {
      timeoutMsg: "Details page did not show the description input",
    });
    await clickTestIdByDom(TID_WORKFLOW_META_SAVE, {
      timeoutMsg: "Save metadata did not appear after editing the description",
    });

    // 5) Disk: frontmatter is updated and the script text remains unchanged byte by byte.
    await browser.waitUntil(
      async () => (await readFile(WORKFLOW_FILE, "utf-8")).includes(EDITED_DESCRIPTION),
      { timeout: 15000, timeoutMsg: "The description on disk was not updated after saving" },
    );
    const saved = await readFile(WORKFLOW_FILE, "utf-8");
    expect(saved.startsWith("/* pixcode-workflow\n")).toBe(true);
    expect(saved.endsWith(`*/\n${SCRIPT}`)).toBe(true);
    expect(saved).toContain("whenToUse: Before a release");
    expect(saved).toContain("required: true");

    // 6) Details page ⋯ Menu → Delete → Second confirmation → Return to the empty list and the file disappears.
    await clickTestIdByWebDriver(TID_WORKFLOW_DETAIL_MENU, {
      timeoutMsg: "Details page has no More actions menu",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_ACTION_DELETE, WORKFLOW_NAME), {
      timeoutMsg: "Details page menu has no Delete workflow item",
    });
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
      timeoutMsg: "Delete confirmation dialog did not appear",
    });
    await waitForTestIdByDom(TID_WORKFLOWS_EMPTY, {
      timeout: 15000,
      timeoutMsg: "Did not return to the empty workflow state after deletion",
    });
    await browser.waitUntil(async () => !(await fileExists(WORKFLOW_FILE)), {
      timeout: 10000,
      timeoutMsg: "The file still exists on disk after deletion",
    });
  });
});

// ── Global workflow: Pin the "Global" group + Global → Project Move Files + Project → Global AI Summary (docs/dynamic-workflow/launch.md)──
// E2E_HOME_DIR is set as the isolation directory by wdio configuration and written into HOME (wdio.conf.ts:520). The app/agent processes all inherit it.
// Therefore the agent's os.homedir() resolves here, global root = `<E2E_HOME>/.pixcode/workflows/`.
const E2E_HOME = dirname(DEFAULT_WORKSPACE);
const GLOBAL_WORKFLOW_NAME = "global-note";
const GLOBAL_WORKFLOWS_DIR = join(E2E_HOME, ".pixcode", "workflows");
const GLOBAL_WORKFLOW_FILE = join(GLOBAL_WORKFLOWS_DIR, `${GLOBAL_WORKFLOW_NAME}.dwf.ts`);
const GLOBAL_PROJECT_WORKFLOWS_DIR = join(DEFAULT_WORKSPACE, ".pixcode", "workflows");
const GLOBAL_PROJECT_WORKFLOW_FILE = join(
  GLOBAL_PROJECT_WORKFLOWS_DIR,
  `${GLOBAL_WORKFLOW_NAME}.dwf.ts`,
);
// Global workflow without actual parameters: "Move to project..." moves files byte by byte, and both ends of the script text must be completely consistent.
const GLOBAL_SCRIPT = [
  "export default async ({ agent }) => {",
  '  await agent("Do a deep research pass");',
  "};",
  "",
].join("\n");
const GLOBAL_SEED = [
  "/* pixcode-workflow",
  "description: Deep research (global)",
  "*/",
  GLOBAL_SCRIPT,
].join("\n");

describe("Global workflow hub E2E", () => {
  before(async () => {
    await mkdir(GLOBAL_WORKFLOWS_DIR, { recursive: true });
    await writeFile(GLOBAL_WORKFLOW_FILE, GLOBAL_SEED, "utf-8");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(GLOBAL_WORKFLOW_FILE, { force: true });
    await rm(GLOBAL_PROJECT_WORKFLOW_FILE, { force: true });
    await clearAppData();
  });

  it("The global group is on top; global → project moves files; project → global opens a new session and sends a summary prompt, but the files do not move.", async function () {
    this.timeout(150000);

    await prepareHubCase();

    // 1) Automation page → "Workflow" tab.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });

    // 2) The "Global" group at the top appears and contains the preset global-note card.
    await waitForTestIdByDom(TID_WORKFLOW_GLOBAL_GROUP, {
      timeout: 20000,
      timeoutMsg: "Workflows page did not show the Global group",
    });
    const globalCardTestId = testId(TID_WORKFLOW_CARD, GLOBAL_WORKFLOW_NAME);
    await waitForTestIdByDom(globalCardTestId, {
      timeout: 20000,
      timeoutMsg: "The Global group did not show the seeded global-note card",
    });

    // 3) Card ⋯ → "Move to project..." → Move window → Submit.
    await clickTestIdByWebDriver(testId(TID_WORKFLOW_CARD_MENU, GLOBAL_WORKFLOW_NAME), {
      timeoutMsg: "Global card has no More actions menu",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_ACTION_MOVE, GLOBAL_WORKFLOW_NAME), {
      timeoutMsg: "Global card menu has no Move to project... item",
    });
    await waitForTestIdByDom(TID_WORKFLOW_MOVE_DIALOG, {
      timeoutMsg: "Move to project dialog did not appear",
    });
    await clickTestIdByDom(TID_WORKFLOW_MOVE_DIALOG_SUBMIT, {
      timeoutMsg: "Move to project dialog has no submit button",
    });

    // 4) Disk: The file has been moved to the project directory and disappeared from HOME.
    await browser.waitUntil(async () => fileExists(GLOBAL_PROJECT_WORKFLOW_FILE), {
      timeout: 15000,
      timeoutMsg: "The file did not appear in the project directory after moving",
    });
    await browser.waitUntil(async () => !(await fileExists(GLOBAL_WORKFLOW_FILE)), {
      timeout: 10000,
      timeoutMsg: "The file in HOME still exists after moving to the project",
    });

    // 5) The card now falls within the project group, and the "global" group is still above the project group (compare DOM order).
    const projectGroupTestId = await browser.waitUntil(
      async () => {
        const tid = await browser.execute((prefix: string) => {
          const group = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (item) => item.dataset.testid?.startsWith(prefix),
          );
          return group?.dataset.testid ?? null;
        }, TID_WORKFLOW_PROJECT_GROUP);
        return tid ?? false;
      },
      { timeout: 15000, timeoutMsg: "The project group did not appear after moving" },
    );
    const order = await browser.execute(
      (globalTid: string, projectTid: string) => {
        const globalEl = document.querySelector<HTMLElement>(`[data-testid="${globalTid}"]`);
        const projectEl = document.querySelector<HTMLElement>(`[data-testid="${projectTid}"]`);
        if (!globalEl || !projectEl) return null;
        // Node.DOCUMENT_POSITION_FOLLOWING = 4: project is after global.
        return (globalEl.compareDocumentPosition(projectEl) & 4) !== 0
          ? "global-first"
          : "project-first";
      },
      TID_WORKFLOW_GLOBAL_GROUP,
      projectGroupTestId as string,
    );
    expect(order).toBe("global-first");
    // The card is still visible (now in the project group).
    await waitForTestIdByDom(globalCardTestId, {
      timeoutMsg: "The card disappeared after moving it to the project",
    });

    // 6) Project card ⋯ → "Promote to global" (2026-09-04 postscript): Instead of moving files, open a new session in this project and send it automatically
    //    Summary prompt (createSession.firstInput). Assertion: Switch to a new session, the first user message contains the workflow name, path and
    //    scope: "global" directive; neither file is moved (invariant 9: promotion does not move or delete). The model turn itself does not assert
    //    (There is no provider under skipProvider, so whether that hop fails or not has nothing to do with this feature).
    await clickTestIdByWebDriver(testId(TID_WORKFLOW_CARD_MENU, GLOBAL_WORKFLOW_NAME), {
      timeoutMsg: "Project card has no More actions menu",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_ACTION_MOVE, GLOBAL_WORKFLOW_NAME), {
      timeoutMsg: "Project card menu has no Promote to global item",
    });
    await waitForUserMessageContaining(GLOBAL_WORKFLOW_NAME);
    const promoteMessage = (await getMessages("user")).find((message) =>
      message.text.includes(GLOBAL_WORKFLOW_NAME),
    );
    expect(promoteMessage?.text ?? "").toContain(GLOBAL_PROJECT_WORKFLOW_FILE);
    expect(promoteMessage?.text ?? "").toContain('scope: "global"');
    // The file does not move: the project file is still there, and there is no file with the same name in HOME that has been moved back.
    expect(await fileExists(GLOBAL_PROJECT_WORKFLOW_FILE)).toBe(true);
    expect(await fileExists(GLOBAL_WORKFLOW_FILE)).toBe(false);
  });
});

// ── Direct launch: hub "Run" → launch card at the top of new session (docs/dynamic-workflow/launch.md) ─────────
// Like the previous two groups, only touch `.pixcode/workflows/` in the UI + project directory, and deliberately use **no agent()/model call**
// Constant workflow: none of the sub-agents of run can be used, so the entire path (create session → startSavedWorkflow → run settlement)
// There is no need for provider playback, and you can run to completed under skipProvider. After the run final state, the existing completion will be triggered.
// In the notification round (that is the first time the model is required), this group ** deliberately asserts that it will not rely on the model until the startup card is completed **
// Consistent with the spec test map "Complete notification round is handled according to existing replay conventions or asserted until notification behavior".
const LAUNCH_OK_NAME = "direct-launch-ok";
const LAUNCH_OK_ARG = "topic";
const LAUNCH_OK_ARG_VALUE = "adaptive concurrency in agent runtimes";
const LAUNCH_OK_FILE = join(WORKFLOWS_DIR, `${LAUNCH_OK_NAME}.dwf.ts`);
// Script body: no agent(), returns constant immediately. Declare a required argument `topic` so that "Run" will pop up the argument window
// (The project file without actual parameters can be clicked to run without pop-up windows, see spec). compiles cleanly (`return <literal>` is a legal script body).
const LAUNCH_OK_SEED = [
  "/* pixcode-workflow",
  "description: Constant workflow (direct launch E2E)",
  "args:",
  "  topic:",
  "    type: string",
  "    required: true",
  "*/",
  "return { ok: true };",
  "",
].join("\n");

// Constant workflow running for a while (composer logo direct to E2E, docs/dynamic-workflow/presentation.md):
// Zero agent, zero provider, rely on `world.run("sleep", …)` to stay running - this is the only model in the sandbox that does not require
// And a way to stop the run (the sandbox realm only has ES intrinsics and no setTimeout). cmd is a compile-time literal,
// Launch it directly into declaredRunCommands, no confirmation window required. For projects without actual parameters, click "Run" to run without popping up the actual parameter window.
// Note: `sleep` depends on POSIX environment; desktop e2e only runs in macOS/Linux containers.
const LAUNCH_SLEEP_NAME = "direct-launch-sleeping";
const LAUNCH_SLEEP_FILE = join(WORKFLOWS_DIR, `${LAUNCH_SLEEP_NAME}.dwf.ts`);
const LAUNCH_SLEEP_SEED = [
  "/* pixcode-workflow",
  "description: Constant workflow that stays running (composer badge direct E2E)",
  "*/",
  'await world.run("sleep", ["40"]);',
  "return { ok: true };",
  "",
].join("\n");

// save / Run again (docs/dynamic-workflow/transcript-and-notifications.md"Saving the run, and running
// it again"): A project file without actual parameters, click "Run" to run. The script body is literally different from other constant workflows in this group - "Press run to run
// That Copy of Recognition Saved" This rule must only hit itself.
const LAUNCH_SAVE_NAME = "direct-launch-save";
const LAUNCH_SAVE_FILE = join(WORKFLOWS_DIR, `${LAUNCH_SAVE_NAME}.dwf.ts`);
const LAUNCH_SAVE_SCRIPT = "return { ok: true, savedFromRun: 1 };\n";
const LAUNCH_SAVE_SEED = [
  "/* pixcode-workflow",
  "description: Save and run again (direct launch E2E)",
  "*/",
  LAUNCH_SAVE_SCRIPT,
].join("\n");

// "Open as file" (docs/dynamic-workflow/authoring.md "How the user sees them"): zero-agent constant workflow
// Publish a markdown product. After the run is completed, open the product tab from the side panel and click "Open as file". The system default App is jumped by
// The mock of shell.openPath catches - what it asserts is the path it received, and the bytes of this version that really fell on that path.
const LAUNCH_ARTIFACT_NAME = "direct-launch-artifact";
const LAUNCH_ARTIFACT_FILE = join(WORKFLOWS_DIR, `${LAUNCH_ARTIFACT_NAME}.dwf.ts`);
const LAUNCH_ARTIFACT_ID = "e2e-report";
const LAUNCH_ARTIFACT_MARKDOWN = "# E2E Report\n\nOpened as a file.\n";
const LAUNCH_ARTIFACT_SEED = [
  "/* pixcode-workflow",
  "description: Publish a markdown artifact (open as file E2E)",
  "*/",
  `await artifact.markdown(${JSON.stringify(LAUNCH_ARTIFACT_ID)}, ${JSON.stringify(
    LAUNCH_ARTIFACT_MARKDOWN,
  )}, { title: "E2E Report" });`,
  "return { ok: true };",
  "",
].join("\n");

const LAUNCH_FAIL_NAME = "direct-launch-broken";
const LAUNCH_FAIL_FILE = join(WORKFLOWS_DIR, `${LAUNCH_FAIL_NAME}.dwf.ts`);
// frontmatter is still legal (the card appears as usual, the parameter window pops up as usual), and the script body has a type error (TS2322: changing the string
// assigned to number). Compilation only occurs during the ② phase of startup, so the error starts in the ACK of startSavedWorkflow.
// compile_failed returns, caught by the argument window inline error area - the session did not exist before this (invariant 2).
const LAUNCH_FAIL_SEED = [
  "/* pixcode-workflow",
  "description: Workflow with a compile failure (direct launch E2E)",
  "args:",
  "  topic:",
  "    type: string",
  "    required: true",
  "*/",
  'const answer: number = "not a number";',
  "return answer;",
  "",
].join("\n");

// The script names a model that is not in the local directory (docs/dynamic-workflow/launch.md "Models the script names"):
// The compilation itself is clean, and undecipherable names are rejected by the same path as 9011 and compilation diagnosis (compile_failed). Only **declaration** in the script
// This subagent never asks it, so even if the resolution is accidentally passed, the provider will not be touched.
const LAUNCH_MODEL_NAME = "direct-launch-unknown-model";
const LAUNCH_MODEL_FILE = join(WORKFLOWS_DIR, `${LAUNCH_MODEL_NAME}.dwf.ts`);
const LAUNCH_MODEL_UNKNOWN = "no-such-model-e2e";
const LAUNCH_MODEL_SEED = [
  "/* pixcode-workflow",
  "description: Workflow naming an unknown model (direct launch E2E)",
  "args:",
  "  topic:",
  "    type: string",
  "    required: true",
  "*/",
  `agent("judge", { model: "${LAUNCH_MODEL_UNKNOWN}" });`,
  "return 1;",
  "",
].join("\n");

// Workflow with many arguments (three-stage layout of "The launch dialog" in docs/dynamic-workflow/launch.md): 40 declarations
// The actual parameters are much higher than the viewport, and the middle one is a required item with no default value - it not only asserts that the window does not overflow and the button is within reach, but also asserts
// That field is brought into view when validation fails. There is one boolean in every three: the switch brings an absolutely positioned hidden native in the form
// Control, it has escaped from the actual parameter scrolling area and stretched out a scroll bar in the window itself. The script body is a constant and this use case never actually starts it.
const LAUNCH_MANY_NAME = "direct-launch-many-args";
const LAUNCH_MANY_FILE = join(WORKFLOWS_DIR, `${LAUNCH_MANY_NAME}.dwf.ts`);
const LAUNCH_MANY_COUNT = 40;
const LAUNCH_MANY_REQUIRED = "arg20";
const LAUNCH_MANY_SEED = [
  "/* pixcode-workflow",
  "description: Constant workflow with many arguments (launch dialog height E2E)",
  "args:",
  ...Array.from({ length: LAUNCH_MANY_COUNT }, (_, index) => {
    const name = `arg${String(index).padStart(2, "0")}`;
    if (name === LAUNCH_MANY_REQUIRED) {
      return [`  ${name}:`, "    type: string", "    required: true"];
    }
    return index % 3 === 0
      ? [`  ${name}:`, "    type: boolean", "    default: true"]
      : [`  ${name}:`, "    type: string", `    default: v${index}`];
  }).flat(),
  "*/",
  "return { ok: true };",
  "",
].join("\n");

interface LaunchDialogGeometry {
  viewportHeight: number;
  dialogTop: number;
  dialogBottom: number;
  /** The top element at the center point of the submit button is itself (not cropped, not covered, and within the viewport). */
  submitHit: boolean;
  /** Whether the window itself is scrollable: there should be no second scroll bar outside the actual parameter area. */
  dialogScrolls: boolean;
  fieldsClientHeight: number;
  fieldsScrollHeight: number;
  /** Specify whether the actual parameter control completely falls within the visible range of the scroll area. */
  argVisible: boolean;
  argFocused: boolean;
}

/** Measure the parameter window: the relationship between the window and the viewport, whether the submit button can be clicked, the height of the scroll area, and the visibility of a certain parameter control. */
async function readLaunchDialogGeometry(argName: string): Promise<LaunchDialogGeometry | null> {
  return browser.execute(
    (dialogTid, fieldsTid, submitTid, argTid) => {
      const byTestId = (tid: string) =>
        Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (item) => item.dataset.testid === tid,
        );
      const dialog = byTestId(dialogTid);
      const fields = byTestId(fieldsTid);
      const submit = byTestId(submitTid);
      const arg = byTestId(argTid);
      if (!dialog || !fields || !submit || !arg) return null;
      const dialogRect = dialog.getBoundingClientRect();
      const submitRect = submit.getBoundingClientRect();
      const fieldsRect = fields.getBoundingClientRect();
      const argRect = arg.getBoundingClientRect();
      const top = document.elementFromPoint(
        submitRect.left + submitRect.width / 2,
        submitRect.top + submitRect.height / 2,
      );
      return {
        viewportHeight: window.innerHeight,
        dialogTop: dialogRect.top,
        dialogBottom: dialogRect.bottom,
        submitHit: top !== null && submit.contains(top),
        dialogScrolls: dialog.scrollHeight > dialog.clientHeight,
        fieldsClientHeight: fields.clientHeight,
        fieldsScrollHeight: fields.scrollHeight,
        argVisible: argRect.top >= fieldsRect.top && argRect.bottom <= fieldsRect.bottom,
        argFocused: document.activeElement === arg,
      };
    },
    TID_WORKFLOW_LAUNCH_DIALOG,
    TID_WORKFLOW_LAUNCH_FIELDS,
    TID_WORKFLOW_LAUNCH_SUBMIT,
    testId(TID_WORKFLOW_LAUNCH_ARG, argName),
  );
}

/** Read the visible text of a certain testid element by prefix (the testid suffix of the startup card/task item is a key that is only known at runtime). */
async function readTestIdPrefixText(prefix: string): Promise<string | null> {
  return browser.execute((currentPrefix) => {
    const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid?.startsWith(currentPrefix),
    );
    return element?.textContent?.replace(/ /g, " ").trim() ?? null;
  }, prefix);
}

/**
 * Start the current run status of the run card (`data-workflow-run-status`); it is null when the card is not present. The top of the session started directly
 * It is an ordinary run card at the end of the wheel (docs/dynamic-workflow/presentation.md "The run card"), not another card.
 */
async function readLaunchCardStatus(): Promise<string | null> {
  return browser.execute(
    (prefix) => {
      const card = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
        (item) => item.dataset.testid?.startsWith(prefix),
      );
      return card?.getAttribute("data-workflow-run-status") ?? null;
    },
    testId(TID_CHAT_WORKFLOW_RUN_DIGEST, ""),
  );
}

/** Read the visible text of the context section of the run details side panel (docs/dynamic-workflow/launch.md "The launch turn"). */
async function readLaunchProvenanceText(): Promise<string | null> {
  return browser.execute(() => {
    const element = document.querySelector<HTMLElement>('[data-testid="workflow-run-provenance"]');
    return element?.textContent?.replace(/ /g, " ").trim() ?? null;
  });
}

/** The number of sidebar task items (the compile_failed use case remains unchanged before and after submission). */
async function countTaskItems(): Promise<number> {
  return browser.execute(
    (prefix) => document.querySelectorAll(`[data-testid^="${prefix}"]`).length,
    testId(TID_TASK_ITEM, ""),
  );
}

/** Text splicing of all task items in the sidebar (asserts that the workflow name appears in the session title). */
async function readTaskItemsText(): Promise<string> {
  return browser.execute(
    (prefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`))
        .map((item) => item.textContent?.replace(/ /g, " ") ?? "")
        .join("\n"),
    testId(TID_TASK_ITEM, ""),
  );
}

/** Full text of conversational transcripts (v4 timeline) (assert no old synthetic prompt copy). */
async function readTimelineText(): Promise<string> {
  return browser.execute((timelineTestId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
    return element?.textContent?.replace(/ /g, " ") ?? "";
  }, TID_V4_TIMELINE);
}

describe("Start E2E directly", () => {
  before(async () => {
    await mkdir(WORKFLOWS_DIR, { recursive: true });
    await writeFile(LAUNCH_OK_FILE, LAUNCH_OK_SEED, "utf-8");
    await writeFile(LAUNCH_FAIL_FILE, LAUNCH_FAIL_SEED, "utf-8");
    await writeFile(LAUNCH_MANY_FILE, LAUNCH_MANY_SEED, "utf-8");
    await writeFile(LAUNCH_MODEL_FILE, LAUNCH_MODEL_SEED, "utf-8");
    await writeFile(LAUNCH_SLEEP_FILE, LAUNCH_SLEEP_SEED, "utf-8");
    await writeFile(LAUNCH_SAVE_FILE, LAUNCH_SAVE_SEED, "utf-8");
    await writeFile(LAUNCH_ARTIFACT_FILE, LAUNCH_ARTIFACT_SEED, "utf-8");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(WORKFLOWS_DIR, { recursive: true, force: true });
    await clearAppData();
  });

  it('Hub "Run" constant workflow: The startup card at the top of the new session runs to completed, no user bubble, no confirmation window', async function () {
    this.timeout(180000);

    // Just log in + workspace and you're good to go; constant workflows don't touch providers (see group notes).
    await prepareHubCase();

    // 1) Automation page → "Workflow" tab → Card of constant workflow.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    const okCardTestId = testId(TID_WORKFLOW_CARD, LAUNCH_OK_NAME);
    await waitForTestIdByDom(okCardTestId, {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the constant workflow card",
    });

    // 2) Click "Run" on the card → the project file with actual parameters will pop up the actual parameter window: header = name + scope logo, with a "New Session" description.
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_OK_NAME), {
      timeoutMsg: "Constant workflow card has no Run button",
    });
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeout: 15000,
      timeoutMsg: "Clicking Run did not open the launch dialog",
    });
    const dialogText = (await readTestIdPrefixText(TID_WORKFLOW_LAUNCH_DIALOG)) ?? "";
    expect(dialogText).toContain(LAUNCH_OK_NAME); // name (mono)
    // zh-CN locale copy: the launch dialog is asserted against the pinned zh-CN locale.
    expect(dialogText).toContain("项目"); // Scope logo (scope.project)
    expect(dialogText).toContain("的新会话中运行"); // "Will run immediately in a new session of X" description

    // 3) Fill in the actual parameters and submit. Note the number of tasks before submitting, the new session should have one more than it later.
    const tasksBeforeLaunch = await countTaskItems();
    await setInputValueByTestIdDom(
      testId(TID_WORKFLOW_LAUNCH_ARG, LAUNCH_OK_ARG),
      LAUNCH_OK_ARG_VALUE,
      {
        timeoutMsg: "Launch dialog did not show the topic input",
      },
    );
    await clickTestIdByDom(TID_WORKFLOW_LAUNCH_SUBMIT, {
      timeoutMsg: "Launch dialog has no Run submit button",
    });

    // 4) The application switches to a new session, and a run card appears on the top of the transcript (not the user bubble, not the CreateWorkflow toolbar),
    //    The workflow name is on the card; the actual parameter values ​​are not on the card, but in the context section of the run details side panel.
    const launchCardPrefix = testId(TID_CHAT_WORKFLOW_RUN_DIGEST, "");
    await browser.waitUntil(
      async () =>
        (await readLaunchCardStatus()) !== null ||
        Boolean(await readTestIdPrefixText(launchCardPrefix)),
      {
        timeout: 60000,
        timeoutMsg: "No run card appeared at the top of the new session",
      },
    );
    const cardText = (await readTestIdPrefixText(launchCardPrefix)) ?? "";
    expect(cardText).toContain(LAUNCH_OK_NAME);
    expect(cardText).not.toContain(LAUNCH_OK_ARG_VALUE);

    // 4b) ⤢ Open the run details side panel on the card: the context section says "Started by you from the workflow center", the scope and the just-filled actual parameter values.
    await clickTestIdByDom("workflow-card-open-details", {
      timeoutMsg: "Run card has no Open run details action",
    });
    await browser.waitUntil(async () => (await readLaunchProvenanceText()) !== null, {
      timeout: 30000,
      timeoutMsg: "Run details side panel did not show the provenance section",
    });
    const provenanceText = (await readLaunchProvenanceText()) ?? "";
    expect(provenanceText).toContain(LAUNCH_OK_ARG_VALUE);

    // 5) No user bubbles, no old synthesis prompt copywriting: "Run the saved workflow" does not appear in the transcription
    //    Composer copy deleted by this spec.
    expect(await readTimelineText()).not.toContain("Run the saved workflow");

    // 6) No confirmation window: Direct startup is a documented confirmation bypass, and a general secondary confirmation window should not appear.
    const hasConfirmDialog = await browser.execute(
      (confirmTestId) => Boolean(document.querySelector(`[data-testid="${confirmTestId}"]`)),
      TID_CONFIRM_DIALOG_CONFIRM,
    );
    expect(hasConfirmDialog).toBe(false);

    // 7) The status of the run card reaches completed (constant workflow zero agent, immediate settlement). Wide timeout:
    //    run-started → run-settled runs the child process of the real dwf runtime.
    await browser.waitUntil(async () => (await readLaunchCardStatus()) === "completed", {
      timeout: 90000,
      timeoutMsg: "Run card status did not reach completed",
    });

    // 8) Sidebar session title = workflow name (titleSource: first_input, no message full text, not equal to LLM);
    //    And indeed a new session was opened.
    await browser.waitUntil(async () => (await countTaskItems()) === tasksBeforeLaunch + 1, {
      timeout: 20000,
      timeoutMsg: "Direct launch did not create a new session",
    });
    expect(await readTaskItemsText()).toContain(LAUNCH_OK_NAME);
  });

  it("Workflow that fails to compile: the inline error in the actual parameter window displays compile_failed, and the session list is not added.", async function () {
    this.timeout(150000);

    await prepareHubCase();

    // 1) Automation page → "Workflow" tab → Compile the card of the failed workflow (frontmatter is legal, the card appears as usual).
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    const failCardTestId = testId(TID_WORKFLOW_CARD, LAUNCH_FAIL_NAME);
    await waitForTestIdByDom(failCardTestId, {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the compile-failure workflow card",
    });

    // 2) "Run" → Actual parameters window → Fill in the actual parameters and submit. Note down the number of tasks before submission.
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_FAIL_NAME), {
      timeoutMsg: "Compile-failure workflow card has no Run button",
    });
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeout: 15000,
      timeoutMsg: "Clicking Run did not open the launch dialog",
    });
    const tasksBeforeReject = await countTaskItems();
    await setInputValueByTestIdDom(testId(TID_WORKFLOW_LAUNCH_ARG, LAUNCH_OK_ARG), "x", {
      timeoutMsg: "Launch dialog did not show the topic input",
    });
    await clickTestIdByDom(TID_WORKFLOW_LAUNCH_SUBMIT, {
      timeoutMsg: "Launch dialog has no Run submit button",
    });

    // 3) The inline error area appears, with the title of compile_failed; the actual parameter window remains (no navigation, no session).
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_ERROR, {
      timeout: 30000,
      timeoutMsg: "Compile failure was not shown in the launch dialog inline error area",
    });
    const errorText = (await readTestIdPrefixText(TID_WORKFLOW_LAUNCH_ERROR)) ?? "";
    expect(errorText).toContain("工作流脚本编译失败");
    // The actual parameter window is still there (the window will not be closed on failure).
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeoutMsg: "Launch dialog closed unexpectedly after the compile failure",
    });

    // 4) There is no new addition to the session list: the agent side ① ② does not create any rows before the stage fails, and the GUI side deletes Session immediately.
    //    Recover the newly created empty session (invariant 2).
    await browser.waitUntil(async () => (await countTaskItems()) === tasksBeforeReject, {
      timeout: 15000,
      timeoutMsg: "A new session was created despite the compile failure",
    });
  });

  it("Workflow with many actual parameters: the actual parameter window does not overflow the viewport, the actual parameter area scrolls by itself, and the error field is brought into view if the verification fails.", async function () {
    this.timeout(150000);

    await prepareHubCase();

    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_MANY_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the many-arguments workflow card",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_MANY_NAME), {
      timeoutMsg: "Many-arguments workflow card has no Run button",
    });
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeout: 15000,
      timeoutMsg: "Clicking Run did not open the launch dialog",
    });
    const tasksBefore = await countTaskItems();

    // 1) The entire window is within the viewport and can be obtained by clicking the submit button; the content of the actual parameter area is longer than its visual height and scrolls by itself.
    //    The required fields are in the middle of the list and are currently outside the viewable area. Wait until the window opening animation (zooming) ends before measuring again.
    await browser.waitUntil(
      async () => {
        const geometry = await readLaunchDialogGeometry(LAUNCH_MANY_REQUIRED);
        return (
          geometry !== null &&
          geometry.dialogTop >= 0 &&
          geometry.dialogBottom <= geometry.viewportHeight &&
          geometry.submitHit
        );
      },
      {
        timeout: 15000,
        timeoutMsg:
          "With many arguments the launch dialog overflows the viewport or the submit button is unreachable",
      },
    );
    const opened = await readLaunchDialogGeometry(LAUNCH_MANY_REQUIRED);
    expect(opened?.fieldsScrollHeight ?? 0).toBeGreaterThan(opened?.fieldsClientHeight ?? 0);
    expect(opened?.argVisible).toBe(false);
    // There is only one scroll bar in the actual parameter area: the window itself cannot be scrolled.
    expect(opened?.dialogScrolls).toBe(false);

    // 2) Leave the required fields blank and submit directly: the verification fails, that field is rolled into the visual area and gets focus; the button can still be clicked.
    await clickTestIdByDom(TID_WORKFLOW_LAUNCH_SUBMIT, {
      timeoutMsg: "Launch dialog has no Run submit button",
    });
    await browser.waitUntil(
      async () => {
        const geometry = await readLaunchDialogGeometry(LAUNCH_MANY_REQUIRED);
        return geometry !== null && geometry.argVisible && geometry.argFocused;
      },
      {
        timeout: 15000,
        timeoutMsg:
          "The invalid required field was not scrolled into view and focused after validation failed",
      },
    );
    const revealed = await readLaunchDialogGeometry(LAUNCH_MANY_REQUIRED);
    expect(revealed?.submitHit).toBe(true);
    expect(revealed?.dialogScrolls).toBe(false);
    expect(revealed?.dialogTop ?? -1).toBeGreaterThanOrEqual(0);

    // 3) No startup if verification fails: the actual parameter window remains and the session list is not added.
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeoutMsg: "Launch dialog closed unexpectedly after validation failed",
    });
    expect(await countTaskItems()).toBe(tasksBefore);
  });

  it("The model named by the script cannot be solved: compile_failed and 9011 of that name are displayed in the actual parameter window, and the session list is not added.", async function () {
    this.timeout(150000);

    await prepareHubCase();

    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_MODEL_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the unknown-model workflow card",
    });

    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_MODEL_NAME), {
      timeoutMsg: "Unknown-model workflow card has no Run button",
    });
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeout: 15000,
      timeoutMsg: "Clicking Run did not open the launch dialog",
    });
    const tasksBefore = await countTaskItems();
    await setInputValueByTestIdDom(testId(TID_WORKFLOW_LAUNCH_ARG, LAUNCH_OK_ARG), "x", {
      timeoutMsg: "Launch dialog did not show the topic input",
    });
    await clickTestIdByDom(TID_WORKFLOW_LAUNCH_SUBMIT, {
      timeoutMsg: "Launch dialog has no Run submit button",
    });

    // It has the same exit as scripting: the title is the copy of compile_failed, and the details are a diagnostic with a position.
    // When the host has a directory, the details will be clicked on the name; when there is no directory, it will say "This host cannot select a model" - both are modifications on the script side.
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_ERROR, {
      timeout: 30000,
      timeoutMsg:
        "The unresolvable model error was not shown in the launch dialog inline error area",
    });
    const errorText = (await readTestIdPrefixText(TID_WORKFLOW_LAUNCH_ERROR)) ?? "";
    expect(errorText).toContain("工作流脚本编译失败");
    expect(errorText).toMatch(/L\d+:C\d+/);
    expect(
      errorText.includes(LAUNCH_MODEL_UNKNOWN) || errorText.includes("cannot choose models"),
    ).toBe(true);
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeoutMsg: "The unresolvable model error closed the launch dialog unexpectedly",
    });
    await browser.waitUntil(async () => (await countTaskItems()) === tasksBefore, {
      timeout: 15000,
      timeoutMsg: "A new session was created despite the unresolvable model",
    });
  });

  // Composer logo direct access (docs/dynamic-workflow/presentation.md "Other places a run appears"):
  // When the only workflow running in the session is a workflow, click the logo without expanding the status capsule and directly open the details side tab of the run.
  it("The only running workflow: expand the Activity capsule and open the details side tab from the run line", async function () {
    this.timeout(180000);

    await prepareHubCase();

    // 1) Automation page → "Workflow" tab → Click "Run" for a project without actual parameters to run (no parameter window or confirmation window will pop up).
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_SLEEP_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the always-running constant workflow card",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_SLEEP_NAME), {
      timeoutMsg: "Constant workflow card has no Run button",
    });

    // 2) A run card grows out of the top of the new session, and run enters running (the sleep of world.run makes it stop here).
    const launchCardPrefix = testId(TID_CHAT_WORKFLOW_RUN_DIGEST, "");
    await browser.waitUntil(async () => Boolean(await readTestIdPrefixText(launchCardPrefix)), {
      timeout: 60000,
      timeoutMsg: "No run card appeared at the top of the new session",
    });

    // 2b) The sidebar run line (docs/dynamic-workflow/presentation.md "The sidebar run line"): The conversation line that initiated it is under the title
    //     Grow a running line; the sleep script has no phase() tag, so the track is a hidden site.
    await browser.waitUntil(
      async () =>
        browser.execute(
          (prefix) => {
            const rows = Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`),
            );
            return rows.some((row) => {
              const line = row.querySelector<HTMLElement>(
                '[data-workflow-run-line][data-run-status="running"]',
              );
              return (
                line !== null &&
                line.querySelector('[data-workflow-run-rail][data-implicit="true"]') !== null
              );
            });
          },
          testId(TID_TASK_ITEM, ""),
        ),
      {
        timeout: 60000,
        timeoutMsg:
          "The session row that launched the workflow did not grow a running row in the sidebar",
      },
    );

    // Activity unified counting portal replaces the old workflow name capsule.
    await $('[data-status-capsule="activity"]').waitForDisplayed({ timeout: 30000 });

    // 2d) The capsule does not cover the run card (docs/dynamic-workflow/presentation.md "The run card", reprinted inset at the top):
    //     The start wheel is the first round of the session and there are no bubbles, the configuration / stop / ⤢ of the card head has fallen under the capsule. clickTestIdByDom Go DOM
    //     click does not perform a hit test, so if you press elementFromPoint, the center point of the button, the hit must be the button itself.
    const coveredHeaderButtons = await browser.execute(() => {
      const header = document.querySelector<HTMLElement>('[data-testid="workflow-card-header"]');
      const buttons = Array.from(header?.querySelectorAll<HTMLElement>("button") ?? []);
      if (buttons.length === 0) return ["<no header buttons>"];
      return buttons
        .filter((button) => {
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return !button.contains(hit);
        })
        .map((button) => button.getAttribute("aria-label") ?? button.outerHTML.slice(0, 80));
    });
    expect(coveredHeaderButtons).toEqual([]);

    // 3) Activity count: Exactly one workflow, no terminal and independent sub-agent.
    await browser.waitUntil(
      async () => {
        const counts = await getV4ComposerBackgroundWorkCounts();
        return (
          counts?.workflowCount === 1 &&
          counts.bashCount === 0 &&
          counts.subagentCount === 0 &&
          counts.totalCount === 1
        );
      },
      { timeout: 60000, timeoutMsg: "Activity did not show the only running workflow" },
    );
    // Click Activity to open the floating layer, and then click the work pop-up to enter the details; no longer jump directly from the capsule.
    await openStatusCapsule("activity");
    await $('[data-workflow-run-details-trigger="true"]').click();
    await $('[data-side-pane-tab-id^="workflow-run:"]').waitForDisplayed({ timeout: 30000 });
    await openStatusCapsule("activity");
    const rowSelector = 'li[data-background-task-kind="workflow"]';
    await browser.waitUntil(
      async () =>
        browser.execute((selector) => {
          const row = document.querySelector<HTMLElement>(selector);
          return Boolean(
            row &&
            row.querySelector('[data-workflow-run-lamp="running"]') &&
            /\d/.test(row.querySelector(".tabular-nums")?.textContent ?? "") &&
            row.querySelector('[data-testid^="v4-background-work-cancel-"]'),
          );
        }, rowSelector),
      {
        timeout: 15000,
        timeoutMsg:
          "Opening Activity did not reveal the running indicator and per-item stop control",
      },
    );
    // Panel expansion will move the run line; rehover according to the current layout and confirm the true hover before checking Stop.
    await browser.waitUntil(
      async () => {
        await $(rowSelector).moveTo();
        return browser.execute((selector) => {
          const row = document.querySelector<HTMLElement>(selector);
          const stop = row?.querySelector<HTMLElement>(
            '[data-testid^="v4-background-work-cancel-"]',
          );
          return Boolean(row?.matches(":hover") && stop && getComputedStyle(stop).opacity === "1");
        }, rowSelector);
      },
      { timeout: 5000, timeoutMsg: "Stop did not appear while hovering the run row" },
    );
  });

  // Concurrency chips (docs/dynamic-workflow/concurrency.md "What the user sees"): The number of chips is a boundary, and the word is
  // "Maximum number of concurrencies"; it advances and retreats at the same time as Configure - when run is running, the small bounds are adjusted in place and the chip appears; after the run is completed, the chip leaves.
  // No more hanging a line that has nothing running underneath it as a real-time reading.
  it('Concurrency chip: After the run is adjusted in situ, the "maximum number of concurrency N" is displayed, and the chip leaves after the run is completed.', async function () {
    this.timeout(180000);

    await prepareHubCase();

    // 1) Run the constant workflow that stays running (world.run sleep 40s) and open its run side panel.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_SLEEP_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the always-running constant workflow card",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_SLEEP_NAME), {
      timeoutMsg: "Constant workflow card has no Run button",
    });
    await browser.waitUntil(async () => (await readLaunchCardStatus()) === "running", {
      timeout: 60000,
      timeoutMsg: "Run card did not enter running",
    });
    await clickTestIdByDom("workflow-card-open-details", {
      timeoutMsg: "Run card has no Open run details action",
    });
    await waitForTestIdByDom("workflow-run-configure", {
      timeout: 30000,
      timeoutMsg: "The running run side panel has no Configure control",
    });

    // 2) Running on default concurrency D (no own bounds): no chip.
    expect(await readTestIdText("workflow-run-concurrency")).toBeNull();

    // 3) Configure → Decrease the stepper by one → Application: Only change the bounds and run, and it will take effect locally (no new run).
    await clickRunSidePaneControl("workflow-run-configure");
    await waitForTestIdByDom("workflow-run-settings-popover", {
      timeoutMsg: "Clicking Configure did not open the settings popover",
    });
    // The stepper stops at the default concurrency D = max(4, min(16, number of cores − 2)), and there is always room for adjustment by reducing it by one.
    // The control has been changed to input; textContent is always empty, and Number("") will misread the default limit as 0.
    const boundInput = $('[data-testid="workflow-run-settings-bound-value"]');
    const defaultBound = Number(await boundInput.getValue());
    expect(defaultBound).toBeGreaterThan(1);
    // Not changed yet: There is no consequence sentence (any sentence you read before the change may be wrong).
    expect(await readTestIdText("workflow-run-settings-consequence")).toBe("");
    await clickTestIdByDom("workflow-run-settings-bound-decrease", {
      timeoutMsg: "Settings popover has no Reduce max concurrency control",
    });
    await expect(boundInput).toHaveValue(String(defaultBound - 1));
    // Only change the bounds and run: the consequence sentence is "effective on the spot", not "will stop the current run".
    expect(await readTestIdText("workflow-run-settings-consequence")).toMatch(
      /^(立即应用到当前运行，不会新起一次运行。|Applies to this run right away; no new run is started\.)$/,
    );
    await clickTestIdByDom("workflow-run-settings-apply", {
      timeoutMsg: "Settings popover has no Apply control",
    });

    // 4) When the chip appears, the words are the words of the boundary, and the numbers are the boundaries after being adjusted down.
    await browser.waitUntil(
      async () => {
        const text = await readTestIdText("workflow-run-concurrency");
        return (
          text !== null &&
          new RegExp(`^(最大并发数|Max concurrency) ${defaultBound - 1}\\b`).test(text)
        );
      },
      {
        timeout: 30000,
        timeoutMsg:
          "The run side panel did not show the Max concurrency N chip after lowering the limit in place",
      },
    );

    // 5) Run is finished (sleep is finished): Configure leaves together with the chip.
    await browser.waitUntil(async () => (await readLaunchCardStatus()) === "completed", {
      timeout: 90000,
      timeoutMsg: "Run card status did not reach completed",
    });
    await browser.waitUntil(
      async () =>
        (await readTestIdText("workflow-run-concurrency")) === null &&
        (await readTestIdText("workflow-run-configure")) === null,
      {
        timeout: 20000,
        timeoutMsg:
          "The concurrency chip or Configure remained on the side panel after the run completed",
      },
    );
  });

  it('Completed run: There are "Saved" and "Run Again" on the side panel, and the chip goes directly to the center; after deleting it, "Save" writes back the same script as it is.', async function () {
    this.timeout(240000);

    await prepareHubCase();

    // 1) The hub "runs" the project file without actual parameters: click to run, and the run card at the top of the new session will go to completed.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_SAVE_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the save-case workflow card",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_SAVE_NAME), {
      timeoutMsg: "Save-case workflow card has no Run button",
    });
    await browser.waitUntil(async () => (await readLaunchCardStatus()) === "completed", {
      timeout: 90000,
      timeoutMsg: "Run card status did not reach completed",
    });

    // 2) ⤢ Open the run side panel: the run started from the hub is naturally "saved" according to the name rule - the chip is in the status line, and the verb is "run again".
    await clickTestIdByDom("workflow-card-open-details", {
      timeoutMsg: "Run card has no Open run details action",
    });
    await waitForTestIdByDom("workflow-saved-chip", {
      timeout: 30000,
      timeoutMsg: "The run side panel status row did not show the Saved chip",
    });
    await waitForTestIdByDom("workflow-save-run-again", {
      timeout: 10000,
      timeoutMsg: "Run side panel has no Run again action",
    });

    // 3) The chip goes directly to the details page of the workflow in the hub.
    await clickRunSidePaneControl("workflow-saved-chip");
    await waitForTestIdByDom(TID_WORKFLOW_DETAIL, {
      timeout: 20000,
      timeoutMsg: "Clicking the chip did not open the workflow details page",
    });
    expect((await readTestIdText(TID_WORKFLOW_DETAIL)) ?? "").toContain(LAUNCH_SAVE_NAME);

    // 4) Delete it in the hub: Refreshing the hub will invalidate the card's read cache, and this run will no longer be "saved".
    await clickTestIdByWebDriver(TID_WORKFLOW_DETAIL_MENU, {
      timeoutMsg: "Details page has no More actions menu",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_ACTION_DELETE, LAUNCH_SAVE_NAME), {
      timeoutMsg: "Details page menu has no Delete workflow item",
    });
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
      timeoutMsg: "Delete confirmation dialog did not appear",
    });
    await browser.waitUntil(async () => !(await fileExists(LAUNCH_SAVE_FILE)), {
      timeout: 10000,
      timeoutMsg: "The file still exists on disk after deletion",
    });

    // 5) Go back to the conversation that started it and flip the verb on the side panel back to "Save".
    const sessionTaskTestId = await browser.execute(
      (prefix, name) =>
        Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`)).find(
          (item) => item.textContent?.includes(name),
        )?.dataset.testid ?? null,
      testId(TID_TASK_ITEM, ""),
      LAUNCH_SAVE_NAME,
    );
    expect(sessionTaskTestId).not.toBeNull();
    await clickTestIdByDom(sessionTaskTestId!, {
      timeoutMsg: "The session that launched it is not clickable in the sidebar",
    });
    await clickTestIdByDom("workflow-card-open-details", {
      timeout: 20000,
      timeoutMsg: "Run card has no Open run details action after returning to the session",
    });
    await waitForTestIdByDom("workflow-save-open", {
      timeout: 30000,
      timeoutMsg: "The run side panel did not fall back to Save after the workflow was deleted",
    });

    // 6) "Save" → Spring Layer → Save directly as it is: without going through the model round, what is written is the script actually executed by this run.
    await clickRunSidePaneControl("workflow-save-open");
    await waitForTestIdByDom("workflow-save-popover", {
      timeoutMsg: "Clicking Save did not open the popover",
    });
    await setInputValueByTestIdDom("workflow-save-name", LAUNCH_SAVE_NAME, {
      timeoutMsg: "Save popover has no name input",
    });
    await clickTestIdByDom("workflow-save-submit", {
      timeoutMsg: "Save popover has no Save directly action",
    });
    await browser.waitUntil(async () => fileExists(LAUNCH_SAVE_FILE), {
      timeout: 20000,
      timeoutMsg: "The workflow file did not appear on disk after saving directly",
    });
    const written = await readFile(LAUNCH_SAVE_FILE, "utf-8");
    expect(written.startsWith("/* pixcode-workflow")).toBe(true);
    expect(written.endsWith(`*/\n${LAUNCH_SAVE_SCRIPT}`)).toBe(true);

    // 7) The card is turned over immediately: the chip comes back and the verb is "run again".
    await waitForTestIdByDom("workflow-saved-chip", {
      timeout: 20000,
      timeoutMsg: "The run side panel did not show the Saved chip after saving directly",
    });
    await waitForTestIdByDom("workflow-save-run-again", {
      timeout: 10000,
      timeoutMsg: "The run side panel did not switch to Run again after saving directly",
    });
  });

  it('Product tab "Open as file": Make this version of markdown a local copy and hand it to the system default App', async function () {
    this.timeout(240000);

    await prepareHubCase();

    // 1) The center "runs" the project file without actual parameters: click to run, and run is completed after publishing a markdown product.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Automations entry did not appear in the sidebar",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "Automations page header has no Workflows tab",
    });
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, LAUNCH_ARTIFACT_NAME), {
      timeout: 20000,
      timeoutMsg: "Workflow list did not show the artifact-case workflow card",
    });
    await clickTestIdByDom(testId(TID_WORKFLOW_CARD_RUN, LAUNCH_ARTIFACT_NAME), {
      timeoutMsg: "Artifact-case workflow card has no Run button",
    });
    await browser.waitUntil(async () => (await readLaunchCardStatus()) === "completed", {
      timeout: 90000,
      timeoutMsg: "Run card status did not reach completed",
    });

    // 2) ⤢ Open the run side panel → the only product is the main product row → product tab, and the text is markdown.
    await clickTestIdByDom("workflow-card-open-details", {
      timeoutMsg: "Run card has no Open run details action",
    });
    await clickTestIdByDom(TID_WORKFLOW_ARTIFACT_CARD, {
      timeout: 30000,
      timeoutMsg: "Run side panel did not show the artifact row",
    });
    await waitForTestIdByDom(TID_WORKFLOW_ARTIFACT_PANE, {
      timeout: 20000,
      timeoutMsg: "Clicking the artifact row did not open the artifact tab",
    });
    await browser.waitUntil(
      async () =>
        browser.execute(() => Boolean(document.querySelector('[data-artifact-body="markdown"]'))),
      { timeout: 20000, timeoutMsg: "Artifact tab did not render the markdown body" },
    );

    // 3) Click "Open as file": copy main, and then pass it to the system default App via shell.openPath (caught here by mock).
    const openPath = await browser.electron.mock("shell", "openPath");
    await openPath.mockResolvedValue("");
    try {
      const readOpenedPaths = async (): Promise<string[]> => {
        await openPath.update();
        return openPath.mock.calls.map(([path]) => String(path));
      };
      await clickTestIdByDom("workflow-artifact-open-as-file", {
        timeoutMsg: "Artifact tab header has no Open as file action",
      });
      await browser.waitUntil(async () => (await readOpenedPaths()).length === 1, {
        timeout: 15000,
        timeoutMsg: "Open as file did not open the file through shell.openPath",
      });
      const [openedPath] = await readOpenedPaths();
      expect(openedPath).toContain(join("tmp", "workflow-artifacts"));
      expect(openedPath!.endsWith(join("v1", `${LAUNCH_ARTIFACT_ID}.md`))).toBe(true);
      expect(await readFile(openedPath!, "utf-8")).toBe(LAUNCH_ARTIFACT_MARKDOWN);

      // 4) Click again: the same version opens the same copy.
      await clickTestIdByDom("workflow-artifact-open-as-file", {
        timeoutMsg: "Artifact tab header has no Open as file action",
      });
      await browser.waitUntil(async () => (await readOpenedPaths()).length === 2, {
        timeout: 15000,
        timeoutMsg: "The second Open as file action did not open the file",
      });
      expect((await readOpenedPaths())[1]).toBe(openedPath);
    } finally {
      await browser.electron.restoreAllMocks();
    }
  });
});
