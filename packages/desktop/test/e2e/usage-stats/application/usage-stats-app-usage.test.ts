import {
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_USAGE_TAB,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { clearAppUsageE2EFixture } from "#e2e/helpers/usage-stats-app-usage-fixture";

describe("Usage Stats App Usage E2E", () => {
  after(async () => {
    await clearAppData();
  });

  it("US-AU-02/03/04/05: Aggregation, range, Token Activity and model charts", async function () {
    this.timeout(120_000);
    await openAppUsage();

    await assertBodyIncludes(["e2e-model-alpha", "e2e-model-beta"]);
    // zh-CN locale copy: body text and control-label matchers accept the localized zh-CN text.
    await assertBodyIncludesAny(["Token Activity", "Token 活动"]);
    await assertBodyIncludesAny(["Daily Token Trend", "每日 Token 趋势图"]);
    await assertBodyIncludesAny(["Model Usage", "模型用量"]);
    // tokenNumberFormat is locale compact: 9.5K for English, 9510 reserved for Chinese below 10,000.
    await assertBodyIncludesAny(["9.5K", "9,510", "9510"]);

    await clickButtonByText(["Last 7 days", "近 7 日"]);
    await assertPressedButton(["Last 7 days", "近 7 日"]);
    await assertBodyIncludes(["e2e-model-alpha", "e2e-model-beta"]);
    // 7d uses exact timestamp bounds, and fixtures on exactly day 7 will fall outside the window.
    await assertBodyIncludesAny(["2.4K", "2,406", "2406"]);

    await clickButtonByText(["Weekly", "每周"]);
    await assertPressedButton(["Weekly", "每周"]);
    await clickButtonByText(["Cumulative", "累计"]);
    await assertPressedButton(["Cumulative", "累计"]);

    await clickButtonByText(["Last 30 days", "近 30 日"]);
    await assertPressedButton(["Last 30 days", "近 30 日"]);
    await assertBodyIncludes(["e2e-model-gamma"]);
    await assertBodyIncludesAny(["4.5K", "4,510", "4510"]);
  });

  it("US-AU-01: usage facts will show empty status after clearing.", async function () {
    this.timeout(60_000);
    clearAppUsageE2EFixture(getE2EAppDataPaths().homeDir);
    await clickButtonByText(["Refresh", "刷新"]);
    await browser.waitUntil(
      async () => {
        const body = await $("body").getText();
        return /No usage data yet|还没有可展示的数据/.test(body);
      },
      {
        timeout: 20_000,
        timeoutMsg: "App Usage empty state was not shown after clearing usage facts",
      },
    );
    await assertBodyExcludes(["e2e-model-alpha", "e2e-model-gamma"]);
  });
});

async function openAppUsage(): Promise<void> {
  await waitForDefaultWorkspaceReady(60_000);
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 20_000,
    timeoutMsg: "App Usage E2E could not open the settings page",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "usage"), {
    timeout: 20_000,
    timeoutMsg: "Settings page Usage section did not appear",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_USAGE_TAB, "app"), {
    timeout: 20_000,
    timeoutMsg: "App Usage tab did not appear",
  });
  await browser.waitUntil(
    async () => /Token activity|Token 活动/i.test(await $("body").getText()),
    { timeout: 30_000, timeoutMsg: "App Usage data did not finish loading" },
  );
}

async function clickButtonByText(labels: string[]): Promise<void> {
  for (const button of await $$("button")) {
    if (labels.includes((await button.getText()).trim())) {
      await button.click();
      return;
    }
  }
  throw new Error(`Button not found: ${labels.join("/")}`);
}

async function assertPressedButton(labels: string[]): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute((candidateLabels) => {
        const target = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (button) => candidateLabels.includes(button.textContent?.trim() ?? ""),
        );
        return target?.getAttribute("data-state") === "active";
      }, labels),
    { timeout: 10_000, timeoutMsg: `${labels.join("/")} did not enter the active state` },
  );
}

async function assertBodyIncludes(values: string[]): Promise<void> {
  await browser.waitUntil(
    async () => {
      const body = await $("body").getText();
      const normalizedBody = body.toLocaleLowerCase();
      return values.every((value) => normalizedBody.includes(value.toLocaleLowerCase()));
    },
    { timeout: 20_000, timeoutMsg: `Page is missing text: ${values.join(", ")}` },
  );
}

async function assertBodyIncludesAny(values: string[]): Promise<void> {
  await browser.waitUntil(
    async () => {
      const body = await $("body").getText();
      const normalizedBody = body.toLocaleLowerCase();
      return values.some((value) => normalizedBody.includes(value.toLocaleLowerCase()));
    },
    { timeout: 20_000, timeoutMsg: `Page did not show any of the texts: ${values.join(", ")}` },
  );
}

async function assertBodyExcludes(values: string[]): Promise<void> {
  await browser.waitUntil(
    async () => {
      const body = await $("body").getText();
      return values.every((value) => !body.includes(value));
    },
    { timeout: 20_000, timeoutMsg: `Page still contains text: ${values.join(", ")}` },
  );
}
