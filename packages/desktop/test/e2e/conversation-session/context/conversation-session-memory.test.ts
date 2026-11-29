import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_MEMORY_COUNT,
  TID_SETTINGS_MEMORY_FILE,
  TID_SETTINGS_MEMORY_FILE_EDITOR_ACTIONS,
  TID_SETTINGS_MEMORY_FILE_ICON,
  TID_SETTINGS_MEMORY_FILE_NAME,
  TID_SETTINGS_MEMORY_FILE_UPDATED_AT,
  TID_SETTINGS_MEMORY_REFRESH,
  TID_SETTINGS_MEMORY_SCOPE_ICON,
  TID_SETTINGS_MEMORY_SCOPE_TRIGGER,
  TID_SETTINGS_MEMORY_SEARCH_CLEAR,
  TID_SETTINGS_MEMORY_SEARCH_INPUT,
  TID_SETTINGS_MEMORY_SWITCH,
  TID_SETTINGS_MEMORY_WORKSPACE,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import type { E2ENetworkCaptureArtifact } from "#e2e/helpers/network-capture-proxy";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  readSettings,
  seedCliConfig,
} from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const E2E_TIMEOUT_MS = 240_000;
const DEFAULT_BRANCH_PROMPT = "E2E_MEMORY_WDIO_DEFAULT_BRANCH check";
const EXTRACTION_PROMPT =
  "E2E_MEMORY_WDIO_EXTRACTION deployments require staging approval because release managers need an audit trail.";
const EXTRACTED_DEFAULT_PROMPT = "E2E_MEMORY_WDIO_EXTRACTED_DEFAULT check";
const CUSTOM_PROMPT =
  "E2E_MEMORY_WDIO_CUSTOM delegate this durable review convention to the memory curator.";
const ACTIVE_AFTER_DISABLE_PROMPT = "E2E_MEMORY_WDIO_ACTIVE_AFTER_DISABLE";
const DISABLED_PROMPT = "E2E_MEMORY_WDIO_DISABLED";
const DEFAULT_BRANCH_DONE = "E2E_MEMORY_WDIO_DEFAULT_BRANCH_DONE";
const EXTRACTION_DONE = "E2E_MEMORY_WDIO_EXTRACTION_DONE";
const EXTRACTED_DEFAULT_DONE = "E2E_MEMORY_WDIO_EXTRACTED_DEFAULT_DONE";
const CUSTOM_DONE = "E2E_MEMORY_WDIO_CUSTOM_DONE";
const ACTIVE_AFTER_DISABLE_DONE = "E2E_MEMORY_WDIO_ACTIVE_AFTER_DISABLE_DONE";
const DISABLED_DONE = "E2E_MEMORY_WDIO_DISABLED_DONE";
const EXTRACTION_FILE_MARKER = "E2E_MEMORY_WDIO_EXTRACTION_FILE";
const CUSTOM_FILE_MARKER = "E2E_MEMORY_WDIO_CUSTOM_FILE";
const RELEVANT_MEMORY_MARKER = "Retrieved for possible relevance — use only if it actually applies";
const SELECTOR_MARKER = "You are selecting memories that will be useful";
const EXTRACTION_MARKER = "You are now acting as the memory extraction subagent";
const CUSTOM_MEMORY_MARKER = "# Persistent Agent Memory";
const MAIN_MEMORY_INDEX_POINTER =
  "After writing the file, add a one-line pointer in `MEMORY.md` (`- [Title](file.md) — hook`).";
const MAIN_MEMORY_INDEX_SOURCE = "user's auto-memory, persists across conversations";
const PROJECT_MEMORY_INDEX_CONTENT =
  "- [Database test policy](database-test-policy.md) — integration tests use isolated databases";
const PROJECT_MEMORY_UPDATED_POINTER =
  "- [Deployment approval policy](deployment-approval-policy.md) — staging approval required";
const PROJECT_MEMORY_UPDATED_INDEX_CONTENT = `${PROJECT_MEMORY_INDEX_CONTENT}\n${PROJECT_MEMORY_UPDATED_POINTER}`;
const SECOND_PROJECT_MEMORY_INDEX_CONTENT =
  "- [Incident review policy](incident-review-policy.md) — preserve the original evidence";
const REFRESHED_MEMORY_FACT_MARKER = "E2E_MEMORY_SETTINGS_REFRESHED_FACT";
const MEMORY_ENABLED_MAIN_FIXTURES = [
  { id: "memory-window-default-branch-boundary", index: "initial" },
  { id: "memory-window-default-branch-final", index: "initial" },
  { id: "memory-window-extraction-main", index: "initial" },
  { id: "memory-window-extracted-default-main", index: "updated" },
  { id: "memory-window-custom-parent-agent", index: "updated" },
  { id: "memory-window-custom-parent-final", index: "updated" },
  { id: "memory-window-active-after-disable", index: "updated" },
] as const;
const PROFILE_NAME = "memory-window-curator";

