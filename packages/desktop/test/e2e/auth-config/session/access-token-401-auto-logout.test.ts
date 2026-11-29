import { readE2ECredentialValue } from "#e2e/helpers/desktop-app";
import { readFile } from "node:fs/promises";
import { PlatformChannels } from "@pixcode/shared";
import {
  TID_OAUTH_LOGIN_BUTTON,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_WORKSPACE_HEADER,
} from "@pixcode/shared/test-ids";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { dismissOccupationOnboarding } from "#e2e/helpers/occupation-onboarding";

const responseStatus = process.env.PIXCODE_E2E_AUTH_EXPIRY_HTTP_STATUS === "200" ? 200 : 401;
const emptyRejection = process.env.PIXCODE_E2E_AUTH_EXPIRY_RESPONSE_KIND === "empty";
const provider =
  process.env.PIXCODE_E2E_AUTH_EXPIRY_PROVIDER === "zai" ? "zai" : "account-provider";
const preserveSession = process.env.PIXCODE_E2E_AUTH_VALIDATION_HEADER === "1";

describe("User profile access token login expired", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it(`AUTH-06: ${preserveSession ? "A valid PixCode identity keeps the session on business errors" : `${provider} HTTP ${responseStatus} with ${emptyRejection ? "empty body" : "business 401"} clears credentials and returns to the login entry`}`, async () => {
    const baseUrl = process.env.PIXCODE_E2E_ACCESS_TOKEN_401_URL;
    if (!baseUrl) throw new Error("Missing isolated userinfo HTTP fixture");

    if (preserveSession) {
      await browser.waitUntil(
        async () => {
          const status = (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as {
            ordinaryBusinessRequestCount: number;
            rawIdentityRequestCount: number;
            rejectedIdentityHeaderCount: number;
          };
          return (
            status.rejectedIdentityHeaderCount > 0 ||
            (status.ordinaryBusinessRequestCount > 0 && status.rawIdentityRequestCount > 0)
          );
        },
        {
          timeout: 30_000,
          timeoutMsg:
            "Host did not complete the failing business request and raw-token identity verification",
        },
      );
      await dismissOccupationOnboarding();
      // Wait for startup to enter the workspace to avoid accidental exit caused by only observing the first verification and missing subsequent PAT data reading.
      await browser
        .$(`[data-testid="${TID_WORKSPACE_HEADER}"]`)
        .waitForDisplayed({ timeout: 10_000 });
      const status = (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as {
        rejectedIdentityHeaderCount: number;
      };
      expect(status.rejectedIdentityHeaderCount).toBe(0);
      const credentials = await readCredentials();
      expect(await readE2ECredentialValue("oauth:active_provider")).toBe("zai");
      for (const key of ["oauth:zai:access_token", "oauth:zai:user_info", "pixcodejwttoken"])
        expect(credentials[key]).toBeDefined();
      expect(await readE2ECredentialValue("bot:e2e:credential")).toBe("e2e-independent-bot-token");
      expect(await expiredAlertCount()).toBe(0);
      return;
    }

    await browser.waitUntil(
      async () => {
        const response = await fetch(`${baseUrl}/__e2e/status`);
        const status = (await response.json()) as { businessRequestCount: number };
        return status.businessRequestCount > 0;
      },
      {
        timeout: 30_000,
        timeoutMsg: "Host did not request userinfo with the business access token",
      },
    );
    expect(await readE2ECredentialValue("oauth:active_provider")).toBe(provider);
    expect(await expiredAlertCount()).toBe(0);

    await fetch(
      `${baseUrl}/__e2e/reject?status=${responseStatus}&empty=${emptyRejection ? "1" : "0"}`,
      { method: "POST" },
    );
    const fixtureStatus = (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as {
      rejectionStatus: number;
      rejected: boolean;
    };
    expect(fixtureStatus.rejectionStatus).toBe(responseStatus);
    expect(fixtureStatus.rejected).toBe(true);
    await browser.waitUntil(async () => (await expiredAlertCount()) === 1, {
      timeout: 30_000,
      timeoutMsg: `The original session-expired dialog did not appear after business access token HTTP ${responseStatus} + business 401`,
    });
    await browser.waitUntil(
      async () => {
        const credentials = await readCredentials();
        return [
          "oauth:active_provider",
          `oauth:${provider}:access_token`,
          `oauth:${provider}:refresh_token`,
          `oauth:${provider}:user_info`,
          "pixcodejwttoken",
        ].every((key) => !(key in credentials));
      },
      {
        timeout: 10_000,
        timeoutMsg:
          "Original OAuth credentials were not cleaned up before the dialog was confirmed",
      },
    );
    expect(await readE2ECredentialValue("bot:e2e:credential")).toBe("e2e-independent-bot-token");

    // You should log back in directly after fixing; logging the IPC confirms that it will not wrap around the old reboot process.
    await browser.electron.execute((electron, channel) => {
      const state = globalThis as typeof globalThis & { __oauth401Commands?: string[] };
      state.__oauth401Commands = [];
      electron.ipcMain.removeHandler(channel);
      electron.ipcMain.handle(channel, (_event, command: string) => {
        state.__oauth401Commands?.push(command);
      });
    }, PlatformChannels.ExecuteDesktopCommand);
    await browser.execute(() => {
      const button = document.querySelector<HTMLButtonElement>(
        '[data-slot="alert-dialog-content"] button',
      );
      if (!button) throw new Error("Missing session-expired confirmation button");
      button.click();
    });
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
      { timeout: 10_000, timeoutMsg: "Did not reach the Welcome login entry after confirmation" },
    );
    const commands = await browser.electron.execute(
      () =>
        (globalThis as typeof globalThis & { __oauth401Commands?: string[] }).__oauth401Commands ??
        [],
    );
    expect(commands).toEqual([]);
  });
});

async function readCredentials(): Promise<Record<string, string>> {
  return JSON.parse(await readFile(getE2EAppDataPaths().credentialsFile, "utf8"));
}

async function expiredAlertCount(): Promise<number> {
  return browser.execute(
    () =>
      Array.from(document.querySelectorAll('[data-slot="alert-dialog-title"]')).filter((element) =>
        // zh-CN locale copy: the dialog title matcher accepts the localized zh-CN text.
        /登录已过期|Your session has expired/u.test(element.textContent ?? ""),
      ).length,
  );
}
