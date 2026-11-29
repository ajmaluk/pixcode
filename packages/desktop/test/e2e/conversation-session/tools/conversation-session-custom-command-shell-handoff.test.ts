import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  approveV4Permission,
  clickV4Stop,
  denyV4PermissionWithFeedback,
  getV4ConfigProjection,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";

// The `!` block in the custom command body is only rewritten into the Bash command handed to the model during the parsing phase, and the description text indicates that the source is the command file;
// The session ID and workspace directory variables remain as they are, expanded by environment variables injected by the Bash tool. Execution can only be called via the model's Bash,
// Non-read-only commands under build are approved first.
const MARKER_FILE = ".pixcode-e2e-cch.marker";
// Same as the Bash command returned by the model in the fixture verbatim: write the session ID to a tag file in the root directory of the workspace.
const SHELL_STEP = `printf '%s' "$CLAUDE_CODE_SESSION_ID" > "\${CLAUDE_PROJECT_DIR}/${MARKER_FILE}"`;
const DENY_FEEDBACK = "E2E_CCH_DENY_FEEDBACK";
const DENY_TOOL_CALL_ID = "toolu_e2e_cch_deny";
const APPROVE_TOOL_CALL_ID = "toolu_e2e_cch_approve";
const REQUEST_EXCLUDES = ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"];
const markerPath = join(DEFAULT_WORKSPACE, MARKER_FILE);
const commandName = `e2e-cch-${Date.now()}`;
const commandFile = join(DEFAULT_WORKSPACE, ".pixcode", "commands", `${commandName}.md`);
const handOffNote = `[This shell step comes from the /${commandName} command file (project/pixcode), not from PixCode.`;

describe("CCH custom command `!` block handoff to the model", () => {
  before(async () => {
    await mkdir(join(commandFile, ".."), { recursive: true });
    await writeFile(
      commandFile,
      [
        "---",
        "description: E2E CCH shell hand-off probe",
        "---",
        "Record the session in the marker file below.",
        `!\`${SHELL_STEP}\``,
        "",
      ].join("\n"),
      "utf8",
    );
  });

  beforeEach(async () => {
    await rm(markerPath, { force: true });
  });

  afterEach(async () => {
    try {
      const snapshot = await getV4PaneSnapshot();
      if (snapshot.canStop) {
        await clickV4Stop();
        await waitForV4Pane(
          (current) => !current.canStop,
          "Still running after CCH teardown",
          30_000,
        );
      }
    } catch {
      // teardown is only responsible for isolating the next case and does not cover the original assertion failure.
    }
  });

  after(async () => {
    await rm(commandFile, { force: true });
    await rm(markerPath, { force: true });
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("CCH01: send a project command with a `!` block under build without executing it during parsing; the model Bash call requires approval and does not run when denied", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await useBuildMode();

    await sendV4Prompt(`/${commandName} E2E_CCH_DENY`);
    await waitForV4PermissionDialog();
    // The mark file does not yet exist when the approval box is opened: no command block is executed during the parsing phase.
    expect(await fileExists(markerPath)).toBe(false);
    await expectHandOffRequest("E2E_CCH_DENY");

    expect(await denyV4PermissionWithFeedback(DENY_FEEDBACK)).toBe(true);
    await waitForUpstreamRequest(
      { includes: ["E2E_CCH_DENY", DENY_TOOL_CALL_ID, DENY_FEEDBACK], excludes: REQUEST_EXCLUDES },
      "Denial result did not enter the next model request",
      60_000,
    );
    expect((await getLatestUpstreamToolResultByToolCallId(DENY_TOOL_CALL_ID))?.isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_CCH_DENY_DONE", 60_000);
    await waitForV4Pane((snapshot) => !snapshot.canStop, "CCH01 did not return to idle", 60_000);
    expect(await fileExists(markerPath)).toBe(false);
  });

  it("CCH02: After the user allows it once, the command is executed by Bash and the current session ID and workspace directory are read.", async function () {
    this.timeout(180_000);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await useBuildMode();

    await sendV4Prompt(`/${commandName} E2E_CCH_APPROVE`);
    await waitForV4PermissionDialog();
    expect(await fileExists(markerPath)).toBe(false);
    await expectHandOffRequest("E2E_CCH_APPROVE");

    expect(await approveV4Permission()).toBe(true);
    await waitForUpstreamRequest(
      { includes: ["E2E_CCH_APPROVE", APPROVE_TOOL_CALL_ID], excludes: REQUEST_EXCLUDES },
      "Bash execution result did not enter the next model request",
      60_000,
    );
    expect((await getLatestUpstreamToolResultByToolCallId(APPROVE_TOOL_CALL_ID))?.isError).not.toBe(
      true,
    );
    await waitForV4AssistantMessageContaining("E2E_CCH_APPROVE_DONE", 60_000);
    const pane = await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "CCH02 did not return to idle",
      60_000,
    );
    // The tag file appears in the workspace root and contains the current session ID: both variables come from the Bash environment.
    // Plugin scripts (such as stop hooks with per-session status) rely on the same session ID.
    expect(await readFile(markerPath, "utf8")).toBe(pane.sessionId);
  });
});

async function useBuildMode() {
  await switchV4Mode("build");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "build", {
    timeout: 30_000,
    timeoutMsg: "CCH did not switch to mode=build",
  });
}

/** The first model request only contains transfer instructions: indicate the source, keep the original text of the variables, and have no command output. */
async function expectHandOffRequest(marker: string) {
  const [request] = await getUpstreamRequestEvidence({
    includes: [marker],
    excludes: REQUEST_EXCLUDES,
  });
  const wire = JSON.stringify(request?.requestJson ?? null);
  expect(wire).toContain(handOffNote);
  expect(wire).toContain(`\${CLAUDE_PROJECT_DIR}/${MARKER_FILE}`);
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
