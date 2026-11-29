import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildRemoteWorkspaceIdentity, parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_COMPOSER_REMOTE_CONNECTION,
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_REMOTE_KIND_SSH,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_TASK_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  readSettings,
} from "#e2e/helpers/desktop-app";
import { stageE2EAppOutput } from "#e2e/helpers/e2e-app-output-stage";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openRemoteProjectSelection,
  openSSHSourceDirectory,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  uploadSSHFixtureFile,
  prepareSSHHistoryFixtureNode,
} from "#e2e/helpers/ssh-version-policy-fixture";
import {
  prepareSSHLifecycle,
  sendSSHFollowTurn,
  SSH_LIFECYCLE_MODEL_ID,
  waitForRendererAfterColdRestart,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  getV4Messages,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4TimelineContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_SSH_UPGRADE_HISTORY";
const STAGING_COMMIT = "7a6e2eb3f1946aba9155155178e86cd947cee655";
const scenario = process.env.R3_HISTORY_CASE ?? "single";
// conflict: The identity conflict between canonical and source; conflict-sources: canonical does not contain this task, and there is a conflict between the two sources.
const conflictScenario = scenario === "conflict" || scenario === "conflict-sources";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-upgrade-history",
);

async function replaceRunApplication(base: string) {
  const desktopRoot = resolve(import.meta.dirname, "../../../../../../..");
  const runId = process.env.PIXCODE_E2E_RUN_ID;
  if (!runId) throw new Error("Missing isolated app path");
  const cache = join(desktopRoot, ".e2e-cache", runId);
  const copies: Array<[string, string]> = [
    [join(base, "packages/desktop/out"), join(cache, "app")],
    [join(base, "packages/desktop/mock-cdn"), join(cache, "mock-cdn")],
  ];
  for (const [source, destination] of copies) {
    await rm(destination, { recursive: true, force: true });
    await stageE2EAppOutput(source, destination);
  }
}

async function openStagingDirectory(config: SSHConnectionConfig, workspacePath: string) {
  // The old staging wizard has a "next step" step after selecting SSH; the operations of the current three-screen wizard are not applied to the old version.
  await clickTestIdByWebDriver(TID_COMPOSER_WORKSPACE_TRIGGER);
  await clickTestIdByWebDriver(TID_COMPOSER_REMOTE_CONNECTION);
  await clickTestIdByWebDriver(TID_REMOTE_KIND_SSH);
  await clickLastEnabledSSHDialogButton(MARKER);
  await fillSSHPasswordSettings(config);
  await clickLastEnabledSSHDialogButton(MARKER);
  await waitForSSHDirectoryStep(MARKER);
  // History fixture fixed in 7a6e2eb3: There is no new version of the catalog summary and project editor, and the current UI helper cannot be reused.
  const path = workspacePath.replace(/\/+$/, "");
  const split = path.lastIndexOf("/");
  const parent = path.slice(0, split) || "/";
  const name = path.slice(split + 1);
  const input = $('[data-testid="ssh-success"] input[type="text"]');
  await input.waitForDisplayed();
  await browser.waitUntil(async () => Boolean(await input.getValue()));
  // The old version also uses controlled input; it waits for home to be prefilled and then overwrites it to avoid WebDriver clear being restored by React and then appending the path.
  await browser.execute((value) => {
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="ssh-success"] input[type="text"]',
    )!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, parent);
  await input.click();
  await browser.keys("Enter");
  await browser.waitUntil(
    () =>
      browser.execute((name) => {
        const entry = [
          ...document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-success"] button'),
        ].find((button) => button.innerText.trim() === name);
        entry?.click();
        return Boolean(entry);
      }, name),
    { timeout: 30_000, timeoutMsg: "Legacy directory list did not load the target directory" },
  );
  await browser.waitUntil(async () => (await input.getValue()) === path, {
    timeout: 30_000,
    timeoutMsg: "Legacy directory did not enter the target path",
  });
  await clickLastEnabledSSHDialogButton(MARKER);
  await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true, timeout: 120_000 });
}

