import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  decodeCustomModelValue,
  encodeCustomModelValue,
  formatSubagentMarkdownModel,
} from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM,
  TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SUBAGENT_BUILT_IN_MODEL_TRIGGER,
  TID_SUBAGENT_ROW,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_MODEL_CONFIG,
  testId,
} from "@pixcode/shared/test-ids";
import { selectCombinedComposerThoughtLevel } from "#e2e/helpers/composer-model-picker";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  readAgentsState,
  waitForTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import type {
  E2ENetworkCaptureArtifact,
  E2ENetworkCaptureRecord,
} from "#e2e/helpers/network-capture-proxy";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  selectUpstreamProviderModelById,
} from "#e2e/helpers/upstream-provider";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import {
  restartIntoWorkspacePreservingProfile,
  seedPersistedModelSelection,
} from "#e2e/helpers/model-provider-restart";
import { sel } from "#e2e/helpers/selectors";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const PROVIDER_ID = "e2e-claude-runtime-catalog";
const PROVIDER_NAME = "Claude Runtime Catalog E2E";
const MODEL_ID = "claude-opus-4-8";
const MODEL_VALUE = encodeCustomModelValue(PROVIDER_ID, MODEL_ID);
const UPSTREAM_MODEL_VALUE = encodeCustomModelValue(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL);
// The selector value is `custom:provider:model`; use provider/model for Markdown placement, and assert according to the placement format after saving.
const MARKDOWN_MODEL_VALUE = formatSubagentMarkdownModel({
  providerId: PROVIDER_ID,
  modelId: MODEL_ID,
});
const CUSTOM_AGENT_NAME = "e2e-claude-catalog-reviewer";
const CUSTOM_AGENT_PATH = join(resolveE2EStorageRoot(), "agents", `${CUSTOM_AGENT_NAME}.md`);
const SUBAGENT_FORM_SELECTOR = `form:has(input[type="text"]):has(${sel(TID_CHAT_MODEL_SELECT_TRIGGER)})`;
const THOUGHT_LEVELS = ["low", "medium", "high", "xhigh"] as const;
// The gear table is arranged from low to high; the highest gear is used for the assertion of "actively selecting models and completing them according to the highest gear".
const HIGHEST_EFFORT = THOUGHT_LEVELS[THOUGHT_LEVELS.length - 1]!;
const INVALID_EFFORT = "invalid-e2e";
const PARENT_EFFORT = "low";
const GENERAL_EFFORT = "high";
const EXPLORE_EFFORT = "xhigh";
const CUSTOM_EFFORT = "medium";
const MODEL_OUTPUT_TOKEN_BUDGET = 32_000;
const REASONING_BUDGETS: Record<string, number> = {
  low: 4000,
  medium: 8000,
  high: 16000,
  xhigh: 31999,
};
const GENERAL_PARENT_MARKER = "E2E_CLAUDE_CATALOG_GENERAL_PARENT";
const GENERAL_CHILD_MARKER = "E2E_CLAUDE_CATALOG_GENERAL_CHILD";
const GENERAL_CHILD_REPLY_TOKEN = "E2E_CLAUDE_CATALOG_GENERAL_CHILD_OK";
const GENERAL_FINAL_TOKEN = "claude-catalog-general-done";
const EXPLORE_PARENT_MARKER = "E2E_CLAUDE_CATALOG_EXPLORE_PARENT";
const EXPLORE_CHILD_MARKER = "E2E_CLAUDE_CATALOG_EXPLORE_CHILD";
const EXPLORE_CHILD_REPLY_TOKEN = "E2E_CLAUDE_CATALOG_EXPLORE_CHILD_OK";
const EXPLORE_FINAL_TOKEN = "claude-catalog-explore-done";
const CUSTOM_PARENT_MARKER = "E2E_CLAUDE_CATALOG_CUSTOM_PARENT";
const CUSTOM_CHILD_MARKER = "E2E_CLAUDE_CATALOG_CUSTOM_CHILD";
const CUSTOM_CHILD_REPLY_TOKEN = "E2E_CLAUDE_CATALOG_CUSTOM_CHILD_OK";
const CUSTOM_FINAL_TOKEN = "claude-catalog-custom-done";

interface ModelIoRecord {
  error?: unknown;
  querySource?: unknown;
  request?: { body?: unknown };
  response?: unknown;
  sessionId?: unknown;
}

interface ModelIoMatch {
  body: Record<string, unknown>;
  sessionId: string;
}

