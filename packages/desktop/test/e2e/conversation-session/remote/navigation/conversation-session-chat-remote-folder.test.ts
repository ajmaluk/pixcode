import { BufferReader, BufferWriter, deserialize, serialize, VSBuffer } from "@pixcode/rpc";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import {
  ServiceChannels,
  buildServerRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
  type SourceServerManagementSnapshot,
} from "@pixcode/shared";
import {
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_COMPOSER_REMOTE_CONNECTION,
  TID_SETTINGS_PAGE,
} from "@pixcode/shared/test-ids";
import type {
  ProjectTree,
  VirtualProject,
  RemoteProjectDirectory,
  TaskGroup,
  TaskGroupStructure,
} from "@pixcode/services";
import {
  prepareV4ConversationE2E,
  setV4ComposerText,
  sendV4PromptAndWaitAccepted,
  getV4ComposerText,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  installHandoffRpcProbe,
  callHandoffHost,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  readSSHRuntimeConfig,
  fillSSHPasswordSettings,
  clickLastEnabledSSHDialogButton,
  waitForSSHDirectoryStep,
  waitForRemoteTab,
  runSSHCommand,
} from "#e2e/helpers/ssh-remote-p0";

import {
  createSSHLifecycleProvider,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";

declare global {
  interface Window {
    __membershipReadFault?: { requests: { bytes: number[]; port: MessagePort }[]; restore(): void };
  }
}
async function holdMembershipReads(
  channel: string = ServiceChannels.RemoteProjects,
  command = "readDirectory",
  hostId?: string,
) {
  await browser.execute(
    (channel, command, hostId) => {
      const original = MessagePort.prototype.postMessage;
      const requests: { bytes: number[]; port: MessagePort }[] = [];
      window.__membershipReadFault = {
        requests,
        restore() {
          MessagePort.prototype.postMessage = original;
        },
      };
      MessagePort.prototype.postMessage = function (message: unknown, options?: unknown) {
        const text = message instanceof Uint8Array ? new TextDecoder().decode(message) : "";
        if (
          text.includes(channel) &&
          text.includes(command) &&
          (!hostId || text.includes(hostId))
        ) {
          requests.push({ bytes: Array.from(message as Uint8Array), port: this });
          return;
        }
        Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
      };
    },
    channel,
    command,
    hostId,
  );
}
/** Replay legacy read-only directory projections with existing RPC seams; does not claim to be running legacy Server binaries. */
async function resolveLegacyTree(tree: ProjectTree) {
  const requests = await browser.execute(
    () => window.__membershipReadFault?.requests.map((item) => item.bytes) ?? [],
  );
  const responses = requests.map((bytes) => {
    const header = deserialize(new BufferReader(VSBuffer.wrap(Uint8Array.from(bytes)))) as [
      number,
      number,
    ];
    const writer = new BufferWriter();
    serialize(writer, [201, header[1]]);
    serialize(writer, tree);
    return Array.from(writer.buffer.buffer);
  });
  await browser.execute((responses) => {
    const requests = window.__membershipReadFault?.requests.splice(0, responses.length) ?? [];
    requests.forEach((request, index) =>
      request.port.dispatchEvent(
        new MessageEvent("message", { data: Uint8Array.from(responses[index]!) }),
      ),
    );
  }, responses);
}
async function rejectMembershipReads() {
  const requests = await browser.execute(
    () => window.__membershipReadFault?.requests.map((item) => item.bytes) ?? [],
  );
  const replies = requests.map((bytes) => {
    const header = deserialize(new BufferReader(VSBuffer.wrap(Uint8Array.from(bytes)))) as [
      number,
      number,
    ];
    const writer = new BufferWriter();
    serialize(writer, [202, header[1]]);
    serialize(writer, { name: "Error", message: "E2E_MEMBERSHIP_READ_UNAVAILABLE", stack: [] });
    return Array.from(writer.buffer.buffer);
  });
  await browser.execute((responses) => {
    const requests = window.__membershipReadFault?.requests.splice(0, responses.length) ?? [];
    requests.forEach((request, index) =>
      request.port.dispatchEvent(
        new MessageEvent("message", { data: Uint8Array.from(responses[index]!) }),
      ),
    );
  }, replies);
}
async function restoreMembershipReads() {
  await browser.execute(() => {
    const fault = window.__membershipReadFault;
    fault?.restore();
    for (const request of fault?.requests ?? [])
      request.port.postMessage(Uint8Array.from(request.bytes));
    delete window.__membershipReadFault;
  });
}

const marker = "E2E_CHAT_REMOTE_FOLDER";
describe(marker, () => {
  let provider: SSHLifecycleProvider | undefined;
  after(async () => {
    await restoreMembershipReads();
    await provider?.tunnel.close();
    await restoreHandoffProbes();
    await clearAppData();
  });
  it("RDUX21-01 You must select a directory after connecting. No project drafts can be sent locally.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(marker);
    await prepareV4ConversationE2E({ skipProvider: true });
    provider = await createSSHLifecycleProvider(config, marker);
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    await installHandoffRpcProbe();
    const before = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree");
    // Composer is read-only during directory selection; enter the real draft first, and cannot rely on testing bridge to force-write the text while it is disabled.
    await setV4ComposerText(marker + " must stay unsent");
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(marker);
    expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
    await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ reverse: true });
    const picker = $('[data-testid="chat-remote-folder"]');
    if (!(await picker.isExisting())) {
      // The red light evidence must be the actual submission attribution, and the warm-up runtime cannot be mistakenly recorded as sent.
      await sendV4PromptAndWaitAccepted(
        marker + " return a short acknowledgement",
        marker,
        "A message with no prior project path should enter a real task",
      );
      const after = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree");
      const added = after.tasks.filter(
        (task) => !before.tasks.some((old) => old.taskId === task.taskId),
      );
      await writeFile(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "old-local-submission.json"),
        JSON.stringify(added, null, 2),
      );
      expect(added.some((task) => task.hostId === "local" && !task.projectId)).toBe(false);
    }
    await picker.waitForDisplayed();
    // After the merger, ordinary project creation is still independent. The connection result can only be confirmed by entering the directory, and the old device creation button cannot be restored.
    expect(await $('[data-testid="composer-create-project-on-device"]').isExisting()).toBe(false);
    expect(await $('[data-testid="virtual-project-name"]').isExisting()).toBe(false);
    expect(await getV4ComposerText()).toBe(marker + " must stay unsent");
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(false);
    await browser.keys("Enter");
    await browser.execute(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="v4-composer-send"]')
        ?.form?.requestSubmit(),
    );
    expect((await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")).tasks).toEqual(
      before.tasks,
    );
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "folder-required.png"),
    );
    await browser.keys("Escape");
    await picker.waitForExist({ reverse: true });
    expect(await getV4ComposerText()).toBe(marker + " must stay unsent");
    await setV4ComposerText("");
    const snapshot = await callHandoffHost<SourceServerManagementSnapshot>(
      ServiceChannels.SourceServerManagement,
      "getSnapshot",
    );
    const source = snapshot.servers[0]!;
    const hostId = remoteHostIdFromWorkspaceIdentity(
      buildServerRemoteWorkspaceIdentity({ serverId: source.sourceServerId, workspacePath: "/" }),
    )!;
    const path = `${config.workspacePaths[0]!}/chat-folder-${Date.now()}-long-project-directory`;
    const createdDirectory = await runSSHCommand(
      config,
      "mkdir -p -- '" + path.replaceAll("'", "'\\''") + "'",
    );
    expect(createdDirectory.code).toBe(0);
    const existing = await callHandoffHost<VirtualProject>(ServiceChannels.Project, "saveProject", [
      { hostId, roots: [path], name: marker + " existing" },
    ]);
    const beforeProjects = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    // Failures to complete the verification read of an existing member must remain within the original connection error boundary and cannot be treated as a cancellation and allow local sending.
    await setV4ComposerText(marker + " membership failure stays unsent");
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await holdMembershipReads();
    await clickLastEnabledSSHDialogButton(marker);
    await browser.waitUntil(
      async () => {
        await rejectMembershipReads();
        return $('[data-testid="ssh-error"]').isDisplayed();
      },
      { timeout: 60_000 },
    );
    const connectionDialog = $('[data-testid="ssh-dialog"]');
    await connectionDialog.$("details summary").click();
    expect(await connectionDialog.getText()).toContain("E2E_MEMBERSHIP_READ_UNAVAILABLE");
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(false);
    await browser.keys("Enter");
    await browser.execute(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="v4-composer-send"]')
        ?.form?.requestSubmit(),
    );
    expect(
      (
        await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
          { hostId: "local" },
        ])
      ).tasks,
    ).toEqual(before.tasks);
    if ((await connectionDialog.$("details").getAttribute("open")) === null)
      await connectionDialog.$("details summary").click();
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "membership-read-failure.png"),
    );
    await restoreMembershipReads();
    await holdMembershipReads();
    await connectionDialog
      .$('.//button[normalize-space(.)="重试" or normalize-space(.)="Retry"]')
      .click();
    await browser.waitUntil(
      () => browser.execute(() => Boolean(window.__membershipReadFault?.requests.length)),
      { timeout: 60_000 },
    );
    await connectionDialog
      .$('.//button[normalize-space(.)="取消连接" or normalize-space(.)="Cancel connection"]')
      .click();
    await connectionDialog.waitForExist({ reverse: true });
    await restoreMembershipReads();
    // After releasing late qualification results for the same RPC port, exposing Host reads forms a message order barrier.
    await callHandoffHost<RemoteProjectDirectory>(ServiceChannels.RemoteProjects, "readDirectory");
    expect(await picker.isExisting()).toBe(false);
    expect(await getV4ComposerText()).toBe(marker + " membership failure stays unsent");
    // Restored-target copy below is zh-CN locale text; this suite asserts the zh-CN UI.
    expect(await $('[data-testid="chat-restored-target"]').getText()).toContain("此电脑");
    await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
    await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
    await fillSSHPasswordSettings(config);
    await holdMembershipReads();
    await clickLastEnabledSSHDialogButton(marker);
    await browser.waitUntil(
      async () => {
        await rejectMembershipReads();
        return $('[data-testid="ssh-error"]').isDisplayed();
      },
      { timeout: 60_000 },
    );
    await restoreMembershipReads();
    await connectionDialog
      .$('.//button[normalize-space(.)="重试" or normalize-space(.)="Retry"]')
      .click();
    expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
    await picker.waitForDisplayed();
    await browser.keys("Escape");
    await picker.waitForExist({ reverse: true });
    expect(await getV4ComposerText()).toBe(marker + " membership failure stays unsent");
    expect(await $('[data-testid="chat-restored-target"]').getText()).toContain("此电脑");
    await setV4ComposerText("");
    // Grouping only organizes tasks; after switching from a draft within the group to a remote project, the starter must still enter the original group.
    const group = await callHandoffHost<TaskGroup>(ServiceChannels.TaskGroups, "save", [
      { title: marker + " group" },
    ]);
    await $('[data-testid="sidebar-view-menu"]').click();
    await $('[data-testid="sidebar-view-grouped"]').click();
    const groupRow = $(`[data-task-group-id="${group.id}"]`);
    await groupRow.waitForDisplayed();
    await groupRow.$('[data-testid="task-group-new-task"]').click();
    await $('[data-testid="sidebar-view-menu"]').click();
    await $('[data-testid="sidebar-view-projects"]').click();
    const reconnect = async () => {
      // The read-only identity floating layer of the item row may still be in the process of being closed; it should be folded according to the existing Escape semantics first to avoid blocking the real menu click.
      await browser.action("pointer").move({ x: 8, y: 8 }).perform();
      if (await $('[data-testid="remote-identity-details"]').isExisting()) {
        await browser.keys("Escape");
        await $('[data-testid="remote-identity-details"]').waitForExist({ reverse: true });
      }
      await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).click();
      await $(`[data-testid="${TID_COMPOSER_REMOTE_CONNECTION}"]`).click();
      await fillSSHPasswordSettings(config);
      await clickLastEnabledSSHDialogButton(marker);
      expect(await waitForSSHDirectoryStep(marker)).toBe("closed");
      await picker.waitForDisplayed();
    };
    const selectFolder = async () => {
      const pathInput = picker.$("input");
      await pathInput.setValue(path);
      await picker.$('button[type="submit"]').click();
      const select = picker.$('[data-testid="directory-browser-confirm"]');
      await select.waitForEnabled();
      const idleSize = await picker.getSize();
      const idleButtonSize = await select.getSize();
      // Fixed the real RPC in-transit window to avoid relying on network speed to guess whether the loading display will appear.
      await holdMembershipReads();
      await select.click();
      await browser.waitUntil(
        () => browser.execute(() => Boolean(window.__membershipReadFault?.requests.length)),
        { timeout: 10_000 },
      );
      const pendingButton = picker.$('button[aria-busy="true"]');
      await pendingButton.waitForDisplayed();
      expect(await pendingButton.isEnabled()).toBe(false);
      expect(await pendingButton.getText()).toMatch(/正在打开|Opening/);
      expect(await pendingButton.$('[role="status"]').isDisplayed()).toBe(true);
      expect(await picker.$$('[role="status"]').length).toBe(1);
      expect(await pathInput.getValue()).toBe(path);
      expect(await picker.getSize()).toEqual(idleSize);
      expect(await pendingButton.getSize()).toEqual(idleButtonSize);
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "folder-button-loading.png"),
      );
      await restoreMembershipReads();
      const identity = buildServerRemoteWorkspaceIdentity({
        serverId: source.sourceServerId,
        workspacePath: path,
      });
      await waitForRemoteTab({
        caseMarker: marker,
        expectedPath: path,
        expectedIdentity: identity,
      });
      await picker.waitForExist({ reverse: true });
      expect(await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).getText()).toContain(
        existing.name,
      );
      return identity;
    };
    await reconnect();
    await picker.$("input").setValue(path + "/missing-directory");
    await picker.$('button[type="submit"]').click();
    await browser.waitUntil(async () => (await picker.getText()).includes("ENOENT"));
    expect(await picker.$('[data-testid="directory-browser-confirm"]').isEnabled()).toBe(false);
    await browser.saveScreenshot(join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "invalid-folder.png"));
    expect((await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")).tasks).toEqual(
      before.tasks,
    );
    const identity = await selectFolder();
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    await sendV4PromptAndWaitAccepted(
      marker + " remote first message",
      marker,
      "The first message must be accepted by the remote project",
    );
    await waitForV4AssistantMessageContaining("SSH_P0_TASK_LIFECYCLE_REPLY");
    const remoteTree = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    const task = remoteTree.tasks.find((item) => item.projectId === existing.id)!;
    expect(task).toMatchObject({
      hostId,
      projectId: existing.id,
      workspacePath: path,
      workspaceIdentity: identity,
    });
    await browser.waitUntil(async () =>
      (await callHandoffHost<TaskGroupStructure>(ServiceChannels.TaskGroups, "read")).members.some(
        (member) =>
          member.groupId === group.id &&
          member.taskId === task.taskId &&
          member.workspaceKey === identity,
      ),
    );
    expect(remoteTree.projects.map((item) => item.id).sort()).toEqual(
      beforeProjects.projects.map((item) => item.id).sort(),
    );
    expect(
      (
        await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
          { hostId: "local" },
        ])
      ).tasks,
    ).toEqual(before.tasks);
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "remote-first-submission.json"),
      JSON.stringify({ project: existing, task }, null, 2),
    );
    // Existing tasks can be entered from the new task entry in the project menu; repeated connections still force the directory to be selected, and old sessions cannot be restored.
    await $(`[data-project-id="${existing.id}"]`).moveTo();
    await $(
      `[data-project-id="${existing.id}"] [data-testid="virtual-project-create-task"]`,
    ).click();
    await reconnect();
    await selectFolder();
    const repeated = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
      { hostId },
    ]);
    expect(repeated.tasks.find((item) => item.taskId === task.taskId)).toMatchObject({
      taskId: task.taskId,
      hostId,
      projectId: existing.id,
      workspaceIdentity: identity,
      workspacePath: path,
    });
    expect(repeated.projects.map((item) => item.id).sort()).toEqual(
      beforeProjects.projects.map((item) => item.id).sort(),
    );
    const entries = (
      await callHandoffHost<RemoteProjectDirectory>(ServiceChannels.RemoteProjects, "readDirectory")
    ).entries;
    expect(
      entries.filter((entry) => entry.hostId === hostId && entry.projectId === existing.id),
    ).toHaveLength(1);
    await setV4ComposerText(marker + " remote draft retained");
    await reconnect();
    await browser.keys("Escape");
    await picker.waitForExist({ reverse: true });
    expect(await getV4ComposerText()).toBe(marker + " remote draft retained");
    expect(await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).getText()).toContain(
      existing.name,
    );
    // The two historical writing methods on the old side point to the same directory: the projection used only for matching cannot merge the project identity or require an upgrade to create a new one.
    await reconnect();
    await picker.$("input").setValue(path);
    await picker.$('button[type="submit"]').click();
    const selectLegacyFolder = picker.$('[data-testid="directory-browser-confirm"]');
    await selectLegacyFolder.waitForEnabled();
    await holdMembershipReads(ServiceChannels.Project, "readTree", hostId);
    await selectLegacyFolder.click();
    await browser.waitUntil(() =>
      browser.execute(() => Boolean(window.__membershipReadFault?.requests.length)),
    );
    const legacyProjects = ["/.", "/child/.."].map((suffix, index) => ({
      ...existing,
      id: `legacy-single-root:fixture-${index}`,
      legacySingleRoot: true as const,
      directoryMatchPath: path,
      roots: [{ rootPath: path + suffix, position: 0, isPrimary: true }],
    }));
    await resolveLegacyTree({ legacySingleRoot: true, projects: legacyProjects, tasks: [] });
    await browser.waitUntil(
      async () => (await $$('[data-testid="chat-remote-project-pick"]').length) === 2,
    );
    expect(
      await $$('[data-testid="chat-remote-project-pick"]').map((row) =>
        row.getAttribute("data-project-id"),
      ),
    ).toEqual(legacyProjects.map((project) => project.id));
    expect(await $('[data-testid="virtual-project-save"]').isExisting()).toBe(false);
    expect(await $('[data-testid="v4-composer-send"]').isEnabled()).toBe(false);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "legacy-equivalent-folder-projects.png"),
    );
    await restoreMembershipReads();
    await browser.keys("Escape");
    await picker.waitForExist({ reverse: true });
    expect(await getV4ComposerText()).toBe(marker + " remote draft retained");
  });
});
