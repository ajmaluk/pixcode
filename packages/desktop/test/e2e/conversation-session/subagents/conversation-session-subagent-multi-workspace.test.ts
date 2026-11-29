// Reason: The playback provider of this use case only declares high/max; two different legal gears are reserved to verify configuration update and isolation.
import { subagentUpdateCursor } from "#e2e/helpers/subagent-snapshot-wait";
import {
  useEnglishSubagentSettings,
  finishSubagentTurn,
} from "#e2e/helpers/subagent-refresh-conversation";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_VIRTUAL_PROJECT_ADD } from "@pixcode/shared/test-ids";
import {
  selectNativeProjectDirectories,
  startDraftFromProject,
} from "#e2e/helpers/project-sidebar";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { saveRefreshProfile, type RefreshProfile } from "#e2e/helpers/subagent-refresh-settings";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_ALTERNATE_MODEL,
  UPSTREAM_ALTERNATE_PROVIDER_ID,
  selectUpstreamModel,
  selectUpstreamThoughtLevel,
} from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  getV4PaneSnapshot,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
} from "#e2e/helpers/v4-conversation";
import { waitForActiveWorkspacePath } from "#e2e/helpers/workspace-agent-warmup";
import {
  readSubagentCapture,
  waitForSubagentRequest,
  assertSubagentProfile,
  readChildSessionIds,
  boundaryRpcReads,
} from "#e2e/helpers/subagent-refresh-capture";
import { assertParentRequestHistory, type CapturedPrompt } from "#e2e/helpers/provider-prefix";
import { exportPromptTrajectory } from "#e2e/helpers/prompt-trajectory-export";

const old: RefreshProfile = {
  name: "e2e-workspace-reviewer",
  description: "Workspace snapshot",
  prompt: "E2E_SMW_PROFILE_OLD",
  model: UPSTREAM_MODEL,
  provider: UPSTREAM_PROVIDER_ID,
  effort: "high",
  tools: ["Read"],
};
const updated: RefreshProfile = {
  ...old,
  prompt: "E2E_SMW_PROFILE_NEW",
  model: UPSTREAM_ALTERNATE_MODEL,
  provider: UPSTREAM_ALTERNATE_PROVIDER_ID,
  effort: "max",
  tools: ["Grep"],
};

