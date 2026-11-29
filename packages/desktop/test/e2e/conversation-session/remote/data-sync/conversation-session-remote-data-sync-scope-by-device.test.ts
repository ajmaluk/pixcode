import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_MCP_SERVER_ROW,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SUBAGENT_ROW,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  bringRemoteDeviceOnline,
  readRemoteContainerFile,
  readRemoteDockerContainer,
  remoteContainerPathExists,
  takeRemoteDeviceOffline,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { openScopeProjectSubmenu } from "#e2e/helpers/settings-scope-menu";

// DSYNC-15: Setting page Scope menu is grouped by device (docs/remote/data-sync.md "Scope menu is grouped by device").
// The remote "user" reads and writes through the source-settings attachment of the device and does not require opening the project; remote assertion uses docker exec.
const CASE_MARKER = "E2E_DSYNC_15_SCOPE_BY_DEVICE";
const REMOTE_AGENT = "e2e-dsync15-remote-agent";
// Remote sub-agent with explicit model and inference gear (for example, synchronized from the local machine); the remote "user" does not have a model directory.
const REMOTE_MODEL_AGENT = "e2e-dsync15-remote-model-agent";
const REMOTE_MODEL_AGENT_MODEL = "e2e-provider/e2e-model";
const REMOTE_MODEL_AGENT_THOUGHT_LEVEL = "high";
const LOCAL_AGENT = "e2e-dsync15-local-agent";
const REMOTE_COMMAND = "e2e-dsync15-remote-command";
const REMOTE_MCP = "e2e-dsync15-remote-mcp";
const LOCAL_MCP = "e2e-dsync15-local-mcp";
const LOCAL_HOOK_MARKER = "E2E_DSYNC_15_LOCAL_HOOK";
const REMOTE_HOOK_MARKER = "E2E_DSYNC_15_REMOTE_HOOK";
const HOOK_FORM = '[data-testid="hooks-form"]';
const REMOTE_HOME = "/home/dev";
const SCOPE_TRIGGER = '[data-plugin-scope-trigger="true"]';

async function openSettingsSection(section: string): Promise<void> {
  const onSettings = await browser.execute(
    (pageId) => Boolean(document.querySelector(`[data-testid="${pageId}"]`)),
    TID_SETTINGS_PAGE,
  );
  if (!onSettings) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  }
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, section), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no ${section} section`,
  });
}

async function readVisibleTriggerKey(): Promise<string | null> {
  return await browser.execute((selector) => {
    const trigger = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.getClientRects().length > 0,
    );
    return trigger?.dataset.pluginScopeKey ?? null;
  }, SCOPE_TRIGGER);
}

async function waitForScopeKey(key: string, timeoutMsg: string): Promise<void> {
  let current: string | null = null;
  await browser
    .waitUntil(
      async () => {
        current = await readVisibleTriggerKey();
        return current === key;
      },
      { timeout: 60_000, interval: 300 },
    )
    .catch((error: unknown) => {
      throw new Error(`${CASE_MARKER}: ${timeoutMsg}; current scope=${current}`, { cause: error });
    });
}

/** Radix menu requires pointerdown to be opened; only operates currently visible triggers (plugin container forceMount multiple partitions). */
async function openScopeMenu(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((selector) => {
        if (document.querySelector('[role="menuitemradio"]')) return true;
        const trigger = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
          (element) => element.getClientRects().length > 0,
        );
        trigger?.dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
        );
        return false;
      }, SCOPE_TRIGGER),
    {
      timeout: 15_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Scope menu could not be opened`,
    },
  );
}