async function createStagingHistory(
  config: SSHConnectionConfig,
  provider: SSHLifecycleProvider,
  label: "A" | "B",
  workspacePath: string,
): Promise<SSHLifecycleTask> {
  await startNewV4Draft();
  await openStagingDirectory(config, workspacePath);
  const tab = await waitForRemoteTab({
    caseMarker: MARKER,
    expectedIdentity: buildRemoteWorkspaceIdentity(workspacePath, {
      kind: "ssh",
      host: config.host,
      port: config.port,
      username: config.username,
    }),
    expectedPath: workspacePath,
  });
  await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
    providerId: provider.id,
    providerName: provider.name,
    includePlainModelFallback: false,
  });
  await selectUpstreamThoughtLevelValue("disabled");
  await startNewV4Draft();
  const firstPrompt = `${MARKER}_${label}_FIRST_PROMPT`;
  const firstReply = "SSH_UPGRADE_HISTORY_REPLY";
  await sendV4PromptAndWaitAccepted(
    `${firstPrompt}: reply with only ${firstReply}`,
    firstPrompt,
    "staging first send was not accepted",
  );
  await waitForV4AssistantMessageContaining(firstReply);
  const state = await waitForV4ConversationState(
    (state) => Boolean(state.taskId && state.taskId !== "draft") && state.state === "idle",
    "staging history did not complete",
  );
  return {
    firstPrompt,
    firstReply,
    followPrompt: `${MARKER}_${label}_FOLLOW_PROMPT`,
    followReply: firstReply,
    identity: tab.workspaceIdentity!,
    label,
    remoteSessionId: tab.remoteSessionId!,
    taskId: state.taskId!,
    workspacePath,
  };
}

