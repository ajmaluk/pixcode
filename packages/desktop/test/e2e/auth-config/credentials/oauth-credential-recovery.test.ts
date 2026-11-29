import { readFile, writeFile } from "node:fs/promises";
import { readE2ECredentialValue } from "#e2e/helpers/desktop-app";
import { SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import {
  TID_LOGIN_REGION_SWITCH,
  TID_LOGIN_TRIGGER,
  TID_LOGIN_MENU_ITEM,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_LOGIN_API_KEY_SKIP_BUTTON,
  TID_OAUTH_ERROR,
  TID_OAUTH_LOGIN_BUTTON,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";

const OAUTH_CREDENTIAL_KEYS = [
  "oauth:active_provider",
  `oauth:${SUPABASE_PROVIDER_ID}:access_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:refresh_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:user_info`,
  "pixcodejwttoken",
] as const;

describe("OAuth credential corruption recovery", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When a cold start encounters OAuth credentials that cannot be decrypted, the login channel is still displayed and the damaged login state is cleaned up.", async () => {
    await ensureOAuthLoginPanelOpen();
    await waitForTestIdByDom(TID_OAUTH_LOGIN_BUTTON, {
      timeout: 20000,
      timeoutMsg: "Corrupted OAuth credential recovery did not show the login entry",
    });
    await waitForTestIdByDom(TID_LOGIN_REGION_SWITCH, {
      timeout: 20000,
      timeoutMsg: "Corrupted OAuth credential recovery did not show the China/Global switch entry",
    });
    await expectNoOAuthErrorAlert();
    await waitForCorruptOAuthCredentialsCleanup();
    expect(await readE2ECredentialValue("bot:e2e:credential")).toBe("e2e-independent-bot-token");
  });

  for (const [label, contents] of [
    ["invalid JSON", '{"oauth:active_provider":'],
    ["mismatched value type", '{"oauth:active_provider":42}'],
  ] as const) {
    it(`Preserves the channel and leaves the original file untouched when the credential store has ${label}`, async () => {
      const { credentialsFile } = getE2EAppDataPaths();
      const original = await readFile(credentialsFile, "utf-8");
      try {
        await clickTestIdByDom(TID_LOGIN_USE_API_KEY_BUTTON);
        await clickTestIdByDom(TID_LOGIN_API_KEY_SKIP_BUTTON);
        await browser.waitUntil(async () =>
          browser.execute(() =>
            Boolean(
              document.querySelector(
                '[data-testid="onboarding-page"], [data-testid="login-trigger"]',
              ),
            ),
          ),
        );
        if (await browser.$('[data-testid="onboarding-page"]').isExisting()) {
          await browser.keys("Escape");
        }
        await waitForTestIdByDom(TID_LOGIN_TRIGGER);
        await writeFile(credentialsFile, contents, "utf-8");
        await ensureOAuthLoginPanelOpen();
        // The login portal has been converged; when the credential database is damaged, it is still necessary to display single buttons and area switching, and does not rely on the old provider suffix.
        await waitForTestIdByDom(TID_OAUTH_LOGIN_BUTTON, {
          timeout: 10000,
          timeoutMsg: "Login channel was lost after a credential store read failure",
        });
        await waitForTestIdByDom(TID_LOGIN_REGION_SWITCH);
        await expectNoOAuthErrorAlert();
        expect(await readFile(credentialsFile, "utf-8")).toBe(contents);
      } finally {
        await writeFile(credentialsFile, original, "utf-8");
      }
    });
  }
});

async function expectNoOAuthErrorAlert() {
  const errorText = (await browser.execute((testId) => {
    return (
      document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null
    );
  }, TID_OAUTH_ERROR)) as string | null;

  expect(errorText).toBeNull();
}

