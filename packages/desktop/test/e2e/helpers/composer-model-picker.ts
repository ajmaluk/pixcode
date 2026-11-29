import { TID_CHAT_MODEL_SELECT_TRIGGER, TID_V4_MODEL_CONFIG } from "@pixcode/shared/test-ids";

/** Merge portals and switches to be driven by real clicks, and sliders to be driven by keyboard, without overriding fake React state with DOM values. */
export async function selectCombinedComposerThoughtLevel(value: string): Promise<boolean> {
  const trigger = $(
    `[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"][data-composer-combined-model]`,
  );
  if (!(await trigger.isExisting())) return false;
  await trigger.waitForClickable({ timeout: 30000 });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  const slider = $('[data-testid="composer-thought-slider"]');
  const toggle = $('[data-testid="composer-thought-switch"]');
  if (await toggle.isExisting()) {
    const on = await toggle.getAttribute("data-on-value");
    const off = await toggle.getAttribute("data-off-value");
    if (value !== on && value !== off)
      throw new Error(`Thinking toggle does not support level ${value}`);
    const checked = String(value === on);
    if ((await toggle.getAttribute("aria-checked")) !== checked) await toggle.click();
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${TID_V4_MODEL_CONFIG}"]`).getAttribute("data-thought")) === value,
      {
        timeout: 15000,
      },
    );
    await browser.keys("Escape");
    return true;
  }
  if (!(await slider.isExisting())) {
    // Off-only models have no adjustable controls; they can only accept the current real projection and cannot fake a selection.
    const current = await $(`[data-testid="${TID_V4_MODEL_CONFIG}"]`).getAttribute("data-thought");
    if (current !== value)
      throw new Error(
        `Current model has no adjustable thinking level: ${value} (current=${current})`,
      );
    await browser.keys("Escape");
    return true;
  }
  await slider.waitForExist({ timeout: 15000 });
  const levels = JSON.parse((await slider.getAttribute("data-levels")) ?? "[]") as string[];
  const index = levels.indexOf(value);
  if (index < 0)
    throw new Error(`Merged menu does not support thinking level ${value}: ${levels.join(",")}`);
  if (Number(await slider.getValue()) !== index) {
    if ((await slider.getAttribute("aria-disabled")) === "true")
      throw new Error(`Thinking slider is not adjustable: ${value}`);
    await browser.execute(() =>
      document.querySelector<HTMLInputElement>('[data-testid="composer-thought-slider"]')?.focus(),
    );
    const waitForLevel = async (expected: number) => {
      // If there is an existing session and the file is submitted, the menu will be closed; assert the configuration projection and open it in the next step.
      await browser.waitUntil(
        async () =>
          (await $(`[data-testid="${TID_V4_MODEL_CONFIG}"]`).getAttribute("data-thought")) ===
          levels[expected],
        { timeout: 15000 },
      );
      await trigger.waitForClickable({ timeout: 30000 });
    };
    await browser.keys(index === levels.length - 1 ? "End" : "Home");
    await waitForLevel(index === levels.length - 1 ? index : 0);
    if (index !== levels.length - 1) {
      for (let step = 0; step < index; step++) {
        if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
        await browser.execute(() =>
          document
            .querySelector<HTMLInputElement>('[data-testid="composer-thought-slider"]')
            ?.focus(),
        );
        await browser.keys("ArrowRight");
        await waitForLevel(step + 1);
      }
    }
  }
  await browser.keys("Escape");
  return true;
}