const PROJECT_MEMORY_ROOT = resolveProjectMemoryRoot(DEFAULT_WORKSPACE);
const PROJECT_MEMORY_INDEX = join(PROJECT_MEMORY_ROOT, "MEMORY.md");
const EXISTING_FILE = join(PROJECT_MEMORY_ROOT, "database-test-policy.md");
const EXTRACTED_FILE = join(PROJECT_MEMORY_ROOT, "deployment-approval-policy.md");
const SECOND_PROJECT_MEMORY_WORKSPACE_LABEL =
  "secondary-project-with-an-intentionally-very-long-workspace-name";
const SECOND_PROJECT_MEMORY_WORKSPACE_ID = `${SECOND_PROJECT_MEMORY_WORKSPACE_LABEL}-2222222222222222`;
const SECOND_PROJECT_MEMORY_ROOT = join(
  getE2EAppDataPaths().storageRoot,
  "cli",
  "memories",
  "projects",
  SECOND_PROJECT_MEMORY_WORKSPACE_ID,
  "memory",
);
const SECOND_PROJECT_MEMORY_INDEX = join(SECOND_PROJECT_MEMORY_ROOT, "MEMORY.md");
const SECOND_PROJECT_MEMORY_FACT = join(SECOND_PROJECT_MEMORY_ROOT, "incident-review-policy.md");
const REFRESHED_FILE = join(SECOND_PROJECT_MEMORY_ROOT, "manual-refresh.md");
const PROFILE_FILE = join(DEFAULT_WORKSPACE, ".pixcode", "agents", `${PROFILE_NAME}.md`);
const CUSTOM_MEMORY_ROOT = join(DEFAULT_WORKSPACE, ".pixcode", "agent-memory", PROFILE_NAME);
const CUSTOM_MEMORY_FILE = join(CUSTOM_MEMORY_ROOT, "review-convention.md");
let providerCaptureStartIndex = 0;

