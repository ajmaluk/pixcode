import { encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_MODEL_PROVIDER_START_PLAN_COUNT_SHORTCUT,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SUBAGENT_ROW,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  waitForDefaultWorkspaceReady,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  readSettings,
  seedSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";

describe("Marketing Touch benefits and model connection after receiving", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it.skip("MTC-06/BSM-20: Rights refresh and connection switching after claiming do not cover each other.", async function () {
    this.timeout(120_000);
    // Prepare the received status through the isolation service fixture; the real Banner/security verification/reporting link is covered by the delivery use case.
    const base = process.env[MANUAL_CLAIM_MOCK_BASE_URL_ENV];
    if (!base) throw new Error("Missing isolated marketing fixture");
    // Multiple specs share the HTTP service; explicitly reconstruct the independent pop-up window of this example and cannot rely on the remnants of the previous example.
    await fetch(base + "/__e2e/marketing/reset", {
      method: "POST",
      body: JSON.stringify({ popup: true }),
    });
    await fetch(base + "/__e2e/marketing/release", { method: "POST" });
    await fetch(base + "/api/v1/pixcode-plan/billing/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: "weekend-plan-e2e" }),
    });
    // Recurring upgrade users: The old Start connection remains readable, and collection and browsing cannot be automatically converted to paid packages.
    await seedSettings({
      providerFamilyConnectionSelections: { "account-provider": { kind: "start-plan" } },
    });
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady();
    const popup = $('[data-testid="cloud-content-dialog"]');
    await popup.waitForDisplayed({ timeout: 40_000 });
    await $('[data-testid="cloud-dialog-action"]').click();
    await popup.waitForExist({ reverse: true });
    await openModelProviderSettings();
    await selectAccountProviderStartPlan();
    expect((await readSettings()).providerFamilyConnectionSelections?.["account-provider"]).toEqual(
      {
        kind: "start-plan",
      },
    );
    await waitForPlanRefreshAction("PixCode Weekend Build", true);
    await waitForPlanRefreshAction("PixCode V3 Start Plan", false);
    const balanceRequestCountBeforeRefresh = countMockRequestsEndingWith(
      await readMockRequests(),
      "/api/v1/pixcode-plan/billing/balance",
    );
    await markManualClaimBucketReady();
    await clickPlanRefreshAction("PixCode Weekend Build");
    await waitForPlanRefreshAction("PixCode Weekend Build", false, "GLM-5.3-Flash");
    await browser.waitUntil(
      async () =>
        countMockRequestsEndingWith(
          await readMockRequests(),
          "/api/v1/pixcode-plan/billing/balance",
        ) > balanceRequestCountBeforeRefresh,
      {
        timeout: 30_000,
        timeoutMsg: "Clicking Refresh access did not re-request billing/balance",
      },
    );
    await openSubagentSettings();
    await waitForAccountProviderConnectionBadge("Start");
    await selectSubagentModel(START_PLAN_MODEL);
    await openModelProviderSettings();
    await selectAccountProviderIndividualPlan();
    await waitForAccountProviderPlanSelected(INDIVIDUAL_PLAN_KEY, "Individual");
    const paidConnection = (await readSettings()).providerFamilyConnectionSelections?.[
      "account-provider"
    ];
    await openSubagentSettings();
    await waitForAccountProviderConnectionBadge("Individual", INDIVIDUAL_PLAN_MODEL);
    // Availability is determined by the updated Environment Selection View, not the old family grouping.
    await waitForSubagentModelTriggerLabel("GLM-5.3-Flash");
    expect(
      await $(`[data-testid="${GENERAL_PURPOSE_ROW_TEST_ID}"]`)
        .$(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`)
        .getAttribute("data-model-current-value"),
    ).toBe(START_PLAN_MODEL);
    await openModelProviderSettings();
    await waitForTestIdMissing(TID_MODEL_PROVIDER_START_PLAN_COUNT_SHORTCUT);
    await selectAccountProviderStartPlan();
    expect((await readSettings()).providerFamilyConnectionSelections?.["account-provider"]).toEqual(
      paidConnection,
    );
  });
});

const MANUAL_CLAIM_MOCK_BASE_URL_ENV = "PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL";
const ACCOUNT_PROVIDER_FAMILY_GROUP_TEST_ID = testId(
  TID_CHAT_MODEL_SELECT_GROUP,
  "registry-provider:e2e-account-start-plan",
);
const GENERAL_PURPOSE_ROW_TEST_ID = testId(TID_SUBAGENT_ROW, "general-purpose");
const START_PLAN_KEY = "coding-plan:e2e-account-start-plan";
const INDIVIDUAL_PLAN_KEY = "coding-plan:e2e-account-individual-coding-plan";
const START_PLAN_MODEL = encodeCustomModelValue("e2e-account-start-plan", "GLM-5.3-Flash");
const INDIVIDUAL_PLAN_MODEL = encodeCustomModelValue(
  "e2e-account-individual-coding-plan",
  "GLM-5.3-Flash",
);

async function openSubagentSettings() {
  await ensureSettingsOpen();
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "subagents"), {
    timeout: 30_000,
    timeoutMsg: "Settings page did not show the Subagents section entry",
  });
}

async function ensureSettingsOpen() {
  const settingsOpen = (await browser.execute((settingsPageTestId) => {
    return Boolean(document.querySelector(`[data-testid="${settingsPageTestId}"]`));
  }, TID_SETTINGS_PAGE)) as boolean;
  if (!settingsOpen) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
      timeout: 30_000,
      timeoutMsg: "Task settings entry was not found",
    });
  }
}

async function openModelProviderSettings() {
  await ensureSettingsOpen();
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 30_000,
    timeoutMsg: "Settings page did not show the model providers section entry",
  });
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, "preset:e2e-account-start-plan"), {
    timeout: 30_000,
    timeoutMsg: "Model provider settings have no account provider navigation item",
  });
}

async function selectAccountProviderIndividualPlan() {
  if (
    (await readSettings()).providerFamilyConnectionSelections?.["account-provider"]?.kind ===
    "individual-coding-plan"
  )
    return;
  await selectAccountProviderPlan(
    INDIVIDUAL_PLAN_KEY,
    "No Individual connection option after claiming the Start Plan",
  );
}

async function selectAccountProviderStartPlan() {
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, START_PLAN_KEY));
}

async function selectAccountProviderPlan(connectionKey: string, timeoutMsg: string) {
  await clickTestIdByWebDriver(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER, {
    timeout: 30_000,
    timeoutMsg: "Connection method dropdown was not found",
  });
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM, connectionKey), {
    timeout: 30_000,
    timeoutMsg,
  });
}

async function waitForAccountProviderPlanSelected(connectionKey: string, label: string) {
  await browser.waitUntil(
    async () => {
      const settings = await readSettings();
      return (
        settings.providerFamilyConnectionSelections?.["account-provider"]?.kind ===
        (connectionKey === START_PLAN_KEY ? "start-plan" : "individual-coding-plan")
      );
    },
    {
      timeout: 30_000,
      timeoutMsg: `${label} connection method was not written to settings: ${connectionKey}`,
    },
  );
}

async function waitForAccountProviderConnectionBadge(
  expectedBadge: "Start" | "Individual",
  expectedModel?: string,
) {
  const groupTestId = testId(
    TID_CHAT_MODEL_SELECT_GROUP,
    `registry-provider:${expectedBadge === "Start" ? "e2e-account-start-plan" : "e2e-account-individual-coding-plan"}`,
  );
  const trigger = $(`[data-testid="${GENERAL_PURPOSE_ROW_TEST_ID}"]`).$(
    `[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`,
  );
  await trigger.waitForClickable({ timeout: 30_000 });
  await trigger.click();

  let latestText = "";
  let latestModelItemTestIds: string[] = [];
  try {
    await browser.waitUntil(
      async () => {
        const menuState = (await browser.execute(
          (groupTestId, itemTestIdPrefix) => ({
            groupText:
              document
                .querySelector(`[data-testid="${groupTestId}"]`)
                ?.textContent?.replace(/\s+/g, " ")
                .trim() ?? "",
            modelItemTestIds: Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid^="${itemTestIdPrefix}-"]`),
            ).flatMap((item) => (item.dataset.testid ? [item.dataset.testid] : [])),
          }),
          groupTestId,
          TID_CHAT_MODEL_SELECT_ITEM,
        )) as { groupText: string; modelItemTestIds: string[] };
        latestText = menuState.groupText;
        latestModelItemTestIds = menuState.modelItemTestIds;
        if (!latestText.includes(expectedBadge)) return false;
        if (!expectedModel) return true;
        return (await browser.execute(
          (itemTestId) => Boolean(document.querySelector(`[data-testid="${itemTestId}"]`)),
          testId(TID_CHAT_MODEL_SELECT_ITEM, expectedModel),
        )) as boolean;
      },
      {
        timeout: 30_000,
        timeoutMsg: `Subagents model group did not show the ${expectedBadge} current connection and its candidates: group=${latestText}, items=${latestModelItemTestIds.join(",")}`,
      },
    );
  } finally {
    await browser.keys("Escape");
    await browser.waitUntil(
      async () =>
        (await browser.execute(
          (groupTestId) => !document.querySelector(`[data-testid="${groupTestId}"]`),
          groupTestId,
        )) as boolean,
      {
        timeout: 5_000,
        timeoutMsg: "The Subagents model menu did not finish closing",
      },
    );
  }
}

