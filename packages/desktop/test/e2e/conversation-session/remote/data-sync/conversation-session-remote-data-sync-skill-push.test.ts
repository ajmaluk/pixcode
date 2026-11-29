import { randomBytes } from "node:crypto";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  readRemoteContainerFile,
  readRemoteDockerContainer,
  remoteContainerPathExists,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-04: Settings → Data Sync → Devices → Push Skills (docs/remote/data-sync.md).
// The remote end is the local machine Docker runner(or server queue) provides the real Linux Container; used for remote assertions docker exec read container ~/.pixcode.
const CASE_MARKER = "E2E_DSYNC_04_SKILL_PUSH";
const NEW_SKILL = "e2e-dsync-new";
const DIFF_SKILL = "e2e-dsync-diff";
const REMOTE_SKILLS = "/home/dev/.pixcode/skills";
const BATCH_OK_SKILL = "e2e-dsync-batch-a";
const BATCH_FAIL_SKILL = "e2e-dsync-batch-b";
// Each batch of skills does not exceed 20MB: small skills + skills close to 20MB exceed the upper limit and are divided into two batches. The second batch contains unreadable files when exported locally
// It fails, there is no need to transfer the large archive.
const BATCH_FAIL_PAYLOAD_BYTES = 20 * 1024 * 1024 - 1024;
const LOCAL_MARKER = `${CASE_MARKER}_LOCAL`;
const REMOTE_MARKER = `${CASE_MARKER}_REMOTE`;
// DSYNC-04-03: Nested skills. The sub-skill names are listed alphabetically in front of the parent skill, and the sub-skills are imported first in the default order of the pop-up window.
const NESTED_DIR = "e2e-dsync-nest";
const NESTED_PARENT = "e2e-dsync-nest-parent";
const NESTED_CHILD = "e2e-dsync-nest-child";
const NESTED_MARKER = `${CASE_MARKER}_NESTED`;
// DSYNC-04-05: Open from the data synchronization page, minimize it and push it on the skill settings page; the settings page list is refreshed with the push results.
const REFRESH_SKILL = "e2e-dsync-refresh";
const REMOTE_ONLY_SKILL = "e2e-dsync-remote-only";

function skillMarkdown(name: string, body: string): string {
  return `---\nname: ${name}\ndescription: ${name} for data sync e2e\n---\n${body}\n`;
}

async function writeLocalSkill(name: string, body: string): Promise<void> {
  const dir = join(getE2EAppDataPaths().homeDir, ".pixcode", "skills", name);
  await mkdir(join(dir, "references"), { recursive: true });
  await writeFile(join(dir, "SKILL.md"), skillMarkdown(name, body));
  await writeFile(join(dir, "references", "note.md"), `${body} reference\n`);
}

/** Write skills in a relative directory under the local skill root (the directory name can be different from name, such as nested skills). */
async function writeLocalSkillAt(directoryName: string, name: string, body: string) {
  const dir = join(getE2EAppDataPaths().homeDir, ".pixcode", "skills", ...directoryName.split("/"));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "SKILL.md"), skillMarkdown(name, body));
}

/** Open the data synchronization pop-up window for online devices from anywhere on the settings page and switch to the skill category. */
async function openDeviceSkills(): Promise<void> {
  if (!(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting())) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  }
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
  });
  await waitForTestIdByDom("remote-sync-device-list", {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
  });
  await clickTestIdByDom("remote-sync-device-action");
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
  await clickTestIdByDom("remote-sync-tab-skills");
}

async function readRowState(key: string) {
  return await browser.execute((rowTestId) => {
    const row = document.querySelector<HTMLButtonElement>(`[data-testid="${rowTestId}"]`);
    return row
      ? {
          status: row.dataset.syncStatus ?? null,
          checked: row.getAttribute("aria-checked"),
          disabled: row.disabled,
          text: row.textContent ?? "",
        }
      : null;
  }, `remote-sync-row-${key}`);
}

async function waitForRowStatus(key: string, status: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readRowState(key))?.status === status, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
  return (await readRowState(key))!;
}

async function readButtonText(buttonTestId: string): Promise<string> {
  return await browser.execute(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "",
    buttonTestId,
  );
}

/** The three partitions of the settings page share the plug-in container and forceMount; only the currently visible skill names are displayed. */
async function isSkillNameVisible(name: string): Promise<boolean> {
  return await browser.execute(
    (skillName) =>
      Array.from(document.querySelectorAll("span")).some(
        (element) =>
          element.textContent?.trim() === skillName && element.getClientRects().length > 0,
      ),
    name,
  );
}