describe("Desktop Memory continuous link WDIO", () => {
  before(async function () {
    this.timeout(E2E_TIMEOUT_MS);
    await seedMemoryFixtures();
    await seedCliConfig({ features: { memory: true }, memory: { use: true } });
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();
    // Bug root cause: replay capture files are reused across WDIO spec/run; full file search by fixtureId will
    // The last Memory trace with the same name is included in this proof. Record the starting index of this spec, and only prune old records.
    // Keep the original assertion that each Main/Extraction request must be exactly one.
    providerCaptureStartIndex = (await readProviderCapture()).records.length;
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(PROJECT_MEMORY_ROOT, { force: true, recursive: true });
    await rm(SECOND_PROJECT_MEMORY_ROOT, { force: true, recursive: true });
    await rm(join(DEFAULT_WORKSPACE, ".pixcode"), {
      force: true,
      recursive: true,
    });
    await clearAppData();
  });

  it("Override default branch, Extraction, custom agent and disabled gate from real window", async function () {
    this.timeout(E2E_TIMEOUT_MS);

    const telemetryFetch = await browser.electron.mock("net", "fetch");
    await telemetryFetch.mockResolvedValue({ ok: true, status: 204 });

    await openMemorySettings();
    expect(await readMemorySwitch()).toBe(false);
    expect((await readSettings()).memoryEnabled).toBe(false);
    expect(await hasTestId(TID_SETTINGS_MEMORY_REFRESH)).toBe(false);
    await closeSettings();

    await sendV4Prompt(DISABLED_PROMPT);
    await waitForV4TimelineContaining(DISABLED_DONE, 90_000);
    const initiallyDisabledSessionId = requireSessionId((await getV4PaneSnapshot()).sessionId);

    await expectMemoryTelemetry(telemetryFetch, initiallyDisabledSessionId, "0");
    await setMemoryEnabled(true, initiallyDisabledSessionId);
    await verifyMemorySettingsViewer(initiallyDisabledSessionId);
    // Reason for fix: Settings initialization will refresh the built-in provider asynchronously and may override case-local replay
    // Preference; Memory trace must be re-pinned to the test provider after the setup operation is completed before creating the session.
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();
    // The Memory switch is frozen when the session is created; a new session is enabled after completing the initial session, which is closed by default.
    await startNewV4Draft();

    await sendV4Prompt(DEFAULT_BRANCH_PROMPT);
    await waitForV4TimelineContaining(DEFAULT_BRANCH_DONE, 90_000);
    const projectPane = await waitForV4Pane(
      (snapshot) =>
        Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft" && !snapshot.canStop,
      "Pane did not return to idle after the Memory default branch completed",
      90_000,
    );
    const projectSessionId = requireSessionId(projectPane.sessionId);
    await expectMemoryTelemetry(telemetryFetch, projectSessionId, "1");

    await waitForUpstreamRequest(
      { includes: [DEFAULT_BRANCH_PROMPT, "memory_default_branch_boundary"] },
      "Default Memory branch Main continuation did not reach provider capture",
      60_000,
    );
    const existingContent = await readFile(EXISTING_FILE, "utf8");
    expect(existingContent).not.toContain("originSessionId:");

    await sendV4Prompt(EXTRACTION_PROMPT);
    await waitForV4TimelineContaining(EXTRACTION_DONE, 90_000);
    await waitForUpstreamRequest(
      { includes: [EXTRACTION_MARKER, EXTRACTION_PROMPT] },
      "Background Extraction request was not captured after a successful Desktop turn",
      60_000,
    );
    const extractedContent = await waitForFileContaining(EXTRACTED_FILE, EXTRACTION_FILE_MARKER);
    expect(extractedContent).toMatch(/^\s*node_type:\s*memory\s*$/mu);
    expect(readOriginSessionId(extractedContent)).toBe(projectSessionId);
    const updatedIndex = await waitForFileContaining(
      PROJECT_MEMORY_INDEX,
      PROJECT_MEMORY_UPDATED_POINTER,
    );
    expect(updatedIndex).toBe(`${PROJECT_MEMORY_UPDATED_INDEX_CONTENT}\n`);

    await startNewV4Draft();
    await ensureToolCrossProductFullAccessMode();
    await sendV4Prompt(EXTRACTED_DEFAULT_PROMPT);
    await waitForV4TimelineContaining(EXTRACTED_DEFAULT_DONE, 90_000);
    await waitForUpstreamRequest(
      {
        includes: [EXTRACTED_DEFAULT_PROMPT, "# Memory\n"],
      },
      "Default Memory Main request for the new session did not reach provider capture",
      60_000,
    );

    await startNewV4Draft();
    await ensureToolCrossProductFullAccessMode();
    // Regression: The new draft model check was recycled and warmed up in transit, and the first release was misjudged as a draft switch; only click once and confirm admission.
    await sendV4PromptAndWaitAccepted(
      CUSTOM_PROMPT,
      "E2E_MEMORY_WDIO_CUSTOM",
      "Memory new draft first send was not accepted",
    );
    await waitForV4TimelineContaining(CUSTOM_DONE, 90_000);
    await waitForUpstreamRequest(
      {
        includes: [
          "E2E_MEMORY_WDIO_CUSTOM_CHILD",
          CUSTOM_MEMORY_MARKER,
          "Keep review findings evidence-first",
        ],
      },
      "custom agent persistent Memory prompt did not reach provider capture",
      60_000,
    );
    // Regression: The Host dynamic profile bypassed the Memory tool for completion; directly check the final wire of the child, not just the completed text.
    const customRequest = (await readProviderCapture()).records
      .slice(providerCaptureStartIndex)
      .find((record) => record.replay?.fixtureId === "memory-window-custom-child-write")
      ?.requestJson as { tools?: Array<{ name: string }> } | undefined;
    const customTools = customRequest?.tools?.map((tool) => tool.name);
    expect(customTools).toEqual(expect.arrayContaining(["Grep", "Write", "Edit"]));
    expect(customTools).not.toContain("Read");
    const customContent = await waitForFileContaining(CUSTOM_MEMORY_FILE, CUSTOM_FILE_MARKER);
    expect(customContent).toMatch(/^\s*node_type:\s*memory\s*$/mu);
    expect(readOriginSessionId(customContent)).toMatch(/^sess_subagent_/u);

    const activeMemorySessionId = requireSessionId((await getV4PaneSnapshot()).sessionId);
    await setMemoryEnabled(false, activeMemorySessionId);
    expect(await readFile(REFRESHED_FILE, "utf8")).toContain(REFRESHED_MEMORY_FACT_MARKER);
    await sendV4Prompt(ACTIVE_AFTER_DISABLE_PROMPT);
    await waitForV4TimelineContaining(ACTIVE_AFTER_DISABLE_DONE, 90_000);
    await waitForUpstreamRequest(
      { includes: [ACTIVE_AFTER_DISABLE_PROMPT, "# Memory\n"] },
      "The current session must not hot-update Memory after Settings is closed",
      60_000,
    );
    expect(requireSessionId((await getV4PaneSnapshot()).sessionId)).toBe(activeMemorySessionId);

    await startNewV4Draft();
    await ensureToolCrossProductFullAccessMode();
    await sendV4Prompt(DISABLED_PROMPT);
    await waitForV4TimelineContaining(DISABLED_DONE, 90_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "Pane did not return to idle after the Memory-disabled turn completed",
      60_000,
    );

    const providerCapture = await readProviderCapture();
    const currentRunRecords = providerCapture.records.slice(providerCaptureStartIndex);
    const expectedMainMemory = (await readMainMemoryFixture()).replaceAll(
      "<MEMORY_ROOT>",
      PROJECT_MEMORY_ROOT,
    );
    const expectedMainMemoryIndex = (await readMainMemoryIndexFixture()).replaceAll(
      "<MEMORY_INDEX_PATH>",
      PROJECT_MEMORY_INDEX,
    );
    const expectedUpdatedMainMemoryIndex = expectedMainMemoryIndex.replace(
      PROJECT_MEMORY_INDEX_CONTENT,
      PROJECT_MEMORY_UPDATED_INDEX_CONTENT,
    );
    for (const fixture of MEMORY_ENABLED_MAIN_FIXTURES) {
      const matchingRequests = currentRunRecords.filter(
        (record) => record.replay?.fixtureId === fixture.id,
      );
      expect(matchingRequests).toHaveLength(1);
      const request = matchingRequests[0]!;
      expect(extractMainMemorySection(request.requestJson)).toBe(expectedMainMemory);
      expect(extractMainMemoryIndexContext(request.requestJson)).toBe(
        fixture.index === "initial" ? expectedMainMemoryIndex : expectedUpdatedMainMemoryIndex,
      );
      // Command sections no longer have the `# agentsMd` header; they begin with a sharing description, see meta-user-context.md.
      expect(countCaptureOccurrences(request.requestJson, "# agentsMd")).toBe(0);
      expect(countCaptureOccurrences(request.requestJson, "# claudeMd")).toBe(0);
      expect(countCaptureOccurrences(request.requestJson, MAIN_MEMORY_INDEX_POINTER)).toBe(1);
    }
    expect(
      currentRunRecords.some((record) => captureContains(record.requestJson, SELECTOR_MARKER)),
    ).toBe(false);
    expect(
      currentRunRecords.some((record) =>
        captureContains(record.requestJson, RELEVANT_MEMORY_MARKER),
      ),
    ).toBe(false);

    const disabledRequests = currentRunRecords.filter((record) =>
      captureContains(record.requestJson, DISABLED_PROMPT),
    );
    expect(
      disabledRequests.filter(
        (record) => record.replay?.fixtureId === "memory-window-disabled-main",
      ),
    ).toHaveLength(2);
    for (const request of disabledRequests) {
      // Only look at the Memory section title; the default prompt always contains `# Memory, notes and feedback`, and that section does not count as Memory injection.
      expect(captureContains(request.requestJson, "# Memory\n")).toBe(false);
      expect(captureContains(request.requestJson, MAIN_MEMORY_INDEX_SOURCE)).toBe(false);
      expect(captureContains(request.requestJson, SELECTOR_MARKER)).toBe(false);
      expect(captureContains(request.requestJson, EXTRACTION_MARKER)).toBe(false);
    }
    expect(
      currentRunRecords.filter((record) => !record.replay?.fixtureId).map((record) => record.id),
    ).toEqual([]);

    const finalPane = await getV4PaneSnapshot();
    expect(finalPane.timelineText).toContain(DISABLED_DONE);
  });
});

