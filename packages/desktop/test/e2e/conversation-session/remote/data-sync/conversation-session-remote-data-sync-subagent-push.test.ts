import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_PROMPT_SUGGESTION_OPTION,
  TID_PROMPT_SUGGESTION_PANEL,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteContainerFile,
  readRemoteDockerContainer,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-09: Settings → Data Synchronization → Device → Push Sub-Agent (docs/remote/data-sync.md "Sub-Agent").
// Subagent via new synchronization channel user-config-sync Push bytes of the original file; used for remote assertion docker exec read container ~/.pixcode/agents.
const CASE_MARKER = "E2E_DSYNC_09_SUBAGENT_PUSH";
const AGENT_NAME = "E2E-DSync-Agent";
const AGENT_KEY = AGENT_NAME.toLowerCase();
const AGENT_FILE = "e2e-dsync-agent.md";
const REMOTE_AGENTS = "/home/dev/.pixcode/agents";
const DEPENDENCY_SKILL = "e2e-dsync-skill";
const DEPENDENCY_MCP = "e2e-dsync-mcp";
// The dependency hint below is zh-CN locale UI copy asserted against the row.
const DEPENDENCY_HINT = `远端缺少 MCP：${DEPENDENCY_MCP}；远端缺少技能：${DEPENDENCY_SKILL}`;
// DSYNC-09-02: A slash (/) for a remote project that has been opened after a push suggests that a new child agent (R6) should appear. Both names match the same query.
// Subagent candidates are only in the / panel (SlashCommandPlugin → useSubagents), and the @ panel does not list subagents.
const SLASH_AGENT_NAME = "E2E-DSync-Slash";
const SLASH_AGENT_KEY = SLASH_AGENT_NAME.toLowerCase();
const SLASH_AGENT_FILE = "e2e-dsync-slash.md";
const SLASH_QUERY = "/E2E-DSync";

// DSYNC-09-03: Model overrides for built-in agents (Ticket 20) pushed as entries for subagent classification. Synchronization does not verify the remote provider,
// The use case only asserts the row status and the remote status file, and the provider does not need to exist on the remote side.
const EXPLORE_KEY = "built-in:built-in:explore";
const GENERAL_KEY = "built-in:built-in:general-purpose";
const REMOTE_STATE_FILE = "/home/dev/.pixcode/v2/agents-state.json";
const OVERRIDE_PROVIDER = "e2e-dsync-provider";
const EXPLORE_LOCAL = {
  providerId: OVERRIDE_PROVIDER,
  modelId: "e2e-dsync-explore-model",
  options: { reasoningLevel: "high" },
};
const GENERAL_LOCAL = { providerId: OVERRIDE_PROVIDER, modelId: "e2e-dsync-general-local" };
const GENERAL_REMOTE = {
  providerId: OVERRIDE_PROVIDER,
  modelId: "e2e-dsync-general-remote",
  options: { reasoningLevel: "low" },
};
const GENERAL_REMOTE_CHANGED = {
  providerId: OVERRIDE_PROVIDER,
  modelId: "e2e-dsync-general-changed",
};
// Other fields that already exist on the remote end: Pushing only changes the items selected in builtInModelSelectionOverrides, and these must be retained as they are.
const REMOTE_OTHER_FIELDS = {
  disabledAgentIds: ["user:user:e2e-dsync-remote-only"],
  pluginAgentModelSelectionOverrides: {
    "plugin:e2e-dsync@example:reviewer": {
      providerId: OVERRIDE_PROVIDER,
      modelId: "e2e-dsync-plugin-model",
    },
  },
  "x-e2e-marker": CASE_MARKER,
};

// With models, tools, skills, MCP, memory and an unknown field: saving the form will lose the unknown field, and synchronization according to the original file must be retained as it is.
// Dependency prompt (Ticket 12): e2e-dsync-skill / e2e-dsync-mcp is only in the local user list, not in the container, you should be prompted;
// e2e-dsync-builtin There is no user list at both ends (equivalent to built-in or plug-in provision), and no prompt is given. The prompt does not affect checking and pushing.
const AGENT_CONTENT = [
  "---",
  `name: ${AGENT_NAME}`,
  "description: Reviews data sync changes",
  "model: account:example-provider/example-model",
  "thoughtLevel: high",
  "tools: [Read, Grep, Glob]",
  `skills: [${DEPENDENCY_SKILL}, e2e-dsync-builtin]`,
  `mcpServers: [${DEPENDENCY_MCP}, e2e-dsync-builtin]`,
  "memory: user",
  `x-e2e-marker: ${CASE_MARKER} # keep comment`,
  "---",
  "Review the change carefully.",
  "",
].join("\n");