describe("Subagent runtime reasoning catalog E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("I68: Provider Registry stalls are placed via Settings and take effect in three child requests", async function () {
    this.timeout(360000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await selectUpstreamProviderModelById(MODEL_ID, {
      includePlainModelFallback: false,
      providerId: PROVIDER_ID,
      providerName: PROVIDER_NAME,
    });
    await assertThoughtOptionsAndSelectInScope("body", THOUGHT_LEVELS, PARENT_EFFORT);

    await configureSubagentReasoningOverrides();
    await seedPersistedModelSelection({
      modelId: MODEL_ID,
      providerId: PROVIDER_ID,
      reasoningLevel: PARENT_EFFORT,
    });
    await restartIntoWorkspacePreservingProfile();
    await prepareV4ConversationE2E({ skipProvider: true });

    await runSubagentScenario({
      childMarker: GENERAL_CHILD_MARKER,
      childReplyToken: GENERAL_CHILD_REPLY_TOKEN,
      childEffort: GENERAL_EFFORT,
      finalToken: GENERAL_FINAL_TOKEN,
      parentMarker: GENERAL_PARENT_MARKER,
      subagentType: "general-purpose",
    });

    const exploreChildRecord = await runSubagentScenario({
      childMarker: EXPLORE_CHILD_MARKER,
      childReplyToken: EXPLORE_CHILD_REPLY_TOKEN,
      childEffort: EXPLORE_EFFORT,
      finalToken: EXPLORE_FINAL_TOKEN,
      parentMarker: EXPLORE_PARENT_MARKER,
      subagentType: "Explore",
    });
    expect(readToolNamesFromCapture(exploreChildRecord.requestJson)).toEqual([
      "Bash",
      "Read",
      "TodoWrite",
      "WebFetch",
      "RespondToCoordinator",
    ]);

    await runSubagentScenario({
      childMarker: CUSTOM_CHILD_MARKER,
      childReplyToken: CUSTOM_CHILD_REPLY_TOKEN,
      childEffort: CUSTOM_EFFORT,
      finalToken: CUSTOM_FINAL_TOKEN,
      parentMarker: CUSTOM_PARENT_MARKER,
      subagentType: CUSTOM_AGENT_NAME,
    });
  });
});

