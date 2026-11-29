import { readE2ECredentialValue } from "#e2e/helpers/desktop-app";
import { readFile } from "node:fs/promises";
import { TID_OAUTH_LOGIN_BUTTON, TID_LOGIN_USE_API_KEY_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";

const OAUTH_CREDENTIAL_KEYS = [
  "oauth:active_provider",
  "oauth:zai:access_token",
  "oauth:zai:user_info",
  "pixcodejwttoken",
] as const;

describe("PixCode JWT 401 automatically exits", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Shared JWT during operation. After receiving ordinary 401, clear the credentials and enter the login portal.", async function () {
    this.timeout(120_000);

    const baseUrl = process.env.PIXCODE_E2E_ACCESS_TOKEN_401_URL;
    if (!baseUrl) throw new Error("Missing isolated shared-JWT HTTP fixture");
    // The old use case mock main net.fetch, does not prove Host transport. First confirm that the real Host uses shared JWT.
    await browser.waitUntil(
      async () => {
        const status = (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as {
          businessRequestCount: number;
        };
        return status.businessRequestCount > 0;
      },
      {
        timeout: 30000,
        timeoutMsg: "Host did not request the balance endpoint with the shared JWT",
      },
    );
    const relaunchMock = await browser.electron.mock("app", "relaunch");
    await relaunchMock.mockResolvedValue(undefined);
    const quitMock = await browser.electron.mock("app", "quit");
    await quitMock.mockResolvedValue(undefined);

    await fetch(`${baseUrl}/__e2e/reject?status=401`, { method: "POST" });

    await waitForExpiredLoginAlert();
    await waitForOAuthCredentialsCleanup();

    await clickExpiredLoginAlertAction();
    await browser.waitUntil(
      async () =>
        browser.execute(
          (ids) =>
            ids.some((id) => {
              const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
              return element !== null && element.getBoundingClientRect().height > 0;
            }),
          [TID_OAUTH_LOGIN_BUTTON, TID_LOGIN_USE_API_KEY_BUTTON],
        ),
      { timeout: 10000, timeoutMsg: "Did not reach the Welcome login entry after confirmation" },
    );
    expect(relaunchMock.mock.calls).toHaveLength(0);
    expect(quitMock.mock.calls).toHaveLength(0);
    expect(await readE2ECredentialValue("bot:e2e:credential")).toBe("e2e-independent-bot-token");
  });
});

async function waitForExpiredLoginAlert(): Promise<void> {
  await browser.waitUntil(
    async () =>
      (await browser.execute(() => {
        const content = document.querySelector<HTMLElement>('[data-slot="alert-dialog-content"]');
        // zh-CN locale copy: the dialog title matcher accepts the localized zh-CN text.
        return /登录已过期|Your session has expired/u.test(
          content?.querySelector<HTMLElement>('[data-slot="alert-dialog-title"]')?.textContent ??
            "",
        );
      })) as boolean,
    {
      timeout: 30000,
      timeoutMsg: "Session-invalid notice did not appear after a 401 during streaming",
    },
  );
}

async function clickExpiredLoginAlertAction(): Promise<void> {
  await browser.execute(() => {
    const button = document.querySelector<HTMLButtonElement>(
      '[data-slot="alert-dialog-content"] button',
    );
    if (!button) {
      throw new Error("Session-invalid notice is missing the confirm button");
    }
    button.click();
  });
}

async function waitForOAuthCredentialsCleanup(): Promise<void> {
  await browser.waitUntil(
    async () => {
      try {
        const credentials = JSON.parse(
          await readFile(getE2EAppDataPaths().credentialsFile, "utf-8"),
        ) as Record<string, string>;
        return OAUTH_CREDENTIAL_KEYS.every((key) => !(key in credentials));
      } catch {
        return false;
      }
    },
    {
      timeout: 10000,
      timeoutMsg: "OAuth/JWT credentials were not cleaned up before the 401 notice was confirmed",
    },
  );
}
