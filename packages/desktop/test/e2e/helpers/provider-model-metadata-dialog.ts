import { Key } from "webdriverio";

/** Dedicated parameters return to explicitly configure Personal gears and Maps, and continue to include old models without relying on the built-in model directory. */
export async function configureProviderModelReasoning(
  levels: readonly [string, string],
  map: string,
) {
  const dialog = $('[role="dialog"]');
  const chips = '[data-model-reasoning-chip="true"]';
  if (!(await dialog.$(chips).isDisplayed())) {
    await dialog.$("[data-model-advanced-trigger]").click();
  }
  await browser.waitUntil(
    async () =>
      !(await dialog.$('[role="status"]').isExisting()) && (await dialog.$$(chips).length) === 2,
    {
      timeout: 15000,
      timeoutMsg: "Model capability resolution did not finish and provide the two generic levels",
    },
  );
  for (const [index, level] of levels.entries()) {
    await dialog.$$(chips)[index]!.$("button").click();
    const input = dialog.$('[data-model-reasoning-level-input="true"]');
    await input.waitForDisplayed();
    // WebDriver clear triggers an out-of-focus commit and unloads the inline edit box; retains the same editing process with true select-all input.
    await browser.keys([process.platform === "darwin" ? Key.Command : Key.Control, "a"]);
    await input.addValue(level);
    await browser.keys("Enter");
    await browser.waitUntil(
      async () => (await dialog.$$(chips)[index]!.$("button").getText()) === level,
      { timeout: 5000, timeoutMsg: `Personal reasoning level did not save ${level}` },
    );
  }
  const editor = dialog.$('[data-model-reasoning-level-map-editor="true"] textarea');
  if (!(await editor.isDisplayed())) await dialog.$("[data-model-advanced-trigger]").click();
  await editor.setValue(map);
  expect(await editor.getValue()).toBe(map);
}

export async function saveProviderModelMetadataDialog(label: string) {
  // Reason for repair: After the model ID is changed, the maximum output token of the catalog will be debounced during query.
  // Save button is disabled by product contract. The old case only determines whether the button exists and then clicks, disabled click actually
  // Invalid, and then falsely reports the provider pre-failure as a business failure such as a specific model or Fork.
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        const saveButton = Array.from(
          dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        ).find((button) => {
          const text = button.innerText.replace(/\s+/g, " ").trim();
          // zh-CN locale copy: the button text matcher accepts the localized zh-CN label.
          return text === "保存" || text.startsWith("Save");
        });
        if (!saveButton || saveButton.disabled || dialog?.querySelector('[role="status"]')) {
          return false;
        }
        saveButton.click();
        return true;
      }),
    {
      timeout: 15000,
      timeoutMsg: `Save button in the new ${label} model metadata dialog did not finish the catalog query and become clickable`,
    },
  );
  await browser.waitUntil(
    () => browser.execute(() => !document.querySelector<HTMLElement>('[role="dialog"]')),
    {
      timeout: 10000,
      timeoutMsg: `New ${label} model metadata dialog did not close after saving`,
    },
  );
}