async function selectSubagentModel(model: string): Promise<void> {
  const row = $(`[data-testid="${GENERAL_PURPOSE_ROW_TEST_ID}"]`);
  const trigger = row.$(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
  await trigger.waitForClickable({ timeout: 30_000 });
  await trigger.click();

  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (groupTestId, itemTestId) =>
          Boolean(
            document.querySelector(`[data-testid="${groupTestId}"]`) ||
            document.querySelector(`[data-testid="${itemTestId}"]`),
          ),
        ACCOUNT_PROVIDER_FAMILY_GROUP_TEST_ID,
        testId(TID_CHAT_MODEL_SELECT_ITEM, model),
      )) as boolean,
    {
      timeout: 30_000,
      timeoutMsg: `Start Plan model menu did not show ${model}`,
    },
  );

  const itemTestId = testId(TID_CHAT_MODEL_SELECT_ITEM, model);
  const itemVisible = await browser.execute(
    (currentItemTestId) => Boolean(document.querySelector(`[data-testid="${currentItemTestId}"]`)),
    itemTestId,
  );
  if (!itemVisible) {
    // The old implementation only dispatched synthetic MouseEvents, and Radix submenus occasionally did not enter the true pointer hover state.
    // Move the real pointer through WebDriver first, and then click the bottom button to avoid random failures in subsequent model candidate checks.
    const familyGroup = $(`[data-testid="${ACCOUNT_PROVIDER_FAMILY_GROUP_TEST_ID}"]`);
    await familyGroup.waitForDisplayed({ timeout: 10_000 });
    await familyGroup.moveTo();
    const openedByHover = await browser
      .waitUntil(
        async () =>
          (await browser.execute(
            (currentItemTestId) =>
              Boolean(document.querySelector(`[data-testid="${currentItemTestId}"]`)),
            itemTestId,
          )) as boolean,
        { timeout: 2_000 },
      )
      .then(
        () => true,
        () => false,
      );
    if (!openedByHover) {
      await familyGroup.click();
    }
  }

  await browser
    .waitUntil(
      async () =>
        (await browser.execute(
          (currentItemTestId) =>
            Boolean(document.querySelector(`[data-testid="${currentItemTestId}"]`)),
          itemTestId,
        )) as boolean,
      {
        timeout: 30_000,
        timeoutMsg: `Start Plan model menu did not expand to ${model}`,
      },
    )
    .catch(async (error: unknown) => {
      const diagnostic = await browser.execute(() => ({
        activeElement: document.activeElement?.outerHTML,
        menus: Array.from(document.querySelectorAll('[role="menu"]')).map(
          (menu) => menu.textContent,
        ),
        inputEvents: (window as typeof window & { __e2eClaimInputEvents?: unknown[] })
          .__e2eClaimInputEvents,
      }));
      throw new Error(`${String(error)}\nModel menu diagnostic: ${JSON.stringify(diagnostic)}`);
    });
  await browser.execute((currentItemTestId) => {
    document.querySelector<HTMLElement>(`[data-testid="${currentItemTestId}"]`)?.click();
  }, itemTestId);
  await browser.waitUntil(
    async () => (await trigger.getAttribute("data-model-current-value")) === model,
    {
      timeout: 30_000,
      timeoutMsg: `Subagent model did not switch to ${model}`,
    },
  );
}

