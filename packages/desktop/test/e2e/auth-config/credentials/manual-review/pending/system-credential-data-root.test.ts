import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { AsyncEntry } from "@napi-rs/keyring";
import { TID_LOGIN_TRIGGER } from "@pixcode/shared/test-ids";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";

// ZCT-2120723935487688704: Starting from 3.18.0, system entries are distinguished by credential file paths. When switching the data storage path and only copying files,
// After the new root is started, the original credentials cannot be unlocked and the user cannot log in again. This use case validates the key registration by Main when switching on the real system library.
const SERVICE = "PixCode Credential Encryption";
const KEY = "bot:e2e:data-root";
const VALUE = "E2E_DATA_ROOT_SYNTHETIC_VALUE";
const RELOGIN_KEY = "bot:e2e:data-root-relogin";
const RELOGIN_VALUE = "E2E_DATA_ROOT_RELOGIN_VALUE";
const SHELL_SELECTOR_IDS = ["onboarding-page", "oauth-login-button"] as const;
const CASE_TIMEOUT_MS = 240_000;

type HostServiceName = "credentialService" | "settingService";

/** Call the real Host RPC through the Renderer's service accessor, using the same entrance as the settings page and login page. */
async function callHostService(service: HostServiceName, method: string, args: unknown[]) {
  return browser.execute(
    async (loginTriggerId, extraIds, serviceName, methodName, methodArgs) => {
      const selector = [loginTriggerId, ...extraIds]
        .map((id) => `[data-testid="${id}"]`)
        .join(", ");
      const element = document.querySelector(selector)!;
      let fiber = (element as any)[
        Object.keys(element).find((name) => name.startsWith("__reactFiber"))!
      ];
      while (fiber) {
        const context = fiber.memoizedProps?.value;
        const services = context?.[serviceName] ? context : fiber.memoizedProps?.services;
        const target = services?.[serviceName];
        if (target) return target[methodName](...methodArgs);
        fiber = fiber.return;
      }
      throw new Error(`${serviceName} not found`);
    },
    TID_LOGIN_TRIGGER,
    [...SHELL_SELECTOR_IDS],
    service,
    method,
    args,
  );
}

async function waitForShell() {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (loginTriggerId, extraIds) =>
          Boolean(
            document.querySelector(
              [loginTriggerId, ...extraIds].map((id) => `[data-testid="${id}"]`).join(", "),
            ),
          ),
        TID_LOGIN_TRIGGER,
        [...SHELL_SELECTOR_IDS],
      ),
    { timeout: 60_000, timeoutMsg: "Data root switch case: app shell did not become ready" },
  );
}

const accountFor = (credentialsFile: string) =>
  createHash("sha256").update(credentialsFile).digest("hex");
const fingerprintOf = (ciphertext: string) => ciphertext.split(":")[3];

async function readRecord(file: string): Promise<Record<string, string>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, string>;
}

/** macOS only queries whether the entry exists, does not read the key (only Main can access keys in the system library). */
async function hasMacKeychainEntry(account: string): Promise<boolean> {
  try {
    await promisify(execFile)("/usr/bin/security", [
      "find-generic-password",
      "-s",
      SERVICE,
      "-a",
      account,
    ]);
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 44) return false;
    throw error;
  }
}

async function deleteKeychainEntry(account: string) {
  if (process.platform === "darwin") {
    // Native entries are created by Main; deletion by the runner's SDK will return an owner-edit error and will be deleted accurately by unique account.
    await promisify(execFile)("/usr/bin/security", [
      "delete-generic-password",
      "-s",
      SERVICE,
      "-a",
      account,
    ]).catch((error: { code?: number }) => {
      if (error.code !== 44) throw error;
    });
    return;
  }
  await new AsyncEntry(SERVICE, account, { linux: { store: "secret-service" } })
    .deleteCredential()
    .catch(() => {});
}

describe("System credential storage across a data directory change", () => {
  it("registers the OS key for the new data root so credentials survive restart and new writes succeed", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    const paths = getE2EAppDataPaths();
    const customBaseDir = join(paths.homeDir, "scs-data-root-custom");
    const customCredentialsFile = join(customBaseDir, ".pixcode", "v2", "credentials.json");
    const bootstrapSettingsFile = join(paths.appDataDir, "setting.json");
    const keychainLink = join(paths.homeDir, "Library", "Keychains");
    const accounts = [paths.credentialsFile, customCredentialsFile].map(accountFor);
    expect(
      await browser.electron.execute(() => Boolean(process.env.PIXCODE_CREDENTIAL_SECRET)),
    ).toBe(false);
    try {
      await waitForShell();
      // 1) Default root: The old plaintext is synthesized and migrated to OS ciphertext by the real Host entrusting Main, and a system entry of the default root is created.
      const existing = await readRecord(paths.credentialsFile);
      await writeFile(paths.credentialsFile, JSON.stringify({ ...existing, [KEY]: VALUE }));
      expect(await callHostService("credentialService", "load", [KEY])).toBe(VALUE);
      const migrated = (await readRecord(paths.credentialsFile))[KEY]!;
      expect(migrated).toMatch(/^enc:v2:os:/);
      const fingerprint = fingerprintOf(migrated);

      // 2) Switch the data storage path: the same Host RPC as the setting page; after copying, Main will register the target root entry.
      await rm(customBaseDir, { force: true, recursive: true });
      await mkdir(customBaseDir, { recursive: true });
      await callHostService("settingService", "updateDataBaseDir", [customBaseDir]);
      const bootstrap = await readRecord(bootstrapSettingsFile);
      expect(bootstrap.dataBaseDir).toBe(customBaseDir);
      expect((await readRecord(customCredentialsFile))[KEY]).toBe(migrated);
      if (process.platform === "darwin") {
        expect(await hasMacKeychainEntry(accounts[1]!)).toBe(true);
      }

      // 3) Cold restart: Main is bound to the new root credential path, and the copied ciphertext can still be read (safe storage was unavailable before repair).
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForShell();
      expect(await callHostService("credentialService", "load", [KEY])).toBe(VALUE);

      // 4) The new credentials are written to the new root (equivalent to re-logging in) successfully, and the same key is used.
      await callHostService("credentialService", "save", [RELOGIN_KEY, RELOGIN_VALUE]);
      expect(await callHostService("credentialService", "load", [RELOGIN_KEY])).toBe(RELOGIN_VALUE);
      const customRecord = await readRecord(customCredentialsFile);
      expect(customRecord[RELOGIN_KEY]).toMatch(/^enc:v2:os:/);
      expect(fingerprintOf(customRecord[RELOGIN_KEY]!)).toBe(fingerprint);
      expect(JSON.stringify(customRecord)).not.toContain(RELOGIN_VALUE);
      // The original root file retains copy semantics: it remains in place and has not been overwritten.
      await access(paths.credentialsFile);
      expect((await readRecord(paths.credentialsFile))[KEY]).toBe(migrated);
    } finally {
      await clearAppData();
      await rm(customBaseDir, { force: true, recursive: true });
      for (const account of accounts) await deleteKeychainEntry(account);
      if (process.platform === "darwin") await rm(keychainLink, { force: true });
    }
  });
});
