// Managed worktree tasks (docs/git/worktree.md §12 WT-01 / WT-05 / WT-08 / WT-09 / WT-29 / WT-30 / WT-34 / WT-35)
// manual-review E2E.
// worktree is just session cwd: workspace is always project home directory, worktree is created by Host after sending.
// Only the main path of the local desktop is covered; the Radix menu requires a pointerdown gesture to open, and is unified through openRadixMenu.
import { execFile } from "node:child_process";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import {
  TID_TASK_ROW_WORKTREE_ICON,
  TID_V4_FORK,
  TID_V4_FORK_HERE,
  TID_V4_FORK_TO_WORKTREE,
  TID_WORKSPACE_PATH,
  TID_WORKTREE_CREATED_MARKER,
  TID_WORKTREE_CREATION_CARD,
  TID_WORKTREE_TOGGLE,
} from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { E2E_REPLY_TOKEN } from "#e2e/helpers/conversation-session";
import { openProjectMenuAction, startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const execGit = promisify(execFile);
const TEST_TIMEOUT_MS = 180_000;
// E2E's PIXCODE_DATA_BASE_DIR is the parent directory of DEFAULT_WORKSPACE; the managed root directory is derived from the same rules as Host.
const MANAGED_ROOT = join(dirname(DEFAULT_WORKSPACE), ".pixcode", "worktrees");
const BASELINE_FILE = join(".pixcode-e2e", "managed-worktree", "baseline.md");
const WORKTREE_MENU_ACTION = "worktrees";

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execGit("git", args, { cwd });
  return stdout.trim();
}

async function prepareSourceRepository(): Promise<string> {
  await mkdir(dirname(join(DEFAULT_WORKSPACE, BASELINE_FILE)), { recursive: true });
  await execGit("git", ["init", "-q", "-b", "main"], { cwd: DEFAULT_WORKSPACE });
  await git(DEFAULT_WORKSPACE, "config", "user.email", "pixcode-e2e@example.invalid");
  await git(DEFAULT_WORKSPACE, "config", "user.name", "PixCode E2E");
  await writeFile(join(DEFAULT_WORKSPACE, BASELINE_FILE), "baseline\n", "utf8");
  await git(DEFAULT_WORKSPACE, "add", BASELINE_FILE);
  await git(DEFAULT_WORKSPACE, "commit", "-qm", "test: managed worktree baseline");
  return await git(DEFAULT_WORKSPACE, "rev-parse", "--abbrev-ref", "HEAD");
}

function isUnderManagedRoot(path: string | null | undefined): path is string {
  if (!path) return false;
  const rel = relative(MANAGED_ROOT, path);
  return rel !== "" && !rel.startsWith(`..${sep}`) && rel !== "..";
}

/** Radix DropdownMenu only responds to pointerdown gestures; element.click() will not open the portal menu. */
async function openRadixMenu(selector: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((target) => {
        const element = document.querySelector<HTMLElement>(target);
        if (!element || element.getAttribute("aria-disabled") === "true") return false;
        const init = { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" } as const;
        element.dispatchEvent(new PointerEvent("pointerdown", init));
        element.dispatchEvent(new PointerEvent("pointerup", init));
        return true;
      }, selector),
    { timeout: 15_000, interval: 200, timeoutMsg },
  );
}

async function clickMenuItem(selector: string, timeoutMsg: string): Promise<void> {
  const item = $(selector);
  await item.waitForDisplayed({ timeout: 15_000, timeoutMsg });
  await browser.waitUntil(async () => (await item.getAttribute("data-disabled")) === null, {
    timeout: 15_000,
    timeoutMsg: `${timeoutMsg} (the menu item stayed disabled)`,
  });
  await item.click();
}

/** The existing worktree root directory under the managed root directory (<managed root>/<bucket>/<warehouse name>). */
async function listManagedWorktrees(): Promise<string[]> {
  const buckets = await readdir(MANAGED_ROOT, { withFileTypes: true }).catch(() => []);
  return buckets
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(MANAGED_ROOT, entry.name, basename(DEFAULT_WORKSPACE)));
}

/**
 * Wait for the new managed worktree checkout to complete: the bucket directory will appear when allocated, the worktree directory and `.git` files will have to wait.
 * Only after `git worktree add` is completed, git will be executed before the checkout is completed.
 */