/** Read menu: the first-level title, options and the device to which the "project" entry belongs, as well as the project after opening the `projectsDevice` submenu. */
async function readScopeMenu(projectsDevice: string) {
  await openScopeMenu();
  const menu = await browser.execute(() => ({
    headings: Array.from(
      document.querySelectorAll<HTMLElement>('[data-scope-device-heading="true"]'),
    ).map((heading) => heading.innerText.trim()),
    keys: Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')).map(
      (item) => item.dataset.pluginScopeKey ?? "",
    ),
    projectsDevices: Array.from(
      document.querySelectorAll<HTMLElement>('[data-scope-projects-trigger="true"]'),
    ).map((trigger) => trigger.dataset.scopeDevice ?? ""),
    lines: (document.querySelector<HTMLElement>('[role="menu"]')?.innerText ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  }));
  await openScopeProjectSubmenu(projectsDevice);
  const projectKeys = await browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-slot="dropdown-menu-sub-content"] [role="menuitemradio"]',
      ),
    ).map((item) => item.dataset.pluginScopeKey ?? ""),
  );
  await browser.keys(["Escape"]);
  return { ...menu, projectKeys };
}

async function selectScopeKey(key: string): Promise<void> {
  await openScopeMenu();
  const clicked = await browser.execute((expected) => {
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')).find(
      (candidate) => candidate.dataset.pluginScopeKey === expected,
    );
    item?.click();
    return Boolean(item);
  }, key);
  if (!clicked) throw new Error(`${CASE_MARKER}: Scope menu has no ${key}`);
  await waitForScopeKey(key, `Scope did not switch to ${key}`);
}

async function clickVisibleNewButton(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            'button[aria-label="新建"], button[aria-label="New"]',
          ),
        ).find((element) => element.getClientRects().length > 0 && !element.disabled);
        button?.click();
        return Boolean(button);
      }),
    { timeout: 60_000, interval: 500, timeoutMsg: `${CASE_MARKER}: No enabled 'New' button` },
  );
}

/** Press placeholder to fill in the input box of the current form (React controlled components require native setter + input events). */
async function fillByPlaceholder(placeholder: string, value: string): Promise<void> {
  const filled = await browser.execute(
    (expected, nextValue) => {
      const field = Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
      ).find((element) => element.placeholder === expected && element.getClientRects().length > 0);
      if (!field) return false;
      const prototype =
        field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, nextValue);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },
    placeholder,
    value,
  );
  if (!filled) throw new Error(`${CASE_MARKER}: Form has no input for placeholder ${placeholder}`);
}

/** Submit the form containing the specified input box (there are other forms such as search on the page, the first visible form cannot be taken). */
async function submitFormOf(placeholder: string): Promise<void> {
  let state = "";
  await browser
    .waitUntil(
      async () => {
        state = await browser.execute((expected) => {
          const field = Array.from(
            document.querySelectorAll<HTMLInputElement>("input, textarea"),
          ).find((element) => element.placeholder === expected);
          const form = field?.closest("form");
          const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
          if (!form || !submit) return "no-form";
          if (submit.disabled) return "disabled";
          form.requestSubmit(submit);
          return "submitted";
        }, placeholder);
        return state === "submitted";
      },
      { timeout: 15_000, interval: 300 },
    )
    .catch((error: unknown) => {
      throw new Error(`${CASE_MARKER}: Form cannot be saved (${state})`, { cause: error });
    });
  await browser.waitUntil(
    () =>
      browser.execute(
        (expected) =>
          !Array.from(document.querySelectorAll<HTMLInputElement>("input")).some(
            (element) => element.placeholder === expected,
          ),
        placeholder,
      ),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Form did not close after saving` },
  );
}

async function createSubagent(name: string): Promise<void> {
  await clickVisibleNewButton();
  await fillByPlaceholder("code-reviewer", name);
  await fillByPlaceholder("展示给模型的简短说明", `${CASE_MARKER} description`);
  await fillByPlaceholder("描述这个子智能体的角色、边界和规则...", `${CASE_MARKER} prompt`);
  await submitFormOf("code-reviewer");
  await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, name), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Subagent row did not appear: ${name}`,
  });
}

/** The value of the sub-agent form name input box; returns null if there is no form. */
async function readSubagentFormName(): Promise<string | null> {
  return await browser.execute(() => {
    const field = Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
      (element) => element.placeholder === "code-reviewer" && element.getClientRects().length > 0,
    );
    return field ? field.value : null;
  });
}