async function openMemorySettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not find the settings entry button",
  });
  await browser.waitUntil(
    async () =>
      browser.execute(
        (settingsPageTestId) =>
          Boolean(document.querySelector(`[data-testid="${settingsPageTestId}"]`)),
        TID_SETTINGS_PAGE,
      ),
    { timeout: 15_000, timeoutMsg: "Settings page did not open" },
  );
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "memory"), {
    timeout: 15_000,
    timeoutMsg: "Settings page has no Memory section entry",
  });
  await browser.waitUntil(async () => (await readMemorySwitch()) !== null, {
    timeout: 15_000,
    timeoutMsg: "Memory settings has no toggle",
  });
}

async function verifyMemorySettingsViewer(expectedSessionId: string): Promise<void> {
  // Bug root cause: After the first disabled turn returns to idle, title generation may still be queued in the background; if
  // Record the number of providers. Asynchronous title requests will be incorrectly attributed to the Settings page. Wait for it first
  // The case's own title fixture is completed, and the original assertion of "open Settings without sending a request" is retained.
  await waitForMemoryTitleRequest();
  const requestCountBefore = (await readProviderCapture()).records.length;
  await openMemorySettings();

  await waitForMemoryFile("MEMORY.md", "Default workspace scope did not show MEMORY.md");
  await waitForMemoryFile(
    "database-test-policy.md",
    "Default workspace scope did not show the fact file",
  );
  expect(await hasTestId(testId(TID_SETTINGS_MEMORY_FILE, "incident-review-policy.md"))).toBe(
    false,
  );

  const initialScope = await readMemoryScopePresentation();
  expect(initialScope.hasFolderIcon).toBe(true);
  expect(initialScope.countText).toMatch(/2/u);

  const memoryIndex = await readMemoryFilePresentation("MEMORY.md");
  expect(memoryIndex.tagName).toBe("DIV");
  expect(memoryIndex.role).toBeNull();
  expect(memoryIndex.hasFileIcon).toBe(true);
  expect(memoryIndex.fileName).toBe("MEMORY.md");
  expect(memoryIndex.updatedAt).not.toBe("");
  expect(memoryIndex.hasEditorSlot).toBe(true);

  await openMemoryScopeMenu();
  expect(await countOpenMemoryScopeOptions()).toBe(2);
  await clickMemoryWorkspaceOption(SECOND_PROJECT_MEMORY_WORKSPACE_ID);
  await waitForMemoryFile("MEMORY.md", "Second workspace scope did not show MEMORY.md");
  await waitForMemoryFile(
    "incident-review-policy.md",
    "Second workspace scope did not show the fact file",
  );
  expect(await hasTestId(testId(TID_SETTINGS_MEMORY_FILE, "database-test-policy.md"))).toBe(false);
  const secondScope = await readMemoryScopePresentation();
  expect(secondScope.hasFolderIcon).toBe(true);
  expect(secondScope.label).toContain(SECOND_PROJECT_MEMORY_WORKSPACE_LABEL);
  expect(secondScope.countText).toMatch(/2/u);

  await setMemorySearch("INCIDENT-REVIEW");
  await waitForMemoryFile(
    "incident-review-policy.md",
    "Memory file-name search did not match the current scope case-insensitively",
  );
  await waitForMemoryFileHidden(
    "MEMORY.md",
    "Memory file-name search did not filter out non-matching files",
  );
  await clearMemorySearch();
  await waitForMemoryFile(
    "MEMORY.md",
    "Clearing the Memory search did not restore the full file list",
  );

  await writeFile(
    REFRESHED_FILE,
    `---\nname: manual-refresh\ndescription: Added while Settings is open.\nmetadata:\n  type: reference\n---\n\n${REFRESHED_MEMORY_FACT_MARKER}\n`,
    "utf8",
  );
  expect(await hasTestId(testId(TID_SETTINGS_MEMORY_FILE, "manual-refresh.md"))).toBe(false);
  await clickTestIdByDom(TID_SETTINGS_MEMORY_REFRESH, {
    timeout: 15_000,
    timeoutMsg: "Project Memory viewer has no refresh button",
  });
  await waitForMemoryFile(
    "manual-refresh.md",
    "The new fact file did not appear after manual refresh",
  );
  expect(await hasTestId(testId(TID_SETTINGS_MEMORY_FILE, "database-test-policy.md"))).toBe(false);
  const refreshedScope = await readMemoryScopePresentation();
  expect(refreshedScope.label).toContain(SECOND_PROJECT_MEMORY_WORKSPACE_LABEL);
  expect(refreshedScope.countText).toMatch(/3/u);

  expect((await readProviderCapture()).records).toHaveLength(requestCountBefore);
  await closeSettings(expectedSessionId);
}

