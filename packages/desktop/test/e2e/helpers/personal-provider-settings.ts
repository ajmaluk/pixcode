import {
  TID_MODEL_PROVIDER_API_FORMAT_ITEM,
  TID_MODEL_PROVIDER_API_FORMAT_TRIGGER,
  TID_MODEL_PROVIDER_API_KEY_INPUT,
  TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON,
  TID_MODEL_PROVIDER_BASE_URL_INPUT,
  TID_MODEL_PROVIDER_NAME_EDIT_BUTTON,
  TID_MODEL_PROVIDER_NAME_INPUT,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_MODEL_PROVIDER_TEMPLATE_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import type { ProviderApiType } from "@pixcode/provider";
import {
  clickTestIdByDom,
  clickTestIdByWebDriver,
  readModelProviders,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "./desktop-app.js";

export async function createAndConfigurePersonalProvider({
  apiFormat,
  apiKey,
  baseURL,
  providerName,
  templateId,
}: {
  apiFormat?: ProviderApiType;
  apiKey: string;
  baseURL: string;
  providerName: string;
  templateId?: string;
}) {
  const providerIdsBeforeCreate = templateId
    ? new Set((await readModelProviders()).map((provider) => provider.id))
    : null;
  // The Template selection only determines the creation of the baseline; the Personal Provider is created atomically after clicking on a specific card.
  // Subsequent fields are automatically saved via blur/select, and there is no longer a second "Add Supplier" submission action.
  const addProviderClickOptions = {
    timeout: 30_000,
    timeoutMsg: templateId
      ? "Settings page did not show the add-provider-from-template entry"
      : "Settings page did not show the add-custom-model-provider entry",
  };
  await clickTestIdByDom(TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON, addProviderClickOptions);
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_TEMPLATE_ITEM, templateId ?? "custom"), {
    timeout: 15_000,
    timeoutMsg: templateId
      ? `Provider template picker did not show ${templateId}`
      : "Provider template picker did not show the custom-provider entry",
  });
  if (templateId) {
    let createdProviderId: string | undefined;
    await browser.waitUntil(
      async () => {
        createdProviderId = (await readModelProviders()).find(
          (provider) => !providerIdsBeforeCreate?.has(provider.id),
        )?.id;
        return Boolean(createdProviderId);
      },
      {
        timeout: 15_000,
        timeoutMsg: `Selecting ${templateId} did not create a new Personal Provider instance`,
      },
    );
    if (!createdProviderId) {
      throw new Error(`Selecting ${templateId} did not yield a new provider ID`);
    }
    // Template creation is asynchronous disk writing. The old details card can still be edited before the switch is completed. If you rename it immediately, it will
    // Make the mistake of modifying the previous instance; wait for the new identity to appear before selecting the new instance accurately.
    await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${createdProviderId}`), {
      timeout: 15_000,
      timeoutMsg: `The new template provider did not appear in the navigation: ${createdProviderId}`,
    });
  }
  await waitForTestIdByDom("model-provider-actions-button", {
    timeout: 15_000,
    timeoutMsg: "Did not enter the new provider details after atomic creation",
  });

  await $('[data-testid="model-provider-actions-button"]').click();
  await clickTestIdByDom(TID_MODEL_PROVIDER_NAME_EDIT_BUTTON);
  await setInputValueByTestIdDom(TID_MODEL_PROVIDER_NAME_INPUT, providerName, {
    timeoutMsg: "New provider name input did not appear",
  });
  await browser.execute((testId) => {
    const input = document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`);
    input?.focus();
    input?.blur();
  }, TID_MODEL_PROVIDER_NAME_INPUT);
  await browser.waitUntil(
    () =>
      browser.execute(
        (expectedName, customNavItemPrefix) => {
          // Provider ID is a stable identity, and renaming only updates the label; the display name cannot be spelled as a navigation key.
          return Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid^="${customNavItemPrefix}"]`),
          ).some((item) => item.textContent?.trim() === expectedName);
        },
        providerName,
        testId(TID_MODEL_PROVIDER_NAV_ITEM, "custom:"),
      ),
    {
      timeout: 15_000,
      timeoutMsg: `New provider did not finish the atomic rename: ${providerName}`,
    },
  );

  await setInputValueByTestIdDom(TID_MODEL_PROVIDER_BASE_URL_INPUT, baseURL, {
    timeoutMsg: "New provider Base URL input did not appear",
  });
  await setInputValueByTestIdDom(TID_MODEL_PROVIDER_API_KEY_INPUT, apiKey, {
    timeoutMsg: "New provider API key input did not appear",
  });

  // The API Key's blur is used to submit the connection draft; the old helper triggers blur by opening the format menu.
  // Re-rendering the saved details will close the menu that was just opened. Submit and confirm the save before proceeding to the next step.
  await browser.execute((testId) => {
    document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)?.blur();
  }, TID_MODEL_PROVIDER_API_KEY_INPUT);
  await browser.waitUntil(
    async () =>
      (await readModelProviders()).some(
        (provider) =>
          provider.name === providerName &&
          provider.apiKey === apiKey &&
          provider.endpoints.baseURL === baseURL,
      ),
    { timeout: 15_000, timeoutMsg: "New provider connection fields did not finish saving" },
  );
  if (apiFormat) {
    await clickTestIdByWebDriver(TID_MODEL_PROVIDER_API_FORMAT_TRIGGER, {
      timeout: 15_000,
      timeoutMsg: "New provider API format dropdown did not appear",
    });
    const itemId = testId(TID_MODEL_PROVIDER_API_FORMAT_ITEM, apiFormat);
    await waitForTestIdByDom(itemId, { timeout: 15_000 });
    // Personal overlay inherits Template when type is not written, and the default protocol of the old snapshot is not a valid configuration.
    // Read the selected status from the actual menu to avoid misjudging the inherited template protocol as the target protocol.
    if ((await $(`[data-testid="${itemId}"]`).getAttribute("data-state")) === "checked") {
      await browser.keys("Escape");
    } else {
      await clickTestIdByWebDriver(itemId, {
        timeout: 15_000,
        timeoutMsg: `New provider API format option did not appear: ${apiFormat}`,
      });
    }
  }
}