async function waitForNewWorktree(known: readonly string[]): Promise<string> {
  let created: string | undefined;
  await browser.waitUntil(
    async () => {
      for (const path of await listManagedWorktrees()) {
        if (known.includes(path)) continue;
        const dotGit = await stat(join(path, ".git")).catch(() => null);
        if (dotGit?.isFile()) {
          created = path;
          return true;
        }
      }
      return false;
    },
    {
      timeout: 60_000,
      interval: 250,
      timeoutMsg: "No new worktree appeared under the managed root",
    },
  );
  return created!;
}

/** The name of the head project capsule is `<Warehouse name> · <bucket>`(§3.7), the workspace path is still the project home directory. */
async function waitForHeaderWorktree(worktreeRoot: string): Promise<void> {
  const bucket = basename(dirname(worktreeRoot));
  let last = "";
  await browser
    .waitUntil(
      async () => {
        const badge = $(`[data-testid="${TID_WORKSPACE_PATH}"]`);
        if (!(await badge.isExisting())) return false;
        const path = await badge.getAttribute("data-workspace-abs-path");
        const label = (await badge.getAttribute("aria-label")) ?? "";
        last = `path=${path} label=${label}`;
        return path === DEFAULT_WORKSPACE && label.includes(`· ${bucket}`);
      },
      { timeout: 30_000, interval: 250 },
    )
    .catch(() => {
      throw new Error(`Header did not show worktree ${bucket} (last seen: ${last})`);
    });
}

/** The testid suffix of the forked button of the current last assistant row. */
async function lastForkRowSuffix(): Promise<string> {
  const forkTrigger = await browser.execute((prefix) => {
    const triggers = document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`);
    return triggers.length > 0 ? triggers[triggers.length - 1]!.getAttribute("data-testid") : null;
  }, TID_V4_FORK);
  if (!forkTrigger) throw new Error("No forkable assistant row found");
  await openRadixMenu(`[data-testid="${forkTrigger}"]`, "The fork destination menu did not open");
  return forkTrigger.slice(`${TID_V4_FORK}-`.length);
}

/** The geometric position of the composer head and input box is used to check that checking the check box does not cause layout displacement (WT-34). */
async function readComposerGeometry(): Promise<string> {
  return await browser.execute((toggleId) => {
    const label = document.querySelector(`[data-testid="${toggleId}"]`)?.closest("label");
    const header = label?.parentElement;
    const input = document.querySelector('[data-testid="v4-composer-input"]');
    const rect = (el: Element | null | undefined) => {
      if (!el) return "missing";
      const r = el.getBoundingClientRect();
      return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)}`;
    };
    return `toggle=${rect(label)} header=${rect(header)} input=${rect(input)}`;
  }, TID_WORKTREE_TOGGLE);
}

/**
 * Record the main area frame by frame: whether the creation card exists, the number of sessions and timeline rows bound to the main pane (WT-35).
 * Return the stop function, and the frame in the result that "the real session is bound, the timeline is empty, and no card is created" is a blank frame.
 */