async function openMemoryScopeMenu(): Promise<void> {
  await browser.waitUntil(
    async () => {
      if ((await countOpenMemoryScopeOptions()) > 0) return true;
      await browser.execute((triggerTestId) => {
        const trigger = document.querySelector<HTMLElement>(`[data-testid="${triggerTestId}"]`);
        if (
          !(trigger instanceof HTMLButtonElement) ||
          trigger.disabled ||
          trigger.getAttribute("aria-expanded") === "true"
        ) {
          return;
        }
        // Bug root cause: Ordinary HTMLElement.click() does not generate Radix DropdownMenu dependencies
        // pointerdown, and WebDriver clickable will misjudge coordinates in the Linux Electron container.
        // Directly dispatches pointerdown with the same semantics, bypassing coordinates and retaining the real menu opening bounds.
        trigger.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            buttons: 1,
            cancelable: true,
            isPrimary: true,
            pointerType: "mouse",
          }),
        );
      }, TID_SETTINGS_MEMORY_SCOPE_TRIGGER);
      return false;
    },
    {
      interval: 250,
      timeout: 15_000,
      timeoutMsg: "Project Memory workspace scope menu did not open",
    },
  );
}

async function clickMemoryWorkspaceOption(workspaceId: string): Promise<void> {
  const optionTestId = testId(TID_SETTINGS_MEMORY_WORKSPACE, workspaceId);
  await clickTestIdByDom(optionTestId, {
    timeout: 15_000,
    timeoutMsg: `Project Memory workspace scope did not show ${workspaceId}`,
  });
}

function countOpenMemoryScopeOptions(): Promise<number> {
  return browser.execute(
    (workspaceTestIdPrefix) =>
      document.querySelectorAll(`[data-testid^="${workspaceTestIdPrefix}"]`).length,
    TID_SETTINGS_MEMORY_WORKSPACE,
  );
}