async function readHistoryStore(
  config: SSHConnectionConfig,
  mode = "inspect",
  firstId = "",
  secondId = "",
) {
  const script = join(artifactDir, "history-store.mjs");
  await mkdir(artifactDir, { recursive: true });
  await writeFile(
    script,
    `import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.env.HOME+'/.pixcode/v2/tasks-index.sqlite');
db.exec('PRAGMA busy_timeout=5000');
if(process.argv[2]==='conflict') {
 const first=db.prepare('SELECT * FROM tasks WHERE task_id=?').get(process.argv[3]);
 const second=db.prepare('SELECT * FROM tasks WHERE task_id=?').get(process.argv[4]);
 if(!first||!second||first.workspace_key===second.workspace_key)throw new Error('The old program did not generate separate route history');
 db.prepare('UPDATE tasks SET meta_json=? WHERE workspace_key=? AND task_id=?').run(JSON.stringify({...JSON.parse(first.meta_json),cronAutomationId:'guide-conflict-a'}),first.workspace_key,first.task_id);
 const copy={...first,workspace_key:second.workspace_key,workspace_identity:second.workspace_identity,meta_json:JSON.stringify({...JSON.parse(first.meta_json),cronAutomationId:'guide-conflict-b'})};
 const columns=Object.keys(copy);
 db.prepare('INSERT INTO tasks('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').run(...columns.map(key=>copy[key]));
}
let injected=null;
if(process.argv[2]==='conflict-sources') {
 // The second line is more active and becomes canonical without the task; the first line contradicts the identity of the same task that synthesizes the third line.
 const first=db.prepare('SELECT * FROM tasks WHERE task_id=?').get(process.argv[3]);
 const second=db.prepare('SELECT * FROM tasks WHERE task_id=?').get(process.argv[4]);
 if(!first||!second||first.workspace_key===second.workspace_key)throw new Error('The old program did not generate separate route history');
 if(second.updated_at<=first.updated_at)throw new Error('The second route must be more recently active before it is selected as canonical');
 const sourceKey=first.workspace_key.replace(/^remote:ssh:[^:]+:/,'remote:ssh:history-route-c.example:');
 const meta=JSON.parse(first.meta_json);
 db.prepare('UPDATE tasks SET meta_json=? WHERE workspace_key=? AND task_id=?').run(JSON.stringify({...meta,cronAutomationId:'guide-conflict-a'}),first.workspace_key,first.task_id);
 const copy={...first,workspace_key:sourceKey,workspace_identity:sourceKey,meta_json:JSON.stringify({...meta,...('workspaceIdentity' in meta?{workspaceIdentity:sourceKey}:{}),cronAutomationId:'guide-conflict-c'})};
 const columns=Object.keys(copy);
 db.prepare('INSERT INTO tasks('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').run(...columns.map(key=>copy[key]));
 injected={canonicalKey:second.workspace_key,sourceKeys:[first.workspace_key,sourceKey].sort()};
}
const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>row.name));
const hasProject= db.prepare('PRAGMA table_info(tasks)').all().some(row=>row.name==='project_id');
const result={injected,tasks:db.prepare('SELECT task_id,workspace_key,'+(hasProject?'project_id':'NULL AS project_id')+' FROM tasks').all(),projects:tables.has('projects')?db.prepare('SELECT project_id,name FROM projects WHERE deleted=0').all():[],roots:tables.has('project_roots')?db.prepare('SELECT project_id,root_path FROM project_roots').all():[],aliases:tables.has('workspace_alias')?db.prepare('SELECT * FROM workspace_alias').all():[],ledgers:tables.has('workspace_migration_ledger')?db.prepare('SELECT * FROM workspace_migration_ledger').all():[],conflicts:tables.has('workspace_migration_conflicts')?db.prepare('SELECT task_id,source_key,canonical_key FROM workspace_migration_conflicts').all():[]};
db.close();process.stdout.write(JSON.stringify(result));\n`,
  );
  const remoteRoot = "/home/" + config.username + "/r3-workspace-a/.pixcode-e2e/history-fixture";
  expect((await runSSHCommand(config, `mkdir -p '${remoteRoot}'`)).code).toBe(0);
  await uploadSSHFixtureFile(config, script, `${remoteRoot}/history-store.mjs`);
  // Conflicts must be injected after the old program is stopped and before the current program is started; the old main chain does not have a Server runtime and cannot be migrated first.
  const node = mode.startsWith("conflict")
    ? await prepareSSHHistoryFixtureNode(config, remoteRoot)
    : `${JSON.parse((await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"')).stdout).releaseDir}/runtime/node`;
  const result = await runSSHCommand(
    config,
    `'${node}' '${remoteRoot}/history-store.mjs' '${mode}' '${firstId}' '${secondId}'`,
  );
  expect(result.code).toBe(0);
  return JSON.parse(result.stdout) as {
    injected: { canonicalKey: string; sourceKeys: string[] } | null;
    tasks: Array<{ task_id: string; workspace_key: string; project_id: string | null }>;
    projects: Array<{ project_id: string; name: string }>;
    roots: Array<{ project_id: string; root_path: string }>;
    aliases: unknown[];
    ledgers: Array<{
      migration_id: string;
      canonical_key: string;
      status: string;
      path: string;
      phase: string | null;
      updated_at: number;
    }>;
    conflicts: Array<{ task_id: string; source_key: string; canonical_key: string }>;
  };
}

async function listMigrationBackups(config: SSHConnectionConfig): Promise<string> {
  const result = await runSSHCommand(
    config,
    'find "$HOME/.pixcode/server/migration-backups" -name tasks-index.sqlite -type f 2>/dev/null || true',
  );
  return result.stdout.trim();
}