async function waitForSubagentModelTriggerLabel(expectedLabel: string): Promise<void> {
  const row = $(`[data-testid="${GENERAL_PURPOSE_ROW_TEST_ID}"]`);
  const trigger = row.$(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
  let latestLabel = "";
  await browser.waitUntil(
    async () => {
      latestLabel = (await trigger.getText()).replace(/\s+/gu, " ").trim();
      return latestLabel === expectedLabel;
    },
    {
      timeout: 30_000,
      timeoutMsg: `Subagent model trigger did not show ${expectedLabel}: ${latestLabel}`,
    },
  );
}

async function waitForPlanRefreshAction(
  planTitle: string,
  expectedVisible: boolean,
  expectedCardText?: string,
) {
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (title, visible, cardText) => {
          const heading = Array.from(document.querySelectorAll<HTMLHeadingElement>("h3")).find(
            (item) => item.textContent?.trim() === title,
          );
          const card = heading?.closest<HTMLElement>(".rounded-xl");
          if (!card) return false;
          if (cardText && !card.textContent?.includes(cardText)) return false;
          const button = Array.from(card.querySelectorAll<HTMLButtonElement>("button")).find(
            // zh-CN locale copy: the refresh-action matcher accepts the localized zh-CN text.
            (item) => /^(刷新权益|Refresh access)$/u.test(item.textContent?.trim() ?? ""),
          );
          const actuallyVisible = Boolean(button && button.getClientRects().length > 0);
          if (actuallyVisible !== visible) return false;
          if (!visible) return true;
          return (
            button?.dataset.variant === "outline" &&
            button.classList.contains("rounded-full") &&
            button.classList.contains("border-success/30") &&
            Boolean(button.querySelector(".lucide-refresh-cw"))
          );
        },
        planTitle,
        expectedVisible,
        expectedCardText,
      )) as boolean,
    {
      timeout: 30_000,
      timeoutMsg: `${planTitle} Refresh access state does not match expectations: visible=${expectedVisible}, text=${expectedCardText ?? "-"}`,
    },
  );
}

