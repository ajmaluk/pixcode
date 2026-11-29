import { TID_LOGIN_TRIGGER } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, waitForDefaultWorkspaceReady } from "./desktop-app.js";
import { sel } from "./selectors.js";

const TID_CODING_PLAN_PURCHASE_PERSONAL_PLAN_BUTTON = "coding-plan-purchase-personal-plan-button";
const TID_SIDEBAR_CODING_PLAN_UPGRADE_BUTTON = "sidebar-coding-plan-upgrade-button";
const PERSONAL_PLAN_KEYS = ["glm-coding-lite", "glm-coding-pro", "glm-coding-max"] as const;

interface PersonalPlanButtonState {
  key: string;
  disabled: boolean;
  text: string;
}

export async function openPixCodeCodingPlanPersonalUpgradePanel(beforeClick?: () => Promise<void>) {
  await openCodingPlanPersonalUpgradePanel({
    supplierKey: "custom:account:pixcode-individual-coding-plan",
    beforeClick,
  });
}

async function openCodingPlanPersonalUpgradePanel({
  supplierKey,
  beforeClick,
}: {
  supplierKey: string;
  beforeClick?: () => Promise<void>;
}) {
  await waitForDefaultWorkspaceReady(30000);
  await selectCodingPlanRuntime(supplierKey);
  const profileTrigger = await $(sel(TID_LOGIN_TRIGGER));
  await profileTrigger.waitForDisplayed({
    timeout: 15000,
    timeoutMsg: "Avatar menu entry was not found",
  });
  await profileTrigger.click();
  await beforeClick?.();
  await clickSidebarCodingPlanUpgradeEntry();
}

async function selectCodingPlanRuntime(supplierKey: string) {
  await browser.execute(
    (workspacePath, selectedSupplierKey) => {
      const store = (
        window as Window & {
          __pixcodeSessionStoreE2E?: {
            getState: () => {
              setModelSelectionResolution: (
                workspacePath: string,
                resolution: {
                  selectedSupplierKey: string;
                  isGhostSupplier: boolean;
                  supplierMismatchReason: string | null;
                },
              ) => void;
            };
          };
        }
      ).__pixcodeSessionStoreE2E;
      store?.getState().setModelSelectionResolution(workspacePath, {
        selectedSupplierKey,
        isGhostSupplier: false,
        supplierMismatchReason: null,
      });
    },
    DEFAULT_WORKSPACE,
    supplierKey,
  );
}

export async function waitForPersonalPlanButtonsLabel(expectedLabels: readonly string[]) {
  await browser.waitUntil(
    async () => {
      const states = await readPersonalPlanButtonStates();
      return (
        states.length === PERSONAL_PLAN_KEYS.length &&
        states.every(
          (state) => state.disabled && expectedLabels.some((label) => state.text.includes(label)),
        )
      );
    },
    {
      timeout: 30000,
      timeoutMsg: `Personal plan button did not show the expected copy: ${expectedLabels.join(" / ")}`,
    },
  );
}

export async function readPersonalPlanButtonStates() {
  await waitForPersonalPlanButtonsInDialog();
  return (await browser.execute(
    (prefix: string, keys: string[]) =>
      keys.map((key) => {
        const elements = Array.from(
          document.querySelectorAll<HTMLButtonElement>(`[data-testid="${prefix}-${key}"]`),
        );
        // Reason for repair: The background settings page and the sidebar upgrade pop-up layer will mount the purchase button with the same name at the same time;
        // The elastic layer DOM is at the back, and E2E must read the last group, otherwise it will misread the Select status of the background page.
        const element = elements.at(-1);
        return {
          key,
          disabled: element?.disabled ?? false,
          text: element?.innerText.replace(/\s+/g, " ").trim() ?? "",
        };
      }),
    TID_CODING_PLAN_PURCHASE_PERSONAL_PLAN_BUTTON,
    [...PERSONAL_PLAN_KEYS],
  )) as PersonalPlanButtonState[];
}

async function waitForPersonalPlanButtonsInDialog() {
  await browser.waitUntil(
    async () =>
      (await browser.execute(
        (prefix: string, keys: string[]) => {
          return keys.every((key) =>
            Boolean(document.querySelector(`[data-testid="${prefix}-${key}"]`)),
          );
        },
        TID_CODING_PLAN_PURCHASE_PERSONAL_PLAN_BUTTON,
        [...PERSONAL_PLAN_KEYS],
      )) === true,
    {
      timeout: 30000,
      timeoutMsg: "Upgrade dialog did not show the personal plan button",
    },
  );
}

async function clickSidebarCodingPlanUpgradeEntry() {
  let latestMenuItems: string[] = [];
  await browser.waitUntil(
    async () => {
      const result = (await browser.execute((testIdValue) => {
        const byTestId = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (item) => item.dataset.testid === testIdValue,
        );
        if (byTestId) {
          byTestId.click();
          return { clicked: true, items: [] };
        }
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'),
        );
        const items = candidates.map((item) => item.innerText.replace(/\s+/g, " ").trim());
        const target = candidates.find((item) =>
          // zh-CN locale copy: the menu-item matcher accepts the localized zh-CN text.
          /^(升级|续期|Upgrade|Renew)$/iu.test(item.innerText.replace(/\s+/g, " ").trim()),
        );
        if (!target) {
          return { clicked: false, items };
        }
        target.click();
        return { clicked: true, items };
      }, TID_SIDEBAR_CODING_PLAN_UPGRADE_BUTTON)) as {
        clicked: boolean;
        items: string[];
      };
      latestMenuItems = result.items;
      return result.clicked;
    },
    {
      timeout: 15000,
      timeoutMsg: `Avatar menu did not show the Coding Plan upgrade entry; current menu items: ${latestMenuItems.join(" / ")}`,
    },
  );
}