async function waitForCorruptOAuthCredentialsCleanup() {
  try {
    await browser.waitUntil(
      async () => {
        const credentials = await readCredentials();
        return OAUTH_CREDENTIAL_KEYS.every((key) => !(key in credentials));
      },
      {
        timeout: 10000,
        timeoutMsg: "Corrupted OAuth credentials were not cleaned up",
      },
    );
  } catch (error) {
    const credentials = await readCredentials().catch(() => null);
    const keys = credentials ? Object.keys(credentials).sort().join(", ") : "<missing>";
    throw new Error(
      `Corrupted OAuth credentials were not cleaned up; current credential keys: ${keys}`,
      {
        cause: error,
      },
    );
  }
}

async function ensureOAuthLoginPanelOpen() {
  const loginButtonId = TID_OAUTH_LOGIN_BUTTON;

  try {
    await browser.waitUntil(
      async () => {
        const state = await readLoginEntryState(loginButtonId);
        return state.hasLoginButton || state.hasLoginTrigger;
      },
      {
        timeout: 60000,
        timeoutMsg: "OAuth login panel or manual login entry did not appear after startup",
      },
    );
  } catch (error) {
    throw new Error(
      await buildLoginEntryTimeoutMessage(
        "OAuth login panel or manual login entry did not appear after startup",
      ),
      {
        cause: error,
      },
    );
  }

  const state = await readLoginEntryState(loginButtonId);
  if (state.hasLoginButton) {
    return;
  }

  // Bugfix: The OAuth credential recovery spec only requires the user to re-login when the entry is available; when it is available during startup
  // When using the workspace shell, the login panel needs to be opened manually from the sidebar, and "WelcomeScreen does not pop up automatically" cannot be
  // Misjudged as recovery failure.
  await waitForTestIdByDom(TID_LOGIN_TRIGGER, {
    timeout: 20000,
    timeoutMsg: "Corrupted OAuth credential recovery did not expose a clickable manual login entry",
  });
  await browser.$(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
  await browser.waitUntil(async () =>
    browser.execute(
      (menu, button) =>
        Boolean(document.querySelector(`[data-testid="${menu}"], [data-testid="${button}"]`)),
      TID_LOGIN_MENU_ITEM,
      loginButtonId,
    ),
  );
  const menuItem = await browser.$(`[data-testid="${TID_LOGIN_MENU_ITEM}"]`);
  if (await menuItem.isExisting()) await clickTestIdByDom(TID_LOGIN_MENU_ITEM);
}

async function readLoginEntryState(loginButtonId: string): Promise<{
  hasLoginTrigger: boolean;
  hasLoginButton: boolean;
}> {
  return (await browser.execute(
    (loginTriggerId, currentLoginButtonId) => {
      return {
        hasLoginTrigger: Boolean(document.querySelector(`[data-testid="${loginTriggerId}"]`)),
        hasLoginButton: Boolean(document.querySelector(`[data-testid="${currentLoginButtonId}"]`)),
      };
    },
    TID_LOGIN_TRIGGER,
    loginButtonId,
  )) as {
    hasLoginTrigger: boolean;
    hasLoginButton: boolean;
  };
}

async function buildLoginEntryTimeoutMessage(prefix: string) {
  const snapshot = await readOAuthRecoveryDomSnapshot().catch((error) => ({
    error: error instanceof Error ? error.message : String(error),
  }));
  return `${prefix}: ${JSON.stringify(snapshot)}`;
}

async function readOAuthRecoveryDomSnapshot() {
  return browser.execute(() => {
    const testIds = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
      .map((element) => element.dataset.testid ?? "")
      .filter(Boolean)
      .slice(0, 40);
    return {
      testIds,
      title: document.title,
      text: document.body.textContent?.replace(/\s+/g, " ").trim().slice(0, 600) ?? "",
      url: window.location.href,
    };
  });
}

async function readCredentials(): Promise<Record<string, string>> {
  const { credentialsFile } = getE2EAppDataPaths();
  return JSON.parse(await readFile(credentialsFile, "utf-8")) as Record<string, string>;
}
