import { mkdir } from "node:fs/promises";
import { ModelConfig, ModelOptionSpecsConfig } from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { join } from "node:path";
import { encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_SETTINGS_BACK_BUTTON,
  TID_LOGIN_TRIGGER,
  TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON,
  TID_MODEL_PROVIDER_ADD_MODEL_BUTTON,
  TID_MODEL_PROVIDER_API_KEY_INPUT,
  TID_MODEL_PROVIDER_API_FORMAT_TRIGGER,
  TID_MODEL_PROVIDER_BASE_URL_INPUT,
  TID_MODEL_PROVIDER_MODEL_DELETE_BUTTON,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_MODEL_PROVIDER_TEMPLATE_BACK_BUTTON,
  TID_MODEL_PROVIDER_TEMPLATE_ITEM,
  TID_MODEL_PROVIDER_TEMPLATE_PICKER,
  TID_SETTINGS_PAGE,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  readModelProvider,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspace, seedReplayProvider } from "#e2e/helpers/model-provider-restart";
import { sel } from "#e2e/helpers/selectors";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  assertNoRemoteModelProviderSyncAction,
  openModelProviderSettings,
} from "#e2e/helpers/settings-model-provider-boundary";

const EMPTY_MODELS_PROVIDER_ID = "e2e-empty-models-provider";
const REORDER_MODELS_PROVIDER_ID = "e2e-reorder-models-provider";
const REORDER_MODEL_IDS = ["e2e-reorder-first", "e2e-reorder-second"] as const;
const REASONING_EDITOR_PROVIDER_ID = "e2e-reasoning-editor-provider";
const REASONING_EDITOR_MODEL_ID = "gateway/team/glm-5.3-20260907";
const DELETE_PROVIDER_ID = "e2e-delete-provider";