async function configureSubagentReasoningOverrides() {
  expect(await readAgentsState()).toMatchObject({
    builtInModelSelectionOverrides: {
      Explore: {
        providerId: PROVIDER_ID,
        modelId: MODEL_ID,
        options: { reasoningLevel: INVALID_EFFORT },
      },
      "general-purpose": {
        providerId: PROVIDER_ID,
        modelId: MODEL_ID,
        options: { reasoningLevel: GENERAL_EFFORT },
      },
    },
  });

  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "settings entry button not found",
  });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, {
    timeout: 15000,
    timeoutMsg: "settings page did not render",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "subagents"), {
    timeout: 15000,
    timeoutMsg: "subagents section entry did not appear on the settings page",
  });

  const generalScope = sel(testId(TID_SUBAGENT_ROW, "general-purpose"));
  await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, "general-purpose"));
  await assertThoughtOptionsAndSelectInScope(generalScope, THOUGHT_LEVELS, GENERAL_EFFORT);
  await assertNoGenericModelTooltip(generalScope);
  // Wait for the general-purpose row to be saved completely: place the order first, and then wait for the row control to become available again.
  // The write operation mark of this row is set before writing to the disk and is removed after the finally refresh is completed after writing, so the control is available and the saving and refreshing are completed;
  // Then operate Explore. The writing operation and refreshing of the two lines do not overlap, so there is no need to wait for a long time.
  await waitForAgentsState(
    (state) => readBuiltInReasoningLevel(state, "general-purpose") === GENERAL_EFFORT,
    "general-purpose high effort was not written to agents-state.json",
  );
  await $(generalScope).$(sel(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER)).waitForEnabled({
    timeout: 15000,
    timeoutMsg: "the list refresh after general-purpose save did not finish",
  });

  const exploreScope = sel(testId(TID_SUBAGENT_ROW, "Explore"));
  await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, "Explore"));
  expect(await $(exploreScope).getText()).toMatch(
    // The CJK alternatives below match the zh-CN locale resource; keep them byte-identical.
    /Select a reasoning effort supported by this model|请选择当前模型支持的推理档位/u,
  );
  await assertThoughtLevelPlaceholder(exploreScope);
  await assertThoughtOptionsAndSelectInScope(exploreScope, THOUGHT_LEVELS, EXPLORE_EFFORT);
  await assertNoGenericModelTooltip(exploreScope);
  await waitForAgentsState(
    (state) => readBuiltInReasoningLevel(state, "Explore") === EXPLORE_EFFORT,
    "Explore xhigh effort was not written to agents-state.json",
  );

  await selectModelInScope(generalScope, UPSTREAM_MODEL_VALUE);
  // Actively select the model and complete it according to the highest level of the Registry and place it on the disk (only if the history is missing/invalid, leave it blank for user selection);
  // The gear table of the upstream model is determined by the runtime Registry. Here, the invariant "if the interface has a value, the same value will be placed" is asserted here.
  const upstreamEffort = await waitForBuiltInEffortAfterModelSwitch(
    "general-purpose",
    UPSTREAM_MODEL_VALUE,
    "general-purpose did not persist the Registry level after switching to the upstream model",
  );
  await assertCurrentThoughtLabel(generalScope, upstreamEffort);
  await selectModelInScope(generalScope, MODEL_VALUE);
  await waitForAgentsState(
    (state) =>
      readBuiltInModelValue(state, "general-purpose") === MODEL_VALUE &&
      readBuiltInReasoningLevel(state, "general-purpose") === HIGHEST_EFFORT,
    "general-purpose did not use the model highest level after switching back to Claude, and should not restore the old effort",
  );
  await assertCurrentThoughtLabel(generalScope, HIGHEST_EFFORT);
  await selectThoughtLevelInScope(generalScope, GENERAL_EFFORT);
  await waitForAgentsState(
    (state) => readBuiltInReasoningLevel(state, "general-purpose") === GENERAL_EFFORT,
    "general-purpose high effort was not written to agents-state.json",
  );

  await configureCustomSubagentReasoningOverride();
  await assertBuiltInLayoutAcrossThemes();

  expect(await readAgentsState()).toMatchObject({
    builtInModelSelectionOverrides: {
      Explore: {
        providerId: PROVIDER_ID,
        modelId: MODEL_ID,
        options: { reasoningLevel: EXPLORE_EFFORT },
      },
      "general-purpose": {
        providerId: PROVIDER_ID,
        modelId: MODEL_ID,
        options: { reasoningLevel: GENERAL_EFFORT },
      },
    },
  });
  expect(parseCustomAgentFrontmatter(await readFile(CUSTOM_AGENT_PATH, "utf8"))).toMatchObject({
    model: MARKDOWN_MODEL_VALUE,
    thoughtLevel: CUSTOM_EFFORT,
  });

  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "settings page back button did not appear",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function configureCustomSubagentReasoningOverride() {
  const initialMarkdown = await readFile(CUSTOM_AGENT_PATH, "utf8");
  expect(initialMarkdown).toContain(`model: ${MODEL_VALUE}`);
  expect(initialMarkdown).toContain(`thoughtLevel: ${INVALID_EFFORT}`);

  await openCustomAgentForm();
  await assertThoughtLevelPlaceholder(SUBAGENT_FORM_SELECTOR);
  await assertNoGenericModelTooltip(SUBAGENT_FORM_SELECTOR);
  await assertCustomFormLayoutAcrossThemes();
  const form = $(SUBAGENT_FORM_SELECTOR);
  expect(await form.getText()).toMatch(
    /Select a reasoning effort supported by this model|请选择当前模型支持的推理档位/u,
  );
  // Illegal history files will disable the save button; force-clicking will only trigger WebDriver interception and cannot prove that the product refuses to save.
  expect(await form.$('button[type="submit"]').isEnabled()).toBe(false);
  expect(await form.isDisplayed()).toBe(true);
  expect(await readFile(CUSTOM_AGENT_PATH, "utf8")).toBe(initialMarkdown);

  await assertThoughtOptionsAndSelectInScope(SUBAGENT_FORM_SELECTOR, THOUGHT_LEVELS, CUSTOM_EFFORT);
  await saveCustomAgentForm();
  await waitForCustomMarkdown(
    (content) => parseCustomAgentFrontmatter(content).thoughtLevel === CUSTOM_EFFORT,
    "custom valid medium effort was not written to Markdown",
  );

  await openCustomAgentForm();
  await selectModelInScope(SUBAGENT_FORM_SELECTOR, UPSTREAM_MODEL_VALUE);
  await selectModelInScope(SUBAGENT_FORM_SELECTOR, MODEL_VALUE);
  await saveCustomAgentForm();
  // The same caliber as the builtin line: Active switching models are completed according to the highest gear of the model, and the old effort before switching is not restored.
  const switchedMarkdown = await waitForCustomMarkdown((content) => {
    const frontmatter = parseCustomAgentFrontmatter(content);
    return (
      frontmatter.model === MARKDOWN_MODEL_VALUE && frontmatter.thoughtLevel === HIGHEST_EFFORT
    );
  }, "custom did not use the model highest level after switching models");
  expect(switchedMarkdown).not.toContain(`thoughtLevel: ${CUSTOM_EFFORT}`);

  await openCustomAgentForm();
  await selectThoughtLevelInScope(SUBAGENT_FORM_SELECTOR, GENERAL_EFFORT);
  await selectThoughtLevelInScope(SUBAGENT_FORM_SELECTOR, CUSTOM_EFFORT);
  await saveCustomAgentForm();
  await waitForCustomMarkdown((content) => {
    const frontmatter = parseCustomAgentFrontmatter(content);
    return frontmatter.model === MARKDOWN_MODEL_VALUE && frontmatter.thoughtLevel === CUSTOM_EFFORT;
  }, "custom final Claude model + medium effort was not written to Markdown");
}

async function openCustomAgentForm() {
  const rowTestId = testId(TID_SUBAGENT_ROW, CUSTOM_AGENT_NAME);
  await waitForTestIdByDom(rowTestId);
  await browser.waitUntil(
    async () =>
      browser.execute((currentRowTestId) => {
        const row = document.querySelector<HTMLElement>(`[data-testid="${currentRowTestId}"]`);
        if (!row) return false;
        // The editing entry is carried by the entire row; the button with title in the row is deleted and cannot be positioned by button[title].
        row.click();
        return true;
      }, rowTestId),
    { timeout: 15000, timeoutMsg: "custom subagent row is not editable" },
  );
  await $(SUBAGENT_FORM_SELECTOR).waitForDisplayed({
    timeout: 15000,
    timeoutMsg: "custom subagent edit form did not open",
  });
}

