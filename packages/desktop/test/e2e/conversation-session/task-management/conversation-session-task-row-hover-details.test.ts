// TSL43: Session row hover card displays workspace, path, recent activities and branches; covers rows by project and rows by group.
import { execFileSync } from "node:child_process";
import { TID_TASK_ITEM, TID_WORKSPACE_TITLE } from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const SEED_MARKER = "E2E_TSL43_HOVER_SEED";

/** The branches of the hover card only appear in Git repositories; add a real repository and commits to the default workspace. */
function ensureGitWorkspace(): string {
  try {
    execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: DEFAULT_WORKSPACE,
      stdio: "ignore",
    });
  } catch {
    execFileSync("git", ["init", "-b", "main"], { cwd: DEFAULT_WORKSPACE, stdio: "ignore" });
  }
  try {
    execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      cwd: DEFAULT_WORKSPACE,
      stdio: "ignore",
    });
  } catch {
    execFileSync(
      "git",
      [
        "-c",
        "user.name=PixCode E2E",
        "-c",
        "user.email=e2e@example.com",
        "commit",
        "--allow-empty",
        "-m",
        "e2e hover card init",
      ],
      { cwd: DEFAULT_WORKSPACE, stdio: "ignore" },
    );
  }
  return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: DEFAULT_WORKSPACE,
    encoding: "utf8",
  }).trim();
}

async function switchSidebarView(view: "projects" | "grouped") {
  await $('[data-testid="sidebar-view-menu"]').click();
  const item = $(`[data-testid="sidebar-view-${view}"]`);
  await item.waitForDisplayed({ timeout: 15_000 });
  await item.click();
  await item.waitForExist({ reverse: true, timeout: 15_000 });
}

async function hoverTaskRow(sessionId: string, view: "projects" | "grouped") {
  const rowSelector = `[data-testid="${TID_TASK_ITEM}-${sessionId}"]`;
  const row =
    view === "grouped" ? $(`[data-testid="task-grouped-view"] ${rowSelector}`) : $(rowSelector);
  await row.waitForDisplayed({ timeout: 15_000 });
  await row.moveTo();
  const card = $('[data-testid="task-row-details"]');
  await card.waitForDisplayed({ timeout: 10_000 });
  return card;
}

async function assertCardIdentity(card: Awaited<ReturnType<typeof hoverTaskRow>>, branch: string) {
  // Both labels and paths come from the default workspace; paths are abbreviated by the host home, but directory names are retained.
  expect(await card.getText()).toContain("PixCodeProject");
  const path = card.$("[data-workspace-context-path]");
  await path.waitForDisplayed({ timeout: 10_000 });
  expect(await path.getText()).toContain("PixCodeProject");
  const activity = card.$("[data-workspace-last-activity]");
  await activity.waitForDisplayed({ timeout: 10_000 });
  // The Chinese alternative below matches the zh-CN locale resource.
  expect(await activity.getText()).toMatch(/Last active|最近活动/);
  const branchLine = card.$("[data-task-row-branch]");
  await branchLine.waitForDisplayed({ timeout: 10_000 });
  expect(await branchLine.getText()).toContain(branch);
}

describe("TSL43: Session row hover workspace card", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The same card will be displayed when hovering by item rows and grouped rows, and will be closed after moving out.", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E();
    const branch = ensureGitWorkspace();
    await sendV4Prompt(`${SEED_MARKER} establish a hover-card session`);
    await waitForV4TimelineContaining("TSL43_HOVER_SEED_OK", 45_000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== "draft" && snapshot.sessionId !== null,
      "Session was not established",
      45_000,
    );
    const sessionId = (await getV4PaneSnapshot()).sessionId as string;

    // View by project: Hover the task row to display the complete card, and close it after moving it out.
    const projectCard = await hoverTaskRow(sessionId, "projects");
    await assertCardIdentity(projectCard, branch);
    await $(`[data-testid="${TID_WORKSPACE_TITLE}"]`).moveTo();
    await projectCard.waitForExist({ reverse: true, timeout: 10_000 });

    // View by group: The same card replaces the original single-line prompt, and the fields remain consistent.
    await switchSidebarView("grouped");
    await $('[data-testid="task-grouped-view"]').waitForDisplayed({ timeout: 15_000 });
    const groupedCard = await hoverTaskRow(sessionId, "grouped");
    await assertCardIdentity(groupedCard, branch);
  });
});