describe("Subagent multi-actual workspace CLI", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it("SHR14/SHR17: Unrelated items are unreadable and do not block saving. Both CLI/session keep the current round of old snapshots at the same time, and refresh them in the next round after saving.", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await useEnglishSubagentSettings();
    await saveRefreshProfile(old);
    await turn("A_SEED");
    const a = (await getV4PaneSnapshot()).sessionId!;
    const workspaceB = join(getE2EAppDataPaths().homeDir, "subagent-workspace-b");
    await mkdir(join(workspaceB, ".pixcode", "agents"), { recursive: true });
    // Project additions have been unified into the project editor; the old Open folder menu no longer exists.
    await $('[data-testid="project-section"]').moveTo();
    await $(`[data-testid="${TID_VIRTUAL_PROJECT_ADD}"]`).click();
    await $('[data-testid="virtual-project-name"]').setValue("subagent-workspace-b");
    await selectNativeProjectDirectories([workspaceB]);
    await $('[data-testid="virtual-project-save"]').click();
    // The real trust confirmation needs to be completed when saving the new directory; otherwise the project has not been created yet and the target row will not appear in the sidebar.
    await $('[data-testid="project-folder-trust-confirm"]').waitForDisplayed();
    await $('[data-testid="project-folder-trust-confirm"]').click();
    await $('[data-testid="virtual-project-save"]').waitForExist({ reverse: true });
    await startDraftFromProject(workspaceB);
    await waitForActiveWorkspacePath(workspaceB);
    await selectUpstreamModel();
    await selectUpstreamThoughtLevel();
    await turn("B_SEED");
    const b = (await getV4PaneSnapshot()).sessionId!;
    expect(b).not.toBe(a);
    // Initialization and the first parent are read once each; both actual CLIs get the initial definition from the Host.
    const seedReads = await boundaryRpcReads();
    for (const id of [a, b])
      expect(seedReads.filter((r) => r.kind === "read" && r.sessionId === id)).toHaveLength(2);
    await selectV4TaskById(a);
    await send("A_HOLD");
    await started("A_HOLD");
    await selectV4TaskById(b);
    await send("B_HOLD");
    await started("B_HOLD");
    // Real file system failure: B's agents root directory temporarily becomes a file, and reading must be ENOTDIR, which is consistent across platforms.
    // At this time, snapshots have been taken in two rounds; user configuration saving should no longer traverse B.
    const blockedRoot = join(workspaceB, ".pixcode", "agents");
    async function blockProject() {
      const removed = await subagentUpdateCursor();
      await rename(blockedRoot, blockedRoot + "-saved");
      await removed(undefined, [blockedRoot]);
      const failed = await subagentUpdateCursor();
      await writeFile(blockedRoot, "E2E_UNREADABLE_PROJECT_DIRECTORY");
      await failed(undefined, [blockedRoot]);
    }
    async function restoreProject() {
      const removed = await subagentUpdateCursor();
      await rm(blockedRoot);
      await removed(undefined, [blockedRoot]);
      await rename(blockedRoot + "-saved", blockedRoot);
    }
    await blockProject();
    try {
      await saveRefreshProfile(updated, old.name);
    } finally {
      await restoreProject();
    }
    expect(
      (await readSubagentCapture()).filter((r) =>
        ["smw-a-hold-child", "smw-b-hold-child"].includes(r.replay?.fixtureId ?? ""),
      ),
    ).toHaveLength(0);
    assertSubagentProfile(await waitForSubagentRequest("smw-b-hold-child"), old);
    await finish("B_HOLD");
    await turn("B_NEXT");
    assertSubagentProfile(await waitForSubagentRequest("smw-b-next-child"), updated);
    await selectV4TaskById(a);
    assertSubagentProfile(await waitForSubagentRequest("smw-a-hold-child"), old);
    await finish("A_HOLD");
    await turn("A_NEXT");
    assertSubagentProfile(await waitForSubagentRequest("smw-a-next-child"), updated);
    // Project A's saving and execution are not affected by B's failure; B rolls back first and continues to use the latest user configuration after the file event is restored.
    const project = { ...old, prompt: "E2E_SMW_PROFILE_PROJECT_A" };
    await blockProject();
    try {
      await saveRefreshProfile(project, undefined, {
        workspacePath: getE2EAppDataPaths().workspace,
      });
      await turn("A_PROJECT");
      assertSubagentProfile(await waitForSubagentRequest("smw-a-project-child"), project);
      await selectV4TaskById(b);
      const children = readChildSessionIds(b);
      await turn("B_FALLBACK");
      const fallback = await waitForSubagentRequest("smw-b-fallback-final");
      expect(JSON.stringify((fallback.requestJson as CapturedPrompt).messages.at(-1))).toMatch(
        /not found|unavailable/,
      );
      expect(readChildSessionIds(b)).toEqual(children);
    } finally {
      await restoreProject();
    }
    await turn("B_PROJECT");
    assertSubagentProfile(await waitForSubagentRequest("smw-b-project-child"), updated);
    const rpc = (await boundaryRpcReads()).filter(
      (r) => r.kind === "read" && [a, b].includes(r.sessionId),
    );
    const aPids = new Set(rpc.filter((r) => r.sessionId === a).map((r) => r.pid));
    const bPids = new Set(rpc.filter((r) => r.sessionId === b).map((r) => r.pid));
    expect(aPids.size).toBe(1);
    expect(bPids.size).toBe(1);
    expect([...aPids][0]).not.toBe([...bPids][0]);
    expect(new Set(rpc.map((r) => r.hostPid)).size).toBe(1);
    for (const [name, id] of [
      ["a", a],
      ["b", b],
    ] as const) {
      expect(rpc.filter((r) => r.sessionId === id)).toHaveLength(1 + (name === "b" ? 5 : 4));
      const requests = (await readSubagentCapture())
        .filter(
          (r) =>
            r.replay?.fixtureId?.startsWith(`smw-${name}-`) &&
            !r.replay.fixtureId.endsWith("-child") &&
            !r.replay.fixtureId.endsWith("-title"),
        )
        .map((r) => r.requestJson as CapturedPrompt);
      expect(requests).toHaveLength(name === "b" ? 9 : 7);
      assertParentRequestHistory(requests);
      const exported = await exportPromptTrajectory(id, `subagent-multi-workspace-${name}`);
      expect(exported.trajectories).toHaveLength(1);
      expect(exported.trajectories[0]?.requestCount).toBe(name === "b" ? 9 : 7);
    }
  });
});
async function send(stage: string) {
  const marker = `E2E_SMW_${stage}`;
  await sendV4PromptAndWaitAccepted(
    `${marker}: ${stage.endsWith("SEED") ? "Remember this session." : `Launch ${old.name} with prompt ${marker}_CHILD.`}`,
    marker,
    `${marker} was not accepted`,
  );
}
const finish = (stage: string) => finishSubagentTurn(`E2E_SMW_${stage}_DONE`, 90000);
async function turn(stage: string) {
  await send(stage);
  await finish(stage);
}
async function started(stage: string) {
  await browser.waitUntil(
    async () =>
      (await readSubagentCapture()).some((r) =>
        JSON.stringify((r.requestJson as CapturedPrompt)?.messages).includes(`E2E_SMW_${stage}:`),
      ),
    { timeout: 30000, timeoutMsg: `${stage} did not start` },
  );
}