async function openCurrentDirectory(
  config: SSHConnectionConfig,
  path: string,
  negative = false,
  historyTaskIds: string[] = [],
) {
  await openRemoteProjectSelection();
  await clickTestIdByWebDriver(TID_REMOTE_KIND_SSH);
  await fillSSHPasswordSettings(config);
  await clickLastEnabledSSHDialogButton(MARKER);
  await waitForSSHDirectoryStep(MARKER);
  if (!historyTaskIds.length) {
    await selectSSHRemoteDirectory(path, MARKER, { waitForDialogClose: !negative });
    return;
  }
  // Creating a new project in the same directory will generate "(2)" and leave the old history in the original project. Rejoin the original project according to the actual migration results.
  // Task ownership verification is retained; a new draft cannot be created to replace the opening of historical tasks.
  const store = await readHistoryStore(config);
  const ids = new Set<string>();
  for (const taskId of historyTaskIds) {
    const tasks = store.tasks.filter((task) => task.task_id === taskId);
    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks) {
      if (!task.project_id)
        throw new Error(`${MARKER}: Legacy task ${taskId} did not migrate its project attribution`);
      ids.add(task.project_id);
    }
  }
  let first = true;
  for (const id of ids) {
    const project = store.projects.find((project) => project.project_id === id);
    if (
      !project ||
      !store.roots.some((root) => root.project_id === id && root.root_path === path)
    ) {
      throw new Error(`${MARKER}: Legacy task project or original directory is missing`);
    }
    if (!first) await openSSHSourceDirectory(config, MARKER);
    first = false;
    await browser.waitUntil(
      () =>
        browser.execute((name) => {
          const buttons = [
            ...document.querySelectorAll<HTMLButtonElement>('[data-testid="remote-project-pick"]'),
          ].filter((button) => button.textContent?.trim() === name && !button.disabled);
          if (buttons.length !== 1) return false;
          buttons[0]!.click();
          return true;
        }, project.name),
      {
        timeout: 30_000,
        timeoutMsg: `${MARKER}: Remote project list did not show the original project`,
      },
    );
    const row = $(`[data-project-id=${JSON.stringify(id)}]`);
    await row.waitForDisplayed();
    const toggle = row.$('[data-testid="virtual-project-toggle"]');
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
}

async function selectMigratedTask(taskId: string, facts: Record<string, unknown>) {
  const taskTestId = testId(TID_TASK_ITEM, taskId);
  const selector = `[data-testid=${JSON.stringify(taskTestId)}]`;
  const rows = await browser.execute(
    (selector) =>
      [...document.querySelectorAll<HTMLElement>(selector)]
        .filter((row) => row.getClientRects().length > 0)
        .map((row) => {
          const project = row.closest<HTMLElement>("[data-project-id]");
          return {
            projectId: project?.dataset.projectId,
            identity: project?.dataset.projectWorkspaceIdentity,
            connectionState: project?.dataset.connectionState,
          };
        }),
    selector,
  );
  facts.migratedTaskNavigation = { taskId, rows };
  expect(rows).toHaveLength(1);
  expect(rows[0]?.projectId).toBeTruthy();
  const row = $(`[data-project-id=${JSON.stringify(rows[0]!.projectId)}]`).$(selector);
  // Preserve true old task identity; pointer clicks on visible lines within the project disambiguate old cache lines or DOM clicks.
  await row.click();
  try {
    await waitForV4Pane(
      (pane) => pane.sessionId === taskId,
      `${MARKER}: Migrated original task did not open`,
    );
  } finally {
    facts.migratedTaskNavigation = {
      taskId,
      rows,
      after: await browser.execute(() => {
        const state = (
          window as Window & {
            __pixcodeTabStoreE2E?: {
              getState(): {
                activeWorkspaceIdentity?: string | null;
                tabs?: Array<{ workspaceIdentity?: string; remoteSessionId?: string }>;
              };
            };
          }
        ).__pixcodeTabStoreE2E?.getState();
        return {
          activeIdentity: state?.activeWorkspaceIdentity,
          tabs: state?.tabs?.map((tab) => ({
            identity: tab.workspaceIdentity,
            sessionId: tab.remoteSessionId,
          })),
          panes: [...document.querySelectorAll<HTMLElement>('[data-testid^="v4-session-pane-"]')]
            .filter((pane) => pane.getClientRects().length > 0)
            .map((pane) => ({ id: pane.dataset.testid, sessionId: pane.dataset.sessionId })),
        };
      }),
    };
  }
}