async function localPathExists(path: string): Promise<boolean> {
  return await access(path).then(
    () => true,
    () => false,
  );
}

/** Open the MCP new form: when there are installed items, there is a "+" in the group title, and when the list is empty, there is an empty status button. */
async function openNewMcpForm(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (element) =>
            element.getClientRects().length > 0 &&
            !element.disabled &&
            (element.dataset.settingsCreateAction === "settings.mcp.create.open" ||
              element.innerText.trim() === "新建 MCP 服务器"),
        );
        button?.click();
        return Boolean(button);
      }),
    {
      timeout: 60_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: No enabled 'New MCP server' button`,
    },
  );
}

async function clickVisibleButtonText(text: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((expected) => {
        const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (element) =>
            element.getClientRects().length > 0 &&
            !element.disabled &&
            element.innerText.trim() === expected,
        );
        button?.click();
        return Boolean(button);
      }, text),
    { timeout: 15_000, interval: 300, timeoutMsg: `${CASE_MARKER}: No enabled '${text}' button` },
  );
}

/** Create a new stdio MCP; it only asserts the configuration location and does not require it to be connected. */
async function createMcpServer(name: string): Promise<void> {
  await openNewMcpForm();
  await fillByPlaceholder("my-mcp-server", name);
  await fillByPlaceholder("npx", "node");
  await fillByPlaceholder("-y @modelcontextprotocol/server-memory", `${name}.mjs`);
  await clickVisibleButtonText("保存");
  await waitForTestIdByDom(testId(TID_MCP_SERVER_ROW, name), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: MCP row did not appear: ${name}`,
  });
}

async function toggleMcpServer(name: string): Promise<void> {
  const clicked = await browser.execute(
    (rowId) => {
      const toggle = document.querySelector<HTMLElement>(
        `[data-testid="${rowId}"] [role="switch"]`,
      );
      toggle?.click();
      return Boolean(toggle);
    },
    testId(TID_MCP_SERVER_ROW, name),
  );
  if (!clicked) throw new Error(`${CASE_MARKER}: MCP row has no toggle: ${name}`);
}

type McpServerEntries = Record<string, { enabled?: boolean } | undefined>;

function readMcpServerEntries(raw: string): McpServerEntries {
  if (!raw.trim()) return {};
  const parsed = JSON.parse(raw) as { mcp?: { servers?: McpServerEntries } };
  return parsed.mcp?.servers ?? {};
}

async function readLocalMcpServers(): Promise<McpServerEntries> {
  const raw = await readFile(join(resolveE2EStorageRoot(), "cli", "config.json"), "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    },
  );
  return readMcpServerEntries(raw);
}

async function readRemoteMcpServers(container: string): Promise<McpServerEntries> {
  const path = `${REMOTE_HOME}/.pixcode/cli/config.json`;
  if (!(await remoteContainerPathExists(container, path))) return {};
  return readMcpServerEntries(await readRemoteContainerFile(container, path));
}

async function waitForMcpEntry(
  read: () => Promise<McpServerEntries>,
  name: string,
  matches: (entry: { enabled?: boolean }) => boolean,
  timeoutMsg: string,
): Promise<void> {
  let latest: McpServerEntries = {};
  await browser
    .waitUntil(
      async () => {
        latest = await read();
        const entry = latest[name];
        return Boolean(entry && matches(entry));
      },
      { timeout: 30_000, interval: 500 },
    )
    .catch((error: unknown) => {
      throw new Error(`${CASE_MARKER}: ${timeoutMsg}; current ${JSON.stringify(latest)}`, {
        cause: error,
      });
    });
}

/** The value of the current hook form #args; returns null if there is no form. */
async function readHookFormArgs(): Promise<string | null> {
  return await browser.execute((selector) => {
    const form = document.querySelector<HTMLElement>(selector);
    return form?.querySelector<HTMLTextAreaElement>("#args")?.value ?? (form ? "" : null);
  }, HOOK_FORM);
}

