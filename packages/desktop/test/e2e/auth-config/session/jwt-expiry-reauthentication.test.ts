import { readFile } from "node:fs/promises";
import { SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import { TID_LOGIN_REGION_SWITCH, TID_OAUTH_LOGIN_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, getE2EAppDataPaths, waitForTestIdByDom } from "#e2e/helpers/desktop-app";

const EXPIRED_SESSION_CREDENTIAL_KEYS = [
  "oauth:active_provider",
  `oauth:${SUPABASE_PROVIDER_ID}:access_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:refresh_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:user_info`,
  "pixcodejwttoken",
] as const;

describe("Re-authentication after PixCode JWT expires", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Cold start first cleans up the expired login status, prompts the user and then enters the complete login process.", async () => {
    const alert = await waitForExpiredLoginAlert();
    // zh-CN locale copy: the alert title and description matchers accept the localized zh-CN text.
    expect(alert.title).toMatch(/登录已过期|Your session has expired/u);
    expect(alert.description).toMatch(/请重新登录|sign in again/u);

    // Bug regression boundary: The authentication fact must be cleared before the prompt box is confirmed, otherwise the user will still be stuck in the pop-up window.
    // Sending a request with an expired JWT reproduces the split state of "appears to be logged in but cannot be restored".
    await waitForExpiredSessionCredentialsCleanup();

    await clickExpiredLoginAlertAction();
    await waitForTestIdByDom(TID_OAUTH_LOGIN_BUTTON, {
      timeout: 20000,
      timeoutMsg: "Login entry was not shown after confirming the session-expired notice",
    });
    await waitForTestIdByDom(TID_LOGIN_REGION_SWITCH, {
      timeout: 20000,
      timeoutMsg:
        "China/Global switch entry was not shown after confirming the session-expired notice",
    });
    await expectExpiredAlertClosed();
  });
});

async function waitForExpiredLoginAlert(): Promise<{ title: string; description: string }> {
  await browser.waitUntil(
    async () => {
      const snapshot = await readAlertSnapshot();
      return /登录已过期|Your session has expired/u.test(snapshot.title);
    },
    {
      timeout: 60000,
      timeoutMsg: "Session-expired notice was not shown after a cold start with an expired JWT",
    },
  );
  return readAlertSnapshot();
}

async function readAlertSnapshot(): Promise<{ title: string; description: string }> {
  return (await browser.execute(() => {
    const content = document.querySelector<HTMLElement>('[data-slot="alert-dialog-content"]');
    return {
      title:
        content
          ?.querySelector<HTMLElement>('[data-slot="alert-dialog-title"]')
          ?.textContent?.trim() ?? "",
      description:
        content
          ?.querySelector<HTMLElement>('[data-slot="alert-dialog-description"]')
          ?.textContent?.trim() ?? "",
    };
  })) as { title: string; description: string };
}

async function clickExpiredLoginAlertAction() {
  await browser.execute(() => {
    const button = document.querySelector<HTMLButtonElement>(
      '[data-slot="alert-dialog-content"] button',
    );
    if (!button) {
      throw new Error("Session-expired notice is missing the sign-in-again button");
    }
    button.click();
  });
}

async function waitForExpiredSessionCredentialsCleanup() {
  try {
    await browser.waitUntil(
      async () => {
        const credentials = await readCredentials();
        return EXPIRED_SESSION_CREDENTIAL_KEYS.every((key) => !(key in credentials));
      },
      {
        timeout: 10000,
        timeoutMsg:
          "Auth credentials were not cleaned up before the session-expired notice was confirmed",
      },
    );
  } catch (error) {
    const credentials = await readCredentials().catch(() => null);
    const keys = credentials ? Object.keys(credentials).sort().join(", ") : "<missing>";
    throw new Error(
      `Expired auth credentials were not cleaned up; current credential keys: ${keys}`,
      {
        cause: error,
      },
    );
  }
}

async function expectExpiredAlertClosed() {
  await browser.waitUntil(
    async () => {
      return (await browser.execute(() => {
        return !document.querySelector('[data-slot="alert-dialog-content"]');
      })) as boolean;
    },
    {
      timeout: 5000,
      timeoutMsg: "Session-expired notice did not close after entering the login page",
    },
  );
}

async function readCredentials(): Promise<Record<string, string>> {
  const { credentialsFile } = getE2EAppDataPaths();
  return JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<string, string>;
}