/** Local user-level skills and MCP: The dependency referenced by the sub-agent exists on the local machine, and will only prompt if the remote end lacks it. */
async function writeLocalDependencies(home: string): Promise<void> {
  const skillDir = join(home, ".pixcode", "skills", DEPENDENCY_SKILL);
  await mkdir(skillDir, { recursive: true });
  await writeFile(
    join(skillDir, "SKILL.md"),
    `---\nname: ${DEPENDENCY_SKILL}\ndescription: dependency for data sync e2e\n---\nBody\n`,
  );
  const cliDir = join(home, ".pixcode", "cli");
  await mkdir(cliDir, { recursive: true });
  await writeFile(
    join(cliDir, "config.json"),
    `${JSON.stringify(
      { mcp: { servers: { [DEPENDENCY_MCP]: { command: "node", args: ["-e", "0"] } } } },
      null,
      2,
    )}\n`,
  );
}

async function readRowState(key: string) {
  return await browser.execute((rowTestId) => {
    const row = document.querySelector<HTMLButtonElement>(`[data-testid="${rowTestId}"]`);
    return row
      ? {
          status: row.dataset.syncStatus ?? null,
          checked: row.getAttribute("aria-checked"),
          text: row.textContent ?? "",
        }
      : null;
  }, `remote-sync-row-${key}`);
}

async function readRowTargetModel(key: string) {
  return await browser.execute(
    (testId) => document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null,
    `remote-sync-row-target-model-${key}`,
  );
}

async function readRowError(key: string) {
  return await browser.execute(
    (testId) => document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null,
    `remote-sync-row-error-${key}`,
  );
}

async function writeLocalAgentState(home: string, state: unknown): Promise<void> {
  const stateDir = join(home, ".pixcode", "v2");
  await mkdir(stateDir, { recursive: true });
  await writeFile(join(stateDir, "agents-state.json"), `${JSON.stringify(state, null, 2)}\n`);
}

async function readRemoteAgentState(container: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readRemoteContainerFile(container, REMOTE_STATE_FILE)) as Record<
    string,
    unknown
  >;
}

async function readRowHint(key: string) {
  return await browser.execute(
    (hintTestId) => document.querySelector(`[data-testid="${hintTestId}"]`)?.textContent ?? null,
    `remote-sync-row-hint-${key}`,
  );
}

async function waitForRowHint(key: string, hint: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readRowHint(key)) === hint, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
}

/** Settings → Data synchronization → Only online device → Open the synchronization pop-up window. */
async function openDataSyncDialog(): Promise<void> {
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
  await clickTestIdByDom("remote-sync-device-action");
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
}

/** Close the synchronization pop-up window and settings page, and return to the current (remote) tab. */
async function closeDataSyncDialogAndSettings(): Promise<void> {
  // The close button is only in the bottom bar of the overview page.
  await clickTestIdByDom("remote-sync-tab-overview", { timeout: 30_000 });
  await clickTestIdByDom("remote-sync-close", { timeout: 30_000 });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 30_000 });
  await browser.waitUntil(
    async () => !(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isDisplayed()),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Settings page did not close` },
  );
}

/** The input box suggests the text of the sub-agent candidate in the panel; returns null when the panel is not open. */
async function readSubagentSuggestions(): Promise<string[] | null> {
  return await browser.execute(
    (panelTestId, optionPrefix) => {
      if (!document.querySelector(`[data-testid="${panelTestId}"]`)) return null;
      return Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${optionPrefix}-"]`))
        .filter((option) => (option.dataset.optionId ?? "").startsWith("subagent:"))
        .map((option) => option.textContent ?? "");
    },
    TID_PROMPT_SUGGESTION_PANEL,
    TID_PROMPT_SUGGESTION_OPTION,
  );
}