describe("Setting page UI polish E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  beforeEach(async () => {
    // The previous use case may stop at the settings page, first turn off the occlusion layer and then operate the sidebar items.
    const back = $(sel(TID_SETTINGS_BACK_BUTTON));
    if (await back.isDisplayed()) await back.click();
    await prepareV4ConversationE2E({ skipProvider: true });
    // prepare has guaranteed the default project draft; the narrow screen check will collapse the sidebar, and it can no longer be unconditionally hovered to create a new one.
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  });

  it("UP-00: Windows settings page uses question mark help entry and removes caption down arrow", async function () {
    if (process.platform !== "win32") {
      this.skip();
      return;
    }
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
    const panel = await $('[data-settings-panel-frame="true"]');
    expect(((await panel.getAttribute("class")) ?? "").split(/\s+/)).toContain("rounded-md");
    expect(await panel.getCSSProperty("border-top-left-radius")).toMatchObject({ value: "6px" });
    expect(
      await $('[data-testid="settings-page"] svg.lucide-circle-question-mark').isDisplayed(),
    ).toBe(true);
    expect(
      await $(
        '[data-testid="settings-page"] button[aria-label="titleBar.windowMenu"]',
      ).isExisting(),
    ).toBe(false);
    expect(
      await $(
        '[data-testid="settings-page"] [data-testid="desktop-window-controls"]',
      ).isDisplayed(),
    ).toBe(true);
    expect(
      await browser.execute(() => {
        const panel = document.querySelector<HTMLElement>('[data-settings-panel-frame="true"]');
        return panel ? getComputedStyle(panel).borderTopRightRadius : null;
      }),
    ).toBe("6px");
    expect(
      await browser.execute(() => {
        const logo = document.querySelector<HTMLElement>(
          '[data-testid="settings-page"] [data-testid="settings-logo"]',
        );
        if (!logo) return null;
        const rect = logo.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
      }),
    ).toEqual({ left: 17, top: 19 });
    const settingsLogo = await $('[data-testid="settings-logo"]');
    expect(await settingsLogo.$("[data-desktop-logo-badge]").getSize("width")).toBe(20);
    expect(await settingsLogo.$("svg").getSize("width")).toBe(13);
    expect(await settingsLogo.$("animate").isExisting()).toBe(false);
    for (const theme of ["light", "dark"]) {
      await setPresentation({ locale: "zh-CN", theme });
      expect(await settingsLogo.$("svg").getSize("width")).toBe(13);
      const screenshotDir = join(process.cwd(), ".e2e-artifacts", "desktop-logo");
      await mkdir(screenshotDir, { recursive: true });
      await browser.saveScreenshot(join(screenshotDir, `settings-${theme}.png`));
    }
    expect(
      await browser.execute(() => {
        const help = document
          .querySelector('[data-testid="settings-page"] svg.lucide-circle-question-mark')
          ?.closest<HTMLElement>("button");
        const close = document.querySelector<HTMLElement>(
          '[data-testid="settings-page"] [data-testid="window-control-close"]',
        );
        if (!help || !close) return null;
        const helpRect = help.getBoundingClientRect();
        const closeRect = close.getBoundingClientRect();
        return {
          helpTop: helpRect.top,
          closeTop: closeRect.top,
          closeRightInset: window.innerWidth - closeRect.right,
        };
      }),
    ).toEqual({ helpTop: 17, closeTop: 17, closeRightInset: 15 });
    expect(
      await browser.execute(() => {
        const content = document.querySelector('[data-settings-content-frame="true"]')!;
        const panel = document.querySelector('[data-settings-panel-frame="true"]')!;
        const style = getComputedStyle(content);
        return {
          right: style.paddingRight,
          bottom: style.paddingBottom,
          top: panel.getBoundingClientRect().top - content.getBoundingClientRect().top,
        };
      }),
    ).toEqual({ right: "6px", bottom: "6px", top: 6 });
  });

  it("UP-01: The avatar menu displays the preference entrance in the order of language, theme, and zoom.", async function () {
    this.timeout(60000);

    await clickVisibleTestId(TID_LOGIN_TRIGGER, {
      timeout: 15000,
      timeoutMsg: "Sidebar avatar menu entry did not appear",
    });

    await browser.waitUntil(async () => (await readVisibleProfileMenuItems()).length >= 3, {
      timeout: 15000,
      timeoutMsg: "The avatar menu preference entries did not fully expand",
    });
    const menuSnapshot = await readVisibleProfileMenuItems();
    if (process.platform === "darwin") {
      // The macOS root framework uses background-alt; compare the runtime theme color of the semantic utility to avoid binding specific color value formats.
      const backgrounds = await browser.execute(() => {
        const frame = document.querySelector<HTMLElement>(
          "div.h-dvh.flex.flex-col.overflow-hidden.border-border.text-foreground",
        );
        if (!frame) throw new Error("DesktopWindowFrame does not exist");
        const reference = document.createElement("div");
        reference.className = "bg-background-alt";
        document.body.append(reference);
        const result = [
          getComputedStyle(frame).backgroundColor,
          getComputedStyle(reference).backgroundColor,
        ];
        reference.remove();
        return result;
      });
      expect(backgrounds[0]).toBe(backgrounds[1]);
    }
    if (process.platform === "linux") {
      const shellChrome = await browser.execute(() => {
        const frame = document.querySelector<HTMLElement>('[data-desktop-window-frame="true"]');
        if (!frame) throw new Error("DesktopWindowFrame does not exist");
        const style = getComputedStyle(frame);
        return { radius: style.borderTopLeftRadius, clipPath: style.clipPath };
      });
      expect(shellChrome).toEqual({ radius: "16px", clipPath: "inset(0px round 16px)" });
    }

    // Rounded corners spec: standalone menu shell lg, options md; read computed styles to override actual CSS and business overrides.
    const radii = await browser.execute(() => {
      const menu = Array.from(
        document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-content"]'),
      ).find((element) => element.getBoundingClientRect().width > 0);
      if (!menu) throw new Error("Avatar menu popover did not appear");
      return {
        shell: getComputedStyle(menu).borderTopLeftRadius,
        items: Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
          (item) => getComputedStyle(item).borderTopLeftRadius,
        ),
      };
    });
    expect(radii.shell).toBe("8px");
    expect(radii.items.length).toBeGreaterThanOrEqual(3);
    expect(radii.items.every((radius) => radius === "6px")).toBe(true);

    // zh-CN locale copy: menu label and field matchers accept the localized zh-CN text.
    const languageIndex = menuSnapshot.findIndex((text) => /界面语言|Language/.test(text));
    const themeIndex = menuSnapshot.findIndex((text) => /界面主题|App theme/.test(text));
    const zoomIndex = menuSnapshot.findIndex((text) => /界面缩放|Interface zoom/.test(text));

    if (languageIndex < 0 || themeIndex < 0 || zoomIndex < 0) {
      throw new Error(
        `Avatar menu preference entries are incomplete: ${JSON.stringify(menuSnapshot)}`,
      );
    }
    expect(themeIndex).toBeGreaterThan(languageIndex);
    expect(zoomIndex).toBeGreaterThan(themeIndex);
    // The modal menu left over from this example will block the real scroll wheel in the next example; the DOM click is not blocked and has covered up the pollution.
    await browser.keys("Escape");
    await browser.waitUntil(
      async () =>
        (await readVisibleProfileMenuItems()).length === 0 &&
        (await browser.execute(() => getComputedStyle(document.body).pointerEvents)) !== "none",
      {
        timeout: 10000,
        timeoutMsg: "The avatar menu did not close or the pointer barrier was not released",
      },
    );
  });

  it("UP-02: Set the page desktop Sidebar width to 268px and directly connect to the content", async () => {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });

    expect(
      await browser.execute(() => {
        const page = document.querySelector<HTMLElement>('[data-testid="settings-page"]');
        const sidebar = page?.querySelector<HTMLElement>(":scope > aside");
        const content = page?.querySelector<HTMLElement>('[data-settings-content-frame="true"]');
        if (!page || !sidebar || !content) return null;
        const pageRect = page.getBoundingClientRect();
        const sidebarRect = sidebar.getBoundingClientRect();
        const contentRect = content.getBoundingClientRect();
        return {
          sidebarWidth: sidebarRect.width,
          contentOffset: contentRect.left - pageRect.left,
          gap: contentRect.left - sidebarRect.right,
        };
      }),
    ).toEqual({ sidebarWidth: 268, contentOffset: 268, gap: 0 });
  });

  async function readVisibleProfileMenuItems() {
    return browser.execute(() => {
      const visibleItems = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
      ).filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      return visibleItems.map((element) => element.innerText.trim());
    });
  }

  it("MP-UI-01: After clicking Add Supplier, it will be created atomically and enter the normal details card directly.", async function () {
    this.timeout(60000);

    await openModelProviderSettings();
    expect(
      await browser.execute((addProviderTestId) => {
        const addButton = document.querySelector<HTMLButtonElement>(
          `[data-testid="${addProviderTestId}"]`,
        );
        const actions = addButton?.parentElement;
        const refreshButton = Array.from(
          actions?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        ).find((button) => button !== addButton);
        return {
          addVariant: addButton?.dataset.variant,
          addSize: addButton?.dataset.size,
          gap: actions ? getComputedStyle(actions).gap : null,
          refreshBeforeAdd: Boolean(
            refreshButton &&
            addButton &&
            refreshButton.compareDocumentPosition(addButton) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
          refreshVariant: refreshButton?.dataset.variant,
          refreshSize: refreshButton?.dataset.size,
        };
      }, TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON),
    ).toEqual({
      addVariant: "default",
      addSize: "default",
      gap: "8px",
      refreshBeforeAdd: true,
      refreshVariant: "outline",
      refreshSize: "icon-md",
    });
    const selectedProviderTestId = await browser.execute(() => {
      const selected = document.querySelector<HTMLElement>(
        '[data-testid^="model-provider-nav-item-"][aria-selected="true"]',
      );
      return selected?.dataset.testid ?? null;
    });
    if (!selectedProviderTestId) throw new Error("No provider is selected after entering settings");
    await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON, {
      timeout: 30000,
      timeoutMsg: "Add model provider entry did not appear",
    });
    await $(sel(TID_MODEL_PROVIDER_TEMPLATE_PICKER)).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "Did not reach the template picker after adding a provider",
    });
    const templateLayout = await browser.execute((templateItemPrefix) => {
      const picker = document.querySelector<HTMLElement>(
        '[data-testid="model-provider-template-picker"]',
      );
      const cards = Array.from(
        picker?.querySelectorAll<HTMLElement>(`[data-testid^="${templateItemPrefix}"]`) ?? [],
      );
      return {
        cardHeights: cards.map((card) => Math.round(card.getBoundingClientRect().height)),
        columns: picker
          ? getComputedStyle(picker.querySelector<HTMLElement>(".grid")!)
              .gridTemplateColumns.split(" ")
              .filter(Boolean).length
          : 0,
        hasChevron: cards.every((card) => Boolean(card.querySelector(".lucide-chevron-right"))),
      };
    }, `${TID_MODEL_PROVIDER_TEMPLATE_ITEM}-`);
    expect(templateLayout.cardHeights.every((height) => height >= 64)).toBe(true);
    expect(templateLayout.columns).toBe(2);
    expect(templateLayout.hasChevron).toBe(true);
    expect(
      await browser.execute(() =>
        Array.from(
          document.querySelectorAll(
            '[data-provider-template-group="zhipu"] [data-testid^="model-provider-template-item-"]',
          ),
        ).map((node) => node.getAttribute("data-testid")),
      ),
    ).toEqual([
      "model-provider-template-item-account-provider-api",
      "model-provider-template-item-zai-api",
      "model-provider-template-item-account-provider-standard-api",
      "model-provider-template-item-zai-standard-api",
    ]);
    await clickTestIdByDom(TID_MODEL_PROVIDER_TEMPLATE_BACK_BUTTON);
    await browser.waitUntil(
      async () =>
        !(await $(sel(TID_MODEL_PROVIDER_TEMPLATE_PICKER)).isDisplayed()) &&
        (await $(sel(selectedProviderTestId)).getAttribute("aria-selected")) === "true",
      {
        timeout: 15000,
        timeoutMsg:
          "Returning from the template picker did not restore the original provider details",
      },
    );
    await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON);
    await clickTestIdByDom(testId(TID_MODEL_PROVIDER_TEMPLATE_ITEM, "deepseek"), {
      timeout: 15000,
      timeoutMsg: "Upstream built-in template entry did not appear",
    });
    await $(sel("model-provider-actions-button")).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "Did not enter provider details after creating from the built-in template",
    });
    await browser.waitUntil(
      async () =>
        (await $(sel(TID_MODEL_PROVIDER_BASE_URL_INPUT)).getValue()) ===
        "https://api.deepseek.com/anthropic",
      {
        timeout: 30000,
        timeoutMsg: "Template endpoint did not enter the new provider's effective config",
      },
    );
    expect(await $(sel(TID_MODEL_PROVIDER_API_FORMAT_TRIGGER)).getText()).toMatch(
      /Anthropic Messages/iu,
    );
    // Todo113 The second round of official default directories has removed the old Flash aliases, and the old rules are compatible and covered by configuration tests.
    expect(await readModelOrder()).toEqual(["deepseek-flash", "deepseek-v4-pro"]);
    expect(
      await browser.execute((addModelTestId) => {
        const addModelButton = document.querySelector<HTMLButtonElement>(
          `[data-testid="${addModelTestId}"]`,
        );
        return {
          parentMarginBottom: addModelButton?.parentElement
            ? getComputedStyle(addModelButton.parentElement).marginBottom
            : null,
          size: addModelButton?.dataset.size,
          variant: addModelButton?.dataset.variant,
        };
      }, TID_MODEL_PROVIDER_ADD_MODEL_BUTTON),
    ).toEqual({ parentMarginBottom: "4px", size: "default", variant: "secondary" });
    expect(
      await browser.execute(() => {
        const detail = document.querySelector('[data-model-provider-detail-scroll="true"]');
        return Array.from(detail?.querySelectorAll<HTMLImageElement>("img") ?? []).some((image) => {
          const rect = image.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
      }),
    ).toBe(true);

    await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON);
    await clickTestIdByDom(testId(TID_MODEL_PROVIDER_TEMPLATE_ITEM, "custom"), {
      timeout: 15000,
      timeoutMsg: "Custom provider template entry did not appear",
    });

    await $(sel("model-provider-actions-button")).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "Did not enter the regular provider details card after atomic creation",
    });
    await $(sel(TID_MODEL_PROVIDER_BASE_URL_INPUT)).waitForDisplayed();
    await $(sel(TID_MODEL_PROVIDER_API_KEY_INPUT)).waitForDisplayed();
    await $(sel(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON)).waitForDisplayed();

    expect(
      await browser.execute(
        () => document.querySelector('[data-testid="add-provider-footer"]') === null,
      ),
    ).toBe(true);
    // Verify that the link is created first. Independent rolling failures cannot obscure the actual results of the template/custom provider.
    await assertModelProviderPageScroll();
  });

  it("MP-UI-05: The model configuration page does not display the remote configuration synchronization entry", async function () {
    this.timeout(60000);

    await openModelProviderSettings();

    await assertNoRemoteModelProviderSyncAction();
  });

  it("MP-UI-02: After the model supplier deletes the model, it still displays an empty state and adds a model entry", async function () {
    this.timeout(120000);

    await restartIntoWorkspace({
      // Bug root cause: The running Host will write back the provider file during the exit phase; when seeding first and then restarting,
      // Official E2E's exit writeback may overwrite fixtures. Persistent state must be written after the process exits the barrier.
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          apiKey: "e2e-account-provider-empty-models-token",
          id: EMPTY_MODELS_PROVIDER_ID,
          models: ["glm-empty-models-e2e"],
          name: "Empty Models E2E",
        });
      },
    });
    await openModelProviderSettings();
    await clickTestIdByDom(
      testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${EMPTY_MODELS_PROVIDER_ID}`),
      {
        timeout: 30000,
        timeoutMsg: "Empty-model test provider entry did not appear",
      },
    );
    await clickTestIdByDom(testId(TID_MODEL_PROVIDER_MODEL_DELETE_BUTTON, "0"), {
      timeout: 15000,
      timeoutMsg: "The delete button for the last model did not appear",
    });

    const emptyState = await waitForEmptyModelState();
    expect(emptyState).toEqual(
      expect.objectContaining({
        hasDashedBorder: true,
        hasInfoIcon: true,
        isLeftAligned: true,
        isStandardHeight: true,
      }),
    );
    expect(emptyState.text).toMatch(
      /当前没有配置模型，添加模型后可在聊天中使用。|No models are configured\. Add a model to use it in chat\./,
    );
    await $(sel(TID_MODEL_PROVIDER_ADD_MODEL_BUTTON)).waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "The empty-model state did not keep the add-model entry",
    });
  });

  it("MP-UI-03: Maintain optimistic order and list borders do not overlap during model drag and save", async function () {
    this.timeout(120000);

    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          apiKey: "e2e-reorder-models-token",
          id: REORDER_MODELS_PROVIDER_ID,
          models: REORDER_MODEL_IDS,
          name: "Reorder Models E2E",
        });
      },
    });
    await openModelProviderSettings();
    await clickTestIdByDom(
      testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${REORDER_MODELS_PROVIDER_ID}`),
      {
        timeout: 30000,
        timeoutMsg: "Reorder-test provider entry did not appear",
      },
    );
    await waitForModelOrder(REORDER_MODEL_IDS);
    await beginModelOrderTrace();
    await beginModelDragStyleTrace(REORDER_MODEL_IDS[0]);

    await dragModel(REORDER_MODEL_IDS[0], REORDER_MODEL_IDS[1]);
    const expectedOrder = [REORDER_MODEL_IDS[1], REORDER_MODEL_IDS[0]] as const;
    await waitForModelOrder(expectedOrder);
    await browser.pause(800);

    const trace = await finishModelOrderTrace();
    const firstExpectedIndex = trace.findIndex(
      (order) => order.join("/") === expectedOrder.join("/"),
    );
    expect(firstExpectedIndex).toBeGreaterThanOrEqual(0);
    expect(
      trace
        .slice(firstExpectedIndex)
        .some((order) => order.join("/") === REORDER_MODEL_IDS.join("/")),
    ).toBe(false);
    expect(await finishModelDragStyleTrace()).toContainEqual({
      hasTransparentBottomBorder: true,
      hasVisibleBottomDivider: false,
    });

    const borderSnapshot = await readModelListBorderSnapshot();
    expect(borderSnapshot).toEqual({
      containerHasDivide: false,
      firstHasBottomBorder: true,
      lastHasBottomBorder: false,
      modelContentPaddingInline: "12px",
    });
  });

  it("MP-UI-04: Navigation and Personal Config are removed at the same time after deleting a supplier", async function () {
    this.timeout(120000);

    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          id: DELETE_PROVIDER_ID,
          models: ["e2e-delete-provider-model"],
          name: "Delete Provider E2E",
        });
      },
    });
    await openModelProviderSettings();
    const navTestId = testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${DELETE_PROVIDER_ID}`);
    await clickTestIdByDom(navTestId, {
      timeout: 30000,
      timeoutMsg: "Delete-test provider entry did not appear",
    });

    // The Todo115 deletion operation has been moved to the menu, and the independent trash can in the title bar is no longer found.
    await clickTestIdByWebDriver("model-provider-actions-button");
    const deleteItem = $('[role="menuitem"]:has(svg.lucide-trash-2)');
    await deleteItem.waitForDisplayed({ timeout: 15000 });
    await deleteItem.click();

    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll<HTMLButtonElement>("button")).some((button) => {
            const rect = button.getBoundingClientRect();
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              /确认删除|Delete provider/.test(button.innerText.trim())
            );
          }),
        ),
      {
        timeout: 15000,
        timeoutMsg: "Delete provider confirmation button did not appear",
      },
    );
    await browser.execute(() => {
      const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (candidate) => {
          const rect = candidate.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            /确认删除|Delete provider/.test(candidate.innerText.trim())
          );
        },
      );
      button?.click();
    });

    await browser.waitUntil(
      async () =>
        browser.execute(
          (targetTestId) => !document.querySelector(`[data-testid="${targetTestId}"]`),
          navTestId,
        ),
      {
        timeout: 30000,
        timeoutMsg: "The provider is still present in the settings navigation after deletion",
      },
    );
    expect(await readModelProvider(DELETE_PROVIDER_ID)).toBeNull();
  });

  it("MP-UI-06: Inference gears and mapping using compact editor and saving personal overlays", async function () {
    this.timeout(120000);

    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          id: REASONING_EDITOR_PROVIDER_ID,
          models: [REASONING_EDITOR_MODEL_ID],
          name: "Reasoning Editor E2E",
        });
        // This example verifies the inheritance editing of the recommended configuration; the disabled precise override of the universal replay will cover the recommended gear.
        const repository = new NodePersonalProviderConfigRepository({
          filePath: getE2EAppDataPaths().configFile,
          pollingIntervalMs: false,
        });
        try {
          await repository.update((current) => {
            const model = current.models.getExactRule(
              REASONING_EDITOR_PROVIDER_ID,
              REASONING_EDITOR_MODEL_ID,
            )!.config;
            return {
              ...current,
              models: current.models.setExact(
                REASONING_EDITOR_PROVIDER_ID,
                REASONING_EDITOR_MODEL_ID,
                new ModelConfig({
                  ...model,
                  optionSpecs: new ModelOptionSpecsConfig({
                    ...model.optionSpecs,
                    reasoningLevel: undefined,
                  }),
                }),
              ),
            };
          });
        } finally {
          repository.dispose();
        }
      },
    });
    await openModelProviderSettings();
    await clickTestIdByDom(
      testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${REASONING_EDITOR_PROVIDER_ID}`),
      {
        timeout: 30000,
        timeoutMsg: "Reasoning-level test provider entry did not appear",
      },
    );
    await openModelMetadataDialog(REASONING_EDITOR_MODEL_ID);

    // Todo141 Move the input capabilities and reasoning configuration to the advanced area that is collapsed by default; verify the folding first, and then expand it by real clicks.
    const advanced = $('[data-model-advanced-trigger="true"]');
    await expect(advanced).toHaveAttribute("aria-expanded", "false");
    expect(await $('[data-model-max-output="true"] input').isDisplayed()).toBe(true);
    expect(await $('[data-model-reasoning-level-editor="true"]').isDisplayed()).toBe(false);
    await advanced.click();
    await expect(advanced).toHaveAttribute("aria-expanded", "true");

    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLElement>("[data-model-settings-group]")).map(
          (element) => element.dataset.modelSettingsGroup,
        ),
      ),
    ).toEqual(["basic", "tokens", "tokens", "modalities", "capabilities", "reasoning"]);
    expect(
      await browser.execute(
        () => document.querySelectorAll("[data-model-settings-group] > h3").length,
      ),
    ).toBe(0);
    expect(
      await browser.execute(() => {
        // The Todo125 group title contains an independent help button and can no longer pretend to be a single-field label.
        const inputLabel = document.querySelector<HTMLElement>(
          '[data-model-help="inputModalities"]',
        )?.parentElement;
        const capabilitiesLabel = document.querySelector<HTMLElement>(
          '[data-model-capabilities-label="true"]',
        );
        return {
          capabilitiesLabel: capabilitiesLabel?.textContent?.trim(),
          labelSpacingMatches:
            Boolean(inputLabel && capabilitiesLabel) &&
            getComputedStyle(inputLabel!).marginBottom ===
              getComputedStyle(capabilitiesLabel!).marginBottom,
        };
      }),
    ).toMatchObject({
      capabilitiesLabel: expect.stringMatching(/^(Model capabilities|模型能力)$/),
      labelSpacingMatches: true,
    });
    expect(
      await browser.execute(() => ({
        hasIdentityRow: Boolean(document.querySelector('[data-model-identity-row="true"]')),
        hasEnabledRow: Boolean(document.querySelector('[data-model-enabled-row="true"]')),
        hasLegacyIdentityEnabledLayout: Boolean(
          document.querySelector('[data-model-identity-enabled-layout="true"]'),
        ),
      })),
    ).toEqual({
      hasIdentityRow: true,
      hasEnabledRow: false,
      hasLegacyIdentityEnabledLayout: false,
    });
    expect(
      await browser.execute(() => {
        const options = Array.from(
          document.querySelectorAll<HTMLElement>('[data-model-capability-option="true"]'),
        );
        return {
          count: options.length,
          iconCount: document.querySelectorAll('[data-model-capability-icon="true"]').length,
          structuredOutputUsesLayers: Boolean(options[0]?.querySelector("svg.lucide-layers")),
          checkboxCount: options.reduce(
            (count, option) =>
              count + option.querySelectorAll('[data-model-option-checkbox="true"]').length,
            0,
          ),
          roles: options.map((option) => option.getAttribute("role")),
          states: options.map((option) => option.getAttribute("aria-checked")),
          personalOverrides: options.map((option) => option.dataset.personalOverride),
        };
      }),
    ).toEqual({
      count: 3,
      iconCount: 0,
      structuredOutputUsesLayers: false,
      checkboxCount: 3,
      roles: ["checkbox", "checkbox", "checkbox"],
      states: ["false", "false", "false"],
      personalOverrides: ["true", "true", "true"],
    });
    expect(
      await browser.execute(() => {
        const footer = document.querySelector<HTMLElement>('[data-model-settings-footer="true"]');
        const buttons = Array.from(footer?.querySelectorAll<HTMLButtonElement>("button") ?? []);
        const saveButton = buttons.find((button) => /^(Save|保存)$/u.test(button.innerText.trim()));
        const cancelButton = buttons.find((button) =>
          /^(Cancel|取消)$/u.test(button.innerText.trim()),
        );
        return {
          cancelSize: cancelButton?.dataset.size,
          cancelVariant: cancelButton?.dataset.variant,
          saveBeforeCancel: Boolean(
            saveButton &&
            cancelButton &&
            saveButton.compareDocumentPosition(cancelButton) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
          saveSize: saveButton?.dataset.size,
          saveVariant: saveButton?.dataset.variant,
        };
      }),
    ).toEqual({
      cancelSize: "lg",
      cancelVariant: "ghost",
      saveBeforeCancel: false,
      saveSize: "lg",
      saveVariant: "default",
    });
    expect(
      await browser.execute(() => ({
        advancedGroupExists: Boolean(document.querySelector('[data-model-advanced="true"]')),
        advancedTriggerExists: Boolean(
          document.querySelector('[data-model-advanced-trigger="true"]'),
        ),
        reasoningHasLevelsAndMapping: Boolean(
          document.querySelector(
            '[data-model-settings-group="reasoning"] [data-model-reasoning-level-editor="true"]',
          ) &&
          document.querySelector(
            '[data-model-settings-group="reasoning"] [data-model-reasoning-level-map-editor="true"]',
          ),
        ),
      })),
    ).toEqual({
      advancedGroupExists: true,
      advancedTriggerExists: true,
      reasoningHasLevelsAndMapping: true,
    });
    expect(await $('[data-model-reasoning-level-editor="true"]').isDisplayed()).toBe(true);
    expect(await $('[data-model-input-modality="text"]').getAttribute("aria-pressed")).toBe("true");
    expect(await $('[data-model-input-modality="image"]').getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(
      await browser.execute(
        () => document.querySelectorAll('[data-model-modality-lock="true"]').length,
      ),
    ).toBe(1);
    await setRendererViewport(390, 844);
    try {
      for (const presentation of [
        { locale: "zh-CN", theme: "dark" },
        { locale: "en-US", theme: "light" },
      ]) {
        await setPresentation(presentation);
        await verifyModelEditorFocusFeedback();
        const geometry = await browser.execute(() => {
          const dialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')!;
          const heading = dialog.querySelector<HTMLElement>('[data-slot="dialog-header"]')!;
          const scroller = dialog.querySelector<HTMLElement>("[data-model-settings-scroll]")!;
          const bounds = dialog.getBoundingClientRect();
          return {
            titleVisible: heading.getBoundingClientRect().top >= bounds.top,
            scrollTop: dialog.scrollTop,
            clientHeight: dialog.clientHeight,
            scrollHeight: dialog.scrollHeight,
            gridRows: getComputedStyle(dialog).gridTemplateRows,
            scrollerClient: scroller.clientHeight,
            scrollerScroll: scroller.scrollHeight,
          };
        });
        expect(geometry).toMatchObject({ titleVisible: true, scrollTop: 0 });
        const screenshotDir = join(process.cwd(), ".e2e-artifacts", "todo90-92");
        await mkdir(screenshotDir, { recursive: true });
        await browser.saveScreenshot(
          join(screenshotDir, `model-editor-${presentation.theme}-390.png`),
        );
        expect(
          await browser.execute(() => {
            const footer = document.querySelector<HTMLElement>(
              '[data-model-settings-footer="true"]',
            );
            const groups = Array.from(
              document.querySelectorAll<HTMLElement>("[data-model-settings-group]"),
            );
            const fit = (element: HTMLElement) => {
              const rect = element.getBoundingClientRect();
              return rect.width > 0 && rect.left >= 0 && rect.right <= window.innerWidth;
            };
            return Boolean(footer && fit(footer) && groups.length === 6 && groups.every(fit));
          }),
        ).toBe(true);
      }
      expect(
        await browser.execute(() => {
          const dialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]');
          const scroller = document.querySelector<HTMLElement>(
            '[data-model-settings-scroll="true"]',
          );
          const firstGroup = document.querySelector<HTMLElement>("[data-model-settings-group]");
          if (!dialog || !scroller || !firstGroup) return null;
          const dialogRect = dialog.getBoundingClientRect();
          const scrollerRect = scroller.getBoundingClientRect();
          const groupRect = firstGroup.getBoundingClientRect();
          // The system scrollbar may take up 15px. Use the right edge of the client to check the application margin to avoid counting the scroll bar as padding.
          const clientRight = scrollerRect.left + scroller.clientLeft + scroller.clientWidth;
          return {
            scrollbarOuterInset: Math.round(dialogRect.right - scrollerRect.right),
            scrollbarGutter: Math.round(clientRight - groupRect.right),
          };
        }),
      ).toEqual({
        scrollbarOuterInset: 5,
        scrollbarGutter: 16,
      });
      expect(
        await browser.execute(() => {
          const groups = Array.from(
            document.querySelectorAll<HTMLElement>("[data-model-settings-group]"),
          );
          const booleanOptions = Array.from(
            document.querySelectorAll<HTMLElement>('[data-model-boolean-option="true"]'),
          );
          const modalityOptions = Array.from(
            document.querySelectorAll<HTMLElement>(
              "[data-model-input-modality], [data-model-output-modality]",
            ),
          );
          const identityRow = document.querySelector<HTMLElement>(
            '[data-model-identity-row="true"]',
          );
          const enabledRow = document.querySelector<HTMLElement>('[data-model-enabled-row="true"]');
          const fitsViewport = (element: HTMLElement) => {
            const rect = element.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= window.innerWidth;
          };
          return (
            window.innerWidth === 390 &&
            groups.every(fitsViewport) &&
            booleanOptions.every(fitsViewport) &&
            modalityOptions.every(fitsViewport) &&
            Boolean(identityRow && !enabledRow) &&
            fitsViewport(identityRow!) &&
            !enabledRow
          );
        }),
      ).toBe(true);
    } finally {
      await clearRendererViewport();
      await setPresentation({ locale: "zh-CN", theme: "dark" });
    }

    await browser.waitUntil(
      async () => (await readReasoningLevelValues()).join("/") === "low/high/max",
      {
        timeout: 15000,
        timeoutMsg: "Model config did not show ordered reasoning-level labels",
      },
    );
    const reasoningLevelTypographyBeforeEdit = await browser.execute(() => {
      const editor = document.querySelector<HTMLElement>(
        '[data-model-reasoning-level-editor="true"]',
      );
      const chip = editor?.querySelector<HTMLButtonElement>("div > button:first-of-type");
      const addButton = editor?.querySelector<HTMLButtonElement>(
        '[data-model-reasoning-level-add="true"]',
      );
      if (!chip || !addButton) return null;
      const chipStyle = getComputedStyle(chip);
      const chipHeight = chip.parentElement?.getBoundingClientRect().height ?? 0;
      return {
        addButtonHeight: Math.round(addButton.getBoundingClientRect().height),
        addButtonWidth: Math.round(addButton.getBoundingClientRect().width),
        addButtonVariant: addButton.dataset.variant,
        chipFontFamily: chipStyle.fontFamily,
        chipFontSize: chipStyle.fontSize,
        chipHeight: Math.round(chipHeight),
      };
    });
    expect(reasoningLevelTypographyBeforeEdit).not.toBeNull();
    const firstReasoningLevel = $(
      '[data-model-reasoning-level-editor="true"] > div > button:first-of-type',
    );
    await firstReasoningLevel.click();
    const reasoningLevelInput = $('input[data-model-reasoning-level-input="true"]');
    await reasoningLevelInput.waitForDisplayed({
      timeout: 10000,
      timeoutMsg: "Clicking a reasoning level did not enter edit mode",
    });
    const reasoningLevelTypographyAfterEdit = await browser.execute(() => {
      const editor = document.querySelector<HTMLElement>(
        '[data-model-reasoning-level-editor="true"]',
      );
      const input = editor?.querySelector<HTMLInputElement>(
        'input[data-model-reasoning-level-input="true"]',
      );
      if (!input) return null;
      const inputStyle = getComputedStyle(input);
      return {
        inputFontFamily: inputStyle.fontFamily,
        inputFontSize: inputStyle.fontSize,
        inputHeight: Math.round(input.getBoundingClientRect().height),
      };
    });
    expect(reasoningLevelTypographyAfterEdit).not.toBeNull();
    expect(reasoningLevelTypographyBeforeEdit?.addButtonVariant).toBe("outline");
    expect(reasoningLevelTypographyBeforeEdit?.addButtonHeight).toBe(
      reasoningLevelTypographyBeforeEdit?.chipHeight,
    );
    expect(reasoningLevelTypographyBeforeEdit?.addButtonWidth).toBe(
      reasoningLevelTypographyBeforeEdit?.chipHeight,
    );
    expect(reasoningLevelTypographyAfterEdit?.inputHeight).toBe(
      reasoningLevelTypographyBeforeEdit?.chipHeight,
    );
    expect(reasoningLevelTypographyAfterEdit?.inputFontSize).toBe(
      reasoningLevelTypographyBeforeEdit?.chipFontSize,
    );
    expect(reasoningLevelTypographyAfterEdit?.inputFontFamily).toBe(
      reasoningLevelTypographyBeforeEdit?.chipFontFamily,
    );
    await browser.execute(() => {
      document
        .querySelector<HTMLInputElement>('input[data-model-reasoning-level-input="true"]')
        ?.blur();
    });
    await browser.waitUntil(async () => !(await reasoningLevelInput.isExisting()), {
      timeout: 10000,
      timeoutMsg: "The reasoning-level input did not exit edit mode after blur",
    });
    expect(
      await browser.execute(
        () =>
          document.querySelector('[data-model-reasoning-level-editor="true"] textarea') === null,
      ),
    ).toBe(true);
    const reasoningMapEditor = $('[data-model-reasoning-level-map-editor="true"] textarea');
    await reasoningMapEditor.waitForDisplayed({
      timeout: 15000,
      timeoutMsg: "Reasoning-parameter mapping JSON editor did not appear",
    });
    // Inherited configuration is only displayed as a placeholder; an empty value indicates that it has not been written to the Personal Overlay.
    expect(await reasoningMapEditor.getValue()).toBe("");
    expect((await reasoningMapEditor.getAttribute("placeholder"))?.trim()).not.toBe("");
    const personalReasoningMapInput = '{"reasoning_effort": reasoningLevel}';
    // Todo98 retains the original text of the user Map and no longer compresses it into a single line or deletes spaces in expressions.
    await reasoningMapEditor.setValue(personalReasoningMapInput);

    await browser.execute(() => {
      const first = document.querySelector<HTMLButtonElement>(
        '[data-model-reasoning-level-editor="true"] > div > button:first-of-type',
      );
      first?.dispatchEvent(
        new KeyboardEvent("keydown", { altKey: true, bubbles: true, key: "ArrowRight" }),
      );
    });
    await browser.waitUntil(
      async () => (await readReasoningLevelValues()).join("/") === "high/low/max",
      {
        timeout: 10000,
        timeoutMsg: "Keyboard reordering of reasoning levels did not immediately update the draft",
      },
    );
    expect(
      await browser.execute(() => {
        const chips = [
          ...document.querySelectorAll<HTMLElement>('[data-model-reasoning-chip="true"]'),
        ];
        const map = document.querySelector<HTMLElement>(
          '[data-model-reasoning-level-map-editor="true"] textarea',
        );
        const group = document.querySelector<HTMLElement>(
          '[data-model-settings-group="reasoning"]',
        );
        const capability = document.querySelector<HTMLElement>(
          '[data-model-settings-group="capabilities"] [role="checkbox"]',
        );
        return {
          chips: chips.map((chip) => chip.dataset.personalOverride),
          map: map?.dataset.personalOverride,
          outerHighlighted: group?.className.includes("border-primary") ?? false,
          capabilityCheckboxes: capability?.querySelectorAll("[data-model-option-checkbox]").length,
        };
      }),
    ).toEqual({
      chips: ["true", "true", "true"],
      map: "true",
      outerHighlighted: false,
      capabilityCheckboxes: 1,
    });
    await clickVisibleButton(/保存|Save/);
    // Reason for fix: Dialog has closing animation. If you reopen it immediately with DOM click, the mask layer that has not been unloaded will be penetrated.
    // The wait condition will mistakenly regard the old Dialog as the new Dialog, and then it can only continue to read the empty slots.
    await browser.waitUntil(
      async () =>
        browser.execute(
          () => document.querySelector('[data-model-reasoning-level-editor="true"]') === null,
        ),
      { timeout: 15000, timeoutMsg: "Model config dialog did not close after saving" },
    );
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Boolean(document.querySelector('[data-provider-detail-feedback-state="success"]')),
        ),
      { timeout: 15000, timeoutMsg: "No success feedback was shown after saving the model config" },
    );
    await assertLongProviderFeedbackVisible();
    expect(
      await browser.execute(() => {
        const feedback = document.querySelector<HTMLElement>(
          '[data-provider-detail-feedback-state="success"]',
        );
        const viewport = document.querySelector<HTMLElement>(
          '[data-testid="provider-detail-feedback-viewport"]',
        );
        const icon = feedback?.querySelector<HTMLElement>("svg");
        if (!feedback || !viewport || !icon) return null;
        return {
          matchesLoadingWidth:
            Math.abs(
              feedback.getBoundingClientRect().width - viewport.getBoundingClientRect().width,
            ) <= 1,
          usesXlRadius: feedback.classList.contains("rounded-xl"),
          iconUsesSuccess: icon.classList.contains("text-success"),
          neutralSurface:
            feedback.classList.contains("border-border") &&
            feedback.classList.contains("bg-popover/95") &&
            feedback.classList.contains("text-foreground"),
        };
      }),
    ).toEqual({
      matchesLoadingWidth: true,
      usesXlRadius: true,
      iconUsesSuccess: true,
      neutralSurface: true,
    });
    await openModelMetadataDialog(REASONING_EDITOR_MODEL_ID, true);
    await browser.waitUntil(
      async () => (await readReasoningLevelValues()).join("/") === "high/low/max",
      {
        timeout: 30000,
        timeoutMsg: "Reasoning-level order was not preserved after saving",
      },
    );
    expect(await $('[data-model-reasoning-level-map-editor="true"] textarea').getValue()).toBe(
      personalReasoningMapInput,
    );
    const followSwitch = '[data-model-recommended-config="true"] [role="switch"]';
    expect(await $(followSwitch).getAttribute("aria-checked")).toBe("true");
    await $(followSwitch).click();
    expect(await $(followSwitch).getAttribute("aria-checked")).toBe("false");
    await closeAndReopenModelEditor("cancel");
    expect(await $(followSwitch).getAttribute("aria-checked")).toBe("true");
    expect(await $('[data-model-reasoning-level-map-editor="true"] textarea').getValue()).toBe(
      personalReasoningMapInput,
    );

    await $(followSwitch).click();
    await closeAndReopenModelEditor("save");
    expect(await $(followSwitch).getAttribute("aria-checked")).toBe("false");
    expect(await $('[data-model-reasoning-level-map-editor="true"] textarea').getValue()).toBe(
      personalReasoningMapInput,
    );

    await $(followSwitch).click();
    expect(await $('[data-model-reasoning-level-map-editor="true"] textarea').getValue()).toBe("");
    const editedAfterReset = '{"output_config":{"effort":reasoningLevel}}';
    await $('[data-model-reasoning-level-map-editor="true"] textarea').setValue(editedAfterReset);
    await closeAndReopenModelEditor("save");
    expect(await $(followSwitch).getAttribute("aria-checked")).toBe("true");
    expect(await $('[data-model-reasoning-level-map-editor="true"] textarea').getValue()).toBe(
      editedAfterReset,
    );
    // The ability is saved by the real form, and then the two consumption entries are verified; no direct changes to the DOM or injection of logos are required.
    // Switching back to the recommended configuration will restore the current Built-in capabilities; vision is turned on according to its true state and cannot be turned off unconditionally.
    const imageInput = $('[data-model-input-modality="image"]');
    if ((await imageInput.getAttribute("aria-pressed")) !== "true") await imageInput.click();
    await expect(imageInput).toHaveAttribute("aria-pressed", "true");
    await clickVisibleButton(/保存|Save/);
    await $('[data-model-settings-scroll="true"]').waitForExist({ reverse: true });
    for (const presentation of [
      { locale: "zh-CN", theme: "dark" },
      { locale: "en-US", theme: "light" },
    ]) {
      await setPresentation(presentation);
      const badge = $(
        `[data-model-provider-model-id="${REASONING_EDITOR_MODEL_ID}"] [data-model-input-capability="vision"]`,
      );
      await badge.waitForDisplayed();
      expect(await badge.getText()).toMatch(/视觉|Vision/);
    }
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    await clickTestIdByWebDriver(TID_CHAT_MODEL_SELECT_TRIGGER);
    // In the merge model menu, first open the Provider group, and then enter the specific model list.
    await $('[data-testid="composer-provider-trigger"]').click();
    await $(
      sel(testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${REASONING_EDITOR_PROVIDER_ID}`)),
    ).click();
    const modelItem = $(
      sel(
        testId(
          TID_CHAT_MODEL_SELECT_ITEM,
          encodeCustomModelValue(REASONING_EDITOR_PROVIDER_ID, REASONING_EDITOR_MODEL_ID),
        ),
      ),
    );
    try {
      await modelItem.waitForDisplayed();
    } catch (error) {
      const menu = await browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLElement>(
            '[role="menu"], [role="listbox"], [data-testid^="chat-model-select"]',
          ),
        ).map((element) => ({ id: element.dataset.testid, text: element.innerText })),
      );
      throw new Error(`Vision model candidate was not shown: ${JSON.stringify(menu)}`, {
        cause: error,
      });
    }
    expect(await modelItem.$('[data-model-input-capability="vision"]').isDisplayed()).toBe(true);
  });
});

async function verifyModelEditorFocusFeedback(): Promise<void> {
  if (!(await browser.execute(() => matchMedia("(hover: hover)").matches))) {
    throw new Error(
      "MP-UI-06 requires a desktop pointer that supports hover, but the current renderer has not enabled the hover media query",
    );
  }
  const selector = '[data-model-settings-group="capabilities"] [role="checkbox"]';
  const button = $(selector);
  await button.scrollIntoView();
  const outside = $('[data-model-settings-footer="true"] button');
  await outside.moveTo();
  await browser.execute((target) => document.querySelector<HTMLElement>(target)?.blur(), selector);
  const readStyle = () =>
    browser.executeAsync(
      (target, done: (style: { background: string; border: string }) => void) => {
        const element = document.querySelector<HTMLElement>(target)!;
        // Bug reason: The alpha=0.047 in the middle of Hover is regarded as the final color, and then it is the final color of the focus.
        // alpha=0.05 comparison will inevitably time out. Just waits for this control's animation to complete, without modifying product styles or fixing sleep.
        void Promise.allSettled(
          element.getAnimations().map((animation) => animation.finished),
        ).then(() => {
          const css = getComputedStyle(element);
          done({ background: css.backgroundColor, border: css.borderColor });
        });
      },
      selector,
    );
  const normal = await readStyle();
  await button.moveTo();
  await browser.waitUntil(async () => (await readStyle()).background !== normal.background, {
    timeoutMsg: "The model capability button did not show background feedback on hover",
  });
  const hovered = await readStyle();
  await outside.moveTo();
  await browser.keys("Tab");
  await browser.execute((target) => document.querySelector<HTMLElement>(target)?.focus(), selector);
  await browser.waitUntil(async () => (await readStyle()).background === hovered.background);
  expect((await readStyle()).border).toBe(normal.border);
  // After the mouse has been moved, the keyboard focus still has the same background color; you cannot cancel the ring to make the Tab focus disappear.
  expect(
    await browser.execute(
      (target) => document.querySelector(target) === document.activeElement,
      selector,
    ),
  ).toBe(true);
  await outside.moveTo();
  await browser.execute((target) => document.querySelector<HTMLElement>(target)?.blur(), selector);
  await browser.waitUntil(async () => (await readStyle()).background === normal.background);
}

async function setPresentation(input: { locale: string; theme: string }): Promise<void> {
  const error = await browser.executeAsync((next, done: (error?: string) => void) => {
    const actions = (window as typeof window & { __testActions?: Record<string, unknown> })
      .__testActions;
    if (typeof actions?.setLocale !== "function" || typeof actions?.setTheme !== "function")
      return done("missing presentation test actions");
    (actions.setLocale as (value: string) => void)(next.locale);
    (actions.setTheme as (value: string) => void)(next.theme);
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  }, input);
  if (error) throw new Error(error);
}

async function readModelOrder(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-model-provider-model-id]")).map(
      (element) => element.dataset.modelProviderModelId ?? "",
    ),
  );
}

async function openModelMetadataDialog(modelId: string, expandAdvanced = false) {
  const clicked = await browser.execute((targetModelId) => {
    const row = document.querySelector<HTMLElement>(
      `[data-model-provider-model-id="${CSS.escape(targetModelId)}"]`,
    );
    const button = Array.from(row?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      (candidate) => candidate.querySelector("svg.lucide-pencil") !== null,
    );
    button?.click();
    return Boolean(button);
  }, modelId);
  if (!clicked) throw new Error(`Model edit button does not exist: ${modelId}`);
  await browser.waitUntil(
    async () =>
      browser.execute(
        () => document.querySelector('[data-model-reasoning-level-editor="true"]') !== null,
      ),
    { timeout: 15000, timeoutMsg: "Model config dialog did not appear" },
  );
  if (expandAdvanced) await $('[data-model-advanced-trigger="true"]').click();
}

async function readReasoningLevelValues(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[data-model-reasoning-level-editor="true"] > div > button:first-of-type',
      ),
    ).map((button) => button.innerText.trim()),
  );
}

async function closeAndReopenModelEditor(action: "save" | "cancel") {
  await clickVisibleButton(action === "save" ? /^(保存|Save)$/u : /^(取消|Cancel)$/u);
  await browser.waitUntil(
    async () => !(await $('[data-model-reasoning-level-editor="true"]').isExisting()),
    { timeout: 15000, timeoutMsg: "Model edit dialog did not close" },
  );
  await openModelMetadataDialog(REASONING_EDITOR_MODEL_ID, true);
}

async function clickVisibleButton(label: RegExp) {
  const clicked = await browser.execute(
    (source, flags) => {
      const matcher = new RegExp(source, flags);
      const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (candidate) => {
          const rect = candidate.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && matcher.test(candidate.innerText.trim());
        },
      );
      button?.click();
      return Boolean(button);
    },
    label.source,
    label.flags,
  );
  if (!clicked) throw new Error(`Button not found: ${label}`);
}

async function waitForModelOrder(expected: readonly string[]) {
  await browser.waitUntil(async () => (await readModelOrder()).join("/") === expected.join("/"), {
    timeout: 30000,
    timeoutMsg: `Model order did not converge to ${expected.join("/")}`,
  });
}

async function beginModelOrderTrace() {
  await browser.execute(() => {
    const windowWithTrace = window as Window & {
      __e2eModelOrderTrace?: string[][];
      __e2eModelOrderObserver?: MutationObserver;
    };
    const readOrder = () =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-model-provider-model-id]")).map(
        (element) => element.dataset.modelProviderModelId ?? "",
      );
    const record = () => {
      const trace = (windowWithTrace.__e2eModelOrderTrace ??= []);
      const order = readOrder();
      if (trace.at(-1)?.join("/") !== order.join("/")) trace.push(order);
    };
    windowWithTrace.__e2eModelOrderTrace = [];
    windowWithTrace.__e2eModelOrderObserver?.disconnect();
    windowWithTrace.__e2eModelOrderObserver = new MutationObserver(record);
    windowWithTrace.__e2eModelOrderObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
    record();
  });
}

async function finishModelOrderTrace(): Promise<string[][]> {
  return browser.execute(() => {
    const windowWithTrace = window as Window & {
      __e2eModelOrderTrace?: string[][];
      __e2eModelOrderObserver?: MutationObserver;
    };
    windowWithTrace.__e2eModelOrderObserver?.disconnect();
    return windowWithTrace.__e2eModelOrderTrace ?? [];
  });
}

async function beginModelDragStyleTrace(modelId: string) {
  await browser.execute((targetModelId) => {
    const windowWithTrace = window as Window & {
      __e2eModelDragStyleTrace?: Array<{
        hasTransparentBottomBorder: boolean;
        hasVisibleBottomDivider: boolean;
      }>;
      __e2eModelDragStyleObserver?: MutationObserver;
    };
    const row = document.querySelector<HTMLElement>(
      `[data-model-provider-model-id="${CSS.escape(targetModelId)}"]`,
    );
    windowWithTrace.__e2eModelDragStyleTrace = [];
    windowWithTrace.__e2eModelDragStyleObserver?.disconnect();
    if (!row) return;
    windowWithTrace.__e2eModelDragStyleObserver = new MutationObserver(() => {
      if (!row.classList.contains("z-10")) return;
      windowWithTrace.__e2eModelDragStyleTrace?.push({
        hasTransparentBottomBorder: row.classList.contains("border-transparent"),
        hasVisibleBottomDivider: row.classList.contains("border-input-border"),
      });
    });
    windowWithTrace.__e2eModelDragStyleObserver.observe(row, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }, modelId);
}

async function finishModelDragStyleTrace() {
  return browser.execute(() => {
    const windowWithTrace = window as Window & {
      __e2eModelDragStyleTrace?: Array<{
        hasTransparentBottomBorder: boolean;
        hasVisibleBottomDivider: boolean;
      }>;
      __e2eModelDragStyleObserver?: MutationObserver;
    };
    windowWithTrace.__e2eModelDragStyleObserver?.disconnect();
    return windowWithTrace.__e2eModelDragStyleTrace ?? [];
  });
}

async function dragModel(sourceModelId: string, targetModelId: string) {
  const positions = await browser.execute(
    (sourceId, targetId) => {
      const source = document.querySelector<HTMLElement>(
        `[data-model-provider-model-id="${CSS.escape(sourceId)}"]`,
      );
      const target = document.querySelector<HTMLElement>(
        `[data-model-provider-model-id="${CSS.escape(targetId)}"]`,
      );
      if (!source || !target) return null;
      const sourceRect = source.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      return {
        startX: Math.round(sourceRect.left + sourceRect.width / 2),
        startY: Math.round(sourceRect.top + sourceRect.height / 2),
        endX: Math.round(targetRect.left + targetRect.width / 2),
        endY: Math.round(targetRect.bottom - 4),
      };
    },
    sourceModelId,
    targetModelId,
  );
  if (!positions) throw new Error("Model drag element does not exist");

  await browser.performActions([
    {
      id: "model-reorder-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", duration: 0, x: positions.startX, y: positions.startY },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 80 },
        {
          type: "pointerMove",
          duration: 120,
          x: positions.startX,
          y: positions.startY + 10,
        },
        {
          type: "pointerMove",
          duration: 260,
          x: positions.endX,
          y: positions.endY,
        },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
}

async function readModelListBorderSnapshot() {
  return browser.execute(() => {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>("[data-model-provider-model-id]"),
    );
    const container = rows[0]?.parentElement;
    return {
      containerHasDivide: container?.className.includes("divide-y") ?? false,
      firstHasBottomBorder: rows[0]?.classList.contains("border-b") ?? false,
      lastHasBottomBorder: rows.at(-1)?.classList.contains("border-b") ?? false,
      modelContentPaddingInline: rows[0]?.firstElementChild
        ? getComputedStyle(rows[0].firstElementChild).paddingInlineStart
        : null,
    };
  });
}

async function clickVisibleTestId(
  currentTestId: string,
  options: {
    timeout?: number;
    timeoutMsg?: string;
  } = {},
) {
  const timeout = options.timeout ?? 10000;
  await browser.waitUntil(
    async () => {
      return browser.execute((targetTestId) => {
        const target = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (candidate) => {
            const rect = candidate.getBoundingClientRect();
            return candidate.dataset.testid === targetTestId && rect.width > 0 && rect.height > 0;
          },
        );
        if (!target) return false;
        target.focus();
        for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
          target.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              view: window,
            }),
          );
        }
        return true;
      }, currentTestId);
    },
    { timeout, timeoutMsg: options.timeoutMsg },
  );
}

async function waitForEmptyModelState() {
  await browser.waitUntil(async () => (await readEmptyModelStateSnapshot()) !== null, {
    timeout: 30000,
    timeoutMsg: "Model provider empty-model notice did not appear",
  });
  const snapshot = await readEmptyModelStateSnapshot();
  if (!snapshot) {
    throw new Error("The Coding Plan empty-model notice disappeared after a successful wait");
  }
  return snapshot;
}

async function readEmptyModelStateSnapshot() {
  return browser.execute(() => {
    // Reason for repair: The innerText of the ancestor container also contains empty status copy, and the dotted line prompt itself must be locked.
    // Otherwise geometry/style assertions will misread the entire settings page container.
    const candidate = Array.from(document.querySelectorAll<HTMLElement>("div")).find(
      (element) =>
        element.classList.contains("border-dashed") &&
        /当前没有配置模型|No models are configured/.test(element.innerText.trim()),
    );
    if (!candidate) {
      return null;
    }
    return {
      hasDashedBorder: candidate.classList.contains("border-dashed"),
      hasInfoIcon: candidate.querySelector("svg.lucide-info") !== null,
      isLeftAligned:
        candidate.classList.contains("justify-start") && candidate.classList.contains("text-left"),
      isStandardHeight: candidate.classList.contains("h-12"),
      text: candidate.innerText.trim(),
    } satisfies EmptyModelStateSnapshot;
  });
}

interface EmptyModelStateSnapshot {
  hasDashedBorder: boolean;
  hasInfoIcon: boolean;
  isLeftAligned: boolean;
  isStandardHeight: boolean;
  text: string;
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

async function assertModelProviderPageScroll() {
  try {
    for (const width of [1280, 600]) {
      await setRendererViewport(width, 800);
      for (const side of ["navigation", "detail"]) {
        const geometry = await browser.execute((side) => {
          const panel = document.querySelector<HTMLElement>(
            '[data-model-provider-split-panel="true"]',
          )!;
          const nav = panel.querySelector<HTMLElement>(
            '[data-model-provider-navigation-scroll="true"]',
          )!;
          const detail = panel.querySelector<HTMLElement>(
            '[data-model-provider-detail-scroll="true"]',
          )!;
          const main = panel.closest("main")!;
          const probe = document.createElement("div");
          probe.dataset.modelLayoutProbe = "true";
          probe.style.height = "1200px";
          probe.setAttribute("aria-hidden", "true");
          (side === "navigation" ? nav : detail).append(probe);
          main.scrollTop = panel.offsetTop;
          nav.scrollTop = 100;
          detail.scrollTop = 100;
          const rect = panel.getBoundingClientRect();
          const target = (side === "navigation" ? nav : detail).getBoundingClientRect();
          return {
            height: rect.height,
            navHeight: nav.getBoundingClientRect().height,
            detailHeight: detail.getBoundingClientRect().height,
            navScroll: nav.scrollTop,
            detailScroll: detail.scrollTop,
            minHeight: getComputedStyle(panel).minHeight,
            mainScroll: main.scrollTop,
            x: Math.round(target.left + Math.min(target.width / 2, 30)),
            y: Math.round(Math.max(rect.top, main.getBoundingClientRect().top) + 100),
          };
        }, side);
        expect(geometry.minHeight).toBe("576px");
        expect(geometry.height).toBeGreaterThan(1200);
        expect(Math.abs(geometry.navHeight - geometry.detailHeight)).toBeLessThan(1);
        expect(geometry.navScroll).toBe(0);
        expect(geometry.detailScroll).toBe(0);
        await browser.performActions([
          {
            type: "wheel",
            id: "model-page-wheel",
            actions: [
              {
                type: "scroll",
                duration: 200,
                x: geometry.x,
                y: geometry.y,
                deltaX: 0,
                deltaY: 160,
              },
            ],
          },
        ]);
        try {
          await browser.waitUntil(
            async () =>
              browser.execute((before) => {
                const panel = document.querySelector('[data-model-provider-split-panel="true"]')!;
                return panel.closest("main")!.scrollTop > before + 20;
              }, geometry.mainScroll),
            { timeout: 3000, timeoutMsg: "Outer settings page did not scroll" },
          );
        } catch (error) {
          const actual = await browser.execute(({ x, y }) => {
            const panel = document.querySelector('[data-model-provider-split-panel="true"]')!;
            const main = panel.closest("main")!;
            const hit = document.elementFromPoint(x, y);
            return {
              scrollTop: main.scrollTop,
              scrollHeight: main.scrollHeight,
              clientHeight: main.clientHeight,
              probePresent: Boolean(panel.querySelector("[data-model-layout-probe]")),
              hit: hit?.tagName,
              hitClass: hit?.className,
              hitInsideMain: Boolean(hit && main.contains(hit)),
            };
          }, geometry);
          throw new Error(
            `Outer settings page did not scroll: ${JSON.stringify({ width, side, geometry, actual })}`,
            { cause: error },
          );
        }
        await browser.execute(() => {
          document.querySelector("[data-model-layout-probe]")?.remove();
          document
            .querySelector('[data-model-provider-split-panel="true"]')!
            .closest("main")!.scrollTop = 0;
        });
      }
    }
  } finally {
    await browser.releaseActions();
    await browser.execute(() =>
      document.querySelectorAll("[data-model-layout-probe]").forEach((e) => e.remove()),
    );
    await clearRendererViewport();
  }
}

async function assertLongProviderFeedbackVisible() {
  try {
    for (const [width, height] of [
      [1280, 600],
      [600, 500],
    ]) {
      await setRendererViewport(width!, height!);
      for (const side of ["navigation", "detail"]) {
        const results = await browser.execute((side) => {
          const panel = document.querySelector<HTMLElement>(
            '[data-model-provider-split-panel="true"]',
          )!;
          const main = panel.closest("main")!;
          const detail = panel.querySelector<HTMLElement>(
            '[data-model-provider-detail-scroll="true"]',
          )!;
          const target = panel.querySelector<HTMLElement>(
            `[data-model-provider-${side}-scroll="true"]`,
          )!;
          const probe = document.createElement("div");
          probe.dataset.feedbackLayoutProbe = "true";
          probe.style.height = "1200px";
          target.prepend(probe);
          const feedback = panel.querySelector<HTMLElement>(
            '[data-provider-detail-feedback-state="success"]',
          )!;
          const fullHeight = main.scrollHeight;
          const results = [0, (main.scrollHeight - main.clientHeight) / 2, main.scrollHeight].map(
            (offset) => {
              main.scrollTop = offset;
              const rect = feedback.getBoundingClientRect();
              const viewport = main.getBoundingClientRect();
              const column = detail.getBoundingClientRect();
              return {
                visible:
                  rect.height > 0 && rect.top >= viewport.top && rect.bottom <= viewport.bottom,
                insideColumn: rect.left >= column.left && rect.right <= column.right,
                stableHeight: main.scrollHeight === fullHeight,
              };
            },
          );
          probe.remove();
          main.scrollTop = 0;
          return results;
        }, side);
        for (const result of results)
          expect(result).toEqual({ visible: true, insideColumn: true, stableHeight: true });
      }
    }
  } finally {
    await browser.execute(() =>
      document.querySelectorAll("[data-feedback-layout-probe]").forEach((probe) => probe.remove()),
    );
    await clearRendererViewport();
  }
}