function readMemoryScopePresentation(): Promise<{
  hasFolderIcon: boolean;
  label: string;
  countText: string;
}> {
  return browser.execute(
    (scopeTriggerTestId) => {
      const trigger = document.querySelector<HTMLElement>(
        `[data-testid="${scopeTriggerTestId.trigger}"]`,
      );
      const count = document.querySelector<HTMLElement>(
        `[data-testid="${scopeTriggerTestId.count}"]`,
      );
      return {
        hasFolderIcon: Boolean(
          trigger?.querySelector(`[data-testid="${scopeTriggerTestId.icon}"]`),
        ),
        label: trigger?.textContent?.trim() ?? "",
        countText: count?.textContent?.trim() ?? "",
      };
    },
    {
      count: TID_SETTINGS_MEMORY_COUNT,
      icon: TID_SETTINGS_MEMORY_SCOPE_ICON,
      trigger: TID_SETTINGS_MEMORY_SCOPE_TRIGGER,
    },
  );
}

function readMemoryFilePresentation(fileName: string): Promise<{
  tagName: string | null;
  role: string | null;
  hasFileIcon: boolean;
  fileName: string;
  updatedAt: string;
  hasEditorSlot: boolean;
}> {
  return browser.execute(
    (fileTestId) => {
      const file = document.querySelector<HTMLElement>(`[data-testid="${fileTestId.row}"]`);
      const queryChild = (childTestId: string) =>
        document.querySelector<HTMLElement>(`[data-testid="${childTestId}"]`);
      return {
        tagName: file?.tagName ?? null,
        role: file?.getAttribute("role") ?? null,
        hasFileIcon: Boolean(queryChild(fileTestId.icon)),
        fileName: queryChild(fileTestId.name)?.textContent?.trim() ?? "",
        updatedAt: queryChild(fileTestId.updatedAt)?.textContent?.trim() ?? "",
        hasEditorSlot: Boolean(queryChild(fileTestId.editorActions)),
      };
    },
    {
      editorActions: testId(TID_SETTINGS_MEMORY_FILE_EDITOR_ACTIONS, fileName),
      icon: testId(TID_SETTINGS_MEMORY_FILE_ICON, fileName),
      name: testId(TID_SETTINGS_MEMORY_FILE_NAME, fileName),
      row: testId(TID_SETTINGS_MEMORY_FILE, fileName),
      updatedAt: testId(TID_SETTINGS_MEMORY_FILE_UPDATED_AT, fileName),
    },
  );
}

async function setMemorySearch(value: string): Promise<void> {
  const applied = await browser.execute(
    ({ searchTestId, nextValue }) => {
      const search = document.querySelector<HTMLInputElement>(`[data-testid="${searchTestId}"]`);
      if (!search) return false;

      // Reason for repair: WebDriver setValue occasionally loses keys when React controlled search input is re-rendered;
      // Use the native value setter and dispatch the input event, and the filter state is still driven by the product onChange.
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search, nextValue);
      search.dispatchEvent(new InputEvent("input", { bubbles: true, data: nextValue }));
      return search.value === nextValue;
    },
    { nextValue: value, searchTestId: TID_SETTINGS_MEMORY_SEARCH_INPUT },
  );
  expect(applied).toBe(true);
}

async function clearMemorySearch(): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_MEMORY_SEARCH_CLEAR, {
    timeout: 5_000,
    timeoutMsg: "Memory file-name search has no clear button",
  });
}

async function waitForMemoryFile(fileName: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(() => hasTestId(testId(TID_SETTINGS_MEMORY_FILE, fileName)), {
    timeout: 15_000,
    timeoutMsg,
  });
}

async function waitForMemoryFileHidden(fileName: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    async () => !(await hasTestId(testId(TID_SETTINGS_MEMORY_FILE, fileName))),
    {
      timeout: 15_000,
      timeoutMsg,
    },
  );
}

function hasTestId(testIdValue: string): Promise<boolean> {
  return browser.execute(
    (currentTestId) => Boolean(document.querySelector(`[data-testid="${currentTestId}"]`)),
    testIdValue,
  );
}

async function closeSettings(expectedSessionId?: string): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page back button did not appear",
  });
  await waitForV4Pane(
    (snapshot) =>
      expectedSessionId ? snapshot.sessionId === expectedSessionId : snapshot.sessionId !== null,
    expectedSessionId
      ? `Session ${expectedSessionId} was not restored after returning to the workspace`
      : "V4 pane was not restored after returning to the workspace",
    30_000,
  );
}

async function setMemoryEnabled(enabled: boolean, expectedSessionId?: string): Promise<void> {
  await openMemorySettings();
  if ((await readMemorySwitch()) !== enabled) {
    await clickTestIdByDom(TID_SETTINGS_MEMORY_SWITCH, {
      timeout: 15_000,
      timeoutMsg: "Memory toggle is not clickable",
    });
  }
  await browser.waitUntil(
    async () => {
      const checked = await readMemorySwitch();
      const persisted = (await readSettings()).memoryEnabled;
      return checked === enabled && persisted === enabled;
    },
    {
      timeout: 15_000,
      timeoutMsg: `Memory setting was not persisted as ${String(enabled)}`,
    },
  );
  await closeSettings(expectedSessionId);
}

