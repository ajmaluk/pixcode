// M5 access control: composer toolbar (model selector/think depth/mode/slash candidate panel).
// Evidence layer L3:
// 1) slash panel - shows CLI builtin and App Composer-only catalog (compact/goal/init/plan; no resume-goal), fuzzy filtering, selected insertion command pill;
// 2) Model selector - Composer Draft updates immediately after switching to another registered model + thinking depth;
// 3) Mode selection - ChatModeSwitchControl immediately updates the same Composer Draft;
// 4) context usage - usage.contextWindow projection after the first round of ModelComplete (data-usage-used>0).
// 5) task → draft - The slash directory is still independently rehydrated when there is already a model directory, and custom commands continue to appear.
// 6) draft → known task - the slash directory of the same workspace is not cleared by task navigation.
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { MobileRpcFrameGate, mobileRpcFrameIdentity } from "#e2e/helpers/mobile-rpc-frame-gate";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  readModelProvider,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_ALTERNATE_PROVIDER_ID,
  UPSTREAM_ALTERNATE_MODEL,
} from "#e2e/helpers/upstream-provider";
import {
  TID_CHAT_MODE_SELECT_TRIGGER,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  TID_V4_COMPOSER_INPUT,
  TID_V4_MODEL_CONFIG,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_BACK_BUTTON,
} from "@pixcode/shared/test-ids";
import {
  clickV4SlashOption,
  getV4ComposerText,
  setV4ComposerText,
  getV4ConfigProjection,
  getV4ModelConfig,
  getLatestV4CommandAck,
  getV4PaneSnapshot,
  getV4SlashOptionIds,
  hasV4SlashPanel,
  prepareV4ConversationE2E,
  sendV4Prompt,
  selectV4TaskById,
  startNewV4Draft,
  switchV4Mode,
  switchV4Model,
  waitForV4Pane,
  waitForV4SlashOption,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

import {
  waitForUpstreamNetworkCapture,
  assertUpstreamThoughtLevelCapture,
  assertUpstreamRequestCapture,
} from "#e2e/helpers/upstream-capture";

import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

import { seedPersonalProviderConfig } from "#e2e/helpers/model-provider-restart-config";
import { waitForProviderConfigPolling } from "#e2e/helpers/provider-config-polling";

const CUSTOM_SLASH_COMMAND_NAME = "e2e-draft-catalog";
const CUSTOM_SLASH_OPTION_ID = `slash:${CUSTOM_SLASH_COMMAND_NAME}`;
const CUSTOM_SLASH_COMMAND_DIR = join(getE2EAppDataPaths().homeDir, ".pixcode", "commands");
const CUSTOM_SLASH_COMMAND_PATH = join(CUSTOM_SLASH_COMMAND_DIR, `${CUSTOM_SLASH_COMMAND_NAME}.md`);
const COMPOSER_PICKER_TRIGGER_IDS = {
  mode: TID_CHAT_MODE_SELECT_TRIGGER,
  model: TID_CHAT_MODEL_SELECT_TRIGGER,
} as const;

type ComposerPicker = keyof typeof COMPOSER_PICKER_TRIGGER_IDS;

async function openComposerPicker(picker: ComposerPicker) {
  const trigger = $(`[data-testid="${COMPOSER_PICKER_TRIGGER_IDS[picker]}"]`);
  await trigger.waitForClickable({ timeout: 30000 });
  await trigger.click();
}

async function waitForOnlyComposerPickerOpen(picker: ComposerPicker, transition: string) {
  let latest: unknown = null;
  await browser.waitUntil(
    async () => {
      latest = await browser.execute((triggerIds) => {
        const expanded = Object.fromEntries(
          Object.entries(triggerIds).map(([key, testId]) => [
            key,
            document
              .querySelector<HTMLElement>(`[data-testid="${testId}"]`)
              ?.getAttribute("aria-expanded") ?? null,
          ]),
        );
        return {
          expanded,
          listboxes: document.querySelectorAll('[role="listbox"]').length,
          menus: document.querySelectorAll('[role="menu"], [data-testid="composer-model-panel"]')
            .length,
        };
      }, COMPOSER_PICKER_TRIGGER_IDS);
      const state = latest as {
        expanded: Record<ComposerPicker, string | null>;
        listboxes: number;
        menus: number;
      };
      const expectedListboxes = picker === "model" ? 1 : 0;
      const expectedMenus = 1;
      return (
        state.expanded[picker] === "true" &&
        Object.entries(state.expanded).every(
          ([key, value]) => key === picker || value !== "true",
        ) &&
        state.listboxes === expectedListboxes &&
        state.menus === expectedMenus
      );
    },
    {
      timeout: 5000,
      timeoutMsg: `After ${transition}, the target picker was not the only one open; latest=${JSON.stringify(latest)}`,
    },
  );
}

async function waitForNoComposerPickerOpen(transition: string) {
  let latest: unknown = null;
  await browser.waitUntil(
    async () => {
      latest = await browser.execute(
        (triggerIds) => ({
          expanded: Object.fromEntries(
            Object.entries(triggerIds).map(([key, testId]) => [
              key,
              document
                .querySelector<HTMLElement>(`[data-testid="${testId}"]`)
                ?.getAttribute("aria-expanded") ?? null,
            ]),
          ),
          listboxes: document.querySelectorAll('[role="listbox"]').length,
          menus: document.querySelectorAll('[role="menu"], [data-testid="composer-model-panel"]')
            .length,
        }),
        COMPOSER_PICKER_TRIGGER_IDS,
      );
      const state = latest as {
        expanded: Record<ComposerPicker, string | null>;
        listboxes: number;
        menus: number;
      };
      return (
        Object.values(state.expanded).every((value) => value !== "true") &&
        state.listboxes === 0 &&
        state.menus === 0
      );
    },
    {
      timeout: 5000,
      timeoutMsg: `After ${transition}, not all composer pickers closed; latest=${JSON.stringify(latest)}`,
    },
  );
}

async function closeComposerPicker() {
  // Exit animation unloads the panel between WebDriver calls; reads state at the same time to avoid stale elements.
  const providerState = await browser.execute(
    () =>
      document
        .querySelector('[data-testid="composer-provider-panel"]')
        ?.getAttribute("data-state") ?? null,
  );
  if (providerState === "open") await browser.keys("Escape");
  await $('[data-testid="composer-provider-panel"]').waitForExist({ reverse: true });
  await browser.keys("Escape");
  await waitForNoComposerPickerOpen("Escape");
}

const ACK_PROVIDER = "e2e-ack-glm";
async function seedAckProvider() {
  const upstream = await readModelProvider(UPSTREAM_PROVIDER_ID);
  if (!upstream) throw new Error("Missing replay provider");
  await seedPersonalProviderConfig(getE2EAppDataPaths().configFile, {
    id: ACK_PROVIDER,
    label: "ACK GLM",
    apiFormat: "anthropic-messages",
    apiKey: upstream.apiKey,
    baseURL: upstream.endpoints.anthropic ?? upstream.endpoints.baseURL!,
    models: [
      {
        id: "GLM-5.3",
        reasoningLevel: {
          values: ["high", "max"],
          map: '{"thinking":{"type":"enabled"},"output_config":{"effort":reasoningLevel}}',
        },
      },
    ],
  });
  await waitForProviderConfigPolling();
}

async function expectPersistedThought(sessionId: string, thought: string) {
  const db = new DatabaseSync(join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    await browser.waitUntil(
      () => {
        const row = db
          .prepare(
            "SELECT data FROM session_entry WHERE session_id=? AND type='runtime/model_selection' ORDER BY id DESC LIMIT 1",
          )
          .get(sessionId) as { data: string } | undefined;
        return Boolean(
          row && JSON.parse(row.data).modelSelection?.options?.reasoningLevel === thought,
        );
      },
      {
        timeout: 10000,
        timeoutMsg: "Only changing the breakpoint did not write to Session Selection",
      },
    );
  } finally {
    db.close();
  }
}

describe("v4 M5 access control: composer toolbar and slash candidate panel", () => {
  let completedTaskId: string | null = null;
  let customSlashHydratedInDraft = false;

  async function ensureCompletedTask() {
    if (completedTaskId) {
      return completedTaskId;
    }
    await prepareV4ConversationE2E();
    await sendV4Prompt("E2E_V4_COMPOSER_TOOLBAR_SEED establish a session");
    await waitForV4TimelineContaining("V4_COMPOSER_TOOLBAR_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not return to idle",
      45000,
    );
    completedTaskId = (await getV4PaneSnapshot()).sessionId;
    if (!completedTaskId || completedTaskId === "draft") {
      throw new Error("composer toolbar first turn left no completed task that can be reopened");
    }
    return completedTaskId;
  }

  async function ensureCustomSlashHydratedInDraft() {
    if (customSlashHydratedInDraft) {
      return;
    }
    await startNewV4Draft();
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable after task → draft",
    });
    await waitForV4SlashOption(CUSTOM_SLASH_OPTION_ID);
    expect(await getV4SlashOptionIds()).toContain(CUSTOM_SLASH_OPTION_ID);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "Composer was not cleared after the task → draft slash regression assertion",
    });
    customSlashHydratedInDraft = true;
  }

  before(async () => {
    await skipOccupationOnboardingIfPresent();
    await mkdir(CUSTOM_SLASH_COMMAND_DIR, { recursive: true });
    await writeFile(
      CUSTOM_SLASH_COMMAND_PATH,
      [
        "---",
        "description: E2E task-to-draft slash catalog rehydration",
        "argument-hint: [scope]",
        "---",
        "",
        "Draft slash catalog fixture $ARGUMENTS.",
      ].join("\n"),
      "utf-8",
    );
  });

  afterEach(async () => {
    // When an interaction assertion fails, its menu will still be closed to prevent the next click from being regarded as closing the old popup layer.
    const open = await browser.execute(() =>
      Boolean(document.querySelector('[role="menu"], [data-testid="composer-model-panel"]')),
    );
    if (open) await closeComposerPicker();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(CUSTOM_SLASH_COMMAND_PATH, { force: true });
    await clearAppData();
  });

  it("slash panel: / triggers directory candidates, selects the insert command after filtering", async () => {
    await prepareV4ConversationE2E();

    // `/` Trigger: All built-in commands of the CLI protocol catalog appear, but UI private alias do not appear.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    await waitForV4SlashOption("slash:compact");
    await waitForV4SlashOption("slash:init");
    await waitForV4SlashOption("app-slash:plan");
    const optionIds = await getV4SlashOptionIds();
    expect(optionIds).toContain("slash:compact");
    expect(optionIds).toContain("slash:goal");
    expect(optionIds).toContain("slash:init");
    expect(optionIds).toContain("app-slash:plan");
    expect(optionIds).not.toContain("slash:plan");
    expect(optionIds).not.toContain("slash:resume-goal");

    // /plan is already a local mode operation; the old assertion waits for the CLI pill and cannot override the actual mode switch.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/plan", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    await waitForV4SlashOption("app-slash:plan");
    expect(await clickV4SlashOption("app-slash:plan")).toBe(true);
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_V4_MODEL_CONFIG}"]`).getAttribute("data-plan-enabled")) ===
        "true",
      {
        timeout: 15000,
        timeoutMsg: "Draft did not enter plan mode after selecting /plan",
      },
    );
    expect((await getV4ComposerText()) ?? "").toBe("");
    expect((await getV4PaneSnapshot()).sessionId).toBe("draft");
    // Plan menu items are checkboxes; clicking the same item again turns it off rather than selecting a non-existent plan-off item.
    await switchV4Mode("plan");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "Composer was not cleared after selecting /plan",
    });

    // Fuzzy filter: /goa → goal is still a candidate
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/goa", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
    await waitForV4SlashOption("slash:goal");

    // Checked: Insert `/goal ` command text (mention pill of markdown), the panel closes
    expect(await clickV4SlashOption("slash:goal")).toBe(true);
    await browser.waitUntil(async () => ((await getV4ComposerText()) ?? "").startsWith("/goal"), {
      timeout: 15000,
      timeoutMsg: "Command was not inserted into the composer after selecting the slash candidate",
    });
    await browser.waitUntil(async () => !(await hasV4SlashPanel()), {
      timeout: 15000,
      timeoutMsg: "Panel did not close after selecting the slash candidate",
    });

    // Clear the draft to avoid affecting subsequent use cases
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable",
    });
  });

  it("Model Selector/Thinking Depth/Mode Switch → config projection update; usage projection is non-zero", async () => {
    await ensureCompletedTask();
    await browser.execute(() => {
      const probe = { empty: 0, disabled: 0, samples: 0, stop: () => {} };
      const observer = new MutationObserver(() => {
        const list = document.querySelector("[data-composer-model-list]");
        if (!list) return;
        probe.samples++;
        if (!list.textContent?.trim()) probe.empty++;
        if (document.querySelector<HTMLButtonElement>("[data-composer-combined-model]")?.disabled)
          probe.disabled++;
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled"],
      });
      probe.stop = () => observer.disconnect();
      (window as Window & { __composerCatalogProbe?: typeof probe }).__composerCatalogProbe = probe;
    });

    // Segmented waiting with the latest projection value (the current value of config is included in the timeout message to facilitate locating which segment is stuck).
    const waitForModelConfig = async (
      predicate: (cfg: {
        provider: string | null;
        model: string | null;
        thought: string | null;
      }) => boolean,
      label: string,
    ) => {
      let latest: unknown = null;
      try {
        await browser.waitUntil(
          async () => {
            const cfg = await getV4ModelConfig();
            latest = cfg;
            return predicate(cfg);
          },
          { timeout: 30000, timeoutMsg: label },
        );
      } catch (error) {
        // Failure diagnosis: v4 command ack ring buffer (production renderer log is off, this is the only probe side).
        const acks = await browser
          .execute(() =>
            JSON.stringify(
              (window as Window & { __pixcodeV4CommandAcksE2E?: unknown[] })
                .__pixcodeV4CommandAcksE2E ?? [],
            ),
          )
          .catch(() => "acks unavailable");
        throw new Error(`${label}; latest=${JSON.stringify(latest)}; acks=${acks}`, {
          cause: error,
        });
      }
    };

    // Model selector: switch to the second registered model + thought=max
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");
    await waitForModelConfig(
      (cfg) => cfg.model === UPSTREAM_SECONDARY_MODEL,
      "config.model projection did not update after switching the model picker",
    );
    await waitForModelConfig(
      (cfg) => cfg.thought === "max",
      "config.thought projection did not update after switching the thinking depth",
    );
    const cfg = await getV4ModelConfig();
    expect(cfg.provider).toBe(UPSTREAM_PROVIDER_ID);
    // Only change the gear and do not send: Bot reads the Session, not the display value of Composer.
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "high");
    await expectPersistedThought(completedTaskId!, "high");
    await browser.keys(["Control", "t"]);
    await browser.waitUntil(async () => (await getV4ModelConfig()).thought !== "high", {
      timeout: 10000,
    });
    await expectPersistedThought(completedTaskId!, (await getV4ModelConfig()).thought!);

    // Keep the panel after selecting the mode in an existing session, and continue adjusting files in the original panel after ACK.
    for (const selected of [false, true]) {
      await openComposerPicker("model");
      const option = $(
        `[data-testid^="chat-model-select-item-"]${selected ? '[data-checked="true"]' : ':not([data-checked="true"])'}:not([data-model-option-locked])`,
      );
      await option.waitForClickable({ timeout: 15000 });
      const value = (await option.getAttribute("data-testid"))!.slice(
        "chat-model-select-item-".length,
      );
      await option.click();
      await waitForOnlyComposerPickerOpen(
        "model",
        selected ? "reselect the current model" : "select another model",
      );
      await browser.waitUntil(
        async () =>
          (await $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`).getAttribute(
            "data-model-current-value",
          )) === value,
        { timeout: 15000 },
      );
      await closeComposerPicker();
    }

    // Just click on Provider and do not send: You must confirm the Session configuration before Feishu will immediately read the new selection.
    await browser.execute(() => {
      (window as Window & { __pixcodeV4CommandAcksE2E?: unknown[] }).__pixcodeV4CommandAcksE2E = [];
    });
    await openComposerPicker("model");
    await $('[data-testid="composer-provider-trigger"]').click();
    await $(
      `[data-model-provider-key="registry-provider:${UPSTREAM_ALTERNATE_PROVIDER_ID}"]`,
    ).click();
    await waitForModelConfig(
      (value) =>
        value.provider === UPSTREAM_ALTERNATE_PROVIDER_ID &&
        value.model === UPSTREAM_ALTERNATE_MODEL,
      "Target model was not selected automatically after the Provider click",
    );
    await waitForOnlyComposerPickerOpen(
      "model",
      "keep the popover open after switching Provider in an existing session",
    );
    await browser.waitUntil(
      async () => {
        const slider = $('[data-testid="composer-thought-slider"]');
        const levels = JSON.parse((await slider.getAttribute("data-levels")) ?? "[]") as string[];
        return levels.includes((await getV4ModelConfig()).thought ?? "");
      },
      {
        timeout: 15000,
        timeoutMsg: "Think did not sync to a valid level after the Provider switch",
      },
    );
    await browser.waitUntil(
      async () => (await getLatestV4CommandAck("switchModelConfig"))?.status === "accepted",
      {
        timeout: 15000,
        timeoutMsg: "Provider switch did not receive a session-config success receipt",
      },
    );
    await waitForOnlyComposerPickerOpen(
      "model",
      "keep the original popover after config confirmation",
    );
    await closeComposerPicker();
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");

    // Plan has become an independent switch. After it is turned on, it still retains the build mode, and the old mode=plan cannot be asserted.
    const catalogProbe = await browser.execute(() => {
      const target = window as Window & {
        __composerCatalogProbe?: { empty: number; disabled: number; samples: number; stop(): void };
      };
      const probe = target.__composerCatalogProbe!;
      probe.stop();
      delete target.__composerCatalogProbe;
      return { empty: probe.empty, disabled: probe.disabled, samples: probe.samples };
    });
    expect(catalogProbe.samples).toBeGreaterThan(0);
    expect(catalogProbe.empty).toBe(0);
    // The panel remains mounted so disabled frames during ACK can be observed; the directory should still not be cleared.
    expect(catalogProbe.disabled).toBeGreaterThan(0);
    const modeTrigger = await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`);
    await browser.execute((id) => {
      const trigger = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const probe = {
        animated: false,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        stop: () => {},
      };
      const observer = new MutationObserver(() => {
        for (const node of trigger.querySelectorAll<HTMLElement>("[style]")) {
          const style = getComputedStyle(node);
          if (style.transform !== "none" && Number(style.opacity) > 0 && Number(style.opacity) < 1)
            probe.animated = true;
        }
      });
      observer.observe(trigger, { subtree: true, attributes: true, attributeFilter: ["style"] });
      probe.stop = () => observer.disconnect();
      (window as Window & { __modeRollProbe?: typeof probe }).__modeRollProbe = probe;
    }, TID_CHAT_MODE_SELECT_TRIGGER);
    try {
      // Edit only retains historical compatibility and is no longer a menu candidate; validates the same scroll interaction with existing Guarded mode.
      await switchV4Mode("guarded");
      await browser.waitUntil(
        async () => {
          const label = await modeTrigger.$("span[title]");
          return (await label.getText()) === (await label.getAttribute("title"));
        },
        { timeout: 5000, timeoutMsg: "mode rolling label did not settle" },
      );
      expect((await $(`[data-testid="${TID_CHAT_MODE_SELECT_TRIGGER}"]`)).elementId).toBe(
        modeTrigger.elementId,
      );
      const motion = await browser.execute(() => {
        const probe = (
          window as Window & { __modeRollProbe?: { animated: boolean; reduced: boolean } }
        ).__modeRollProbe!;
        return { animated: probe.animated, reduced: probe.reduced };
      });
      expect(motion.animated).toBe(!motion.reduced);
    } finally {
      await browser.execute(() => {
        const target = window as Window & { __modeRollProbe?: { stop: () => void } };
        target.__modeRollProbe?.stop();
        delete target.__modeRollProbe;
      });
      await switchV4Mode("build");
    }
    await switchV4Mode("plan");
    await browser.waitUntil(
      () =>
        browser.execute(
          (testId) =>
            document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.dataset
              .planEnabled === "true",
          TID_V4_MODEL_CONFIG,
        ),
      { timeout: 15000, timeoutMsg: "Plan toggle was not written back to the Composer" },
    );
    expect((await getV4ModelConfig()).mode).toBe("build");
    expect(await $('[data-testid="v4-composer-plan-marker"]').isDisplayed()).toBe(true);

    // context usage: usage.contextWindow projection is non-zero after the first round of ModelComplete
    const projection = await getV4ConfigProjection();
    expect(projection.usageUsed).toBeGreaterThan(0);
  });

  it("Merge model/think layer and mode picker are mutually exclusive", async () => {
    await ensureCompletedTask();
    expect(await $(`[data-testid="${TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER}"]`).isExisting()).toBe(
      false,
    );
    await openComposerPicker("mode");
    await waitForOnlyComposerPickerOpen("mode", "open mode picker");
    const originalWidth = (await $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`).getSize())
      .width;
    await openComposerPicker("model");
    await waitForOnlyComposerPickerOpen("model", "mode → merged menu");
    expect(
      await $('[data-testid="composer-provider-trigger"] [data-provider-access-badge]').getText(),
    ).toBe("API");
    const triggerAppearance = await browser.execute(() => {
      const trigger = document.querySelector<HTMLElement>("[data-composer-combined-model]")!;
      const style = getComputedStyle(trigger);
      return { background: style.backgroundColor, radius: Number.parseFloat(style.borderRadius) };
    });
    expect(triggerAppearance.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(triggerAppearance.radius).toBeGreaterThan(0);
    expect(triggerAppearance.radius).toBeLessThan(14);
    expect(await $('[data-testid="composer-model-panel"]').getAttribute("data-align")).toBe(
      "center",
    );
    const expandedTrigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
    // The Chinese alternatives below match the zh-CN locale resource.
    expect(await expandedTrigger.getText()).toMatch(/Select model|选择模型/);
    const minimumWidth = await browser.execute(
      () => 8 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
    );
    expect((await expandedTrigger.getSize()).width).toBe(Math.max(originalWidth, minimumWidth));
    const labelFits = await browser.execute(() => {
      const label = document.querySelector<HTMLElement>("[data-composer-open-label]")!;
      return label.scrollWidth <= label.clientWidth;
    });
    expect(labelFits).toBe(true);
    const search = $('[data-testid="composer-model-search"]');
    await search.setValue("__no_matching_model__");
    expect(await $$("[data-composer-model-list] [role=option]").length).toBe(0);
    expect(await $("[data-composer-model-list] [role=status]").isDisplayed()).toBe(true);
    await search.setValue(" ");
    expect(await $$("[data-composer-model-list] [role=option]").length).toBeGreaterThan(0);
    const modelFonts = await browser.execute(() => {
      const row = document.querySelector<HTMLElement>(
        '[data-composer-model-list] [role="option"]',
      )!;
      const name = row.querySelector<HTMLElement>("[title]")!;
      return {
        name: getComputedStyle(name).fontSize,
        row: getComputedStyle(row).fontSize,
      };
    });
    expect(modelFonts.name).toBe(modelFonts.row);
    expect(await $('[data-testid="composer-thought-endpoints"]').isExisting()).toBe(false);
    expect(await $("[data-composer-model-heading]").getText()).toMatch(/Models|模型/);
    expect(await $('[data-testid="composer-thought-slider"]').isDisplayed()).toBe(true);
    const declaredLevels = JSON.parse(
      (await $('[data-testid="composer-thought-slider"]').getAttribute("data-levels")) ?? "[]",
    ) as string[];
    expect(await $$("[data-composer-thought-stop]").length).toBe(declaredLevels.length);
    expect(await $('[data-testid="composer-thought-track"]').isDisplayed()).toBe(true);
    const trackGeometry = await browser.execute(() => {
      const track = document.querySelector<HTMLElement>('[data-testid="composer-thought-track"]')!;
      const fill = track.querySelector<HTMLElement>(".composer-thought-slider-fill")!;
      return {
        trackHeight: track.getBoundingClientRect().height,
        fillHeight: fill.getBoundingClientRect().height,
        topOffset: fill.getBoundingClientRect().top - track.getBoundingClientRect().top,
        border: getComputedStyle(track).borderTopWidth,
      };
    });
    expect(trackGeometry.border).toBe("0px");
    expect(trackGeometry.topOffset).toBe(0);
    expect(trackGeometry.fillHeight).toBe(trackGeometry.trackHeight);
    const motion = await browser.execute(() => {
      const thumb = document.querySelector(".composer-thought-slider-thumb")!;
      const fill = document.querySelector(".composer-thought-slider-fill")!;
      return {
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        thumb: getComputedStyle(thumb).transitionDuration,
        fill: getComputedStyle(fill).transitionDuration,
        gradient: getComputedStyle(fill, "::before").transitionDuration,
        gradientProperty: getComputedStyle(fill, "::before").transitionProperty,
      };
    });
    expect(motion.thumb).toBe(motion.reduced ? "0s" : "0.12s");
    expect(motion.fill).toBe(motion.thumb);
    const menuLayout = await browser.execute(() => {
      const list = document.querySelector<HTMLElement>("[data-composer-model-list]")!;
      const menu = list.closest('[data-testid="composer-model-panel"]')!;
      return {
        outerOverflow: getComputedStyle(menu).overflowY,
        listOverflow: getComputedStyle(list).overflowY,
        appRegion: getComputedStyle(menu).getPropertyValue("app-region"),
      };
    });
    expect(menuLayout.outerOverflow).toBe("hidden");
    expect(menuLayout.listOverflow).toBe("auto");
    expect(menuLayout.appRegion).toBe("no-drag");
    const modelList = $("[data-composer-model-list]");
    try {
      await browser.execute(() => {
        const list = document.querySelector<HTMLElement>("[data-composer-model-list]")!;
        list.style.maxHeight = "30px";
        list.scrollTop = 0;
      });
      await browser.waitUntil(
        async () => (await modelList.getAttribute("data-scroll-mask")) === "bottom",
      );
      for (const [position, mask] of [
        [0.5, "both"],
        [1, "top"],
      ] as const) {
        await browser.execute((ratio) => {
          const list = document.querySelector<HTMLElement>("[data-composer-model-list]")!;
          list.scrollTop = (list.scrollHeight - list.clientHeight) * ratio;
        }, position);
        await browser.waitUntil(
          async () => (await modelList.getAttribute("data-scroll-mask")) === mask,
        );
      }
    } finally {
      await browser.execute(() => {
        const list = document.querySelector<HTMLElement>("[data-composer-model-list]")!;
        list.style.removeProperty("max-height");
        list.scrollTop = 0;
      });
    }
    await browser.waitUntil(
      async () => (await modelList.getAttribute("data-scroll-mask")) === "none",
    );

    const combinedTrigger = await $("[data-composer-combined-model]");
    expect(await combinedTrigger.$('[data-composer-trigger-frame="open"]').isExisting()).toBe(true);
    expect(await combinedTrigger.$("[data-composer-open-chevron]").isExisting()).toBe(false);

    const shortcut = await $('[data-testid="composer-effort-shortcut"]');
    expect(await shortcut.getText()).toMatch(/T/i);
    const shortcutLayout = await browser.execute(() => {
      const shortcut = document.querySelector<HTMLElement>(
        '[data-testid="composer-effort-shortcut"]',
      )!;
      const value = document.querySelector<HTMLElement>('[data-testid="composer-thought-value"]')!;
      const a = shortcut.getBoundingClientRect();
      const b = value.getBoundingClientRect();
      const row = shortcut.parentElement!.getBoundingClientRect();
      return {
        afterValue: a.left > b.right,
        rightGap: row.right - a.right,
        sameRow: Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < 2,
      };
    });
    expect(shortcutLayout.afterValue).toBe(true);
    expect(shortcutLayout.rightGap).toBeLessThan(2);
    expect(shortcutLayout.sameRow).toBe(true);
    const shortcutStyle = await browser.execute(() => {
      const element = document.querySelector('[data-testid="composer-effort-shortcut"]')!;
      const style = getComputedStyle(element);
      return {
        background: style.backgroundColor,
        radius: style.borderRadius,
        height: style.height,
      };
    });
    expect(shortcutStyle.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(shortcutStyle.radius).toBe("6px");
    expect(shortcutStyle.height).toBe("16px");

    expect(motion.gradient).toBe(motion.reduced ? "0s" : "0.2s");
    if (!motion.reduced) expect(motion.gradientProperty).toBe("opacity");
    await closeComposerPicker();
    await openComposerPicker("model");
    await openComposerPicker("mode");
    await waitForOnlyComposerPickerOpen("mode", "merged menu → mode");
    await browser.waitUntil(
      async () => !(await combinedTrigger.$('[data-composer-trigger-frame="open"]').isExisting()),
      { timeout: 3000 },
    );
    expect(await combinedTrigger.$('[data-composer-trigger-frame="closed"]').isExisting()).toBe(
      true,
    );
    expect((await $("[data-composer-combined-model]")).elementId).toBe(combinedTrigger.elementId);

    await closeComposerPicker();
  });

  it("draft: slider dots grow on hover and remain white on the filled track", async () => {
    // Declare expectations with independent replays of named models to avoid testing reuse of product name matching implementations.
    const highspeed = process.env.E2E_COMPOSER_EXPECT_HIGHSPEED === "1";
    await ensureCompletedTask();
    // The unbound draft is not configured with ACK, and the elastic layer is still retained during continuous shifting; the access control of the existing session is verified by CPG02.
    await startNewV4Draft();
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");
    if (highspeed) {
      // Playback requests continue to use the recording model; the named model only verifies the display and does not send the request.
      const model = process.env.E2E_COMPOSER_ANIMATION_MODEL || "GLM-5.3-FlashX";
      await seedPersonalProviderConfig(getE2EAppDataPaths().configFile, {
        id: "e2e-animation-model",
        label: "Animation Fixture",
        apiFormat: "anthropic-messages",
        apiKey: "e2e-fixture-key",
        baseURL: "http://127.0.0.1:1/v1",
        models: [{ id: model, reasoningLevel: { values: ["high", "max"], map: "{}" } }],
      });
      await waitForProviderConfigPolling();
      await switchV4Model("e2e-animation-model", model, "high");
    }
    await openComposerPicker("model");
    const slider = $('[data-testid="composer-thought-slider"]');
    expect(await $(".composer-thought-slider-fill").getAttribute("data-highspeed")).toBe(
      String(highspeed),
    );
    expect(await $('[data-testid="composer-thought-meter"]').getAttribute("data-highspeed")).toBe(
      String(highspeed),
    );
    const filledOpacity = await browser.execute(
      () =>
        getComputedStyle(
          document.querySelector('[data-composer-thought-stop][data-filled="true"]')!,
        ).opacity,
    );
    expect(filledOpacity).toBe("0.3");
    const sliderSize = await slider.getSize();
    await slider.moveTo({ xOffset: Math.round(16 - sliderSize.width / 2), yOffset: 0 });
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const dot = document.querySelector<HTMLElement>("[data-composer-thought-stop]")!;
          return Number.parseFloat(getComputedStyle(dot).scale) > 1.7;
        }),
      { timeout: 3000 },
    );
    const filledColor = await browser.execute(() => {
      const dot = document.querySelector<HTMLElement>(
        '[data-composer-thought-stop][data-filled="true"]',
      )!;
      return getComputedStyle(dot).backgroundColor;
    });
    expect(filledColor).toBe("rgb(255, 255, 255)");
    const drag = await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(
        '[data-testid="composer-thought-slider"]',
      )!;
      const rect = input.getBoundingClientRect();
      return {
        x: Math.round(
          rect.left + 14 + ((rect.width - 28) * Number(input.value)) / Number(input.max),
        ),
        y: Math.round(rect.top + rect.height / 2),
        target: Math.round(rect.left + 14),
      };
    });
    await browser.performActions([
      {
        type: "pointer",
        id: "slider-drag",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", duration: 0, x: drag.x, y: drag.y },
          { type: "pointerDown", button: 0 },
          { type: "pointerMove", duration: 150, x: drag.target, y: drag.y },
        ],
      },
    ]);
    const dragMotion = await browser.execute(() => ({
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      thumb: getComputedStyle(document.querySelector(".composer-thought-slider-thumb")!)
        .transitionDuration,
      fill: getComputedStyle(document.querySelector(".composer-thought-slider-fill")!)
        .transitionDuration,
    }));
    await browser.releaseActions();
    expect(dragMotion.thumb).toBe(dragMotion.reduced ? "0s" : "0.12s");
    expect(dragMotion.fill).toBe(dragMotion.thumb);
    await slider.click();
    await browser.keys("End");
    await browser.waitUntil(
      async () =>
        browser.execute(
          () =>
            getComputedStyle(document.querySelector(".composer-thought-slider-fill")!, "::before")
              .opacity === "1",
        ),
      { timeout: 3000 },
    );
    const gradientColors = await browser.execute(() => {
      const fill = document.querySelector<HTMLElement>(".composer-thought-slider-fill")!;
      const marker = document.createElement("span");
      marker.style.color = "var(--composer-thought-max-accent)";
      fill.append(marker);
      const accent = getComputedStyle(marker).color;
      marker.style.color = "var(--color-purple-500)";
      const purple = getComputedStyle(marker).color;
      marker.remove();
      return { gradient: getComputedStyle(fill, "::before").backgroundImage, accent, purple };
    });
    expect(gradientColors.gradient).toContain(gradientColors.accent);
    if (highspeed) {
      // Omit in oklab when Chromium serializes default OKLab; checks for true purple endpoints and colorless interpolation.
      expect(gradientColors.gradient).toContain(gradientColors.purple);
      expect(gradientColors.gradient).not.toContain("in oklch");
    } else expect(gradientColors.gradient).toContain("in oklch");
    const bubbles = await browser.execute(() => {
      const layer = document.querySelector<HTMLElement>(
        '[data-testid="composer-thought-bubbles"]',
      )!;
      return {
        count: layer.children.length,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        display: getComputedStyle(layer).display,
        animation: getComputedStyle(layer.firstElementChild!).animationName,
        duration: parseFloat(getComputedStyle(layer.firstElementChild!).animationDuration),
      };
    });
    expect(bubbles.count).toBe(highspeed ? 32 : 12);
    if (highspeed && !bubbles.reduced) {
      expect(bubbles.duration).toBeGreaterThanOrEqual(0.8);
      expect(bubbles.duration).toBeLessThanOrEqual(1.2);
    }
    expect(bubbles.animation).toBe(bubbles.reduced ? "none" : "composer-thought-bubble-flow");
    if (bubbles.reduced) expect(bubbles.display).toBe("none");
    await browser.keys("ArrowLeft");
    await browser.waitUntil(
      async () =>
        browser.execute(
          () =>
            getComputedStyle(document.querySelector(".composer-thought-slider-fill")!, "::before")
              .opacity === "0",
        ),
      { timeout: 3000 },
    );
    expect(await $('[data-testid="composer-thought-bubbles"]').isExisting()).toBe(false);
    await closeComposerPicker();
    if (highspeed) await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, "high");
  });

  it("The model management entrance is located in the Provider submenu and opens the model settings", async () => {
    await ensureCompletedTask();
    await openComposerPicker("model");
    expect(await $('[data-model-footer-action="manage-models"]').isExisting()).toBe(false);
    const provider = $('[data-testid="composer-provider-trigger"]');
    expect(await provider.$('img, svg[aria-hidden="true"]').isExisting()).toBe(true);
    await provider.click();
    const providerMenu = await $('[data-testid="composer-provider-panel"]');
    await providerMenu.waitForDisplayed();
    // The coordinates of the outer frame are not yet stable during the entry zoom period. Please wait for the menu's own animation to end before verifying the alignment.
    await browser.waitUntil(() =>
      browser.execute(() =>
        Array.from(
          document.querySelectorAll(
            '[data-testid="composer-model-panel"], [data-testid="composer-provider-panel"]',
          ),
        ).every((menu) =>
          menu.getAnimations().every((animation) => animation.playState === "finished"),
        ),
      ),
    );
    const providerBounds = await browser.execute(() => {
      const menu = document.querySelector<HTMLElement>('[data-testid="composer-provider-panel"]')!;
      const rect = menu.getBoundingClientRect();
      return {
        inside: rect.left >= 0 && rect.right <= document.documentElement.clientWidth,
        overflow: menu.scrollWidth > menu.clientWidth,
        topSafe: rect.top >= 11,
        aligned:
          Math.abs(
            rect.top -
              document
                .querySelector('[data-testid="composer-model-panel"]')!
                .getBoundingClientRect().top,
          ) <= 1,
        listOverflow: getComputedStyle(menu.querySelector("[data-composer-provider-list]")!)
          .overflowY,
      };
    });
    expect(providerBounds.inside).toBe(true);
    expect(providerBounds.overflow).toBe(false);
    expect(providerBounds.topSafe).toBe(true);
    expect(providerBounds.aligned).toBe(true);
    expect(providerBounds.listOverflow).toBe("auto");
    expect(
      await browser.execute(() =>
        getComputedStyle(
          document.querySelector('[data-testid="composer-provider-panel"]')!,
        ).getPropertyValue("app-region"),
      ),
    ).toBe("no-drag");

    const manage = $('[data-model-footer-action="manage-models"]');
    await manage.waitForDisplayed();
    const badgeGaps = await browser.execute(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"] [data-provider-access-badge]'),
      ).map((badge) => {
        const name = badge.previousElementSibling!;
        const range = document.createRange();
        range.selectNodeContents(name);
        return badge.getBoundingClientRect().left - range.getBoundingClientRect().right;
      }),
    );
    expect(badgeGaps.length).toBeGreaterThan(0);
    for (const gap of badgeGaps) expect(gap).toBeLessThanOrEqual(9);
    await manage.click();
    await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed();
    await $(`[data-testid="${TID_SETTINGS_BACK_BUTTON}"]`).click();
    await waitForNoComposerPickerOpen("menu closed after returning from model settings");
  });

  it("The picker of a completed task does not automatically pop up to a new draft across scopes.", async () => {
    await selectV4TaskById(await ensureCompletedTask());
    await openComposerPicker("model");
    await waitForOnlyComposerPickerOpen("model", "open model picker from completed task");

    await startNewV4Draft();
    await waitForNoComposerPickerOpen("completed task→draft");
  });

  it("Completed task → draft independent rehydration custom slash command", async () => {
    // Bug reason: task → draft will keep the model directory but clear the slashCommands; the old hydration gate only checks
    // model directory, causing real user-scope custom commands to never re-enter the composer candidate.
    await ensureCompletedTask();
    await ensureCustomSlashHydratedInDraft();
  });

  it("draft → keep custom slash command after known completed task", async () => {
    // Bug reason: Mocha grep will skip the prefix it responsible for building task and hydrating draft; it depends on describe
    // Variables will make this case unable to be played back independently. Here, S03's own pre-state is idempotently completed, and the entire group of runs still reuses the existing state.
    const taskId = await ensureCompletedTask();
    await ensureCustomSlashHydratedInDraft();
    // Bug reason: The old task navigation clears the workspace level slashCommands, but the session projection
    // Only the session state is restored and the workspace catalog consumed by composer will not be backfilled.
    await selectV4TaskById(taskId);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/", {
      stabilizeLexicalCaretAtEnd: true,
      timeout: 15000,
      timeoutMsg: "v4 composer input did not appear or is not editable after draft → known task",
    });
    await waitForV4SlashOption(CUSTOM_SLASH_OPTION_ID);
    expect(await getV4SlashOptionIds()).toContain(CUSTOM_SLASH_OPTION_ID);

    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "", {
      timeout: 15000,
      timeoutMsg: "Composer was not cleared after the known task slash regression assertion",
    });
  });
  it("model tooltip describes the action and closes when the menu opens", async () => {
    await ensureCompletedTask();
    const trigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
    await browser.performActions([
      {
        type: "pointer",
        id: "tooltip-mouse",
        parameters: { pointerType: "mouse" },
        actions: [{ type: "pointerMove", duration: 0, x: 1, y: 1 }],
      },
    ]);
    await trigger.moveTo();
    const tooltip = $('[data-slot="tooltip-content"]');
    await tooltip.waitForDisplayed();
    expect(await tooltip.getText()).toMatch(/Select model|选择模型/);
    expect(await tooltip.getText()).not.toContain(" · ");
    expect(await tooltip.$("kbd").isExisting()).toBe(true);
    await trigger.click();
    await waitForOnlyComposerPickerOpen("model", "tooltip to model menu");
    await tooltip.waitForDisplayed({ reverse: true });
    await closeComposerPicker();
  });
  it("draft: dismisses with one outside click after using the effort slider", async () => {
    await ensureCompletedTask();
    // The unbound draft is not configured with ACK, and the elastic layer is still retained during continuous shifting; the access control of the existing session is verified by CPG02.
    await startNewV4Draft();
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");
    for (const gesture of ["click", "drag"]) {
      await openComposerPicker("model");
      try {
        const slider = $('[data-testid="composer-thought-slider"]');
        const levels = JSON.parse((await slider.getAttribute("data-levels")) ?? "[]") as string[];
        expect(levels.length).toBeGreaterThan(1);
        await slider.click();
        // The click itself may trigger directory rereading; wait until the real interactive access control is restored before sending Home to avoid keystrokes being swallowed.
        await browser.waitUntil(
          async () => (await slider.getAttribute("aria-disabled")) === "false",
          { timeout: 15000 },
        );
        await browser.keys("Home");
        await browser.waitUntil(async () => (await getV4ModelConfig()).thought === levels[0]);
        const before = await getV4ModelConfig();
        const targetIndex = gesture === "click" ? 1 : levels.length - 1;
        // The midpoint may fall exactly on the dividing line between two discrete bins; click in the center of the target bin to avoid pixel rounding ambiguity.
        const rect = await browser.execute((target) => {
          const input = document.querySelector<HTMLInputElement>(
            '[data-testid="composer-thought-slider"]',
          )!;
          const bounds = input.getBoundingClientRect();
          const position = (index: number) =>
            Math.round(bounds.left + 14 + ((bounds.width - 28) * index) / Number(input.max));
          return {
            x: position(Number(input.value)),
            y: Math.round(bounds.top + bounds.height / 2),
            end: position(target),
          };
        }, targetIndex);
        await browser.performActions([
          {
            type: "pointer",
            id: "dismiss-slider",
            parameters: { pointerType: "mouse" },
            actions: [
              {
                type: "pointerMove",
                duration: 0,
                x: gesture === "click" ? rect.end : rect.x,
                y: rect.y,
              },
              { type: "pointerDown", button: 0 },
              ...(gesture === "drag"
                ? [{ type: "pointerMove" as const, duration: 150, x: rect.end, y: rect.y }]
                : []),
              { type: "pointerUp", button: 0 },
            ],
          },
        ]);
        await browser.releaseActions();
        // First prove that the real gesture has been adjusted to avoid false positives caused by only verifying that the menu is closed when the slider fails.
        await browser.waitUntil(
          async () =>
            Number(await slider.getValue()) === targetIndex &&
            (await getV4ModelConfig()).thought === levels[targetIndex],
          { timeout: 15000, timeoutMsg: `${gesture} did not commit the target effort` },
        );
        expect(await getV4ModelConfig()).toMatchObject({
          provider: before.provider,
          model: before.model,
          thought: levels[targetIndex],
        });
        await browser.waitUntil(
          async () => {
            const value = await $('[data-testid="composer-thought-value"] [title]');
            return (await value.getText()) === (await slider.getAttribute("aria-valuetext"));
          },
          { timeout: 5000, timeoutMsg: "rolling effort label did not settle on the current level" },
        );
        await waitForOnlyComposerPickerOpen("model", "slider interaction");
        await browser.performActions([
          {
            type: "pointer",
            id: "outside-click",
            parameters: { pointerType: "mouse" },
            actions: [
              { type: "pointerMove", duration: 0, x: 4, y: 100 },
              { type: "pointerDown", button: 0 },
              { type: "pointerUp", button: 0 },
            ],
          },
        ]);
        await browser.releaseActions();
        await waitForNoComposerPickerOpen(`one outside click after ${gesture}`);
        expect(await getV4ModelConfig()).toMatchObject({
          provider: before.provider,
          model: before.model,
          thought: levels[targetIndex],
        });
      } finally {
        await browser.releaseActions();
        if (
          (await $('[data-testid="chat-model-select-trigger"]').getAttribute("aria-expanded")) ===
          "true"
        )
          await closeComposerPicker();
      }
    }
  });
  it("draft: keeps the open model picker responsive when the composer shrinks and expands", async () => {
    await ensureCompletedTask();
    // The unbound draft is not configured with ACK, and the elastic layer is still retained during continuous shifting; the access control of the existing session is verified by CPG02.
    await startNewV4Draft();
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_SECONDARY_MODEL, "max");
    await openComposerPicker("model");
    const trigger = await $('[data-testid="chat-model-select-trigger"]');
    const slider = await $('[data-testid="composer-thought-slider"]');
    const menu = await $('[data-testid="composer-model-panel"]');
    const levels = JSON.parse((await slider.getAttribute("data-levels")) ?? "[]") as string[];
    expect(levels.length).toBeGreaterThan(1);
    // Move the mouse out of the panel and use the keyboard Tab scene to verify the focus of the native control before and after resize.
    await browser.performActions([
      {
        type: "pointer",
        id: "resize-pointer",
        parameters: { pointerType: "mouse" },
        actions: [{ type: "pointerMove", duration: 0, x: 4, y: 100 }],
      },
    ]);
    await browser.releaseActions();
    for (let index = 0; index < 5 && !(await slider.isFocused()); index++) {
      await browser.keys("Tab");
    }
    await browser.waitUntil(() => slider.isFocused(), {
      timeout: 5000,
      timeoutMsg: "keyboard did not focus effort slider",
    });
    await browser.keys("Home");
    await browser.waitUntil(async () => (await getV4ModelConfig()).thought === levels[0]);
    let expectedConfig = await getV4ModelConfig();
    const resizeToolbar = async (width: string) =>
      browser.execute((value) => {
        const trigger = document.querySelector<HTMLElement>(
          '[data-testid="chat-model-select-trigger"]',
        )!;
        const root = trigger.closest<HTMLElement>(
          "[data-composer-trailing-actions]",
        )!.parentElement!;
        root.style.width = value;
      }, width);
    try {
      for (const width of ["240px", ""]) {
        await resizeToolbar(width);
        await browser.waitUntil(
          async () =>
            browser.execute((compact) => {
              const trigger = document.querySelector<HTMLElement>(
                '[data-testid="chat-model-select-trigger"]',
              )!;
              const root = trigger.closest<HTMLElement>(
                "[data-composer-trailing-actions]",
              )!.parentElement!;
              const leading = root
                .querySelector<HTMLElement>("[data-composer-leading-content]")!
                .getBoundingClientRect();
              const trailing = root
                .querySelector<HTMLElement>("[data-composer-trailing-actions]")!
                .getBoundingClientRect();
              const label = trigger.querySelector<HTMLElement>("[data-composer-open-label]")!;
              const icon = trigger.querySelector<HTMLElement>("[data-composer-open-icon]")!;
              return (
                trigger.getAttribute("aria-expanded") === "true" &&
                leading.right <= trailing.left &&
                (compact
                  ? trigger.getBoundingClientRect().width < 128 &&
                    getComputedStyle(label).display === "none" &&
                    getComputedStyle(icon).display !== "none" &&
                    getComputedStyle(
                      trigger.querySelector<HTMLElement>("[data-composer-open-thought]")!,
                    ).display !== "none" &&
                    !trigger.querySelector("[data-composer-open-chevron]")
                  : trigger.getBoundingClientRect().width >= 128 &&
                    getComputedStyle(label).display !== "none" &&
                    getComputedStyle(icon).display === "none")
              );
            }, Boolean(width)),
          { timeout: 5000, timeoutMsg: `open picker failed to fit ${width || "restored width"}` },
        );
        // Checking only aria-expanded misses rebuilding the menu or losing focus; preserves WebDriver node identity and validates keyboard paths.
        expect((await $('[data-testid="chat-model-select-trigger"]')).elementId).toBe(
          trigger.elementId,
        );
        expect((await $('[data-testid="composer-thought-slider"]')).elementId).toBe(
          slider.elementId,
        );
        expect((await $('[data-testid="composer-model-panel"]')).elementId).toBe(menu.elementId);
        expect(await slider.isFocused()).toBe(true);
        expect(await getV4ModelConfig()).toEqual(expectedConfig);
        if (width) {
          await browser.keys("End");
          await browser.waitUntil(
            async () =>
              (await getV4ModelConfig()).thought === levels.at(-1) &&
              (await $('[data-testid="composer-thought-meter"]').getAttribute("data-progress")) ===
                "100",
            { timeout: 15000, timeoutMsg: "compact picker lost keyboard effort updates" },
          );
          expect(await $('[data-testid="composer-thought-meter"]').isDisplayed()).toBe(true);
          expectedConfig = { ...expectedConfig, thought: levels.at(-1)! };
          expect(await getV4ModelConfig()).toEqual(expectedConfig);
        }
      }
      await resizeToolbar("240px");
      await closeComposerPicker();
      await openComposerPicker("model");
      await waitForOnlyComposerPickerOpen("model", "reopen at compact width");
      expect(await $("[data-composer-open-icon]").isDisplayed()).toBe(true);
      expect(await $('[data-testid="composer-thought-meter"]').isDisplayed()).toBe(true);
      expect(await $("[data-composer-open-chevron]").isExisting()).toBe(false);
      expect(await $("[data-composer-open-label]").isDisplayed()).toBe(false);
      expect((await trigger.getSize()).width).toBeLessThan(128);
      expect(await getV4ModelConfig()).toEqual(expectedConfig);
    } finally {
      await resizeToolbar("");
      await closeComposerPicker();
    }
  });
  it("CPG02: Preserve panel and disable configuration when configuring ACK pending, independent across sessions pending", async function () {
    this.timeout(120000);
    await ensureCompletedTask();
    await seedAckProvider();
    const taskA = completedTaskId!;
    const marker = "E2E_PROVIDER_PENDING_SEND_CROSS_SESSION";
    await startNewV4Draft();
    await sendV4Prompt("E2E_V4_COMPOSER_TOOLBAR_SEED");
    await waitForV4TimelineContaining("V4_COMPOSER_TOOLBAR_SEED_OK", 45000);
    const taskB = (
      await waitForV4Pane((p) => !p.canStop && Boolean(p.sessionId), "B did not complete", 45000)
    ).sessionId!;
    await switchV4Model(ACK_PROVIDER, "GLM-5.3", "max");
    await selectV4TaskById(taskA);
    await switchV4Model(ACK_PROVIDER, "GLM-5.3", "max");
    await setV4ComposerText(marker);
    await browser.execute(() => {
      const original = MessagePort.prototype.postMessage;
      const held: Array<() => void> = [];
      const probe = {
        count: 0,
        releaseOne() {
          held.shift()?.();
        },
        restore() {
          MessagePort.prototype.postMessage = original;
          held.splice(0).forEach((send) => send());
        },
      };
      (window as Window & { __configAckProbe?: typeof probe }).__configAckProbe = probe;
      MessagePort.prototype.postMessage = function (
        ...args: [unknown, (Transferable[] | StructuredSerializeOptions)?]
      ) {
        const data = args[0];
        const bytes =
          data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : ArrayBuffer.isView(data)
              ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
              : null;
        const wire = bytes ? new TextDecoder().decode(bytes) : "";
        // Controls the sending of real-configuration RPC, allowing the caller to continuously wait for ACK; does not forge sessions or receipts.
        if (
          wire.includes("sendConversationCommandV4") &&
          wire.includes('"type":"switchModelConfig"')
        ) {
          probe.count++;
          held.push(() => Reflect.apply(original, this, args));
          return;
        }
        Reflect.apply(original, this, args);
      };
    });
    const count = () =>
      browser.execute(
        () => (window as Window & { __configAckProbe?: { count: number } }).__configAckProbe!.count,
      );
    const release = () =>
      browser.execute(() =>
        (
          window as Window & { __configAckProbe?: { releaseOne(): void } }
        ).__configAckProbe!.releaseOne(),
      );
    const changeThought = async () => {
      await openComposerPicker("model");
      await browser.execute(() =>
        document
          .querySelector<HTMLInputElement>('[data-testid="composer-thought-slider"]')
          ?.focus(),
      );
      await browser.keys("Home");
    };
    const expectLocked = async () => {
      const trigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
      await browser.waitUntil(async () => !(await trigger.isEnabled()), {
        timeout: 5000,
        timeoutMsg: "Model selection was still allowed while ACK was in flight",
      });
      // Cross-session navigation can close menus; ACKs generated by the current operation must not be actively closed.
      if ((await trigger.getAttribute("aria-expanded")) === "true") {
        expect(
          await $('[data-testid="composer-thought-slider"]').getAttribute("aria-disabled"),
        ).toBe("true");
        expect(await $('[data-testid="composer-provider-trigger"]').isEnabled()).toBe(false);
        expect(
          await $('[data-testid^="chat-model-select-item-"]').getAttribute("aria-disabled"),
        ).toBe("true");
      }
    };
    try {
      await changeThought();
      await browser.waitUntil(async () => (await count()) === 1, { timeout: 10000 });
      await expectLocked();
      await waitForOnlyComposerPickerOpen(
        "model",
        "keep the panel open while slider ACK is in flight",
      );
      await browser.keys(["Control", "t"]);
      await browser.keys(["Control", "m"]);
      await expectLocked();
      expect(await count()).toBe(1);
      await closeComposerPicker();
      await selectV4TaskById(taskB);
      await changeThought();
      await browser.waitUntil(async () => (await count()) === 2, {
        timeout: 10000,
        timeoutMsg: "B was blocked by A's barrier",
      });
      await expectLocked();
      await waitForOnlyComposerPickerOpen(
        "model",
        "keep the panel open while B's slider ACK is in flight",
      );
      await closeComposerPicker();
      await selectV4TaskById(taskA);
      await expectLocked();
      await selectV4TaskById(taskB);
      await release();
      await expectPersistedThought(taskA, "high");
      await expectLocked();
      await release();
      await expectPersistedThought(taskB, "high");
      await browser.waitUntil(async () => (await getV4ModelConfig()).thought === "high", {
        timeout: 10000,
      });
      expect(await $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`).isEnabled()).toBe(true);
      await selectV4TaskById(taskA);
      await browser.waitUntil(async () => ((await getV4ComposerText()) ?? "").includes(marker), {
        timeout: 10000,
        timeoutMsg: "Body was lost after returning to A",
      });
      const displayed = await getV4ModelConfig();
      const send = $('[data-testid="v4-composer-send"]');
      await send.waitForClickable({ timeout: 10000 });
      await send.click();
      const capture = await waitForUpstreamNetworkCapture(marker);
      const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
      if (artifactDir)
        await writeFile(
          join(artifactDir, "cross-session-ack-request.json"),
          JSON.stringify(
            {
              sessionId: taskA,
              marker,
              displayed,
              expectedThought: "high",
              url: capture.url,
              statusCode: capture.statusCode,
              request: capture.requestJson,
            },
            null,
            2,
          ),
        );
      assertUpstreamRequestCapture(capture, { expectedText: marker, model: "GLM-5.3" });
      assertUpstreamThoughtLevelCapture(capture, "high");
      expect(displayed.thought).toBe("high");
    } finally {
      await browser.execute(() =>
        (window as Window & { __configAckProbe?: { restore(): void } }).__configAckProbe?.restore(),
      );
    }
  });
  it("CPG01: Mobile phone remote control switches to the Provider with the same name. It will not be sent during the suspension period. After completion, the target Provider will be used.", async function () {
    this.timeout(120000);
    await ensureCompletedTask();
    // A/B use the same workspace; mobile navigation will rebuild the bridge, and late receipts must be restored from the Session.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_V4_COMPOSER_TOOLBAR_SEED");
    await waitForV4TimelineContaining("V4_COMPOSER_TOOLBAR_SEED_OK", 45000);
    completedTaskId = (
      await waitForV4Pane(
        (p) => !p.canStop && Boolean(p.sessionId),
        "Mobile A did not complete",
        45000,
      )
    ).sessionId!;
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_ALTERNATE_MODEL, "high");
    const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
    if (!endpoint) throw new Error("CPG01 is missing the mobile fixture");
    await $(
      'button[aria-label="移动端远程控制"], button[aria-label="Mobile remote control"]',
    ).waitForClickable({ timeout: 10000 });
    const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
    const executablePath = process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE;
    const chrome = await chromium.launch({
      ...(executablePath ? { executablePath } : { channel: "chrome" }),
      headless: true,
    });
    const gates = new Set<MobileRpcFrameGate>();
    const outboundMessages = new Set<string>();
    const heldCount = () => [...gates].reduce((count, gate) => count + gate.heldCount, 0);
    const replayCount = () =>
      [...gates].reduce((count, gate) => count + gate.replayedHeldFrames, 0);
    let holding = false;
    let holdConfig = false;
    let holdConfigReply = false;
    let replyBridge: string | null = null;
    let configs = 0;
    let sends = 0;
    const release = () => {
      holding = false;
      holdConfig = false;
      holdConfigReply = false;
      replyBridge = null;
      gates.forEach((gate) => gate.release());
    };
    try {
      const context = await chrome.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      await seedMobileFixtureLogin(context);
      const page = await context.newPage();
      await page.routeWebSocket(/\/api\/v1\/remote\/ws2(?:\?|$)/u, (route) => {
        const server = route.connectToServer();
        const outbound = new MobileRpcFrameGate(
          (message) => server.send(message),
          outboundMessages,
        );
        const inbound = new MobileRpcFrameGate((message) => route.send(message));
        gates.add(outbound);
        gates.add(inbound);
        // After the connection is closed, the old deducted frames cannot be sent again; reconnection replay will still use the use case level command to remove duplicate records.
        const dispose = () => {
          for (const gate of [outbound, inbound]) {
            gate.dispose();
            gates.delete(gate);
          }
        };
        route.onClose((code, reason) => {
          dispose();
          return server.close({ code, reason });
        });
        server.onClose((code, reason) => {
          dispose();
          return route.close({ code, reason });
        });
        route.onMessage((message) =>
          outbound.receive(message, (payload, wire) => {
            const isSend =
              wire.includes("sendConversationCommandV4") && wire.includes('"type":"sendText"');
            const isConfig =
              wire.includes("sendConversationCommandV4") &&
              wire.includes('"type":"switchModelConfig"');
            if ((isSend || isConfig) && outbound.firstMessage(payload)) {
              if (isSend) sends++;
              if (isConfig) configs++;
            }
            if (isConfig && holdConfigReply && wire.includes(completedTaskId!))
              replyBridge = mobileRpcFrameIdentity(payload);
            return (
              (holdConfig && isConfig && wire.includes(completedTaskId!)) ||
              (holding && wire.includes("model-selection") && wire.includes("getView"))
            );
          }),
        );
        server.onMessage((message) =>
          inbound.receive(message, (payload) =>
            Boolean(replyBridge && mobileRpcFrameIdentity(payload) === replyBridge),
          ),
        );
      });
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/provider-gate",
        caseMarker: "CPG01",
        phase: "pairing",
        readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
      });
      await showMobileTaskHome(page);
      const toggles = page.getByTestId("virtual-project-toggle");
      for (let i = 0; i < (await toggles.count()); i++) {
        const toggle = toggles.nth(i);
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      }
      await page.getByTestId(`task-item-${completedTaskId}`).first().click();
      const input = page.getByTestId(TID_V4_COMPOSER_INPUT);
      await input.waitFor();
      await input.fill("E2E_PROVIDER_PENDING_SEND_MOBILE");
      const readDraft = () =>
        input.evaluate((element) =>
          element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
            ? element.value
            : (element.textContent ?? ""),
        );
      await browser.waitUntil(
        async () =>
          (await readDraft()).includes("E2E_PROVIDER_PENDING_SEND_MOBILE") &&
          (await page.getByTestId("v4-composer-send").isEnabled()),
        { timeout: 30000 },
      );
      holding = true;
      await page.getByTestId(TID_CHAT_MODEL_SELECT_TRIGGER).click();
      await page.getByTestId("composer-provider-trigger").click();
      await page
        .locator(`[data-model-provider-key="registry-provider:${UPSTREAM_ALTERNATE_PROVIDER_ID}"]`)
        .click();
      await browser.waitUntil(() => heldCount() > 0, { timeout: 10000 });
      // focus will read the project directory; subsequent RPCs must be suspended with the target frame and no gaps can be created.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await browser.waitUntil(() => heldCount() > 1, { timeout: 10000 });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      const send = page.getByTestId("v4-composer-send");
      expect(await send.isDisabled()).toBe(true);
      await input.press("Enter");
      expect(sends).toBe(0);
      expect(await readDraft()).toContain("E2E_PROVIDER_PENDING_SEND_MOBILE");
      release();
      await browser.waitUntil(() => send.isEnabled(), { timeout: 30000 });
      // If the mobile phone only switches gears, the Session should be submitted before sending, instead of just updating the local draft.
      await page.getByTestId(TID_CHAT_MODEL_SELECT_TRIGGER).click();
      const thoughtSlider = page.getByTestId("composer-thought-slider");
      const thoughtLevels = JSON.parse(
        (await thoughtSlider.getAttribute("data-levels")) ?? "[]",
      ) as string[];
      await thoughtSlider.focus();
      await thoughtSlider.press("Home");
      await expectPersistedThought(completedTaskId!, thoughtLevels[0]!);
      await page.keyboard.press("Escape");
      // Mobile phone configuration ACK access control: retain the panel, disable configuration and shortcut keys, and do not send it before confirmation.
      const modelTrigger = page.getByTestId(TID_CHAT_MODEL_SELECT_TRIGGER);
      await modelTrigger.click();
      holdConfig = true;
      const configsBefore = configs;
      const replaysBefore = replayCount();
      await thoughtSlider.focus();
      await thoughtSlider.press("End");
      await browser.waitUntil(() => heldCount() > 0, { timeout: 10000 });
      await browser.waitUntil(() => modelTrigger.isDisabled(), { timeout: 5000 });
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await browser.waitUntil(() => heldCount() > 1 && replayCount() > replaysBefore, {
        timeout: 15000,
        timeoutMsg:
          "No follow-up RPC or original-frame replay was observed while the config was pending",
      });
      expect(await modelTrigger.getAttribute("aria-expanded")).toBe("true");
      expect(await thoughtSlider.getAttribute("aria-disabled")).toBe("true");
      await page.keyboard.press("Control+t");
      await page.keyboard.press("Control+m");
      expect(configs).toBe(configsBefore + 1);
      expect(await send.isDisabled()).toBe(true);
      release();
      await expectPersistedThought(completedTaskId!, thoughtLevels.at(-1)!);
      await browser.waitUntil(() => send.isEnabled(), { timeout: 30000 });
      expect(await modelTrigger.getAttribute("aria-expanded")).toBe("true");
      expect(await thoughtSlider.getAttribute("aria-disabled")).toBe("false");
      await page.keyboard.press("Escape");
      const repliesBefore = (await page.locator('[data-testid="v4-timeline"]').innerText()).split(
        "PROVIDER_PENDING_SEND_OK",
      ).length;
      await send.click();
      await browser.waitUntil(
        async () =>
          (await page.locator('[data-testid="v4-timeline"]').innerText()).split(
            "PROVIDER_PENDING_SEND_OK",
          ).length > repliesBefore,
        { timeout: 45000 },
      );
      expect(sends).toBe(1);
      await waitForV4Pane((pane) => !pane.canStop, "CPG01 mobile request did not finish", 30000);
      const db = new DatabaseSync(
        join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite"),
        { readOnly: true },
      );
      try {
        expect(
          db
            .prepare(
              "select provider_id as provider, model_id as model from model_usage where session_id = ? and query_source = 'main_turn' order by started_at desc limit 1",
            )
            .get(completedTaskId!),
        ).toMatchObject({
          provider: UPSTREAM_ALTERNATE_PROVIDER_ID,
          model: UPSTREAM_ALTERNATE_MODEL,
        });
      } finally {
        db.close();
      }
      // The mobile phone also keeps the text unsent, releases the original session configuration after leaving, and then returns to capture the actual request.
      await seedAckProvider();
      await startDraftFromProject(DEFAULT_WORKSPACE);
      await sendV4Prompt("E2E_V4_COMPOSER_TOOLBAR_SEED");
      await waitForV4TimelineContaining("V4_COMPOSER_TOOLBAR_SEED_OK", 45000);
      const taskB = (
        await waitForV4Pane(
          (p) => !p.canStop && Boolean(p.sessionId),
          "Mobile verification B did not complete",
          45000,
        )
      ).sessionId!;
      await modelTrigger.click();
      await page.getByTestId("composer-provider-trigger").click();
      await page.locator(`[data-model-provider-key="registry-provider:${ACK_PROVIDER}"]`).click();
      await browser.waitUntil(
        async () => (await thoughtSlider.getAttribute("aria-disabled")) === "false",
        { timeout: 15000 },
      );
      await thoughtSlider.focus();
      await thoughtSlider.press("End");
      await expectPersistedThought(completedTaskId!, "max");
      await page.keyboard.press("Escape");
      const marker = "E2E_PROVIDER_PENDING_SEND_CROSS_SESSION_MOBILE";
      await input.fill(marker);
      await modelTrigger.click();
      // Release the command and only delay the downlink configuration receipt and projection of A bridge to avoid re-issuing the command to the destroyed bridge.
      holdConfigReply = true;
      await thoughtSlider.focus();
      await thoughtSlider.press("Home");
      await expectPersistedThought(completedTaskId!, "high");
      await browser.waitUntil(() => heldCount() > 0, { timeout: 10000 });
      expect(await modelTrigger.getAttribute("aria-expanded")).toBe("true");
      await page.keyboard.press("Escape");
      const openTask = async (id: string) => {
        await showMobileTaskHome(page);
        const groups = page.getByTestId("virtual-project-toggle");
        for (let i = 0; i < (await groups.count()); i++) {
          if ((await groups.nth(i).getAttribute("aria-expanded")) !== "true")
            await groups.nth(i).click();
        }
        await page.getByTestId(`task-item-${id}`).first().click();
        try {
          await input.waitFor({ timeout: 15000 });
        } catch (error) {
          const dir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
          if (dir)
            await writeFile(
              join(dir, "cross-session-mobile-navigation.txt"),
              `${id} held=${heldCount()}\n${await page.locator("body").innerText()}`,
            );
          throw error;
        }
      };
      await openTask(taskB);
      release();
      await expectPersistedThought(completedTaskId!, "high");
      await openTask(completedTaskId!);
      await browser.waitUntil(async () => (await readDraft()).includes(marker), {
        timeout: 10000,
        timeoutMsg: "Body was lost after the mobile returned to A",
      });
      await send.click();
      const capture = await waitForUpstreamNetworkCapture(marker);
      const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
      if (artifactDir)
        await writeFile(
          join(artifactDir, "cross-session-ack-mobile-request.json"),
          JSON.stringify(
            {
              sessionId: completedTaskId,
              marker,
              expectedThought: "high",
              url: capture.url,
              statusCode: capture.statusCode,
              request: capture.requestJson,
            },
            null,
            2,
          ),
        );
      assertUpstreamRequestCapture(capture, { expectedText: marker, model: "GLM-5.3" });
      assertUpstreamThoughtLevelCapture(capture, "high");
    } finally {
      release();
      await chrome.close();
    }
  });
  for (const [width, changeScope] of [
    [1280, false],
    [430, false],
    [1280, true],
  ] as const) {
    it(`CPG01: at ${width}px, switching Provider on a same-name model blocks sending and keeps the draft${changeScope ? " (switch session)" : ""}`, async function () {
      this.timeout(120000);
      await ensureCompletedTask();
      let nextTaskId: string | undefined;
      if (changeScope) {
        await startNewV4Draft();
        await sendV4Prompt("E2E_V4_COMPOSER_TOOLBAR_SEED");
        await waitForV4TimelineContaining("V4_COMPOSER_TOOLBAR_SEED_OK", 45000);
        const next = await waitForV4Pane(
          (pane) => !pane.canStop && Boolean(pane.sessionId) && pane.sessionId !== "draft",
          "scope follow-up check did not create session B",
          45000,
        );
        nextTaskId = next.sessionId!;
      }
      await selectV4TaskById(completedTaskId!);
      await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_ALTERNATE_MODEL, "high");
      await browser.electron.execute((electron, size) => {
        electron.BrowserWindow.getAllWindows()
          .find((window) => window.isVisible())
          ?.setSize(size, 900);
      }, width);
      await setV4ComposerText(`E2E_PROVIDER_PENDING_SEND_${width}`);
      await browser.execute(() => {
        const original = MessagePort.prototype.postMessage;
        const held: Array<() => void> = [];
        let holding = true;
        const probe = {
          held: 0,
          sends: 0,
          allowNewRequests() {
            holding = false;
          },
          release() {
            holding = false;
            held.splice(0).forEach((send) => send());
          },
          restore() {
            probe.release();
            MessagePort.prototype.postMessage = original;
          },
        };
        (window as Window & { __providerPendingProbe?: typeof probe }).__providerPendingProbe =
          probe;
        MessagePort.prototype.postMessage = function (
          ...args: [unknown, (Transferable[] | StructuredSerializeOptions)?]
        ) {
          const data = args[0];
          const bytes =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : ArrayBuffer.isView(data)
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : null;
          const wire = bytes ? new TextDecoder().decode(bytes) : "";
          const forward = () => Reflect.apply(original, this, args);
          if (wire.includes("sendConversationCommandV4") && wire.includes('"type":"sendText"'))
            probe.sends++;
          // Suspends real directory RPC without modifying model selection, ACK, or server state.
          if (holding && wire.includes("model-selection") && wire.includes("getView")) {
            probe.held++;
            held.push(forward);
            return;
          }
          forward();
        };
      });
      const readProbe = () =>
        browser.execute(() => {
          const probe = (
            window as Window & { __providerPendingProbe?: { held: number; sends: number } }
          ).__providerPendingProbe!;
          return { held: probe.held, sends: probe.sends };
        });
      try {
        await openComposerPicker("model");
        await $('[data-testid="composer-provider-trigger"]').click();
        await $(
          `[data-model-provider-key="registry-provider:${UPSTREAM_ALTERNATE_PROVIDER_ID}"]`,
        ).click();
        await browser.waitUntil(async () => (await readProbe()).held > 0, { timeout: 10000 });
        await closeComposerPicker();
        const send = $('[data-testid="v4-composer-send"]');
        await browser.waitUntil(async () => !(await send.isEnabled()), {
          timeout: 5000,
          timeoutMsg: "Sending was still allowed while Provider was refreshing",
        });
        await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).click();
        // Clicking in a narrow window will place the cursor in the middle of the text; explicitly move it to the end to avoid normal line breaks and truncation of the marker.
        await browser.execute((testId) => {
          const input = document.querySelector(`[data-testid="${testId}"]`)!;
          const range = document.createRange();
          range.selectNodeContents(input);
          range.collapse(false);
          const selection = window.getSelection()!;
          selection.removeAllRanges();
          selection.addRange(range);
        }, TID_V4_COMPOSER_INPUT);
        await browser.keys("Enter");
        expect((await readProbe()).sends).toBe(0);
        // During the ban period, continued editing and trailing line breaks are allowed, but the original text must be kept intact.
        expect((await getV4ComposerText())?.trimEnd()).toBe(`E2E_PROVIDER_PENDING_SEND_${width}`);
        if (nextTaskId) {
          await browser.execute(() =>
            (
              window as Window & { __providerPendingProbe?: { allowNewRequests(): void } }
            ).__providerPendingProbe!.allowNewRequests(),
          );
          await selectV4TaskById(nextTaskId);
          await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_ALTERNATE_MODEL, "high");
          await setV4ComposerText(`E2E_PROVIDER_PENDING_SEND_${width}`);
          await openComposerPicker("model");
          await $('[data-testid="composer-provider-trigger"]').click();
          await $(
            `[data-model-provider-key="registry-provider:${UPSTREAM_ALTERNATE_PROVIDER_ID}"]`,
          ).click();
          await closeComposerPicker();
          await browser.waitUntil(async () => await send.isEnabled(), {
            timeout: 30000,
            timeoutMsg: "Pending was not cleared after session B switched Provider again",
          });
        }
        await browser.execute(() =>
          (
            window as Window & { __providerPendingProbe?: { release(): void } }
          ).__providerPendingProbe!.release(),
        );
        await browser.waitUntil(async () => await send.isEnabled(), { timeout: 30000 });
        expect(await getV4ModelConfig()).toMatchObject({
          provider: UPSTREAM_ALTERNATE_PROVIDER_ID,
          model: UPSTREAM_ALTERNATE_MODEL,
        });
        const repliesBefore = (await getV4PaneSnapshot()).timelineText.split(
          "PROVIDER_PENDING_SEND_OK",
        ).length;
        await send.click();
        const pane = await waitForV4Pane(
          (value) =>
            !value.canStop &&
            value.timelineText.split("PROVIDER_PENDING_SEND_OK").length > repliesBefore,
          "CPG01 new request did not finish",
          45000,
        );
        expect((await readProbe()).sends).toBe(1);
        // Node SQLite only provides a synchronous interface; it only reads an actual request attribute and does not display alternative request assertions in the toolbar.
        const db = new DatabaseSync(
          join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite"),
          { readOnly: true },
        );
        try {
          expect(
            db
              .prepare(
                "select provider_id as provider, model_id as model, status from model_usage where session_id = ? and query_source = 'main_turn' order by started_at desc limit 1",
              )
              .get(pane.sessionId!),
          ).toMatchObject({
            provider: UPSTREAM_ALTERNATE_PROVIDER_ID,
            model: UPSTREAM_ALTERNATE_MODEL,
            status: "completed",
          });
        } finally {
          db.close();
        }
      } finally {
        await browser.electron.execute((electron) => {
          electron.BrowserWindow.getAllWindows()
            .find((window) => window.isVisible())
            ?.setSize(1280, 900);
        });
        await browser.execute(() =>
          (
            window as Window & { __providerPendingProbe?: { restore(): void } }
          ).__providerPendingProbe?.restore(),
        );
      }
    });
  }
});