/** Enter /query in the input box of the current remote project and wait for the sub-agent candidate to contain name. */
async function waitForSubagentSuggestion(name: string, timeoutMsg: string): Promise<string[]> {
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, SLASH_QUERY, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Remote project has no usable input box`,
  });
  let suggestions: string[] | null = null;
  await browser
    .waitUntil(
      async () => {
        suggestions = await readSubagentSuggestions();
        return Boolean(suggestions?.some((text) => text.includes(name)));
      },
      { timeout: 30_000, interval: 500 },
    )
    .catch((error: unknown) => {
      throw new Error(
        `${CASE_MARKER}: ${timeoutMsg}; current suggestions=${JSON.stringify(suggestions)}`,
        {
          cause: error,
        },
      );
    });
  return suggestions ?? [];
}

async function waitForRowStatus(key: string, status: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readRowState(key))?.status === status, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
  return (await readRowState(key))!;
}

describe(`${CASE_MARKER}: data sync page pushes subagents`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-09-01 Push sub-agent with model and tool configuration, the remote file bytes are consistent with the local machine", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    const localHome = getE2EAppDataPaths().homeDir;
    const localAgents = join(localHome, ".pixcode", "agents");
    await mkdir(localAgents, { recursive: true });
    await writeFile(join(localAgents, AGENT_FILE), AGENT_CONTENT);
    await writeLocalDependencies(localHome);

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });

    await openDataSyncDialog();

    // There is a row of sub-agents in the overview; after entering the category page, this item is "Push" and is checked by default.
    await waitForTestIdByDom("remote-sync-overview-subagents", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Overview has no subagents row`,
    });
    await clickTestIdByDom("remote-sync-tab-subagents");
    const row = await waitForRowStatus(AGENT_KEY, "push", "Local subagent did not show as 'Push'");
    expect(row.checked).toBe("true");
    expect(row.text).toContain(AGENT_NAME);
    // After the loading of MCP and skill classification is completed, the inline merge shows the dependencies that are present on the local machine and missing on the remote end; there is no prompt for dependencies that are not available on both ends.
    // The prompt does not change the row status and is checked by default.
    await waitForRowHint(
      AGENT_KEY,
      DEPENDENCY_HINT,
      "Subagent did not show the missing-dependency hint",
    );
    expect((await readRowState(AGENT_KEY))?.checked).toBe("true");

    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await waitForRowStatus(AGENT_KEY, "synced", "Subagent did not become 'Synced' after push");
    // The dependency has not yet been pushed: the prompt is retained and the push is not blocked.
    expect(await readRowHint(AGENT_KEY)).toBe(DEPENDENCY_HINT);

    const local = await readFile(join(localAgents, AGENT_FILE), "utf-8");
    expect(await readRemoteContainerFile(container, `${REMOTE_AGENTS}/${AGENT_FILE}`)).toBe(local);
    expect(local).toBe(AGENT_CONTENT);
  });

  it("DSYNC-09-02 After pushing, the opened remote project input / can see the new child agent", async function () {
    this.timeout(10 * 60_000);
    const localAgents = join(getE2EAppDataPaths().homeDir, ".pixcode", "agents");
    await writeFile(
      join(localAgents, SLASH_AGENT_FILE),
      `---\nname: ${SLASH_AGENT_NAME}\ndescription: ${CASE_MARKER} slash\n---\nSlash prompt.\n`,
    );

    // Let the remote project's / suggestions be loaded and cached first: The sub-agent pushed by 09-01 is listed, but the new sub-agent is not yet available.
    await closeDataSyncDialogAndSettings();
    const before = await waitForSubagentSuggestion(
      AGENT_NAME,
      "The opened remote project's slash suggestions are missing the subagent pushed on 09-01",
    );
    expect(before.some((text) => text.includes(SLASH_AGENT_NAME))).toBe(false);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");

    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    const row = await waitForRowStatus(
      SLASH_AGENT_KEY,
      "push",
      "New subagent did not show as 'Push'",
    );
    expect(row.checked).toBe("true");
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await waitForRowStatus(
      SLASH_AGENT_KEY,
      "synced",
      "New subagent did not become 'Synced' after push",
    );

    // Do not reopen the project: new sub-agents will appear directly in / suggestions for the same remote project.
    await closeDataSyncDialogAndSettings();
    await waitForSubagentSuggestion(
      SLASH_AGENT_NAME,
      "The remote project's slash suggestions are missing the new subagent after push",
    );
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");
  });

  it("DSYNC-09-03 Push the model coverage of the built-in sub-agent, only change the selected coverage and retain other remote fields", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const localHome = getE2EAppDataPaths().homeDir;
    await writeLocalAgentState(localHome, {
      disabledAgentIds: [],
      builtInModelSelectionOverrides: { Explore: EXPLORE_LOCAL, "general-purpose": GENERAL_LOCAL },
      pluginAgentModelSelectionOverrides: {},
    });
    await writeRemoteContainerFile(
      container,
      REMOTE_STATE_FILE,
      `${JSON.stringify(
        {
          ...REMOTE_OTHER_FIELDS,
          builtInModelSelectionOverrides: { "general-purpose": GENERAL_REMOTE },
        },
        null,
        2,
      )}\n`,
    );

    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    // Only covered on this machine: "Push" is checked by default, and the description line is the model and inference gear of this machine.
    const explore = await waitForRowStatus(
      EXPLORE_KEY,
      "push",
      "Explore override did not show as 'Push'",
    );
    expect(explore.checked).toBe("true");
    expect(explore.text).toContain("Explore");
    // Subagent summary copy below is zh-CN locale text.
    expect(explore.text).toContain("内置 · 模型 e2e-dsync-explore-model · 推理档位 high");
    // The two ends are different: "Difference" is not checked by default, indicating that the current model of the remote end is displayed below.
    const general = await waitForRowStatus(
      GENERAL_KEY,
      "difference",
      "general-purpose override did not show as 'Difference'",
    );
    expect(general.checked).toBe("false");
    expect(general.text).toContain("内置 · 模型 e2e-dsync-general-local");
    expect(await readRowTargetModel(GENERAL_KEY)).toBe(
      "远端：e2e-dsync-general-remote · 推理档位 low",
    );
    expect(await readRowTargetModel(EXPLORE_KEY)).toBeNull();

    // After the list is loaded, the remote end changes the general-purpose: override returns conflict, does not write, and Explore is created as usual.
    await clickTestIdByDom(`remote-sync-row-${GENERAL_KEY}`);
    await browser.waitUntil(async () => (await readRowState(GENERAL_KEY))?.checked === "true", {
      timeout: 10_000,
      timeoutMsg: `${CASE_MARKER}: general-purpose row was not checked`,
    });
    await writeRemoteContainerFile(
      container,
      REMOTE_STATE_FILE,
      `${JSON.stringify(
        {
          ...REMOTE_OTHER_FIELDS,
          builtInModelSelectionOverrides: { "general-purpose": GENERAL_REMOTE_CHANGED },
        },
        null,
        2,
      )}\n`,
    );
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await waitForRowStatus(
      EXPLORE_KEY,
      "synced",
      "Explore override did not become 'Synced' after push",
    );
    await browser.waitUntil(
      async () => (await readRowError(GENERAL_KEY)) === "远端已变化，请刷新后重试",
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: general-purpose did not report that the remote changed`,
      },
    );
    let remote = await readRemoteAgentState(container);
    expect(remote.builtInModelSelectionOverrides).toEqual({
      Explore: EXPLORE_LOCAL,
      "general-purpose": GENERAL_REMOTE_CHANGED,
    });
    // List reloads after push: diff line shows the new model on the remote side.
    await browser.waitUntil(
      async () => (await readRowTargetModel(GENERAL_KEY)) === "远端：e2e-dsync-general-changed",
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Difference row did not show the remote's new model`,
      },
    );

    // After pushing, refresh the check box to retain the failed items, and directly push again to overwrite the remote end; both rows are "synchronized", and other fields on the remote end are retained as they are.
    expect((await readRowState(GENERAL_KEY))?.checked).toBe("true");
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await waitForRowStatus(
      GENERAL_KEY,
      "synced",
      "general-purpose did not become 'Synced' after overwrite",
    );
    expect(await readRowTargetModel(GENERAL_KEY)).toBeNull();
    remote = await readRemoteAgentState(container);
    expect(remote.builtInModelSelectionOverrides).toEqual({
      Explore: EXPLORE_LOCAL,
      "general-purpose": GENERAL_LOCAL,
    });
    expect(remote.disabledAgentIds).toEqual(REMOTE_OTHER_FIELDS.disabledAgentIds);
    expect(remote.pluginAgentModelSelectionOverrides).toEqual(
      REMOTE_OTHER_FIELDS.pluginAgentModelSelectionOverrides,
    );
    expect(remote["x-e2e-marker"]).toBe(CASE_MARKER);

    // Clear Explore coverage locally (inherit the default): Explore is no longer listed after reopening the pop-up window, and the remote coverage remains unchanged.
    await writeLocalAgentState(localHome, {
      disabledAgentIds: [],
      builtInModelSelectionOverrides: { "general-purpose": GENERAL_LOCAL },
      pluginAgentModelSelectionOverrides: {},
    });
    await closeDataSyncDialogAndSettings();
    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    await waitForRowStatus(
      GENERAL_KEY,
      "synced",
      "After reopening the dialog, general-purpose did not show as 'Synced'",
    );
    expect(await readRowState(EXPLORE_KEY)).toBeNull();
    remote = await readRemoteAgentState(container);
    expect(remote.builtInModelSelectionOverrides).toEqual({
      Explore: EXPLORE_LOCAL,
      "general-purpose": GENERAL_LOCAL,
    });
  });

  it("DSYNC-09-04 After the list is loaded, the remote end is overwritten or the status file is damaged: the new one returns a conflict and does not overwrite the remote value; when it is damaged, the overwrite item fails and the file remains unchanged.", async function () {
    this.timeout(10 * 60_000);
    const container = readRemoteDockerContainer(CASE_MARKER);
    const localHome = getE2EAppDataPaths().homeDir;
    const remoteWith = (overrides: Record<string, unknown>) =>
      `${JSON.stringify({ ...REMOTE_OTHER_FIELDS, builtInModelSelectionOverrides: overrides }, null, 2)}\n`;
    // Continuing from 09-03: The local machine has both coverages, and the remote end only has general-purpose coverage (the same on both ends).
    await writeLocalAgentState(localHome, {
      disabledAgentIds: [],
      builtInModelSelectionOverrides: { Explore: EXPLORE_LOCAL, "general-purpose": GENERAL_LOCAL },
      pluginAgentModelSelectionOverrides: {},
    });
    await writeRemoteContainerFile(
      container,
      REMOTE_STATE_FILE,
      remoteWith({ "general-purpose": GENERAL_LOCAL }),
    );
    await closeDataSyncDialogAndSettings();
    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    expect(
      (await waitForRowStatus(EXPLORE_KEY, "push", "Explore did not show as 'Push'")).checked,
    ).toBe("true");
    await waitForRowStatus(GENERAL_KEY, "synced", "general-purpose did not show as 'Synced'");

    // After the list is loaded, the Explore override appears on the remote end: New (createOnly) returns a conflict and does not overwrite the remote value.
    const exploreRemote = { providerId: OVERRIDE_PROVIDER, modelId: "e2e-dsync-explore-remote" };
    await writeRemoteContainerFile(
      container,
      REMOTE_STATE_FILE,
      remoteWith({ "general-purpose": GENERAL_LOCAL, Explore: exploreRemote }),
    );
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await browser.waitUntil(
      async () => (await readRowError(EXPLORE_KEY)) === "远端已变化，请刷新后重试",
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Explore create conflict did not report that the remote changed`,
      },
    );
    // Compare by content: Existing state file migration rearranges the map and rewrites the files in a fixed order (Explore, general-purpose).
    const remote = await readRemoteAgentState(container);
    expect(remote.builtInModelSelectionOverrides).toEqual({
      "general-purpose": GENERAL_LOCAL,
      Explore: exploreRemote,
    });
    expect(remote.disabledAgentIds).toEqual(REMOTE_OTHER_FIELDS.disabledAgentIds);
    // Refresh after push: The remote end is already covered by Explore, and the row changes to "Difference" and displays the remote model.
    await waitForRowStatus(
      EXPLORE_KEY,
      "difference",
      "Explore did not become 'Difference' after the conflict",
    );
    await browser.waitUntil(
      async () => (await readRowTargetModel(EXPLORE_KEY)) === "远端：e2e-dsync-explore-remote",
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Difference row did not show the remote model after the conflict`,
      },
    );

    // Corruption of the remote state file: the list is treated as not overwritten (both items are "push"); when pushing, these items fail and the file is retained as is.
    const corrupt = "{ not json\n";
    await writeRemoteContainerFile(container, REMOTE_STATE_FILE, corrupt);
    await closeDataSyncDialogAndSettings();
    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    await waitForRowStatus(
      EXPLORE_KEY,
      "push",
      "Explore did not show as 'Push' when the state file was corrupted",
    );
    await waitForRowStatus(
      GENERAL_KEY,
      "push",
      "general-purpose did not show as 'Push' when the state file was corrupted",
    );
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    for (const key of [EXPLORE_KEY, GENERAL_KEY]) {
      await browser.waitUntil(
        async () => {
          const error = await readRowError(key);
          return Boolean(error?.startsWith("同步失败：") && error.includes("is not valid JSON"));
        },
        {
          timeout: 60_000,
          timeoutMsg: `${CASE_MARKER}: ${key} did not report the corrupted state file`,
        },
      );
    }
    expect(await readRemoteContainerFile(container, REMOTE_STATE_FILE)).toBe(corrupt);
    // Shared container for subsequent specs in the same runner: restored to no state file to prevent the remote sub-agent from always going through the built-in rollback.
    await execInRemoteContainer(container, ["rm", "-f", REMOTE_STATE_FILE]);
  });
});