async function saveCustomAgentForm() {
  await $(SUBAGENT_FORM_SELECTOR).$('button[type="submit"]').click();
  await browser.waitUntil(async () => !(await $(SUBAGENT_FORM_SELECTOR).isExisting()), {
    timeout: 15000,
    timeoutMsg: "custom subagent form did not close after saving",
  });
  await waitForTestIdByDom(testId(TID_SUBAGENT_ROW, CUSTOM_AGENT_NAME));
}

async function selectModelInScope(scope: string, model: string) {
  const decodedModel = decodeCustomModelValue(model);
  if (!decodedModel)
    throw new Error(`E2E only supports selecting custom provider models: ${model}`);
  const itemTestId = testId(TID_CHAT_MODEL_SELECT_ITEM, model);
  const groupTestId = testId(
    TID_CHAT_MODEL_SELECT_GROUP,
    `registry-provider:${decodedModel.providerId}`,
  );
  const trigger = $(scope).$(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await trigger.waitForClickable({ timeout: 15000 });
  await trigger.click();
  await browser.waitUntil(
    () =>
      browser.execute(
        (currentItemTestId, currentGroupTestId) =>
          Boolean(
            document.querySelector(`[data-testid="${currentItemTestId}"]`) ||
            document.querySelector(`[data-testid="${currentGroupTestId}"]`),
          ),
        itemTestId,
        groupTestId,
      ),
    { timeout: 15000, timeoutMsg: `model menu did not show ${model}` },
  );
  const itemVisible = await browser.execute(
    (currentItemTestId) => Boolean(document.querySelector(`[data-testid="${currentItemTestId}"]`)),
    itemTestId,
  );
  if (!itemVisible) {
    await browser.execute((currentGroupTestId) => {
      const group = document.querySelector<HTMLElement>(`[data-testid="${currentGroupTestId}"]`);
      if (!group) return;
      group.focus();
      for (const eventName of ["pointerenter", "mouseenter", "mousemove"] as const) {
        group.dispatchEvent(
          new MouseEvent(eventName, { bubbles: true, cancelable: true, view: window }),
        );
      }
      group.click();
    }, groupTestId);
  }
  await browser.waitUntil(
    () =>
      browser.execute(
        (currentItemTestId) =>
          Boolean(document.querySelector(`[data-testid="${currentItemTestId}"]`)),
        itemTestId,
      ),
    { timeout: 15000, timeoutMsg: `model menu did not show ${model}` },
  );
  await browser.execute((currentItemTestId) => {
    document.querySelector<HTMLElement>(`[data-testid="${currentItemTestId}"]`)?.click();
  }, itemTestId);
  await browser.waitUntil(
    async () =>
      (await $(scope)
        .$(sel(TID_CHAT_MODEL_SELECT_TRIGGER))
        .getAttribute("data-model-current-value")) === model,
    { timeout: 15000, timeoutMsg: `model control did not switch to ${model}` },
  );
}

async function assertThoughtOptionsAndSelectInScope(
  scope: string,
  levels: readonly string[],
  thoughtLevel: string,
) {
  if (scope === "body") {
    // The main input box has merged the model and thinking portals; the Subagent settings still use independent drop-down boxes.
    await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).click();
    const slider = $('[data-testid="composer-thought-slider"]');
    await slider.waitForDisplayed({ timeout: 15000 });
    expect(JSON.parse((await slider.getAttribute("data-levels")) ?? "[]")).toEqual(levels);
    expect(await selectCombinedComposerThoughtLevel(thoughtLevel)).toBe(true);
    await expect($(sel(TID_V4_MODEL_CONFIG))).toHaveAttribute("data-thought", thoughtLevel);
    return;
  }
  const trigger = $(scope).$(sel(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER));
  await trigger.waitForClickable({
    timeout: 15000,
    timeoutMsg: `reasoning effort control did not appear: ${scope}`,
  });
  await trigger.click();
  for (const level of levels) {
    await $(sel(testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, level))).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: `reasoning effort menu did not show ${level}`,
    });
  }
  const item = $(sel(testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, thoughtLevel)));
  await item.waitForClickable({ timeout: 15000 });
  await item.click();
  await assertCurrentThoughtLabel(scope, thoughtLevel);
}

async function selectThoughtLevelInScope(scope: string, thoughtLevel: string) {
  const trigger = $(scope).$(sel(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER));
  await trigger.waitForClickable({ timeout: 15000 });
  await trigger.click();
  const item = $(sel(testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, thoughtLevel)));
  await item.waitForClickable({
    timeout: 15000,
    timeoutMsg: `reasoning effort menu did not show ${thoughtLevel}`,
  });
  await item.click();
  await assertCurrentThoughtLabel(scope, thoughtLevel);
}

async function assertCurrentThoughtLabel(scope: string, thoughtLevel: string) {
  const acceptedLabels: Record<string, string[]> = {
    low: ["low", "低"],
    medium: ["medium", "中"],
    high: ["high", "高"],
    xhigh: ["extra high", "极高"],
    // Reason for repair: The aria-label of max in the Chinese interface is "highest". The old table lacks this file and can only match English max.
    max: ["max", "最高"],
  };
  await browser.waitUntil(
    async () => {
      const label = await $(scope)
        .$(sel(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER))
        .getAttribute("aria-label");
      return (acceptedLabels[thoughtLevel] ?? [thoughtLevel]).includes(
        (label ?? "").trim().toLowerCase(),
      );
    },
    { timeout: 15000, timeoutMsg: `reasoning effort control did not show ${thoughtLevel}` },
  );
}