async function startBlankFrameSampler(): Promise<() => Promise<string[]>> {
  await browser.execute((cardId) => {
    const w = window as unknown as { __wtFrames: string[]; __wtStop: boolean };
    w.__wtFrames = [];
    w.__wtStop = false;
    const tick = () => {
      if (w.__wtStop) return;
      const pane = document.querySelector('[data-testid="v4-session-pane-workspace-main"]');
      const session = pane?.getAttribute("data-session-id") ?? null;
      const rows = pane?.querySelectorAll('[data-testid="v4-timeline"] [data-row-id]').length ?? 0;
      const card = Boolean(document.querySelector(`[data-testid="${cardId}"]`));
      if (!card && session && session !== "draft" && rows === 0)
        w.__wtFrames.push(`session=${session} rows=0 card=false`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, TID_WORKTREE_CREATION_CARD);
  return async () =>
    await browser.execute(() => {
      const w = window as unknown as { __wtFrames: string[]; __wtStop: boolean };
      w.__wtStop = true;
      return w.__wtFrames;
    });
}

async function sendAndWaitCompleted(marker: string): Promise<void> {
  // No need to use read-only tool prompt: its read target is in the source warehouse, and the playback continuation fixture is only registered in each conversation use case;
  // The reply token appears in the prompt itself and must wait for the assistant message rather than the timeline text, otherwise it will pass early.
  await sendV4Prompt(`${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
  await waitForV4TimelineContaining(marker);
  await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN, 90_000);
  await waitForV4Pane(
    (snapshot) =>
      !snapshot.canStop && Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
    `The v4 session for ${marker} did not finish`,
    90_000,
  );
}

describe("Managed worktree tasks manual-review E2E", () => {
  let sourceBranch = "";
  let firstWorktree = "";
  let forkWorktree = "";

  before(async () => {
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    sourceBranch = await prepareSourceRepository();
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await rm(MANAGED_ROOT, { recursive: true, force: true });
    await clearAppData();
  });

  it("WT-01: Check the worktree and then send it. The worktree is created after sending it. The task runs in the detached worktree.", async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const toggle = $(`[data-testid="${TID_WORKTREE_TOGGLE}"]`);
    await toggle.waitForDisplayed({
      timeout: 30_000,
      timeoutMsg: "The worktree checkbox did not appear",
    });
    await browser.waitUntil(async () => (await toggle.getAttribute("disabled")) === null, {
      timeout: 30_000,
      timeoutMsg: "The worktree checkbox stayed disabled (the CLI did not declare worktreeCwd)",
    });
    const geometryBefore = await readComposerGeometry();
    await toggle.click();
    await browser.waitUntil(async () => (await toggle.getAttribute("data-state")) === "checked", {
      timeout: 10_000,
      timeoutMsg: "The worktree checkbox is not checked",
    });
    // WT-34: The composer head height and control position remain unchanged after branch capsule switching.
    expect(await readComposerGeometry()).toBe(geometryBefore);
    // The selection phase creates nothing (§3.2).
    expect(await listManagedWorktrees()).toEqual([]);

    const stopSampler = await startBlankFrameSampler();
    await sendAndWaitCompleted(`E2E_MANAGED_WORKTREE_CREATE_${Date.now()}`);
    // WT-35: Creation view persists until the first turn of the timeline with no blank frames in between.
    expect(await stopSampler()).toEqual([]);
    firstWorktree = await waitForNewWorktree([]);

    expect(await git(firstWorktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    expect(await git(DEFAULT_WORKSPACE, "rev-parse", "--abbrev-ref", "HEAD")).toBe(sourceBranch);
    await $(`[data-testid="${TID_WORKTREE_CREATED_MARKER}"]`).waitForExist({
      timeout: 30_000,
      timeoutMsg: "Session history does not show the worktree-created marker",
    });
    await $(`[data-testid="${TID_TASK_ROW_WORKTREE_ICON}"]`).waitForExist({
      timeout: 30_000,
      timeoutMsg: "The sidebar task row did not show the worktree icon",
    });
    await waitForHeaderWorktree(firstWorktree);
  });

  it("WT-05 / WT-29: Forking in a new worktree, the subtask cwd is another worktree with the uncommitted changes of the parent task", async function () {
    this.timeout(TEST_TIMEOUT_MS);
    if (!isUnderManagedRoot(firstWorktree))
      throw new Error("WT-01 did not produce a managed worktree path");
    // Three types of changes are prepared in the parent task cwd: staged, unstaged, and untracked.
    await writeFile(join(firstWorktree, "e2e-staged.txt"), "staged\n", "utf8");
    await git(firstWorktree, "add", "e2e-staged.txt");
    await writeFile(join(firstWorktree, BASELINE_FILE), "baseline\nunstaged\n", "utf8");
    await writeFile(join(firstWorktree, "e2e-untracked.txt"), "untracked\n", "utf8");
    const parentStatus = await git(firstWorktree, "status", "--porcelain");
    const rowSuffix = await lastForkRowSuffix();
    await clickMenuItem(
      `[data-testid="${TID_V4_FORK_TO_WORKTREE}-${rowSuffix}"]`,
      "The fork menu has no option to fork in a new worktree",
    );

    forkWorktree = await waitForNewWorktree([firstWorktree]);
    expect(await git(forkWorktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN, 60_000);
    await $(`[data-testid="${TID_WORKTREE_CREATED_MARKER}"]`).waitForExist({
      timeout: 30_000,
      timeoutMsg: "Child task history does not show the worktree-created marker",
    });
    await waitForHeaderWorktree(forkWorktree);
    // WT-29: The creation of the subtask opening description (including changes introduced) has been completed. The staging area division remains unchanged and untracked files are copied;
    // The git status of the parent directory remains unchanged.
    expect(await git(forkWorktree, "diff", "--cached", "--name-only")).toBe("e2e-staged.txt");
    expect(await git(forkWorktree, "diff", "--name-only")).toBe(BASELINE_FILE.split(sep).join("/"));
    expect(await git(forkWorktree, "ls-files", "--others", "--exclude-standard")).toBe(
      "e2e-untracked.txt",
    );
    expect(await git(firstWorktree, "status", "--porcelain")).toBe(parentStatus);
    // Restore parent worktree, WT-08 To delete a clean worktree.
    await git(firstWorktree, "reset", "--hard", "-q");
    await git(firstWorktree, "clean", "-fdq");
  });

  it('WT-30: forking "in the current worktree" from a worktree task shares the same worktree with the child task', async function () {
    this.timeout(TEST_TIMEOUT_MS);
    if (!isUnderManagedRoot(forkWorktree))
      throw new Error("WT-05 did not produce a managed worktree path");
    const iconsBefore = await $$(`[data-testid="${TID_TASK_ROW_WORKTREE_ICON}"]`).length;
    const parentSession = await $(`[data-testid="v4-session-pane-workspace-main"]`).getAttribute(
      "data-session-id",
    );
    const rowSuffix = await lastForkRowSuffix();
    const here = $(`[data-testid="${TID_V4_FORK_HERE}-${rowSuffix}"]`);
    await here.waitForDisplayed({ timeout: 15_000, timeoutMsg: "The fork menu has no first item" });
    expect((await here.getText()).toLowerCase()).toContain("worktree");
    const known = await listManagedWorktrees();
    await here.click();
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="v4-session-pane-workspace-main"]`).getAttribute(
          "data-session-id",
        )) !== parentSession,
      { timeout: 30_000, timeoutMsg: "The forked child task did not open" },
    );
    await waitForHeaderWorktree(forkWorktree);
    await browser.waitUntil(
      async () => (await $$(`[data-testid="${TID_TASK_ROW_WORKTREE_ICON}"]`).length) > iconsBefore,
      { timeout: 30_000, timeoutMsg: "The child task row did not show the worktree icon" },
    );
    // Share the worktree of the parent task and do not create a new one.
    expect(await listManagedWorktrees()).toEqual(known);
  });

  it("WT-08/WT-09: The worktree that has been changed in the management pop-up window cannot be deleted, and the directory disappears after the clean worktree is deleted.", async function () {
    this.timeout(TEST_TIMEOUT_MS);
    // Rely on the path produced by WT-01/WT-05; if missing, it will fail directly to avoid writing dirty files to the process cwd.
    if (!isUnderManagedRoot(firstWorktree) || !isUnderManagedRoot(forkWorktree))
      throw new Error("The precondition case did not produce a managed worktree path");
    const dirtyFile = join(forkWorktree, "e2e-dirty.txt");
    await writeFile(dirtyFile, "dirty\n", "utf8");
    await openProjectMenuAction(DEFAULT_WORKSPACE, WORKTREE_MENU_ACTION);
    await $(`[data-testid="managed-worktrees-dialog"]`).waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "The Worktrees management dialog did not open",
    });
    const rowSelector = (path: string) =>
      `[data-testid="managed-worktree-row"][data-path=${JSON.stringify(path)}]`;
    await $(rowSelector(firstWorktree)).waitForDisplayed({ timeout: 30_000 });
    await $(rowSelector(forkWorktree)).waitForDisplayed({ timeout: 30_000 });

    const dirtyDelete = $(`${rowSelector(forkWorktree)} [data-testid="managed-worktree-delete"]`);
    expect(await dirtyDelete.getAttribute("aria-disabled")).toBe("true");

    await $(`${rowSelector(firstWorktree)} [data-testid="managed-worktree-delete"]`).click();
    const confirm = $(`[data-testid="managed-worktree-delete-confirm-action"]`);
    await confirm.waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "The delete confirmation did not appear",
    });
    await confirm.click();
    await $(rowSelector(firstWorktree)).waitForExist({
      reverse: true,
      timeout: 60_000,
      timeoutMsg: "The worktree row is still listed after deletion",
    });
    const removed = await stat(firstWorktree).then(
      () => false,
      () => true,
    );
    expect(removed).toBe(true);
    await rm(dirtyFile, { force: true });
  });
});
