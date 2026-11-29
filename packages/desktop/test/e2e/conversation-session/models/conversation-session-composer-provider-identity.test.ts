import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import {
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_TASK_SETTINGS_BUTTON,
  TID_CHAT_MODEL_SELECT_TRIGGER,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  setCurrentElectronRendererContentSize,
  restoreElectronRendererContentSize,
} from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  loginWithApiKey,
  switchV4Model,
  getV4ModelConfig,
} from "#e2e/helpers/v4-conversation";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { seedReplayProvider } from "#e2e/helpers/model-provider-restart";

import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";

const CASE_NAME = "conversation-session-composer-provider-identity";
const evidence = join(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? join(process.cwd(), ".e2e-artifacts"),
  CASE_NAME,
);
async function settledSnapshot() {
  return browser.execute((testId) => {
    const trigger = document.querySelector(`[data-testid="${testId}"]`)!;
    return {
      prefix: trigger.querySelector(".composer-provider-prefix")?.textContent ?? null,
      title: trigger.querySelector("[title]")?.getAttribute("title") ?? null,
    };
  }, TID_CHAT_MODEL_SELECT_TRIGGER);
}

describe("Composer provider identity return", () => {
  before(async () => {
    await browser.waitUntil(
      async () =>
        browser.execute(
          (login, settings) =>
            Boolean(
              document.querySelector(
                `[data-testid="${login}"], [data-testid="${settings}"], [data-testid="onboarding-page"]`,
              ),
            ),
          TID_LOGIN_USE_API_KEY_BUTTON,
          TID_TASK_SETTINGS_BUTTON,
        ),
      { timeout: 30000 },
    );
    if (await $(`[data-testid="${TID_LOGIN_USE_API_KEY_BUTTON}"]`).isExisting())
      await loginWithApiKey();
    await skipOccupationOnboardingIfPresent();
  });
  after(async () => {
    await clearAppData();
  });

  it("CMP02: When account-provider-api does not have providerName, the menu displays the provider ID and the button displays the model name.", async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          id: "account-provider-api",
          name: "account-provider-api",
          models: ["GLM-5.3"],
        });
        const repo = new NodePersonalProviderConfigRepository({
          filePath: getE2EAppDataPaths().configFile,
          pollingIntervalMs: false,
        });
        try {
          await repo.update((current) => {
            const rule = current.providers.getRule("account-provider-api")!;
            return {
              ...current,
              providers: current.providers.setRule({ ...rule, providerName: null }),
            };
          });
        } finally {
          repo.dispose();
        }
      },
    });
    await switchV4Model("account-provider-api", "GLM-5.3", "");
    assert.equal((await getV4ModelConfig()).provider, "account-provider-api");
    const original = await setCurrentElectronRendererContentSize(1600, 760);
    try {
      const trigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
      await trigger.click();
      // The composer model control has been changed to a Popover (62bbe201f4), the panel no longer has role=menu; the provider row shows the current Provider identity.
      // Reason for repair: Popover content is mounted in frames after clicking, and getText returns an empty string within 10ms after clicking in the verify log;
      // You must wait for the provider copy to appear in the panel before asserting it, instead of judging it after reading it once.
      const panel = $('[data-testid="composer-model-panel"]');
      let menu = "";
      await browser.waitUntil(
        async () => {
          menu = await panel.getText().catch(() => "");
          return menu.includes("account-provider-api");
        },
        { timeout: 5000, timeoutMsg: "menu must show the ID of the unnamed provider" },
      );
      assert.ok(
        menu.includes("account-provider-api"),
        "menu must show the ID of the unnamed provider",
      );
      await browser.keys("Escape");
      // The rolling animation briefly retains the old label; waits for the actual display to converge and avoids reading the exit node.
      await browser.waitUntil(
        async () => {
          const current = await settledSnapshot();
          return current.prefix === null && current.title === "GLM-5.3";
        },
        {
          timeout: 5000,
          timeoutMsg: "model button did not settle to the selected provider identity",
        },
      );
      const state = await settledSnapshot();
      await mkdir(evidence, { recursive: true });
      await writeFile(join(evidence, "nameless-provider.json"), JSON.stringify(state, null, 2));
      await browser.saveScreenshot(join(evidence, "nameless-provider.png"));
      // The merge entry only displays the model name according to the current specifications; the provider identity is verified by both the menu and the actual configuration.
      assert.equal(state.prefix, null);
      assert.equal(state.title, "GLM-5.3");
    } finally {
      await restoreElectronRendererContentSize(original);
    }
  });
});