describe(`${MARKER}: staging natural-history upgrade and rollback`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = { scenario, stagingCommit: STAGING_COMMIT };
  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(join(artifactDir, "upgrade-history.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it(`SSH-GUIDE-HISTORY ${scenario}: history created by the old program opens and continues in the current version, and single-route rollback still works`, async function () {
    this.timeout(25 * 60_000);
    const stagingBase = process.env.R3_STAGING_SERVER_BASE;
    if (!stagingBase)
      throw new Error("BLOCKED_ENV: requires verified staging Desktop, Server, and Agent builds");
    expect((await readFile(join(stagingBase, ".deployed-commit"), "utf8")).trim()).toBe(
      STAGING_COMMIT,
    );
    await readFile(join(stagingBase, "packages/desktop/out/main/index.js"));
    const prepared = await prepareSSHLifecycle(MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const currentBase = resolve(import.meta.dirname, "../../../../../../../../..");
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: () => replaceRunApplication(stagingBase),
    });
    await waitForRendererAfterColdRestart(MARKER);
    const first = await createStagingHistory(
      prepared.config,
      provider,
      "A",
      prepared.config.workspacePaths[0],
    );
    const histories = [first];
    if (scenario !== "single")
      histories.push(
        await createStagingHistory(
          { ...prepared.config, host: "localhost" },
          provider,
          "B",
          prepared.config.workspacePaths[0],
        ),
      );
    facts.stagingHistories = histories.map((task) => ({
      identity: task.identity,
      taskId: task.taskId,
      prompt: task.firstPrompt,
    }));
    await browser.saveScreenshot(join(artifactDir, "staging-history.png"));

    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        if (conflictScenario)
          facts.syntheticConflict = await readHistoryStore(
            prepared.config,
            scenario,
            first.taskId,
            histories[1]!.taskId,
          );
        await replaceRunApplication(currentBase);
      },
    });
    await waitForRendererAfterColdRestart(MARKER);
    if (conflictScenario) {
      // The identity conflict is synthesized based on the natural history of two old programs; it is only used for stable verification conflict processing and does not pretend to be natural duplicate data.
      await openCurrentDirectory(prepared.config, prepared.config.workspacePaths[1]);
      await openCurrentDirectory(prepared.config, first.workspacePath, true);
      await browser.waitUntil(
        async () => /冲突|conflict/iu.test(await $('[data-testid="ssh-error"]').getText()),
        { timeout: 60_000 },
      );
      await browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        )
          // Merge-conflict action labels below are zh-CN locale copy.
          .find((button) => button.innerText.trim() === "关闭")
          ?.click(),
      );
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            // RDUX-13: The connection history reminder is in the device row expansion area; only the warning icon and quantity are displayed on the row. Expand the collapsed device row first.
            for (const toggle of document.querySelectorAll<HTMLElement>(
              '[data-source-server-toggle][aria-expanded="false"]',
            ))
              toggle.click();
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>("[data-settings-content-frame] button"),
            ).find((button) => button.innerText.includes("连接历史需要处理"));
            button?.click();
            return Boolean(button);
          }),
        { timeout: 30_000 },
      );
      const beforeRetry = await readHistoryStore(prepared.config);
      const backupsBeforeRetry = await listMigrationBackups(prepared.config);
      // Keep evidence first and then make assertions. In case of failure, you can distinguish scenario degradation, repeated account creation and backup.
      facts.conflictBeforeRetry = { beforeRetry, backupsBeforeRetry };
      expect(beforeRetry.ledgers.some((ledger) => ledger.status === "failed")).toBe(true);
      const injected = (facts.syntheticConflict as Awaited<ReturnType<typeof readHistoryStore>>)
        .injected;
      if (injected) {
        // Prevent the scenario from degenerating into a canonical/source conflict: the canonical must be the second line that does not contain the task.
        expect([...new Set(beforeRetry.ledgers.map((ledger) => ledger.canonical_key))]).toEqual([
          injected.canonicalKey,
        ]);
      }
      // Identity conflicts must be discovered before creating accounts and backing up: only the same failed ledger will be reused if opened repeatedly, and the two databases will not be copied.
      expect({ ledgers: beforeRetry.ledgers.length, backupsBeforeRetry }).toEqual({
        ledgers: 1,
        backupsBeforeRetry: "",
      });
      if (injected) {
        expect(beforeRetry.conflicts).toEqual([
          {
            task_id: first.taskId,
            source_key: injected.sourceKeys[1],
            canonical_key: injected.canonicalKey,
          },
        ]);
      }
      await browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLButtonElement>("[data-settings-content-frame] button"),
        )
          .find((button) => button.innerText.trim() === "重试合并")
          ?.click(),
      );
      await browser.waitUntil(
        async () => /冲突|conflict/iu.test(await $("[data-settings-content-frame]").getText()),
        { timeout: 30_000 },
      );
      let afterRetry = beforeRetry;
      const originalLedgerUpdated = () =>
        afterRetry.ledgers.some(
          (row) =>
            row.status === "failed" &&
            row.updated_at >
              (beforeRetry.ledgers.find((old) => old.migration_id === row.migration_id)
                ?.updated_at ?? Infinity),
        );
      // The error text can still be the old result; the ledger must be observed for actual retry writes to avoid empty hits being mistakenly counted as overwrites.
      // Creating a new ledger is also counted as a write. The evidence is left first and then asserted. In case of failure, "not retried" and "repeated account creation" can be distinguished.
      await browser.waitUntil(
        async () => {
          afterRetry = await readHistoryStore(prepared.config);
          return (
            originalLedgerUpdated() || afterRetry.ledgers.length !== beforeRetry.ledgers.length
          );
        },
        {
          timeout: 30_000,
          timeoutMsg: `${MARKER}: Clicking retry did not write to the migration ledger`,
        },
      );
      const backupsAfterRetry = await listMigrationBackups(prepared.config);
      facts.conflictRetry = { beforeRetry, afterRetry, backupsBeforeRetry, backupsAfterRetry };
      expect(afterRetry.tasks).toEqual(beforeRetry.tasks);
      expect(afterRetry.ledgers.map((ledger) => ledger.migration_id)).toEqual(
        beforeRetry.ledgers.map((ledger) => ledger.migration_id),
      );
      expect(originalLedgerUpdated()).toBe(true);
      expect(backupsAfterRetry).toBe("");
      await browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLButtonElement>("[data-settings-content-frame] button"),
        )
          .find((button) => button.innerText.trim() === "放弃合并")
          ?.click(),
      );
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
            ).find(
              (button) => /放弃|保留|Abandon|Keep/iu.test(button.innerText) && !button.disabled,
            );
            button?.click();
            return Boolean(button);
          }),
        { timeout: 15_000 },
      );
      let afterAbandon = afterRetry;
      await browser.waitUntil(
        async () => {
          afterAbandon = await readHistoryStore(prepared.config);
          return afterAbandon.ledgers.some((ledger) => ledger.status === "abandoned");
        },
        { timeout: 30_000 },
      );
      expect(afterAbandon.tasks).toEqual(beforeRetry.tasks);
      facts.conflictReportAndRecovery = { beforeRetry, afterRetry, afterAbandon };
      await browser.saveScreenshot(join(artifactDir, "conflict-abandoned.png"));
      expect((await readSettings()).sourceServers?.length).toBeGreaterThan(0);
      return;
    }
    // The upgraded reserved tabs may be waiting for processing, and there is no pane to create drafts; continue the original directory intention from the project entry.
    await openCurrentDirectory(
      prepared.config,
      first.workspacePath,
      false,
      histories.map((task) => task.taskId),
    );
    await selectMigratedTask(first.taskId, facts);
    const upgraded = await waitForRemoteTab({
      caseMarker: MARKER,
      expectedPath: first.workspacePath,
    });
    expect(parseRemoteWorkspaceIdentity(upgraded.workspaceIdentity!)?.sourceServerId).toBeTruthy();
    for (const task of histories) {
      if (task.taskId !== first.taskId) await selectMigratedTask(task.taskId, facts);
      // The taskId is released first during session switching, and the historical text is loaded later; wait according to the visible text, and the history will be lost if the empty array cannot be read immediately.
      await waitForV4TimelineContaining(task.firstPrompt, 60_000);
      expect(
        (await getV4Messages("user")).some((message) => message.text?.includes(task.firstPrompt)),
      ).toBe(true);
      task.identity = upgraded.workspaceIdentity!;
      task.remoteSessionId = upgraded.remoteSessionId!;
      await sendSSHFollowTurn(task, MARKER, histories.find((other) => other !== task)?.firstPrompt);
    }
    facts.currentHistoriesContinued = histories.map((task) => task.taskId);
    if (scenario === "merge") {
      const store = await readHistoryStore(prepared.config);
      expect(store.ledgers.some((ledger) => ledger.status === "completed")).toBe(true);
      const backups = await runSSHCommand(
        prepared.config,
        'find "$HOME/.pixcode/server/migration-backups" -name tasks-index.sqlite -type f',
      );
      expect(backups.stdout.trim()).not.toBe("");
      facts.mergeLedgerAndBackups = store;
    }
    await browser.saveScreenshot(join(artifactDir, "upgraded-history.png"));
    if (scenario === "single" || scenario === "merge") {
      await reloadElectronSessionPreservingBrowserProfile(browser, {
        afterElectronProcessExit: () => replaceRunApplication(stagingBase),
      });
      await waitForRendererAfterColdRestart(MARKER);
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      // Returning to the main interface is still done by the actual old UI; the settings page is used to prove that the old application has been started, and the current page is not retained to pretend to go back.
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"));
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
      // The old version does not have the new version of Source to start silent reconnection. After rolling back, you must actually connect to the original directory according to the old user process and check the history.
      // The project DOM after rollback belongs to the old program; only the old version of the draft is required for connection, and the new version of the project line helper cannot be reused.
      await startNewV4Draft();
      await openStagingDirectory(prepared.config, first.workspacePath);
      await waitForRemoteTab({
        caseMarker: MARKER,
        expectedIdentity: buildRemoteWorkspaceIdentity(first.workspacePath, {
          kind: "ssh",
          host: prepared.config.host,
          port: prepared.config.port,
          username: prepared.config.username,
        }),
        expectedPath: first.workspacePath,
      });
      if (scenario === "single") {
        await selectV4TaskById(first.taskId);
        await waitForV4TimelineContaining(first.firstPrompt, 60_000);
        expect(
          (await getV4Messages("user")).some((message) =>
            message.text?.includes(first.firstPrompt),
          ),
        ).toBe(true);
        const marker = `${MARKER}_ROLLBACK_FOLLOW_PROMPT`;
        await sendV4PromptAndWaitAccepted(
          `${marker}: reply with only SSH_UPGRADE_HISTORY_REPLY`,
          marker,
          "Cannot continue the original task after rollback",
        );
        await waitForV4ConversationState(
          (state) => state.taskId === first.taskId && state.state === "idle",
          "Continuation after rollback did not complete",
        );
        facts.rollbackContinued = true;
      } else {
        // Multi-threading allows the old view to lack merged history, but the actual rollback read cannot delete the merged original task data.
        const visibleIds = () =>
          browser.execute(() =>
            Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="task-item-"]')).map(
              (item) => item.dataset.testid!.slice("task-item-".length),
            ),
          );
        facts.rollbackFirstRouteVisibleTaskIds = await visibleIds();
        await browser.saveScreenshot(join(artifactDir, "merged-rollback-first-route.png"));
        await startNewV4Draft();
        await openStagingDirectory({ ...prepared.config, host: "localhost" }, first.workspacePath);
        await waitForRemoteTab({
          caseMarker: MARKER,
          expectedIdentity: buildRemoteWorkspaceIdentity(first.workspacePath, {
            kind: "ssh",
            host: "localhost",
            port: prepared.config.port,
            username: prepared.config.username,
          }),
          expectedPath: first.workspacePath,
        });
        facts.rollbackOtherRouteVisibleTaskIds = await visibleIds();
        const afterRollback = await readHistoryStore(prepared.config);
        for (const task of histories)
          expect(afterRollback.tasks.some((row) => row.task_id === task.taskId)).toBe(true);
        facts.mergedDataPreservedAfterActualRollback = afterRollback;
        await browser.saveScreenshot(join(artifactDir, "merged-rollback-other-route.png"));
      }
    }
  });
});