/** Fill in the input box of the hook form by id (React controlled components require native setter + input events). */
async function fillHookField(id: string, value: string): Promise<void> {
  const filled = await browser.execute(
    (selector, fieldId, nextValue) => {
      const field = document
        .querySelector<HTMLElement>(selector)
        ?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${fieldId}`);
      if (!field) return false;
      const prototype =
        field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, nextValue);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },
    HOOK_FORM,
    id,
    value,
  );
  if (!filled) throw new Error(`${CASE_MARKER}: Hook form has no input #${id}`);
}

/** Create a new process hook that is only triggered on matchers that do not exist (this use case does not trust it and does not execute it). */
async function createUserHook(marker: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            '[data-settings-create-action="settings.hooks.add"]',
          ),
        ).find((element) => element.getClientRects().length > 0 && !element.disabled);
        button?.click();
        return Boolean(button);
      }),
    { timeout: 60_000, interval: 500, timeoutMsg: `${CASE_MARKER}: No enabled 'New hook' button` },
  );
  await $(HOOK_FORM).waitForDisplayed({ timeout: 15_000 });
  await fillHookField("matcher", `${marker}_MATCHER_NEVER`);
  await fillHookField("command", "/usr/bin/printf");
  await fillHookField("args", marker);
  await browser.waitUntil(
    () =>
      browser.execute((selector) => {
        const button = Array.from(
          document
            .querySelector<HTMLElement>(selector)
            ?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        ).find((item) => /^(保存|Save)$/iu.test(item.innerText.trim()) && !item.disabled);
        button?.click();
        return Boolean(button);
      }, HOOK_FORM),
    { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Hook form has no enabled save button` },
  );
  await browser.waitUntil(async () => !(await $(HOOK_FORM).isExisting()), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Hook form did not close after saving`,
  });
}

/** Whether the hook line whose command text contains marker in the current list is visible. */
async function isHookRowVisible(marker: string): Promise<boolean> {
  return await browser.execute(
    (expected) =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="configured-hook-row"]'),
      ).some((row) => row.getClientRects().length > 0 && row.innerText.includes(expected)),
    marker,
  );
}