function readMemorySwitch(): Promise<boolean | null> {
  return browser.execute((switchTestId) => {
    const control = document.querySelector<HTMLElement>(`[data-testid="${switchTestId}"]`);
    if (!control) return null;
    return (
      control.getAttribute("aria-checked") === "true" ||
      control.getAttribute("data-state") === "checked"
    );
  }, TID_SETTINGS_MEMORY_SWITCH);
}

async function seedMemoryFixtures() {
  await rm(PROJECT_MEMORY_ROOT, { force: true, recursive: true });
  await rm(SECOND_PROJECT_MEMORY_ROOT, { force: true, recursive: true });
  await mkdir(PROJECT_MEMORY_ROOT, { recursive: true });
  await writeFile(PROJECT_MEMORY_INDEX, `${PROJECT_MEMORY_INDEX_CONTENT}\n`, "utf8");
  await writeFile(
    EXISTING_FILE,
    `---
name: database-test-policy
description: Database tests must use the real database rather than mocks.
metadata:
  type: feedback
---

Use the real database for database tests; mocked database tests are not trusted.

**Why:** A prior mocked test passed while production migration behavior failed.

**How to apply:** Use the real database for database integration tests.
`,
    "utf8",
  );
  await mkdir(SECOND_PROJECT_MEMORY_ROOT, { recursive: true });
  await writeFile(SECOND_PROJECT_MEMORY_INDEX, `${SECOND_PROJECT_MEMORY_INDEX_CONTENT}\n`, "utf8");
  await writeFile(
    SECOND_PROJECT_MEMORY_FACT,
    "---\nname: incident-review-policy\ndescription: Preserve original incident evidence.\nmetadata:\n  type: reference\n---\n\nKeep the original incident evidence available for review.\n",
    "utf8",
  );

  await mkdir(dirname(PROFILE_FILE), { recursive: true });
  await writeFile(
    PROFILE_FILE,
    `---
name: ${PROFILE_NAME}
description: Maintain durable review conventions.
memory: project
tools: Grep
maxTurns: 4
---
Review and preserve durable collaboration guidance.
`,
    "utf8",
  );

  await mkdir(CUSTOM_MEMORY_ROOT, { recursive: true });
  await writeFile(
    join(CUSTOM_MEMORY_ROOT, "MEMORY.md"),
    "- [Review convention](review-convention.md): Keep review findings evidence-first.\n",
    "utf8",
  );
}

function resolveProjectMemoryRoot(workspacePath: string) {
  const normalizedWorkspace = resolve(workspacePath);
  const key =
    process.platform === "win32" ? normalizedWorkspace.toLowerCase() : normalizedWorkspace;
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 16);
  const slug = basename(normalizedWorkspace)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48);
  return join(
    getE2EAppDataPaths().storageRoot,
    "cli",
    "memories",
    "projects",
    `${slug || "project"}-${hash}`,
    "memory",
  );
}

async function waitForFileContaining(path: string, marker: string) {
  let latest = "";
  await browser.waitUntil(
    async () => {
      latest = await readFile(path, "utf8").catch(() => "");
      return latest.includes(marker);
    },
    {
      timeout: 60_000,
      timeoutMsg: `Memory file did not contain marker ${marker}; path=${path}; latest=${latest}`,
    },
  );
  return latest;
}

function readOriginSessionId(content: string) {
  const match = content.match(/^\s*originSessionId:\s*(\S+)\s*$/mu);
  if (!match?.[1]) throw new Error(`Memory file is missing originSessionId:\n${content}`);
  return match[1];
}

function requireSessionId(sessionId: string | null) {
  if (!sessionId || sessionId === "draft") throw new Error(`Invalid sessionId: ${sessionId}`);
  return sessionId;
}

async function readProviderCapture(): Promise<E2ENetworkCaptureArtifact> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) throw new Error("E2E_PROVIDER_CAPTURE_PATH is not configured");
  return JSON.parse(await readFile(capturePath, "utf8")) as E2ENetworkCaptureArtifact;
}

async function waitForMemoryTitleRequest(): Promise<void> {
  await browser.waitUntil(
    async () => {
      const capture = await readProviderCapture();
      return capture.records.some(
        (record) =>
          record.replay?.fixtureId === "memory-window-title" && record.status === "complete",
      );
    },
    {
      timeout: 30_000,
      timeoutMsg:
        "The title request for the first Memory turn did not complete, so it cannot be verified reliably that Settings sends no request",
    },
  );
}