/**
 * The display method of illegal historical effort: Model Selection treats missing and invalid reasoning as null values.
 * The control displays a placeholder, waits for the user to reselect, and does not echo the original value on the disk. Error prompts, saving disabled and original values ​​not being overwritten are asserted at the call site.
 */
async function assertThoughtLevelPlaceholder(scope: string) {
  const placeholderLabels = ["select reasoning level", "选择思考档位"];
  await browser.waitUntil(
    async () => {
      const label = await $(scope)
        .$(sel(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER))
        .getAttribute("aria-label");
      return placeholderLabels.includes((label ?? "").trim().toLowerCase());
    },
    { timeout: 15000, timeoutMsg: "reasoning effort control did not show the select placeholder" },
  );
}

async function assertNoGenericModelTooltip(scope: string) {
  const trigger = $(scope).$(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await trigger.waitForDisplayed({ timeout: 15000 });
  expect((await trigger.getAttribute("aria-label"))?.trim().toLowerCase()).not.toBe("model");
  await trigger.moveTo();
  await browser.pause(700);
  const tooltipTexts = await browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="tooltip"]')).map((element) =>
      (element.innerText ?? "").trim(),
    ),
  );
  expect(tooltipTexts).not.toContain("Model");
  expect(tooltipTexts).not.toContain("模型");
}

async function waitForAgentsState(
  predicate: (state: Record<string, unknown>) => boolean,
  timeoutMsg: string,
) {
  await browser.waitUntil(async () => predicate(await readAgentsState()), {
    timeout: 15000,
    timeoutMsg,
  });
}

/** Wait until the actively switched model is placed on the disk, and return to the gear that was written at the same time; the absence of a gear is regarded as incomplete completion. */
async function waitForBuiltInEffortAfterModelSwitch(
  agentName: string,
  modelValue: string,
  timeoutMsg: string,
): Promise<string> {
  await waitForAgentsState(
    (state) =>
      readBuiltInModelValue(state, agentName) === modelValue &&
      readBuiltInReasoningLevel(state, agentName) !== null,
    timeoutMsg,
  );
  const effort = readBuiltInReasoningLevel(await readAgentsState(), agentName);
  expect(effort).not.toBeNull();
  return effort!;
}

