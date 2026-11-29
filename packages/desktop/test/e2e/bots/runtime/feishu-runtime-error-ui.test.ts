import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  getE2EAppDataPaths,
  seedSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  createFeishuConfig,
  readBotSyntheticFixture,
} from "#e2e/bots/helpers/bots-service-harness";

const BOT_NAME = "Feishu Runtime Error E2E";
// zh-CN locale copy: all dialog text matchers below assert against the seeded zh-CN locale.
const BOTS_DIALOG_TEXT = "机器人";

describe("Feishu runtime error Desktop UI", () => {
  before(async () => {
    const fixture = await readBotSyntheticFixture("feishu-runtime-error-ui.json");
    expect(fixture).toMatchObject({
      caseId: "BOT-E2E-CF-01",
      classification: "synthetic",
      timing: "controlled-process",
    });
    expect(fixture.syntheticReason.length).toBeGreaterThan(20);

    const { appDataDir } = getE2EAppDataPaths();
    const config = createFeishuConfig("feishu", "feishu-runtime-error-e2e");
    config.bots[0] = {
      ...config.bots[0]!,
      name: BOT_NAME,
      enabled: false,
      credentialRef: "bot:feishu-runtime-error-e2e:credential",
      providerUserId: "ou_bound_runtime_error_e2e",
    };
    await mkdir(appDataDir, { recursive: true });
    await writeFile(join(appDataDir, "bot-config.v3.json"), `${JSON.stringify(config, null, 2)}\n`);
    await seedSettings({ locale: "zh-CN", localePreference: "zh-CN" });
  });

  it("BOT-E2E-CF-01 keeps the binding visible when the Feishu connection fails", async () => {
    // The first frame of E2E runner will follow the system language; after refreshing, the Chinese settings written by this use case will be read.
    // Also let the renderer load the case-local Bot configuration from the real BotsService.
    await browser.refresh();
    await waitForDefaultWorkspaceReady(60_000);
    await openBotsDialog();
    await browser.waitUntil(() => botsDialogIncludes(BOT_NAME), {
      timeout: 20_000,
      timeoutMsg: "Bots dialog did not load the isolated Feishu E2E config",
    });

    const enabled = await browser.execute(
      (dialogText, botName) => {
        const dialog = Array.from(document.querySelectorAll<HTMLElement>("[role=dialog]")).find(
          (candidate) =>
            candidate.textContent?.includes(dialogText) && candidate.textContent.includes(botName),
        );
        const toggle = dialog?.querySelector<HTMLElement>("[role=switch]");
        if (!toggle) return false;
        toggle.click();
        return true;
      },
      BOTS_DIALOG_TEXT,
      BOT_NAME,
    );
    expect(enabled).toBe(true);

    await waitForBoundConnectionError();

    // v3 is the only file currently written to; real UI retains bindings after saving and cannot be written back to older versions of strict Config.
    const persisted = JSON.parse(
      await readFile(join(getE2EAppDataPaths().appDataDir, "bot-config.v3.json"), "utf8"),
    );
    expect(persisted.version).toBe(3);
    expect(persisted.bots[0]).toMatchObject({
      enabled: true,
      providerUserId: "ou_bound_runtime_error_e2e",
    });

    const dialogText = await readBotsDialogText();
    expect(dialogText).toContain("飞书连接失败");
    expect(dialogText).toContain("连接中断");
    expect(dialogText).toContain("长连接数可能已达上限或飞书服务繁忙");
    expect(dialogText).toContain("若持续失败，可绑定新的机器人");
    expect(dialogText).toContain("解绑");
    expect(dialogText).not.toContain("已连通");

    const statusControlGap = await browser.execute(() => {
      const status = Array.from(document.querySelectorAll("span")).find(
        (element) => element.textContent?.trim() === "连接中断",
      );
      const unbind = Array.from(document.querySelectorAll("button")).find((element) =>
        element.textContent?.includes("解绑"),
      );
      if (!status || !unbind) return null;
      return unbind.getBoundingClientRect().left - status.getBoundingClientRect().right;
    });
    expect(statusControlGap).not.toBeNull();
    expect(statusControlGap ?? -1).toBeGreaterThanOrEqual(0);

    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
    if (artifactDir) {
      await browser.saveScreenshot(join(artifactDir, "BOT-E2E-CF-01-feishu-runtime-error.png"));
    }
  });
});

async function openBotsDialog() {
  const remoteControl = await $('button[aria-label="移动端远程控制"]');
  await remoteControl.waitForClickable({ timeout: 20_000 });
  await remoteControl.click();
  const openBots = await $('[data-testid="web-remote-control-open-bots"]');
  await openBots.waitForClickable({ timeout: 20_000 });
  await openBots.click();
}

async function waitForBoundConnectionError() {
  await browser.waitUntil(
    // The new running status polling should update the open pop-up window; closing and reopening will cover up the missed background refresh.
    () => botsDialogIncludes("连接中断"),
    {
      interval: 500,
      timeout: 20_000,
      timeoutMsg: "Feishu runtime error was not projected as a bound connection-interrupted state",
    },
  );
}

async function botsDialogIncludes(expected: string) {
  return (await readBotsDialogText()).includes(expected);
}

async function readBotsDialogText() {
  return browser.execute(
    (dialogText, botName) => {
      const dialog = Array.from(document.querySelectorAll<HTMLElement>("[role=dialog]")).find(
        (candidate) =>
          candidate.textContent?.includes(dialogText) && candidate.textContent.includes(botName),
      );
      return dialog?.textContent ?? "";
    },
    BOTS_DIALOG_TEXT,
    BOT_NAME,
  ) as Promise<string>;
}