async function pushSkillsAndWait(): Promise<void> {
  await clickTestIdByDom("remote-sync-push", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Push skill button is unavailable`,
  });
  // The "sync again" button label below is zh-CN locale copy.
  await browser.waitUntil(async () => (await readButtonText("remote-sync-push")) === "再次同步", {
    timeout: 120_000,
    timeoutMsg: `${CASE_MARKER}: Push skill did not complete`,
  });
}

/** Dark and light themes × Chinese and English × wide/narrow window screenshots for manual review of label readability and narrow window horizontal labels. */
async function captureDialogScreenshots(): Promise<void> {
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  if (!artifactDir) return;
  const dir = resolve(artifactDir, "dsync-04");
  await mkdir(dir, { recursive: true });
  for (const locale of ["zh-CN", "en-US"]) {
    for (const theme of ["light", "dark"]) {
      await browser.execute(
        (language, color) => {
          const actions = (
            window as Window & {
              __testActions?: { setLocale(locale: string): void; setTheme(theme: string): void };
            }
          ).__testActions;
          actions?.setLocale(language);
          actions?.setTheme(color);
        },
        locale,
        theme,
      );
      for (const width of [1440, 700]) {
        await browser.electron.execute((electron, size) => {
          electron.BrowserWindow.getAllWindows()
            .find((window) => window.isVisible())
            ?.setSize(size, 900);
        }, width);
        await browser.executeAsync((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        await browser.saveScreenshot(join(dir, `skills-${locale}-${theme}-${width}.png`));
      }
    }
  }
  await browser.execute(() => {
    const actions = (
      window as Window & {
        __testActions?: { setLocale(locale: string): void; setTheme(theme: string): void };
      }
    ).__testActions;
    actions?.setLocale("zh-CN");
    actions?.setTheme("light");
  });
  await browser.electron.execute((electron) => {
    electron.BrowserWindow.getAllWindows()
      .find((window) => window.isVisible())
      ?.setSize(1440, 900);
  });
}

describe(`${CASE_MARKER}: data sync page pushes skills`, () => {
  /** The remote end has been connected in this spec: subsequent use cases reuse the same connection; connect by itself when running a use case alone. */
  let connected = false;

  async function ensureConnected(): Promise<void> {
    if (connected) return;
    const config = readSSHRuntimeConfig(CASE_MARKER);
    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: config.workspacePaths[0],
    });
    connected = true;
  }

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-04-01/02 Push new skills to write to the remote end; different content on the remote end is not covered by default and must be manually checked to be covered.", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await writeLocalSkill(NEW_SKILL, LOCAL_MARKER);
    await writeLocalSkill(DIFF_SKILL, LOCAL_MARKER);
    await writeRemoteContainerFile(
      container,
      `${REMOTE_SKILLS}/${DIFF_SKILL}/SKILL.md`,
      skillMarkdown(DIFF_SKILL, REMOTE_MARKER),
    );

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    connected = true;

    // Settings → Data and Statistics → Data Synchronization (the first item in the group) → Online Device Row.
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
    });
    await waitForTestIdByDom("remote-sync-device-list", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
    });
    const deviceRow = await browser.execute(() => {
      const row = document.querySelector<HTMLElement>(
        '[data-testid="remote-sync-device-list"] [data-source-server-id]',
      );
      return {
        text: row?.textContent ?? "",
        count: document.querySelectorAll("[data-source-server-id]").length,
      };
    });
    expect(deviceRow.count).toBe(1);
    expect(deviceRow.text).toContain("SSH");
    expect(deviceRow.text).toContain("尚未同步");

    await clickTestIdByDom("remote-sync-device-action");
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
    expect(await $('[data-testid="remote-sync-tab-sessions"]').isExisting()).toBe(false);
    expect(await $('[data-testid="remote-sync-tab-memory"]').isExisting()).toBe(false);
    expect(await $('[data-testid="remote-sync-direction"]').isExisting()).toBe(false);

    await clickTestIdByDom("remote-sync-tab-skills");
    const newRow = await waitForRowStatus(NEW_SKILL, "push", "New skill did not show as 'Push'");
    expect(newRow.checked).toBe("true");
    const diffRow = await waitForRowStatus(
      DIFF_SKILL,
      "difference",
      "Different content did not show as 'Difference'",
    );
    expect(diffRow.checked).toBe("false");
    expect(diffRow.text).toContain("内容不同");

    // Minimizing only collapses the modal layer; leaving the data synchronization page and then restoring it from the device entrance will still be the original category and selection.
    await clickTestIdByDom("remote-sync-minimize");
    await waitForTestIdByDom("remote-sync-minimized");
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"));
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"));
    await clickTestIdByDom("remote-sync-device-action");
    await waitForTestIdByDom("remote-sync-dialog");
    expect(await $('[data-testid="remote-sync-tab-skills"]').getAttribute("aria-current")).toBe(
      "page",
    );
    expect((await readRowState(NEW_SKILL))?.checked).toBe("true");
    expect((await readRowState(DIFF_SKILL))?.checked).toBe("false");

    // DSYNC-04-01: By default, only new skills are pushed, and different existing content on the remote end remains unchanged.
    await pushSkillsAndWait();
    await waitForRowStatus(NEW_SKILL, "synced", "New skill did not become 'Synced' after push");
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${NEW_SKILL}/SKILL.md`),
    ).toContain(LOCAL_MARKER);
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${NEW_SKILL}/references/note.md`),
    ).toContain(LOCAL_MARKER);
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${DIFF_SKILL}/SKILL.md`),
    ).toContain(REMOTE_MARKER);

    await captureDialogScreenshots();

    // DSYNC-04-02: Manually check the yellow "Difference" item before covering the remote end.
    await clickTestIdByDom(`remote-sync-row-${DIFF_SKILL}`);
    expect((await readRowState(DIFF_SKILL))?.checked).toBe("true");
    await pushSkillsAndWait();
    await waitForRowStatus(
      DIFF_SKILL,
      "synced",
      "Difference item did not become 'Synced' after overwrite",
    );
    const overwritten = await readRemoteContainerFile(
      container,
      `${REMOTE_SKILLS}/${DIFF_SKILL}/SKILL.md`,
    );
    expect(overwritten).toContain(LOCAL_MARKER);
    expect(overwritten).not.toContain(REMOTE_MARKER);
    expect(
      await remoteContainerPathExists(
        container,
        `${REMOTE_SKILLS}/${DIFF_SKILL}/references/note.md`,
      ),
    ).toBe(true);

    // The push results are written back to the device sync status and the device row is updated.
    await clickTestIdByDom("remote-sync-tab-overview");
    await clickTestIdByDom("remote-sync-close");
    await browser.waitUntil(
      async () =>
        await browser.execute(() =>
          (
            document.querySelector('[data-testid="remote-sync-device-status"]')?.textContent ?? ""
          ).includes("已同步"),
        ),
      { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Device row did not show the last sync time` },
    );
  });

  it('DSYNC-04-03 The parent and child skills are pushed to the empty remote end at the same time: both skills are written and both lines become "synchronized"', async function () {
    this.timeout(20 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    // Source nesting: There is also an independent child skill in the parent skill directory; the remote end does not have these two skills.
    await writeLocalSkillAt(NESTED_DIR, NESTED_PARENT, `${NESTED_MARKER} parent`);
    await writeLocalSkillAt(`${NESTED_DIR}/child`, NESTED_CHILD, `${NESTED_MARKER} child`);
    expect(await remoteContainerPathExists(container, `${REMOTE_SKILLS}/${NESTED_DIR}`)).toBe(
      false,
    );

    await ensureConnected();
    await openDeviceSkills();
    const childRow = await waitForRowStatus(
      NESTED_CHILD,
      "push",
      "Child skill did not show as 'Push'",
    );
    const parentRow = await waitForRowStatus(
      NESTED_PARENT,
      "push",
      "Parent skill did not show as 'Push'",
    );
    expect(childRow.checked).toBe("true");
    expect(parentRow.checked).toBe("true");

    await pushSkillsAndWait();
    await waitForRowStatus(
      NESTED_PARENT,
      "synced",
      "Parent skill did not become 'Synced' after push",
    );
    await waitForRowStatus(
      NESTED_CHILD,
      "synced",
      "Child skill did not become 'Synced' after push",
    );
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${NESTED_DIR}/SKILL.md`),
    ).toContain(`${NESTED_MARKER} parent`);
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${NESTED_DIR}/child/SKILL.md`),
    ).toContain(`${NESTED_MARKER} child`);
    expect(await $('[data-testid="remote-sync-failure-summary"]').isExisting()).toBe(false);

    // The close button is at the bottom of the overview page.
    await clickTestIdByDom("remote-sync-tab-overview");
    await clickTestIdByDom("remote-sync-close");
  });

  it('DSYNC-04-04 When the export of the later batch fails, the previous batch is written as usual and "synchronized" is displayed, and only the items of the failed batch are marked as failed.', async function () {
    this.timeout(15 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    // Continued from DSYNC-04-01/02: Still on the data synchronization page, the device is online. The second skill contains an unreadable file, and the local machine fails to read it when exporting.
    await writeLocalSkill(BATCH_OK_SKILL, LOCAL_MARKER);
    await writeLocalSkill(BATCH_FAIL_SKILL, LOCAL_MARKER);
    const skillsRoot = join(getE2EAppDataPaths().homeDir, ".pixcode", "skills");
    await writeFile(join(skillsRoot, BATCH_OK_SKILL, "payload.bin"), randomBytes(4096));
    const unreadable = join(skillsRoot, BATCH_FAIL_SKILL, "payload.bin");
    await writeFile(unreadable, Buffer.alloc(BATCH_FAIL_PAYLOAD_BYTES));
    await chmod(unreadable, 0o000);
    try {
      await clickTestIdByDom("remote-sync-device-action");
      await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
      await clickTestIdByDom("remote-sync-tab-skills");
      expect(
        (
          await waitForRowStatus(
            BATCH_OK_SKILL,
            "push",
            "First batch of skills did not show as 'Push'",
          )
        ).checked,
      ).toBe("true");
      expect(
        (
          await waitForRowStatus(
            BATCH_FAIL_SKILL,
            "push",
            "Second batch of skills did not show as 'Push'",
          )
        ).checked,
      ).toBe("true");

      await clickTestIdByDom("remote-sync-push", {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Push skill button is unavailable`,
      });
      // The first batch has been written to the remote end: refresh the list after pushing, and the row becomes "synchronized"; only the items in the second batch show the reason for failure.
      await waitForRowStatus(
        BATCH_OK_SKILL,
        "synced",
        "Skills written by the previous batch did not become 'Synced'",
      );
      await browser.waitUntil(
        async () => (await readRowState(BATCH_FAIL_SKILL))?.text.includes("同步失败") ?? false,
        {
          timeout: 60_000,
          timeoutMsg: `${CASE_MARKER}: Failed batch did not show the failure reason`,
        },
      );
      const summary = await browser.execute(
        () =>
          document.querySelector('[data-testid="remote-sync-failure-summary"]')?.textContent ?? "",
      );
      expect(summary).toContain("1 项失败");
      expect(await $('[data-testid="remote-sync-push-error"]').isExisting()).toBe(false);
      expect(
        await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${BATCH_OK_SKILL}/SKILL.md`),
      ).toContain(LOCAL_MARKER);
      expect(
        await remoteContainerPathExists(container, `${REMOTE_SKILLS}/${BATCH_FAIL_SKILL}`),
      ).toBe(false);
      await clickTestIdByDom("remote-sync-tab-overview");
      await clickTestIdByDom("remote-sync-close");
    } finally {
      await chmod(unreadable, 0o644);
    }
  });

  it("DSYNC-04-05 After minimizing, switch to the skill setting page, restore from the status bar and push: the skill setting page list is refreshed with the push result.", async function () {
    this.timeout(15 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    await writeLocalSkill(REFRESH_SKILL, LOCAL_MARKER);
    await writeRemoteContainerFile(
      container,
      `${REMOTE_SKILLS}/${REMOTE_ONLY_SKILL}/SKILL.md`,
      skillMarkdown(REMOTE_ONLY_SKILL, REMOTE_MARKER),
    );

    await ensureConnected();
    // Open from the data synchronization page: This entry does not have a page refresh callback. Only check new skills to avoid pushing big skills left behind by previous use cases.
    await openDeviceSkills();
    await waitForRowStatus(REFRESH_SKILL, "push", "New skill did not show as 'Push'");
    await clickTestIdByDom("remote-sync-clear");
    await clickTestIdByDom(`remote-sync-row-${REFRESH_SKILL}`);
    expect((await readRowState(REFRESH_SKILL))?.checked).toBe("true");
    await clickTestIdByDom("remote-sync-minimize");
    await waitForTestIdByDom("remote-sync-minimized");

    // The skill setting page reads the remote user Scope: displays the remote unique skills, and there are no new skills to be pushed.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "skill"), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no skills section`,
    });
    await browser.waitUntil(() => isSkillNameVisible(REMOTE_ONLY_SKILL), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Skills settings page did not show remote-only skills; Scope is not the remote user`,
    });
    expect(await isSkillNameVisible(REFRESH_SKILL)).toBe(false);

    // Restore the same pop-up window from the status bar and push it.
    await clickTestIdByDom("remote-sync-minimized");
    await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
    expect(await $('[data-testid="remote-sync-tab-skills"]').getAttribute("aria-current")).toBe(
      "page",
    );
    await pushSkillsAndWait();
    await waitForRowStatus(REFRESH_SKILL, "synced", "New skill did not become 'Synced' after push");
    expect(
      await readRemoteContainerFile(container, `${REMOTE_SKILLS}/${REFRESH_SKILL}/SKILL.md`),
    ).toContain(LOCAL_MARKER);

    // Close the pop-up window and do not click refresh: the skill setting page has re-read the remote list based on the push results.
    await $('[data-testid="remote-sync-dialog"] [data-slot="dialog-close"]').click();
    await browser.waitUntil(
      async () => !(await $('[data-testid="remote-sync-dialog"]').isExisting()),
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Data sync dialog did not close` },
    );
    await browser.waitUntil(() => isSkillNameVisible(REFRESH_SKILL), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Skills settings page did not refresh with the new skill after the push`,
    });
  });
});