async function clickPlanRefreshAction(planTitle: string) {
  await browser.waitUntil(
    async () =>
      (await browser.execute((title) => {
        const heading = Array.from(document.querySelectorAll<HTMLHeadingElement>("h3")).find(
          (item) => item.textContent?.trim() === title,
        );
        const card = heading?.closest<HTMLElement>(".rounded-xl");
        const button = Array.from(card?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
          (item) => /^(刷新权益|Refresh access)$/u.test(item.textContent?.trim() ?? ""),
        );
        if (!button || button.disabled || button.getClientRects().length === 0) return false;
        button.click();
        return true;
      }, planTitle)) as boolean,
    { timeout: 30_000, timeoutMsg: `${planTitle} has no clickable Refresh access button` },
  );
}

async function markManualClaimBucketReady() {
  const baseUrl = process.env[MANUAL_CLAIM_MOCK_BASE_URL_ENV]?.trim();
  if (!baseUrl) throw new Error("Manual-claim E2E mock URL was not injected");
  const response = await fetch(`${baseUrl}/__e2e/coding-plan/manual-claim-bucket-ready`, {
    method: "POST",
  });
  if (!response.ok)
    throw new Error(`Failed to mark the manual-claim quota bucket ready: ${response.status}`);
}

function countMockRequestsEndingWith(requests: Array<{ path: string }>, pathname: string): number {
  return requests.filter((request) => request.path.endsWith(pathname)).length;
}

async function waitForTestIdMissing(testId: string) {
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (value) => !document.querySelector(`[data-testid="${value}"]`),
        testId,
      )) as boolean,
    { timeout: 10_000, timeoutMsg: `The page still has test id: ${testId}` },
  );
}

async function readTestIdText(testId: string): Promise<string> {
  return (await browser.execute(
    (value) => document.querySelector(`[data-testid="${value}"]`)?.textContent?.trim() ?? "",
    testId,
  )) as string;
}

async function readMockRequests(): Promise<
  Array<{ headers: Record<string, string>; method: string; path: string }>
> {
  const baseUrl = process.env[MANUAL_CLAIM_MOCK_BASE_URL_ENV]?.trim();
  if (!baseUrl) throw new Error("Manual-claim E2E mock URL was not injected");
  const response = await fetch(`${baseUrl}/__e2e/coding-plan/requests`);
  if (!response.ok)
    throw new Error(`Failed to read the manual-claim request ledger: ${response.status}`);
  const payload = (await response.json()) as {
    requests: Array<{ headers: Record<string, string>; method: string; path: string }>;
  };
  return payload.requests;
}