function readBuiltInSelection(state: Record<string, unknown>, agentName: string) {
  const map = state.builtInModelSelectionOverrides;
  if (!map || typeof map !== "object" || Array.isArray(map)) return null;
  const value = (map as Record<string, unknown>)[agentName];
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readBuiltInModelValue(state: Record<string, unknown>, agentName: string) {
  const selection = readBuiltInSelection(state, agentName);
  return typeof selection?.providerId === "string" && typeof selection.modelId === "string"
    ? encodeCustomModelValue(selection.providerId, selection.modelId)
    : null;
}

function readBuiltInReasoningLevel(state: Record<string, unknown>, agentName: string) {
  const options = readBuiltInSelection(state, agentName)?.options;
  if (!options || typeof options !== "object" || Array.isArray(options)) return null;
  const reasoningLevel = (options as Record<string, unknown>).reasoningLevel;
  return typeof reasoningLevel === "string" ? reasoningLevel : null;
}

async function waitForCustomMarkdown(predicate: (content: string) => boolean, timeoutMsg: string) {
  let latest = "";
  try {
    await browser.waitUntil(
      async () => {
        latest = await readFile(CUSTOM_AGENT_PATH, "utf8");
        return predicate(latest);
      },
      { timeout: 15000, timeoutMsg },
    );
  } catch (error) {
    // When the original text meets the assertion, the difference is often in the field format (for example, the model is placed as provider/model); bring the parsing results for direct comparison.
    throw new Error(
      `${timeoutMsg}\nparsed frontmatter: ${JSON.stringify(parseCustomAgentFrontmatter(latest))}\nlast read Markdown:\n${latest}`,
      { cause: error },
    );
  }
  return latest;
}

function parseCustomAgentFrontmatter(content: string): Record<string, unknown> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
  if (!match?.[1]) return {};
  const parsed = parseYaml(match[1]) as unknown;
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

async function assertBuiltInLayoutAcrossThemes() {
  await assertBuiltInRowsFit();
  try {
    await setRendererViewport(390, 844);
    for (const theme of ["pixcode-light", "pixcode-dark"] as const) {
      await setSettingsTheme(theme);
      await assertBuiltInRowsFit();
    }
  } finally {
    await clearRendererViewport();
  }
}

async function assertBuiltInRowsFit() {
  const result = await browser.execute(
    (rowPrefix, modelPrefix, thoughtTrigger, names) =>
      names.map((name) => {
        const row = document.querySelector<HTMLElement>(`[data-testid="${rowPrefix}-${name}"]`);
        const model = row?.querySelector<HTMLElement>(`[data-testid="${modelPrefix}-${name}"]`);
        const thought = row?.querySelector<HTMLElement>(`[data-testid="${thoughtTrigger}"]`);
        const modelRect = model?.getBoundingClientRect();
        const thoughtRect = thought?.getBoundingClientRect();
        return {
          hasModel: Boolean(modelRect),
          hasThought: Boolean(thoughtRect),
          horizontalOverflow: Boolean(row && row.scrollWidth > row.clientWidth + 1),
          name,
          overlaps: Boolean(
            modelRect &&
            thoughtRect &&
            modelRect.left < thoughtRect.right &&
            modelRect.right > thoughtRect.left &&
            modelRect.top < thoughtRect.bottom &&
            modelRect.bottom > thoughtRect.top,
          ),
        };
      }),
    TID_SUBAGENT_ROW,
    TID_SUBAGENT_BUILT_IN_MODEL_TRIGGER,
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
    ["general-purpose", "Explore"],
  );
  expect(result).toEqual([
    {
      hasModel: true,
      hasThought: true,
      horizontalOverflow: false,
      name: "general-purpose",
      overlaps: false,
    },
    {
      hasModel: true,
      hasThought: true,
      horizontalOverflow: false,
      name: "Explore",
      overlaps: false,
    },
  ]);
}

async function assertCustomFormLayoutAcrossThemes() {
  await assertCustomFormControlsFit();
  try {
    await setRendererViewport(390, 844);
    for (const theme of ["pixcode-light", "pixcode-dark"] as const) {
      await setSettingsTheme(theme);
      await assertCustomFormControlsFit();
    }
  } finally {
    await clearRendererViewport();
  }
}

async function assertCustomFormControlsFit() {
  const result = await browser.execute(
    (formSelector, modelTrigger, thoughtTrigger) => {
      const form = document.querySelector<HTMLElement>(formSelector);
      const model = form?.querySelector<HTMLElement>(`[data-testid="${modelTrigger}"]`);
      const thought = form?.querySelector<HTMLElement>(`[data-testid="${thoughtTrigger}"]`);
      const modelRect = model?.getBoundingClientRect();
      const thoughtRect = thought?.getBoundingClientRect();
      return {
        hasModel: Boolean(modelRect),
        hasThought: Boolean(thoughtRect),
        horizontalOverflow: Boolean(form && form.scrollWidth > form.clientWidth + 1),
        overlaps: Boolean(
          modelRect &&
          thoughtRect &&
          modelRect.left < thoughtRect.right &&
          modelRect.right > thoughtRect.left &&
          modelRect.top < thoughtRect.bottom &&
          modelRect.bottom > thoughtRect.top,
        ),
      };
    },
    SUBAGENT_FORM_SELECTOR,
    TID_CHAT_MODEL_SELECT_TRIGGER,
    TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  );
  expect(result).toEqual({
    hasModel: true,
    hasThought: true,
    horizontalOverflow: false,
    overlaps: false,
  });
}

async function setSettingsTheme(theme: "pixcode-light" | "pixcode-dark") {
  const changed = await browser.execute((nextTheme) => {
    const actions = (window as typeof window & { __testActions?: Record<string, unknown> })
      .__testActions;
    const setTheme = actions?.setTheme;
    if (typeof setTheme !== "function") return false;
    (setTheme as (value: string) => void)(nextTheme);
    return true;
  }, theme);
  expect(changed).toBe(true);
  await browser.pause(100);
}

async function setRendererViewport(width: number, height: number) {
  await sendRendererEmulationCommand("Emulation.setDeviceMetricsOverride", {
    deviceScaleFactor: 1,
    height,
    mobile: false,
    width,
  });
  await browser.waitUntil(
    async () => browser.execute((expectedWidth) => window.innerWidth === expectedWidth, width),
    { timeout: 10000, timeoutMsg: `renderer viewport did not converge to ${width}px` },
  );
}

async function clearRendererViewport() {
  await sendRendererEmulationCommand("Emulation.clearDeviceMetricsOverride");
}

async function sendRendererEmulationCommand(method: string, params: Record<string, unknown> = {}) {
  const sent = await browser.electron.execute(
    async (electron, command, commandParams) => {
      const window = electron.BrowserWindow.getAllWindows().find(
        (candidate) => !candidate.isDestroyed() && candidate.isVisible(),
      );
      if (!window) return false;
      const devtools = window.webContents.debugger;
      if (!devtools.isAttached()) devtools.attach("1.3");
      await devtools.sendCommand(command, commandParams);
      return true;
    },
    method,
    params,
  );
  expect(sent).toBe(true);
}

async function runSubagentScenario(input: {
  childMarker: string;
  childReplyToken: string;
  childEffort: string;
  finalToken: string;
  parentMarker: string;
  subagentType: string;
}) {
  const parentMarker = `${input.parentMarker}_${Date.now()}`;
  const prompt =
    `${parentMarker}: Use the Agent tool with subagent_type "${input.subagentType}". ` +
    `Ask it to reply with exactly "${input.childReplyToken}". ` +
    `After the subagent returns, reply with exactly "${input.finalToken}" and no other text.`;

  await sendV4Prompt(prompt);
  await waitForV4ComposerText(
    "",
    `${input.subagentType} composer input was not cleared after the first send`,
  );
  await waitForV4UserMessageContaining(parentMarker);
  const mainSessionId = (await getV4PaneSnapshot()).sessionId;
  if (!mainSessionId || mainSessionId === "draft") {
    throw new Error(`${input.subagentType} has no real parent sessionId`);
  }

  const parentInitialRecord = await waitForParentInitialRequestCapture(parentMarker);
  assertClaudeReasoningRecord(parentInitialRecord, PARENT_EFFORT);
  const parentModelIo = await waitForSuccessfulModelIo({
    marker: parentMarker,
    sessionId: mainSessionId,
  });
  assertClaudeReasoningBody(parentModelIo.body, PARENT_EFFORT);
  expect(parentModelIo.sessionId).toBe(mainSessionId);

  const childRecord = await waitForChildSubagentRequestCapture(input.childMarker);
  assertClaudeReasoningRecord(childRecord, input.childEffort);
  const childModelIo = await waitForSuccessfulModelIo({
    marker: `${input.childMarker}:`,
    querySource: "subagent",
    sessionIdPrefix: "sess_subagent_",
  });
  assertClaudeReasoningBody(childModelIo.body, input.childEffort);
  expect(childModelIo.sessionId).toMatch(/^sess_subagent_/u);
  expect(childModelIo.sessionId).not.toBe(mainSessionId);

  const parentContinuationRecord = await waitForParentContinuationRequestCapture(
    input.childReplyToken,
  );
  assertClaudeReasoningRecord(parentContinuationRecord, PARENT_EFFORT);

  await waitForV4AssistantMessageContaining(input.finalToken);
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    `${input.subagentType} runtime catalog case did not return to idle after completion`,
    90000,
  );
  const agentBlock = await waitForToolCallBlockByToolName("Agent");
  expect(agentBlock.status).toBe("completed");
  return childRecord;
}