async function clickHookRow(marker: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((expected) => {
        const row = Array.from(
          document.querySelectorAll<HTMLElement>('[data-testid="configured-hook-row"]'),
        ).find((item) => item.getClientRects().length > 0 && item.innerText.includes(expected));
        row?.click();
        return Boolean(row);
      }, marker),
    {
      timeout: 60_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Hook ${marker} is missing from the list`,
    },
  );
}

/** User-level hooks are in the hooks field of `<home>/.pixcode/cli/config.json`. */
function readHooksConfig(raw: string): unknown {
  if (!raw.trim()) return null;
  return (JSON.parse(raw) as { hooks?: unknown }).hooks ?? null;
}

async function readLocalUserConfigRaw(): Promise<string> {
  return await readFile(join(resolveE2EStorageRoot(), "cli", "config.json"), "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    },
  );
}

async function waitForRemotePath(container: string, path: string): Promise<void> {
  await browser.waitUntil(async () => await remoteContainerPathExists(container, path), {
    timeout: 30_000,
    interval: 500,
    timeoutMsg: `${CASE_MARKER}: Remote did not write ${path}`,
  });
}

describe(`${CASE_MARKER}: settings-page Scope menu groups by device`, () => {
  let sourceServerId = "";
  let container = "";
  let remoteWorkspacePath = "";
  let remoteWorkspaceIdentity = "";
  let offlineTarget: { host: string; port: number } | null = null;

  after(async () => {
    // DSYNC-15-04 / 15-05 Recover the container when it fails midway to avoid affecting subsequent specs of the same runner.
    if (offlineTarget)
      await bringRemoteDeviceOnline(container, offlineTarget).catch(() => undefined);
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DSYNC-15-01 The remote tab defaults to "This device·User". Create a new sub-agent and write it to the remote end; switch to "Local unit·User" and write it to the local machine.', async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    container = readRemoteDockerContainer(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const remoteTab = await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    sourceServerId =
      parseRemoteWorkspaceIdentity(remoteTab.workspaceIdentity ?? "")?.sourceServerId ?? "";
    expect(sourceServerId).toBeTruthy();
    remoteWorkspacePath = workspacePath;
    remoteWorkspaceIdentity = remoteTab.workspaceIdentity ?? "";
    const remoteUserKey = `source-user:${sourceServerId}`;
    const remoteModelAgentPath = `${REMOTE_HOME}/.pixcode/agents/${REMOTE_MODEL_AGENT}.md`;
    await writeRemoteContainerFile(
      container,
      remoteModelAgentPath,
      [
        "---",
        `name: "${REMOTE_MODEL_AGENT}"`,
        `description: "${CASE_MARKER} model agent"`,
        `model: "${REMOTE_MODEL_AGENT_MODEL}"`,
        `thoughtLevel: "${REMOTE_MODEL_AGENT_THOUGHT_LEVEL}"`,
        "---",
        `${CASE_MARKER} model agent prompt`,
        "",
      ].join("\n"),
    );

    await openSettingsSection("subagents");
    await waitForScopeKey(
      remoteUserKey,
      "Subagent page under the remote tab did not default to that device's 'User'",
    );
    await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, "general-purpose"), { timeout: 60_000 });

    // Menu: the local machine is at the front, and a group of remote devices; the first level only has the "User" and "Project" entries for each device, and the projects are in the submenu.
    // (Ticket No. 19), there is no "Workspace" subtitle.
    const menu = await readScopeMenu(sourceServerId);
    expect(menu.headings).toHaveLength(2);
    // Scope menu copy below is zh-CN locale text; this suite asserts the zh-CN UI.
    expect(menu.headings[0]).toBe("本机");
    expect(menu.keys).toEqual(["user", remoteUserKey]);
    // Whether the local machine has a project depends on the E2E storage. It only asserts that the remote device has a "project" entry.
    expect(menu.projectsDevices).toContain(sourceServerId);
    expect(menu.projectKeys).toContain(remoteTab.workspaceIdentity!);
    expect(menu.lines).not.toContain("工作区");
    // The trigger device name comes first: "<device>·User".
    const triggerText = await browser.execute((selector) => {
      const trigger = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
        (element) => element.getClientRects().length > 0,
      );
      return trigger?.innerText.replace(/\s+/gu, "") ?? "";
    }, SCOPE_TRIGGER);
    expect(triggerText).toBe(`${menu.headings[1]!.replace(/\s+/gu, "")}·用户`);

    // Remote 'User': Create a new write to the remote end ~/.pixcode/agents, the local machine remains unchanged.
    await createSubagent(REMOTE_AGENT);
    await waitForRemotePath(container, `${REMOTE_HOME}/.pixcode/agents/${REMOTE_AGENT}.md`);
    expect(
      await localPathExists(join(resolveE2EStorageRoot(), "agents", `${REMOTE_AGENT}.md`)),
    ).toBe(false);
    // The source-settings attachment does not expose model-selection: the page does not read the model directory and does not show loading failure.
    // The old implementation would display this prompt after about 1 second; at this time, the new creation and remote writing had been completed, which was enough to observe it.
    expect(await browser.execute(() => document.body.innerText.includes("模型列表加载失败"))).toBe(
      false,
    );

    // Sub-agents with explicit models saved: There is no model directory, and the inference gear displays "Inference gear is temporarily unavailable" and cannot be loaded all the time;
    // After saving, model / thoughtLevel retains its original value.
    await clickTestIdByDom(testId(TID_SUBAGENT_ROW, REMOTE_MODEL_AGENT), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Remote 'User' has no subagent ${REMOTE_MODEL_AGENT}`,
    });
    await browser.waitUntil(async () => (await readSubagentFormName()) === REMOTE_MODEL_AGENT, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Did not open the edit form for ${REMOTE_MODEL_AGENT}`,
    });
    let reasoning = { loading: false, unavailable: false };
    await browser
      .waitUntil(
        async () => {
          reasoning = await browser.execute(() => ({
            loading: Boolean(
              document.querySelector('[data-subagent-thought-level-loading="true"]'),
            ),
            unavailable: Boolean(
              document.querySelector('[data-subagent-thought-level-unavailable="true"]'),
            ),
          }));
          return reasoning.unavailable;
        },
        { timeout: 15_000, interval: 300 },
      )
      .catch((error: unknown) => {
        throw new Error(
          `${CASE_MARKER}: Reasoning level did not show 'Unavailable' (${JSON.stringify(reasoning)})`,
          { cause: error },
        );
      });
    expect(reasoning.loading).toBe(false);
    await submitFormOf("code-reviewer");
    const savedModelAgent = await readRemoteContainerFile(container, remoteModelAgentPath);
    // Save written back as YAML plain scalar (without quotes).
    expect(savedModelAgent).toContain(`\nmodel: ${REMOTE_MODEL_AGENT_MODEL}\n`);
    expect(savedModelAgent).toContain(`\nthoughtLevel: ${REMOTE_MODEL_AGENT_THOUGHT_LEVEL}\n`);

    // "Local machine·User": Create a new one and write it to the local machine, the remote end remains unchanged.
    await selectScopeKey("user");
    await createSubagent(LOCAL_AGENT);
    await browser.waitUntil(
      async () =>
        await localPathExists(join(resolveE2EStorageRoot(), "agents", `${LOCAL_AGENT}.md`)),
      { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Local machine did not write ${LOCAL_AGENT}` },
    );
    expect(
      await remoteContainerPathExists(
        container,
        `${REMOTE_HOME}/.pixcode/agents/${LOCAL_AGENT}.md`,
      ),
    ).toBe(false);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  });

  it('DSYNC-15-02 The local tab defaults to "Local · User"; select the remote device "User" to create a new command and write it to the remote', async function () {
    this.timeout(10 * 60_000);
    expect(sourceServerId).toBeTruthy();
    const remoteUserKey = `source-user:${sourceServerId}`;
    const { homeDir } = getE2EAppDataPaths();

    // Switch to the tab of the local project: the remote device is still online, but it is not the device where the current workspace is located.
    if (await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting()) {
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    }
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await openSettingsSection("commands");
    await waitForScopeKey(
      "user",
      "Commands page under the local tab did not default to 'Local machine - User'",
    );

    // Without opening the remote project, directly select the "User" editing command of the remote device.
    await selectScopeKey(remoteUserKey);
    await clickVisibleNewButton();
    await fillByPlaceholder("my-command", REMOTE_COMMAND);
    await fillByPlaceholder("在命令选择器中显示的简短描述", `${CASE_MARKER} description`);
    await fillByPlaceholder("填写调用该命令时发送的提示词...", `${CASE_MARKER} prompt`);
    await submitFormOf("my-command");

    const remotePath = `${REMOTE_HOME}/.pixcode/commands/${REMOTE_COMMAND}.md`;
    await waitForRemotePath(container, remotePath);
    expect(await readRemoteContainerFile(container, remotePath)).toContain(`${CASE_MARKER} prompt`);
    expect(
      await localPathExists(join(homeDir, ".pixcode", "commands", `${REMOTE_COMMAND}.md`)),
    ).toBe(false);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  });
  it('DSYNC-15-03 MCP only reads and writes according to the Scope target: on the local machine, select the remote "User" to add and switch the writing container; on the remote tab, select "Local · User" to add and write the local machine', async function () {
    this.timeout(15 * 60_000);
    expect(sourceServerId).toBeTruthy();
    expect(remoteWorkspaceIdentity).toBeTruthy();
    const remoteUserKey = `source-user:${sourceServerId}`;

    // Local tab (DSYNC-15-02 has been switched to the local project): Select the remote device "User", new additions and switches are written into the container, and the local machine remains unchanged.
    if (await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting()) {
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    }
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await openSettingsSection("mcp");
    await waitForScopeKey(
      "user",
      "MCP page under the local tab did not default to 'Local machine - User'",
    );
    await selectScopeKey(remoteUserKey);
    await createMcpServer(REMOTE_MCP);
    await waitForMcpEntry(
      () => readRemoteMcpServers(container),
      REMOTE_MCP,
      (entry) => entry.enabled !== false,
      'New MCP under remote "User" was not written to the container',
    );
    await toggleMcpServer(REMOTE_MCP);
    await waitForMcpEntry(
      () => readRemoteMcpServers(container),
      REMOTE_MCP,
      (entry) => entry.enabled === false,
      'Disabling MCP under remote "User" was not written to the container',
    );
    expect((await readLocalMcpServers())[REMOTE_MCP]).toBeUndefined();
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });

    // Remote tab: The default is "This device·User". After explicitly selecting "This machine·User", a write-only local tab is added, and the container remains unchanged.
    await startDraftFromProject(remoteWorkspacePath, {
      workspaceIdentity: remoteWorkspaceIdentity,
    });
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: remoteWorkspaceIdentity,
      expectedPath: remoteWorkspacePath,
    });
    await openSettingsSection("mcp");
    await waitForScopeKey(
      remoteUserKey,
      "MCP page under the remote tab did not default to that device's 'User'",
    );
    await selectScopeKey("user");
    await createMcpServer(LOCAL_MCP);
    await waitForMcpEntry(
      readLocalMcpServers,
      LOCAL_MCP,
      () => true,
      "New MCP under 'Local machine - User' was not written locally",
    );
    expect((await readRemoteMcpServers(container))[LOCAL_MCP]).toBeUndefined();
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  });

  it('DSYNC-15-04 When the remote "user" edits a sub-agent, the device is offline. Switching to "Local · User" does not display the old form and the local computer does not write.', async function () {
    this.timeout(15 * 60_000);
    expect(sourceServerId).toBeTruthy();
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const remoteUserKey = `source-user:${sourceServerId}`;
    const localAgentFile = join(resolveE2EStorageRoot(), "agents", `${REMOTE_AGENT}.md`);

    // The remote "user" opens the edit form of the newly created sub-agent in 15-01.
    if (await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting()) {
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    }
    await openSettingsSection("subagents");
    await selectScopeKey(remoteUserKey);
    await clickTestIdByDom(testId(TID_SUBAGENT_ROW, REMOTE_AGENT), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Remote 'User' has no subagent ${REMOTE_AGENT}`,
    });
    await browser.waitUntil(async () => (await readSubagentFormName()) === REMOTE_AGENT, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Did not open the edit form for ${REMOTE_AGENT}`,
    });

    // The device is offline: the form is hidden and only the offline prompt is displayed (it may take several minutes to determine whether the device is offline from the management snapshot).
    offlineTarget = { host: config.host, port: config.port };
    await takeRemoteDeviceOffline(container);
    await browser.waitUntil(
      () =>
        browser.execute(() => Boolean(document.querySelector('[data-scope-blocked="offline"]'))),
      {
        timeout: 5 * 60_000,
        interval: 1_000,
        timeoutMsg: `${CASE_MARKER}: No offline hint was shown after the device went offline`,
      },
    );
    expect(await readSubagentFormName()).toBeNull();

    // Switch to "Local · User" on the list page: the local list is displayed, the old form does not appear, and the local machine does not write to the remote sub-agent.
    await selectScopeKey("user");
    await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, LOCAL_AGENT), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Local list was not shown after switching to 'Local machine - User'`,
    });
    expect(await readSubagentFormName()).toBeNull();
    expect(await localPathExists(localAgentFile)).toBe(false);

    await bringRemoteDeviceOnline(container, offlineTarget);
    offlineTarget = null;
    // This example verifies the ownership of the offline form; restoring the connection is a precursor to the next example. The tab's old identity/session does not represent online.
    await openSettingsSection("remoteDevices");
    await browser.waitUntil(
      () =>
        browser.execute((sourceId) => {
          const card = document.querySelector(`[data-source-server-card="${sourceId}"]`);
          if (card?.querySelector('[data-remote-connection-status="online"]')) return true;
          const connect = [...(card?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
            (button) => !button.disabled && ["连接", "Connect"].includes(button.innerText.trim()),
          );
          connect?.click();
          return Boolean(connect);
        }, sourceServerId),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Device did not come back online and has no usable connection entry`,
      },
    );
    await $(
      `[data-source-server-card="${sourceServerId}"] [data-remote-connection-status="online"]`,
    ).waitForDisplayed({
      timeout: 120_000,
      timeoutMsg: `${CASE_MARKER}: Device management snapshot is still not online after sshd recovered`,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: remoteWorkspaceIdentity,
      expectedPath: remoteWorkspacePath,
    });
  });

  it('DSYNC-15-05 When the remote "user" edits the hook, the device is offline. Switching to "Local User" does not display the old form and the local hook remains unchanged.', async function () {
    this.timeout(15 * 60_000);
    expect(sourceServerId).toBeTruthy();
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const remoteUserKey = `source-user:${sourceServerId}`;
    const remoteConfigPath = `${REMOTE_HOME}/.pixcode/cli/config.json`;

    // Each of the two devices has a user hook: the hook IDs on both sides are numbered from hook-pixcode-user-0. Bringing the old form to the local machine and saving it will overwrite the local one.
    if (await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting()) {
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
    }
    await openSettingsSection("hooks");
    await selectScopeKey("user");
    await createUserHook(LOCAL_HOOK_MARKER);
    await browser.waitUntil(
      async () => (await readLocalUserConfigRaw()).includes(LOCAL_HOOK_MARKER),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Local machine did not write hook ${LOCAL_HOOK_MARKER}`,
      },
    );
    await selectScopeKey(remoteUserKey);
    await createUserHook(REMOTE_HOOK_MARKER);
    await browser.waitUntil(
      async () =>
        (await remoteContainerPathExists(container, remoteConfigPath)) &&
        (await readRemoteContainerFile(container, remoteConfigPath)).includes(REMOTE_HOOK_MARKER),
      {
        timeout: 30_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Remote did not write the hook`,
      },
    );
    const localHooksBefore = readHooksConfig(await readLocalUserConfigRaw());
    expect(JSON.stringify(localHooksBefore)).not.toContain(REMOTE_HOOK_MARKER);

    // The remote "user" opens the edit form of the hook.
    await clickHookRow(REMOTE_HOOK_MARKER);
    await browser.waitUntil(async () => (await readHookFormArgs()) === REMOTE_HOOK_MARKER, {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Did not open the remote hook edit form`,
    });

    // The device is offline: the form is hidden and only the offline prompt is displayed (it may take several minutes to determine whether the device is offline from the management snapshot).
    offlineTarget = { host: config.host, port: config.port };
    await takeRemoteDeviceOffline(container);
    await browser.waitUntil(
      () =>
        browser.execute(() => Boolean(document.querySelector('[data-scope-blocked="offline"]'))),
      {
        timeout: 5 * 60_000,
        interval: 1_000,
        timeoutMsg: `${CASE_MARKER}: No offline hint was shown after the device went offline`,
      },
    );
    expect(await readHookFormArgs()).toBeNull();

    // Switch to "Local · User" on the list page: the local list is displayed, the old form does not appear, and the local hook remains unchanged.
    await selectScopeKey("user");
    await browser.waitUntil(
      async () =>
        (await readHookFormArgs()) !== null || (await isHookRowVisible(LOCAL_HOOK_MARKER)),
      {
        timeout: 60_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: After switching to 'Local machine - User', neither the local list nor the form appeared`,
      },
    );
    expect(await readHookFormArgs()).toBeNull();
    expect(await isHookRowVisible(LOCAL_HOOK_MARKER)).toBe(true);
    await browser.pause(1_000);
    expect(await readHookFormArgs()).toBeNull();
    expect(readHooksConfig(await readLocalUserConfigRaw())).toEqual(localHooksBefore);

    await bringRemoteDeviceOnline(container, offlineTarget);
    offlineTarget = null;
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  });
});