async function readMainMemoryFixture(): Promise<string> {
  const content = normalizeTextFixtureLineEndings(
    await readFile(
      new URL(
        "../../../../../../apps/pixcode-cli/packages/core/tests/fixtures/memory/main-memory-default-index.md",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return content.endsWith("\n") ? content.slice(0, -1) : content;
}

async function readMainMemoryIndexFixture(): Promise<string> {
  const content = normalizeTextFixtureLineEndings(
    await readFile(
      new URL(
        "../../../../../../apps/pixcode-cli/packages/core/tests/fixtures/memory/main-memory-index.md",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return content.endsWith("\n") ? content.slice(0, -1) : content;
}

function normalizeTextFixtureLineEndings(content: string): string {
  // Reason for fix: Windows runner will checkout Markdown fixture as CRLF, and provider-visible
  // Memory generates LF by join("\n"); verbatim contracts must compare textual semantics, and work tree line endings cannot be regarded as product differences.
  return content.replace(/\r\n?/gu, "\n");
}

function extractMainMemorySection(requestJson: unknown): string {
  if (!requestJson || typeof requestJson !== "object" || Array.isArray(requestJson)) {
    throw new Error("provider request body must be an object");
  }
  const system = (requestJson as Record<string, unknown>).system;
  const dynamicBlock = captureTextValues(system).find((text) => text.includes("# Memory\n\n"));
  if (!dynamicBlock) throw new Error("provider request is missing the Main Memory section");

  const start = dynamicBlock.indexOf("# Memory\n\n");
  // The environment section has been moved to user announcement; Memory in system is followed by Context management.
  const end = dynamicBlock.indexOf("\n\n# Context management", start);
  if (end < 0) throw new Error("provider request is missing the Context management boundary");
  return dynamicBlock.slice(start, end);
}

function extractMainMemoryIndexContext(requestJson: unknown): string {
  if (!requestJson || typeof requestJson !== "object" || Array.isArray(requestJson)) {
    throw new Error("provider request body must be an object");
  }
  const messages = (requestJson as Record<string, unknown>).messages;
  const contextBlock = captureTextValues(messages).find((text) =>
    text.includes(MAIN_MEMORY_INDEX_SOURCE),
  );
  if (!contextBlock) throw new Error("provider request is missing the Main MEMORY.md source");

  const contextStart = contextBlock.indexOf("Codebase and user instructions are shown below.");
  const firstSourceStart = contextBlock.indexOf("\n\nContents of ", contextStart);
  const memorySourceStart = contextBlock.indexOf(
    `Contents of ${PROJECT_MEMORY_INDEX} (${MAIN_MEMORY_INDEX_SOURCE}):`,
    firstSourceStart,
  );
  // The date is a separate announcement block, and the instruction segment ends at the end of the reminder in this block.
  const contextEnd = contextBlock.indexOf("\n</system-reminder>", memorySourceStart);
  if (contextStart < 0 || firstSourceStart < 0 || memorySourceStart < 0 || contextEnd < 0) {
    throw new Error("provider request has an invalid Main MEMORY.md context boundary");
  }
  // Reason for repair: Request User Context can host AGENTS.md and AutoMem at the same time; Memory fixture
  // Keep the sharing instructions, skip the optional AGENTS.md source, and verify the AutoMem source verbatim.
  return `${contextBlock.slice(contextStart, firstSourceStart)}\n\n${contextBlock.slice(
    memorySourceStart,
    contextEnd,
  )}`;
}

function captureTextValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(captureTextValues);
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(captureTextValues);
}

function captureContains(value: unknown, marker: string): boolean {
  if (typeof value === "string") return value.includes(marker);
  if (Array.isArray(value)) return value.some((item) => captureContains(item, marker));
  if (!value || typeof value !== "object") return false;
  return Object.values(value).some((item) => captureContains(item, marker));
}

function countCaptureOccurrences(value: unknown, marker: string): number {
  if (typeof value === "string") return value.split(marker).length - 1;
  if (Array.isArray(value)) {
    return value.reduce((total, item) => total + countCaptureOccurrences(item, marker), 0);
  }
  if (!value || typeof value !== "object") return 0;
  return Object.values(value).reduce(
    (total, item) => total + countCaptureOccurrences(item, marker),
    0,
  );
}

/** Real network reporting verification switch dimension; the result of background Extraction does not affect this value. */
async function expectMemoryTelemetry(
  telemetryFetch: Awaited<ReturnType<typeof browser.electron.mock>>,
  sessionId: string,
  expected: "0" | "1",
): Promise<void> {
  let reports: Array<{ element_name: string; event_extra_detail: Record<string, unknown> }> = [];
  const events = ["send_btn", "message_completion", "agent_step"];
  await browser.waitUntil(
    async () => {
      await telemetryFetch.update();
      reports = telemetryFetch.mock.calls.flatMap(([input, init]) => {
        if (!String(input).includes("/api/v1/event/report")) return [];
        const body = (init as { body?: string } | undefined)?.body;
        if (!body) return [];
        const report = JSON.parse(body);
        return report.talk_id === sessionId && events.includes(report.element_name) ? [report] : [];
      });
      return events.every((name) => reports.some((report) => report.element_name === name));
    },
    { timeout: 15_000, timeoutMsg: "Not all three Memory event types were reported" },
  );
  for (const report of reports) expect(report.event_extra_detail.memory_enabled).toBe(expected);
}