function assertClaudeReasoningRecord(record: E2ENetworkCaptureRecord, effort: string) {
  expect(record.path).toContain("/messages");
  assertClaudeReasoningBody(asRecord(record.requestJson), effort);
}

function assertClaudeReasoningBody(body: Record<string, unknown>, effort: string) {
  expect(body.model).toBe(MODEL_ID);
  expect(body.max_tokens).toBe(expectedAnthropicMaxTokens(effort));
  expect(readNestedValue(body, ["thinking", "type"])).toBe("enabled");
  expect(readNestedValue(body, ["thinking", "budget_tokens"])).toBe(
    expectedAnthropicThinkingBudget(effort),
  );
  expect(readNestedValue(body, ["output_config", "effort"])).toBe(effort);
  expect(body.reasoning_effort).toBeUndefined();
}

function expectedAnthropicMaxTokens(effort: string): number {
  if (REASONING_BUDGETS[effort] === undefined) {
    throw new Error(`unknown Claude reasoning effort: ${effort}`);
  }
  // Bug root cause: 31,999 in the failure log belongs to thinking.budget_tokens, not
  // max_tokens. Anthropic's total output cap remains at 32K, and only internal thinking budgets are used to reserve visible output.
  return MODEL_OUTPUT_TOKEN_BUDGET;
}

function expectedAnthropicThinkingBudget(effort: string): number {
  const catalogBudget = REASONING_BUDGETS[effort];
  if (catalogBudget === undefined) {
    throw new Error(`unknown Claude reasoning effort: ${effort}`);
  }
  // Registry only executes the Option Spec; fixtures explicitly reserve 1 token for visible output and do not rely on old catalog completion.
  return catalogBudget;
}

async function waitForParentInitialRequestCapture(parentMarker: string) {
  return waitForCaptureRecord(
    (artifact) =>
      artifact?.records.find(
        (record) =>
          isMessageRequest(record) &&
          record.status === "complete" &&
          captureContainsText(record.requestJson, parentMarker) &&
          readModelFromCapture(record.requestJson) === MODEL_ID &&
          !captureContainsText(record.requestJson, "Generate a concise title") &&
          !latestUserMessageHasToolResult(record.requestJson),
      ) ?? null,
    `no parent first-turn request captured: ${parentMarker}`,
  );
}

async function waitForChildSubagentRequestCapture(childMarker: string) {
  return waitForCaptureRecord(
    (artifact) =>
      artifact?.records.find(
        (record) =>
          isMessageRequest(record) &&
          record.status === "complete" &&
          captureContainsText(record.requestJson, `${childMarker}:`) &&
          readModelFromCapture(record.requestJson) === MODEL_ID,
      ) ?? null,
    `no child request captured: ${childMarker}`,
  );
}

async function waitForParentContinuationRequestCapture(childReplyToken: string) {
  return waitForCaptureRecord(
    (artifact) =>
      artifact?.records.findLast(
        (record) =>
          isMessageRequest(record) &&
          record.status === "complete" &&
          latestUserToolResultContainsText(record.requestJson, childReplyToken) &&
          readModelFromCapture(record.requestJson) === MODEL_ID,
      ) ?? null,
    `no parent continuation request captured: ${childReplyToken}`,
  );
}

async function waitForCaptureRecord(
  findRecord: (artifact: E2ENetworkCaptureArtifact | null) => E2ENetworkCaptureRecord | null,
  timeoutMsg: string,
): Promise<E2ENetworkCaptureRecord> {
  let matched: E2ENetworkCaptureRecord | null = null;
  await browser.waitUntil(
    async () => {
      matched = findRecord(await readCaptureArtifact());
      return Boolean(matched);
    },
    { timeout: 45000, timeoutMsg },
  );
  if (!matched)
    throw new Error(`${timeoutMsg}, and the record was still empty after waiting to complete`);
  return matched as E2ENetworkCaptureRecord;
}

async function readCaptureArtifact(): Promise<E2ENetworkCaptureArtifact | null> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) return null;
  try {
    return JSON.parse(await readFile(capturePath, "utf8")) as E2ENetworkCaptureArtifact;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function waitForSuccessfulModelIo(input: {
  marker: string;
  querySource?: "main_turn" | "subagent";
  sessionId?: string;
  sessionIdPrefix?: string;
}): Promise<ModelIoMatch> {
  let matched: ModelIoMatch | null = null;
  await browser.waitUntil(
    async () => {
      for (const { line, record } of await readModelIoRecords()) {
        if (!line.includes(input.marker)) continue;
        if (
          record.error !== undefined ||
          record.response === undefined ||
          record.querySource !== (input.querySource ?? "main_turn") ||
          (input.sessionId !== undefined && record.sessionId !== input.sessionId) ||
          (input.sessionIdPrefix !== undefined &&
            (typeof record.sessionId !== "string" ||
              !record.sessionId.startsWith(input.sessionIdPrefix)))
        ) {
          continue;
        }
        const body = parseJsonObject(record.request?.body);
        if (!body || body.bodySource === "ai_sdk_options" || typeof record.sessionId !== "string") {
          continue;
        }
        matched = { body, sessionId: record.sessionId };
        return true;
      }
      return false;
    },
    { timeout: 45000, timeoutMsg: `no successful model-io found: ${input.marker}` },
  );
  if (!matched) throw new Error(`model-io still empty after waiting to complete: ${input.marker}`);
  return matched;
}

async function readModelIoRecords(): Promise<Array<{ line: string; record: ModelIoRecord }>> {
  const debugDir = join(resolveE2EStorageRoot(), "cli", "debug");
  const files = await readdir(debugDir).catch(() => []);
  const records: Array<{ line: string; record: ModelIoRecord }> = [];
  for (const file of files.filter(
    (name) => name.startsWith("model-io-") && name.endsWith(".jsonl"),
  )) {
    const content = await readFile(join(debugDir, file), "utf8").catch(() => "");
    for (const line of content.split("\n")) {
      const record = parseJsonObject(line) as ModelIoRecord | null;
      if (record) records.push({ line, record });
    }
  }
  return records;
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return parseJsonObject(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  const record = parseJsonObject(value);
  if (!record) throw new Error("provider capture requestJson is not an object");
  return record;
}

function isMessageRequest(record: E2ENetworkCaptureRecord) {
  return record.method === "POST" && record.path.includes("/messages");
}

function readModelFromCapture(value: unknown) {
  const model = parseJsonObject(value)?.model;
  return typeof model === "string" ? model : null;
}

function latestUserMessageHasToolResult(requestJson: unknown) {
  const messages = parseJsonObject(requestJson)?.messages;
  if (!Array.isArray(messages)) return false;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = parseJsonObject(messages[index]);
    if (message?.role !== "user") continue;
    return (
      Array.isArray(message.content) &&
      message.content.some((part) => parseJsonObject(part)?.type === "tool_result")
    );
  }
  return false;
}

function latestUserToolResultContainsText(requestJson: unknown, expectedText: string) {
  const messages = parseJsonObject(requestJson)?.messages;
  if (!Array.isArray(messages)) return false;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = parseJsonObject(messages[index]);
    if (message?.role !== "user") continue;
    return (
      Array.isArray(message.content) &&
      message.content.some(
        (part) =>
          parseJsonObject(part)?.type === "tool_result" && captureContainsText(part, expectedText),
      )
    );
  }
  return false;
}

function readNestedValue(value: unknown, path: string[]) {
  let current: unknown = value;
  for (const key of path) {
    const record = parseJsonObject(current);
    if (!record) return undefined;
    current = record[key];
  }
  return current;
}

function readToolNamesFromCapture(value: unknown): string[] {
  const tools = parseJsonObject(value)?.tools;
  if (!Array.isArray(tools)) return [];
  return tools.flatMap((tool) => {
    const name = parseJsonObject(tool)?.name;
    return typeof name === "string" ? [name] : [];
  });
}

function captureContainsText(value: unknown, expected: string): boolean {
  if (typeof value === "string") return value.includes(expected);
  if (Array.isArray(value)) return value.some((item) => captureContainsText(item, expected));
  const record = parseJsonObject(value);
  return record
    ? Object.values(record).some((child) => captureContainsText(child, expected))
    : false;
}
